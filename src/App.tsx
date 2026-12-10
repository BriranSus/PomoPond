import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Session } from '@supabase/supabase-js';
import {
  BookOpen,
  CheckCircle2,
  Fish,
  ShoppingBag,
  Users,
  Waves,
  X,
} from 'lucide-react';
import { AquariumCanvas } from './components/AquariumCanvas';
import { AuthModal, AuthModalMode } from './components/AuthModal';
import { EggShopView } from './components/EggShopView';
import { FishdexView } from './components/FishdexView';
import { FishManagerView } from './components/FishManagerView';
import { FriendsView } from './components/FriendsView';
import { HatchRevealModal } from './components/HatchRevealModal';
import { MusicPlayerBar } from './components/music/MusicPlayerBar';
import { Notice, NoticeToast, NoticeTone } from './components/NoticeToast';
import { PomodoroWidget } from './components/PomodoroWidget';
import { ProfileModal } from './components/ProfileModal';
import { TitleScreen } from './components/TitleScreen';
import { TopBar } from './components/TopBar';
import { EGG_BY_TIER } from './data/eggs';
import { SPECIES_BY_ID } from './data/species';
import {
  SessionCompletePayload,
  useBackgroundPomodoro,
} from './hooks/useBackgroundPomodoro';
import { useMusicPreferences } from './hooks/useMusicPreferences';
import { isSupabaseConfigured, supabase } from './lib/supabase';
import {
  GameState,
  HatchResult,
  OwnedFish,
  Rarity,
  SessionCompletionEvent,
  UserProfile,
} from './types';
import { musicEngine, MusicEngineSnapshot } from './audio/MusicEngine';
import {
  buyEggRpc,
  collectOfflineGoldRpc,
  completeFocusSessionRpc,
  fetchMusicPreferences,
  fetchOrCreateGameSave,
  fetchOrCreateProfile,
  fetchServerTimeOffsetMs,
  hatchEggRpc,
  mergeFishRpc,
  releaseFishRpc,
  startFocusSessionRpc,
  toggleFishInTankRpc,
} from './utils/cloudSave';
import {
  getNotificationPermission,
  NotificationPermissionState,
  registerNotificationServiceWorker,
  requestNotificationPermission,
  sendWindowsNotification,
} from './utils/notifications';
import { calculateOfflineGold, getTankGoldPerHour } from './utils/offlineGold';
import {
  createStarterGameState,
  loadPrefs,
  savePrefs,
  UserPrefs,
} from './utils/storage';

type TabId = 'aquarium' | 'shop' | 'fish' | 'fishdex' | 'friends';
type ScreenPhase = 'title' | 'entering' | 'playing';

/** Max wait for the one automatic re-check when the server says a session ended too early */
const MAX_COMPLETION_RETRY_SECONDS = 120;

// Serene preview swimmers shown behind the Title Screen before login
const TITLE_PREVIEW_FISH: OwnedFish[] = [
  { id: 'preview-guppy', speciesId: 'guppy', stars: 1, inTank: true },
  { id: 'preview-tetra', speciesId: 'neon-tetra', stars: 1, inTank: true },
  { id: 'preview-jelly', speciesId: 'moon-jellyfish', stars: 1, inTank: true },
  { id: 'preview-koi', speciesId: 'celestial-koi', stars: 2, inTank: true },
];

function makeId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function breakHintFor(nextMode: SessionCompletionEvent['nextMode']): string {
  return nextMode === 'longBreak' ? '15m long break ready.' : '5m short break ready.';
}

export default function App() {
  // Auth & Profile state
  const [session, setSession] = useState<Session | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(isSupabaseConfigured);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authModalMode, setAuthModalMode] = useState<AuthModalMode | null>(null);
  const [showProfileModal, setShowProfileModal] = useState(false);

  // Title Screen & Fade/Zoom transition phase
  const [screenPhase, setScreenPhase] = useState<ScreenPhase>('title');

  // Server-authoritative game state (read from Supabase, mutated only via RPCs)
  const [gameState, setGameState] = useState<GameState>(() =>
    createStarterGameState()
  );
  const [cloudLoaded, setCloudLoaded] = useState(false);
  const [serverTimeOffsetMs, setServerTimeOffsetMs] = useState(0);
  const [collectingGold, setCollectingGold] = useState(false);
  const [pendingFriendRequests, setPendingFriendRequests] = useState(0);

  // Local device audio preferences, cloud music preferences & MusicEngine state
  const [prefs, setPrefs] = useState<UserPrefs>(() => loadPrefs());
  const music = useMusicPreferences(session?.user.id ?? null);
  const [musicSnapshot, setMusicSnapshot] = useState<MusicEngineSnapshot>(() =>
    musicEngine.getSnapshot()
  );
  const [activeTab, setActiveTab] = useState<TabId>('aquarium');
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [hatchResult, setHatchResult] = useState<HatchResult | null>(null);
  const [completionToast, setCompletionToast] =
    useState<SessionCompletionEvent | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [notificationPermission, setNotificationPermission] =
    useState<NotificationPermissionState>(() => getNotificationPermission());

  const stateRef = useRef<GameState>(gameState);
  const sessionRef = useRef<Session | null>(session);
  const economyBusyRef = useRef(false);
  const completionRetryRef = useRef<number | null>(null);
  const hydratedUserIdRef = useRef<string | null>(null);
  const musicLoadTimerRef = useRef<number | null>(null);

  stateRef.current = gameState;
  sessionRef.current = session;

  const showNotice = useCallback(
    (tone: NoticeTone, message: string, action?: { label: string; run: () => void }) => {
      setNotice({
        id: makeId(),
        tone,
        message,
        actionLabel: action?.label,
        onAction: action?.run,
      });
    },
    []
  );
  const dismissNotice = useCallback(() => setNotice(null), []);

  // Subscribe to unified MusicEngine snapshots & initialize local audio preferences
  useEffect(() => {
    musicEngine.applyPreferences({
      masterVolume: Math.round(prefs.audioVolume * 100),
      muted: prefs.audioMuted,
    });
    return musicEngine.subscribe(setMusicSnapshot);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Persist local audio fallback preferences
  useEffect(() => {
    savePrefs(prefs);
  }, [prefs]);

  // Surface playlist / preference save failures
  const { saveStatus, retrySave } = music;
  useEffect(() => {
    if (saveStatus === 'error') {
      showNotice('error', "Couldn't save your music library to the cloud.", {
        label: 'Retry',
        run: retrySave,
      });
    }
  }, [saveStatus, retrySave, showNotice]);

  // Register Service Worker for native Windows desktop notifications
  useEffect(() => {
    registerNotificationServiceWorker();
  }, []);

  // Live 1-second ticker for server-synced offline gold progress bar
  useEffect(() => {
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  // Auto-dismiss subtle session completion toast after 9 seconds
  useEffect(() => {
    if (!completionToast) return;
    const t = window.setTimeout(() => setCompletionToast(null), 9000);
    return () => window.clearTimeout(t);
  }, [completionToast]);

  // Load the user's private music library. A failed read is retried and never treated as an
  // empty library (cloud writes stay blocked in useMusicPreferences until this succeeds).
  const {
    hydrate: hydrateMusic,
    reset: resetMusic,
    markLoadFailed: markMusicLoadFailed,
  } = music;
  const cancelMusicLoadRetry = useCallback(() => {
    if (musicLoadTimerRef.current !== null) {
      window.clearTimeout(musicLoadTimerRef.current);
      musicLoadTimerRef.current = null;
    }
  }, []);
  const loadMusicLibrary = useCallback(
    (userId: string) => {
      cancelMusicLoadRetry();
      const attemptLoad = async (attempt: number): Promise<void> => {
        const loaded = await fetchMusicPreferences(userId);
        if (hydratedUserIdRef.current !== userId) return; // signed out / switched user
        if (loaded) {
          hydrateMusic(loaded);
          setPrefs((p) => ({ ...p, audioVolume: loaded.masterVolume / 100 }));
          if (attempt > 0) showNotice('success', 'Music library loaded.');
          return;
        }
        markMusicLoadFailed();
        if (attempt < 4) {
          if (attempt === 0) {
            showNotice('info', "Couldn't load your music library yet — retrying…");
          }
          musicLoadTimerRef.current = window.setTimeout(() => {
            musicLoadTimerRef.current = null;
            void attemptLoad(attempt + 1);
          }, 2000 * 2 ** attempt);
        } else {
          showNotice(
            'error',
            "Couldn't load your music library. Playlist changes are paused until it loads.",
            { label: 'Retry', run: () => loadMusicLibrary(userId) }
          );
        }
      };
      void attemptLoad(0);
    },
    [cancelMusicLoadRetry, hydrateMusic, markMusicLoadFailed, showNotice]
  );

  // Load user's profile, game save, server clock offset & friend badge (+ music library)
  const hydrateUserSession = useCallback(
    async (activeSession: Session) => {
      const user = activeSession.user;
      // Supabase re-emits SIGNED_IN on tab focus; only load once per signed-in user
      if (hydratedUserIdRef.current === user.id) return;
      hydratedUserIdRef.current = user.id;
      loadMusicLibrary(user.id);
      const [loadedProfile, loadedSave, offsetMs, incomingReqCountRes] = await Promise.all([
        fetchOrCreateProfile(user),
        fetchOrCreateGameSave(user.id),
        fetchServerTimeOffsetMs(),
        supabase
          .from('friendships')
          .select('id', { count: 'exact', head: true })
          .eq('addressee_id', user.id)
          .eq('status', 'pending'),
      ]);
      if (hydratedUserIdRef.current !== user.id) return;

      setProfile(loadedProfile);
      setGameState(loadedSave);
      setServerTimeOffsetMs(offsetMs);
      setPendingFriendRequests(incomingReqCountRes.count ?? 0);
      setCloudLoaded(true);
    },
    [loadMusicLibrary]
  );

  // Supabase Auth subscription
  useEffect(() => {
    if (!isSupabaseConfigured) {
      setAuthLoading(false);
      return;
    }

    let mounted = true;
    supabase.auth.getSession().then(async ({ data }) => {
      if (!mounted) return;
      setSession(data.session);
      if (data.session) {
        await hydrateUserSession(data.session);
      }
      if (mounted) setAuthLoading(false);
    });

    const { data: sub } = supabase.auth.onAuthStateChange(
      (_event, newSession) => {
        setSession(newSession);
        if (newSession) {
          setAuthModalMode(null);
          void hydrateUserSession(newSession);
        } else {
          hydratedUserIdRef.current = null;
          setProfile(null);
          setCloudLoaded(false);
          setGameState(createStarterGameState());
          setPendingFriendRequests(0);
          setShowProfileModal(false);
          setScreenPhase('title');
          cancelMusicLoadRetry();
          resetMusic();
          if (completionRetryRef.current !== null) {
            window.clearTimeout(completionRetryRef.current);
            completionRetryRef.current = null;
          }
          void musicEngine.resetForSignOut();
        }
      }
    );

    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
      cancelMusicLoadRetry();
    };
  }, [hydrateUserSession, resetMusic, cancelMusicLoadRetry]);

  // Periodically re-sync server clock offset every 5 minutes while signed in
  useEffect(() => {
    if (!session) return;
    const id = window.setInterval(() => {
      fetchServerTimeOffsetMs().then(setServerTimeOffsetMs);
    }, 5 * 60 * 1000);
    return () => window.clearInterval(id);
  }, [session]);

  const handleClickToStart = useCallback(() => {
    if (screenPhase !== 'title') return;
    // User gesture unlocks Web Audio SFX + smoothly fades in active music source
    void musicEngine.unlockAndStart();
    setScreenPhase('entering');
    window.setTimeout(() => {
      setScreenPhase('playing');
    }, 800);
  }, [screenPhase]);

  const handleSignOut = useCallback(async () => {
    await musicEngine.stopAll();
    setShowProfileModal(false);
    await supabase.auth.signOut();
  }, []);

  const handleMusicVolumeChanged = useCallback(
    (vol0to100: number) => {
      musicEngine.setMasterVolume(vol0to100);
      setPrefs((p) => ({
        ...p,
        audioVolume: vol0to100 / 100,
        audioMuted: vol0to100 <= 0,
      }));
      music.setMasterVolume(vol0to100);
    },
    [music]
  );

  const handleMusicMuteToggled = useCallback(() => {
    const nextMuted = !musicEngine.getSnapshot().muted;
    void musicEngine.setMuted(nextMuted);
    setPrefs((p) => ({ ...p, audioMuted: nextMuted }));
  }, []);

  /**
   * Runs one server-validated economy action at a time (prevents double clicks from
   * firing duplicate purchases) and applies the authoritative save the server returns.
   */
  const runEconomyAction = useCallback(
    async <T,>(
      action: () => Promise<
        { ok: true; data: T & { state: GameState } } | { ok: false; error: string }
      >
    ): Promise<(T & { state: GameState }) | null> => {
      if (economyBusyRef.current || !sessionRef.current) return null;
      economyBusyRef.current = true;
      try {
        const res = await action();
        if (!res.ok) {
          showNotice('error', res.error);
          return null;
        }
        setGameState(res.data.state);
        return res.data;
      } finally {
        economyBusyRef.current = false;
      }
    },
    [showNotice]
  );

  const applyFocusCompletion = useCallback(
    async (payload: SessionCompletePayload, isRetry: boolean) => {
      const { nextMode, cycleCount, completedWhileAway } = payload;
      const result = await completeFocusSessionRpc();

      if (!result.ok && result.reason === 'too_early' && !isRetry) {
        const wait = result.retryAfterSeconds ?? 0;
        if (wait > 0 && wait <= MAX_COMPLETION_RETRY_SECONDS) {
          completionRetryRef.current = window.setTimeout(() => {
            completionRetryRef.current = null;
            void applyFocusCompletion(payload, true);
          }, (wait + 2) * 1000);
          return;
        }
      }

      const breakHint = breakHintFor(nextMode);
      const base: SessionCompletionEvent = {
        id: makeId(),
        mode: 'focus',
        nextMode,
        completedAt: Date.now(),
        creditedMinutes: 0,
        goldBonus: 0,
        eggReadyToHatch: false,
        eggTier: null,
        completedWhileAway,
        cycleCount,
      };

      if (!result.ok) {
        const rewardError =
          result.reason === 'no_active_session'
            ? "This session wasn't registered with the server when it started, so no reward was given."
            : result.reason === 'too_early'
            ? 'The server could not confirm the full focus time, so no reward was given.'
            : `Reward not saved: ${result.error ?? 'server unavailable'}.`;
        setCompletionToast({ ...base, rewardError });
        sendWindowsNotification('Pomodoro Completed', `Focus finished. ${breakHint}`);
        musicEngine.playCompletionChime();
        return;
      }

      setGameState(result.state);
      if (result.profile) setProfile(result.profile);

      setCompletionToast({
        ...base,
        creditedMinutes: result.creditedMinutes,
        goldBonus: result.goldBonus,
        eggReadyToHatch: result.eggReady,
        eggTier: result.eggTier,
      });

      let body: string;
      if (result.eggTier) {
        const eggName = EGG_BY_TIER[result.eggTier].name;
        body = result.eggReady
          ? `${eggName} is ready to hatch! ${breakHint}`
          : `${eggName} has ${result.minutesRemaining ?? 0}m left. ${breakHint}`;
      } else {
        body = `Earned +${result.goldBonus} Gold. ${breakHint}`;
      }
      sendWindowsNotification('Pomodoro Completed', body);
      musicEngine.playCompletionChime();
    },
    []
  );

  const handleSessionComplete = useCallback(
    (payload: SessionCompletePayload) => {
      const { completedMode, nextMode, cycleCount, completedWhileAway } = payload;
      if (completedMode !== 'focus') {
        const isLong = completedMode === 'longBreak';
        setCompletionToast({
          id: makeId(),
          mode: completedMode,
          nextMode,
          completedAt: Date.now(),
          creditedMinutes: 0,
          goldBonus: 0,
          eggReadyToHatch: false,
          eggTier: null,
          completedWhileAway,
          cycleCount,
        });

        sendWindowsNotification(
          isLong ? 'Long Break Completed' : 'Short Break Completed',
          isLong
            ? 'Your 15m long break is over — ready to start a fresh focus cycle.'
            : 'Your 5m break is over — ready for your next focus session.'
        );
        musicEngine.playCompletionChime();
        return;
      }

      if (!sessionRef.current) return;
      void applyFocusCompletion(payload, false);
    },
    [applyFocusCompletion]
  );

  const pomodoro = useBackgroundPomodoro({
    onSessionComplete: handleSessionComplete,
  });

  const handleRequestNotifications = useCallback(async () => {
    const status = await requestNotificationPermission();
    setNotificationPermission(status);
    if (status === 'granted') {
      sendWindowsNotification(
        'PomoPond Alerts Enabled',
        'You will receive a Windows notification whenever a Pomodoro completes.',
        'pomopond-alerts-enabled'
      );
    }
  }, []);

  const handleTestNotification = useCallback(() => {
    sendWindowsNotification(
      'Pomodoro Completed',
      'Test notification from PomoPond — your focus session is complete.',
      `pomopond-test-${Date.now()}`
    );
  }, []);

  const handleStartFocus = useCallback(() => {
    if (notificationPermission === 'default') {
      requestNotificationPermission().then((res) => {
        setNotificationPermission(res);
      });
    }

    // A fresh focus session is registered with the server so its reward can be verified.
    const { mode, status, presetMinutes } = pomodoro.timer;
    if (mode === 'focus' && status === 'idle' && sessionRef.current) {
      void startFocusSessionRpc(presetMinutes).then((res) => {
        if (!res.ok) {
          showNotice(
            'error',
            `Couldn't register this focus session with the server, so it may not earn a reward. ${res.error}`
          );
        }
      });
    }
    pomodoro.start();
  }, [notificationPermission, pomodoro, showNotice]);

  const activeFish = useMemo(
    () => gameState.ownedFish.filter((f) => f.inTank),
    [gameState.ownedFish]
  );

  // Synced server time estimate for live 8-hour progress bar
  const syncedNowMs = nowMs + serverTimeOffsetMs;

  const offlineSnapshot = useMemo(
    () =>
      calculateOfflineGold(
        gameState.ownedFish,
        gameState.lastCollectedAt,
        syncedNowMs
      ),
    [gameState.ownedFish, gameState.lastCollectedAt, syncedNowMs]
  );

  // Server-validated offline gold collection via PostgreSQL RPC
  const handleCollectGold = useCallback(async () => {
    if (getTankGoldPerHour(stateRef.current.ownedFish) <= 0 || collectingGold) return;

    setCollectingGold(true);
    try {
      const res = await collectOfflineGoldRpc();
      if (!res.ok) {
        showNotice('error', res.error);
        return;
      }
      setGameState((prev) => ({
        ...prev,
        gold: res.data.gold,
        lastCollectedAt: res.data.lastCollectedAt,
      }));
      setServerTimeOffsetMs(res.data.lastCollectedAt - Date.now());
      setNowMs(Date.now());
    } finally {
      setCollectingGold(false);
    }
  }, [collectingGold, showNotice]);

  const handleBuyEgg = useCallback(
    async (tier: Rarity) => {
      const config = EGG_BY_TIER[tier];
      const prev = stateRef.current;
      if (prev.incubator !== null || prev.gold < config.cost) return;

      const res = await runEconomyAction(() => buyEggRpc(tier));
      if (res) setActiveTab('aquarium');
    },
    [runEconomyAction]
  );

  const handleHatch = useCallback(async () => {
    const current = stateRef.current;
    if (!current.incubator || current.incubator.minutesRemaining > 0) return;

    const res = await runEconomyAction(() => hatchEggRpc());
    if (!res) return;
    const species = SPECIES_BY_ID[res.fish.speciesId];
    if (!species) {
      showNotice('error', 'Hatched an unknown species. Please refresh the page.');
      return;
    }
    setHatchResult({
      fish: res.fish,
      species,
      isNewDiscovery: res.is_new_discovery,
      placedInTank: res.placed_in_tank,
    });
  }, [runEconomyAction, showNotice]);

  const handleToggleInTank = useCallback(
    async (fishId: string) => {
      const prev = stateRef.current;
      const target = prev.ownedFish.find((f) => f.id === fishId);
      if (!target) return;
      const activeCount = prev.ownedFish.filter((f) => f.inTank).length;
      if (!target.inTank && activeCount >= prev.tankCapacity) return;
      await runEconomyAction(() => toggleFishInTankRpc(fishId));
    },
    [runEconomyAction]
  );

  const handleMerge = useCallback(
    async (speciesId: string, stars: 1 | 2) => {
      const matching = stateRef.current.ownedFish.filter(
        (f) => f.speciesId === speciesId && f.stars === stars
      );
      if (matching.length < 3) return;
      await runEconomyAction(() => mergeFishRpc(speciesId, stars));
    },
    [runEconomyAction]
  );

  const handleRelease = useCallback(
    async (fishId: string) => {
      if (!stateRef.current.ownedFish.some((f) => f.id === fishId)) return;
      await runEconomyAction(() => releaseFishRpc(fishId));
    },
    [runEconomyAction]
  );

  const hasMergeReady = useMemo(() => {
    const counts = new Map<string, number>();
    for (const f of gameState.ownedFish) {
      if (f.stars >= 3) continue;
      const key = `${f.speciesId}::${f.stars}`;
      const next = (counts.get(key) ?? 0) + 1;
      if (next >= 3) return true;
      counts.set(key, next);
    }
    return false;
  }, [gameState.ownedFish]);

  const eggReadyToHatch =
    gameState.incubator !== null && gameState.incubator.minutesRemaining <= 0;
  const canBuyFirstEgg = gameState.incubator === null && gameState.gold >= 100;

  const isOnTitle = screenPhase === 'title';
  const isEntering = screenPhase === 'entering';
  const showGameChrome = screenPhase === 'playing';
  const aquariumFish = session && cloudLoaded ? activeFish : TITLE_PREVIEW_FISH;

  return (
    <div className="relative flex flex-col h-screen w-screen overflow-hidden bg-[#081217] text-slate-100">
      {/* Live Aquarium Background — smoothly scales & unblurs on "Click to Start" */}
      <div
        className={`fixed inset-0 z-0 transition-all duration-[800ms] ease-out ${
          isOnTitle
            ? 'scale-[1.08] blur-[6px] brightness-[0.72]'
            : 'scale-100 blur-0 brightness-100'
        }`}
      >
        <AquariumCanvas activeFish={aquariumFish} />
      </div>

      {/* Title Screen Overlay (rendered until Fade & Zoom completes) */}
      {!showGameChrome && (
        <TitleScreen
          isAuthenticated={Boolean(session)}
          authLoading={authLoading}
          profile={profile}
          fallbackEmail={session?.user.email}
          isExiting={isEntering}
          onOpenAuth={(mode) => setAuthModalMode(mode)}
          onClickToStart={handleClickToStart}
          onSignOut={handleSignOut}
        />
      )}

      {/* Auth Modal (Email/Password + Google OAuth) */}
      {authModalMode && (
        <AuthModal
          mode={authModalMode}
          onSwitchMode={setAuthModalMode}
          onClose={() => setAuthModalMode(null)}
        />
      )}

      {/* Main Interactive Game UI (fades in cleanly after Title Screen transition) */}
      {showGameChrome && (
        <div className="relative z-10 flex flex-col h-full w-full animate-[fadeIn_350ms_ease-out]">
          {/* Top Status Bar */}
          <TopBar
            gold={gameState.gold}
            activeTankCount={activeFish.length}
            tankCapacity={gameState.tankCapacity}
            offlineSnapshot={offlineSnapshot}
            collectingGold={collectingGold}
            onCollectGold={handleCollectGold}
            audioMuted={musicSnapshot.muted}
            audioVolume={musicSnapshot.masterVolume / 100}
            onToggleMute={handleMusicMuteToggled}
            onChangeVolume={(vol0to1) =>
              handleMusicVolumeChanged(Math.round(vol0to1 * 100))
            }
            notificationPermission={notificationPermission}
            onRequestNotifications={handleRequestNotifications}
            onTestNotification={handleTestNotification}
            profile={profile}
            onOpenProfile={() => setShowProfileModal(true)}
          />

          {/* Main Content Area */}
          <main className="relative flex-1 overflow-hidden">
            {/* Aquarium View Overlay: Docked Focus Timer + Incubator */}
            {activeTab === 'aquarium' && (
              <div className="relative z-10 h-full pointer-events-none p-4 sm:p-6 flex flex-col justify-between">
                <div className="pointer-events-auto">
                  <PomodoroWidget
                    timer={pomodoro.timer}
                    displayRemainingMs={pomodoro.displayRemainingMs}
                    progressRatio={pomodoro.progressRatio}
                    incubator={gameState.incubator}
                    notificationPermission={notificationPermission}
                    onSelectPreset={pomodoro.selectPreset}
                    onSelectMode={pomodoro.selectMode}
                    onSkipBreak={pomodoro.skipBreak}
                    onStart={handleStartFocus}
                    onPause={pomodoro.pause}
                    onReset={pomodoro.reset}
                    onHatch={handleHatch}
                    onOpenShop={() => setActiveTab('shop')}
                    onRequestNotifications={handleRequestNotifications}
                  />
                </div>
              </div>
            )}

            {/* Glassmorphic Panel Overlays for Secondary Tabs */}
            {activeTab !== 'aquarium' && (
              <div className="relative z-10 h-full bg-[#07131a]/82 backdrop-blur-lg">
                {activeTab === 'shop' && (
                  <EggShopView
                    gold={gameState.gold}
                    incubator={gameState.incubator}
                    onBuyEgg={handleBuyEgg}
                    onGoToAquarium={() => setActiveTab('aquarium')}
                  />
                )}
                {activeTab === 'fish' && (
                  <FishManagerView
                    ownedFish={gameState.ownedFish}
                    tankCapacity={gameState.tankCapacity}
                    onToggleInTank={handleToggleInTank}
                    onMerge={handleMerge}
                    onRelease={handleRelease}
                  />
                )}
                {activeTab === 'fishdex' && (
                  <FishdexView fishdex={gameState.fishdex} />
                )}
                {activeTab === 'friends' && session && (
                  <FriendsView
                    currentUserId={session.user.id}
                    onPendingCountChange={setPendingFriendRequests}
                  />
                )}
              </div>
            )}

            {/* Subtle Pomodoro Completion Toast */}
            {completionToast && (
              <div className="fixed top-16 right-4 z-40 max-w-xs rounded-xl bg-[#0a1c26]/95 border border-teal-400/30 backdrop-blur-xl shadow-2xl p-3.5 text-xs">
                <div className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-teal-300 shrink-0 mt-0.5" />
                  <div className="flex-1 min-w-0">
                    <div className="font-medium text-slate-100">
                      {completionToast.mode === 'focus'
                        ? 'Pomodoro Completed'
                        : completionToast.mode === 'longBreak'
                        ? 'Long Break Completed'
                        : 'Short Break Completed'}
                      {completionToast.completedWhileAway ? ' (Background)' : ''}
                    </div>
                    <div className="text-slate-400 mt-0.5 leading-relaxed">
                      {completionToast.mode !== 'focus'
                        ? 'Break finished — ready to start your next focus session.'
                        : completionToast.rewardError
                        ? `${completionToast.rewardError} ${breakHintFor(completionToast.nextMode)}`
                        : completionToast.goldBonus > 0
                        ? `Earned +${completionToast.goldBonus} Gold. ${breakHintFor(completionToast.nextMode)}`
                        : completionToast.eggReadyToHatch
                        ? `Egg is ready to hatch! ${breakHintFor(completionToast.nextMode)}`
                        : `Applied -${completionToast.creditedMinutes}m to incubator. ${breakHintFor(completionToast.nextMode)}`}
                    </div>
                    {completionToast.eggReadyToHatch && (
                      <button
                        type="button"
                        onClick={() => {
                          setCompletionToast(null);
                          setActiveTab('aquarium');
                          void handleHatch();
                        }}
                        className="mt-2 px-2.5 py-1 rounded-lg bg-teal-400/20 hover:bg-teal-400/30 border border-teal-400/35 text-teal-100 font-medium cursor-pointer"
                      >
                        Hatch Now
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setCompletionToast(null)}
                    className="text-slate-500 hover:text-slate-200 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}
          </main>

          {/* Floating Bottom Navigation Dock */}
          <nav
            aria-label="Primary"
            className="fixed bottom-4 left-1/2 -translate-x-1/2 z-30 flex items-center gap-1 p-1.5 rounded-2xl bg-[#081720]/88 backdrop-blur-xl border border-white/[0.09] shadow-2xl shadow-black/50"
          >
            {(
              [
                {
                  id: 'aquarium' as TabId,
                  label: 'Aquarium',
                  icon: Waves,
                  dot: eggReadyToHatch ? 'bg-teal-400' : null,
                },
                {
                  id: 'shop' as TabId,
                  label: 'Egg Shop',
                  icon: ShoppingBag,
                  dot: canBuyFirstEgg ? 'bg-sky-400' : null,
                },
                {
                  id: 'fish' as TabId,
                  label: 'My Fish',
                  icon: Fish,
                  dot: hasMergeReady ? 'bg-amber-400' : null,
                },
                {
                  id: 'fishdex' as TabId,
                  label: 'Fishdex',
                  icon: BookOpen,
                  dot: null,
                },
                {
                  id: 'friends' as TabId,
                  label: 'Friends',
                  icon: Users,
                  dot: pendingFriendRequests > 0 ? 'bg-emerald-400' : null,
                },
              ]
            ).map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`relative flex items-center gap-1.5 px-3 sm:px-3.5 py-2 rounded-xl text-xs font-medium transition-all cursor-pointer ${
                    isActive
                      ? 'bg-teal-400/18 text-teal-100 border border-teal-400/25'
                      : 'text-slate-400 hover:text-slate-200 hover:bg-white/[0.04] border border-transparent'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">{item.label}</span>
                  {item.dot && (
                    <span
                      className={`absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full ${item.dot}`}
                    />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Collapsible Unified Music Player Bar & Source Drawer */}
          <MusicPlayerBar
            snapshot={musicSnapshot}
            music={music}
            onVolumeChanged={handleMusicVolumeChanged}
            onMuteToggled={handleMusicMuteToggled}
            onNotify={showNotice}
          />

          {/* Specimen Hatch Reveal Modal */}
          <HatchRevealModal
            result={hatchResult}
            onClose={() => setHatchResult(null)}
          />

          {/* User Profile Modal */}
          {showProfileModal && profile && (
            <ProfileModal
              profile={profile}
              email={session?.user.email}
              onProfileUpdated={setProfile}
              onSignOut={handleSignOut}
              onClose={() => setShowProfileModal(false)}
            />
          )}

          {/* Status / error toast (save failures, server rejections) */}
          <NoticeToast notice={notice} onClose={dismissNotice} />
        </div>
      )}
    </div>
  );
}
