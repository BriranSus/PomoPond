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
import { MusicPlayerBar, MusicRoomControls } from './components/music/MusicPlayerBar';
import { FriendTankLoadState, FriendTankView } from './components/room/FriendTankView';
import { RoomParticipantsBar } from './components/room/RoomParticipantsBar';
import { useTankRoom } from './hooks/useTankRoom';
import { tankRoom } from './room/TankRoomClient';
import { isDuoMinutes } from './room/roomProtocol';
import { parseYouTubeUrl } from './audio/providers/YouTubeProvider';
import { Notice, NoticeToast, NoticeTone } from './components/NoticeToast';
import { PatchNotesModal } from './components/PatchNotesModal';
import { PomodoroWidget } from './components/PomodoroWidget';
import { ProfileModal } from './components/ProfileModal';
import { DevToolsPanel } from './components/DevToolsPanel';
import { buildHatchContext, resolveTimeZone, toServerHatchContext } from './utils/gacha';
import { TitleScreen } from './components/TitleScreen';
import { TopBar } from './components/TopBar';
import { EGG_BY_TIER } from './data/eggs';
import {
  APP_VERSION,
  getUnseenPatchNotes,
  loadLastSeenVersion,
  PATCH_NOTES,
  PatchNote,
  saveLastSeenVersion,
} from './data/patchNotes';
import { SPECIES_BY_ID } from './data/species';
import {
  SessionCompletePayload,
  useBackgroundPomodoro,
} from './hooks/useBackgroundPomodoro';
import { useDrinkReminder } from './hooks/useDrinkReminder';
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
  fetchFriendTank,
  fetchMusicPreferences,
  fetchOrCreateGameSave,
  fetchOrCreateProfile,
  fetchServerTimeOffsetMs,
  hatchEggRpc,
  mergeFishRpc,
  releaseFishRpc,
  startFocusSessionRpc,
  startGamingSessionRpc,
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
  if (nextMode === 'gaming') return 'Remember to rest your eyes for a bit.';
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
  // Patch notes: shown once per new version after the title screen, or opened from the top bar
  const [patchNotesView, setPatchNotesView] = useState<{
    variant: 'update' | 'history';
    notes: PatchNote[];
  } | null>(null);
  const patchNotesCheckedRef = useRef(false);
  const [completionToast, setCompletionToast] =
    useState<SessionCompletionEvent | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [notificationPermission, setNotificationPermission] =
    useState<NotificationPermissionState>(() => getNotificationPermission());

  // Dev-only (npm run dev): ask the server for a Shiny on the next hatch. The server only
  // honours it for accounts listed in pomopond_internal.dev_testers.
  const [devForceShiny, setDevForceShiny] = useState(false);
  const musicSnapshotRef = useRef<MusicEngineSnapshot>(musicSnapshot);
  musicSnapshotRef.current = musicSnapshot;

  // Social tank rooms (0.3.0-B): visiting a friend's tank + the live room we are in
  const room = useTankRoom();
  const roomRef = useRef(room);
  roomRef.current = room;
  const [visiting, setVisiting] = useState<UserProfile | null>(null);
  const visitingRef = useRef<UserProfile | null>(null);
  visitingRef.current = visiting;
  const [friendFish, setFriendFish] = useState<OwnedFish[]>([]);
  const [friendTank, setFriendTank] = useState<FriendTankLoadState>({ status: 'loading' });
  /** Duo session currently driving the local focus timer (null: the timer is solo) */
  const [duoOwnerSession, setDuoOwnerSession] = useState<string | null>(null);
  const duoOwnerRef = useRef<string | null>(null);
  const appliedDuoKeyRef = useRef('');
  const registeredDuoRef = useRef<string | null>(null);
  const signingOutRef = useRef(false);
  const setDuoOwner = useCallback((sessionId: string | null) => {
    duoOwnerRef.current = sessionId;
    setDuoOwnerSession(sessionId);
  }, []);

  const stateRef = useRef<GameState>(gameState);
  const sessionRef = useRef<Session | null>(session);
  const cloudLoadedRef = useRef(cloudLoaded);
  const economyBusyRef = useRef(false);
  const completionRetryRef = useRef<number | null>(null);
  const pendingCompletionRef = useRef<SessionCompletePayload | null>(null);
  const hydratedUserIdRef = useRef<string | null>(null);
  const musicLoadTimerRef = useRef<number | null>(null);

  stateRef.current = gameState;
  sessionRef.current = session;
  cloudLoadedRef.current = cloudLoaded;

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
      const [loadedProfile, loadedSaveResult, offsetMs, incomingReqCountRes] = await Promise.all([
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
      setGameState(loadedSaveResult.state);
      setServerTimeOffsetMs(offsetMs);
      setPendingFriendRequests(incomingReqCountRes.count ?? 0);
      cloudLoadedRef.current = true;
      setCloudLoaded(true);

      // Flush any focus session that finished on mount before auth/cloud finished loading,
      // or claim an already-finished server active_focus (e.g., closed tab / multi-device).
      const pending = pendingCompletionRef.current;
      if (pending) {
        pendingCompletionRef.current = null;
        void applyFocusCompletionRef.current(pending, false);
        return;
      }

      const srvFocus = loadedSaveResult.activeFocus;
      if (srvFocus) {
        const serverNowMs = Date.now() + offsetMs;
        const elapsedMs = serverNowMs - srvFocus.startedAtMs;
        const requiredMs = srvFocus.minutes * 60_000 - 60_000;
        const isGaming = srvFocus.kind === 'gaming';
        if (elapsedMs >= requiredMs) {
          void applyFocusCompletionRef.current(
            {
              completedMode: isGaming ? 'gaming' : 'focus',
              nextMode: isGaming ? 'gaming' : 'shortBreak',
              creditMinutes: srvFocus.minutes,
              cycleCount: 1,
              completedWhileAway: true,
            },
            false
          );
        } else if (pomodoroTimerRef.current.status === 'idle') {
          const endLocal = srvFocus.startedAtMs + srvFocus.minutes * 60_000 - offsetMs;
          if (endLocal > Date.now() + 2000) {
            if (srvFocus.kind === 'gaming') {
              resumeGamingRef.current(srvFocus.minutes, endLocal);
            } else {
              syncExternalFocusRef.current({
                status: 'running',
                presetMinutes: srvFocus.minutes,
                endTime: endLocal,
                remainingMs: endLocal - Date.now(),
              });
            }
          }
        }
      }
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
          cloudLoadedRef.current = false;
          pendingCompletionRef.current = null;
          setProfile(null);
          setCloudLoaded(false);
          setGameState(createStarterGameState());
          setPendingFriendRequests(0);
          setShowProfileModal(false);
          setVisiting(null);
          setFriendFish([]);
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

  const handleOpenPatchNotes = useCallback(() => {
    setPatchNotesView({ variant: 'history', notes: PATCH_NOTES });
  }, []);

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
    // Keeps the room effect from re-joining your own room when `visiting` is cleared below
    signingOutRef.current = true;
    try {
      setVisiting(null);
      await tankRoom.leave(false);
      await musicEngine.stopAll();
      setShowProfileModal(false);
      await supabase.auth.signOut();
    } finally {
      signingOutRef.current = false;
      // Sign-out failed and you are still signed in: go back to your own room
      const { data } = await supabase.auth.getSession();
      if (data.session) void tankRoom.enter(data.session.user.id);
    }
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
      const { completedMode, nextMode, cycleCount, completedWhileAway } = payload;
      const isGaming = completedMode === 'gaming';
      const doneTitle = isGaming ? 'Gaming Session Completed' : 'Pomodoro Completed';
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
        mode: isGaming ? 'gaming' : 'focus',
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
            ? `The server could not confirm the full ${isGaming ? 'gaming' : 'focus'} time, so no reward was given.`
            : `Reward not saved: ${result.error ?? 'server unavailable'}.`;
        setCompletionToast({ ...base, rewardError });
        sendWindowsNotification(
          doneTitle,
          `${isGaming ? 'Gaming session' : 'Focus'} finished. ${breakHint}`
        );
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
        duoVerified: result.duoVerified,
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
      sendWindowsNotification(doneTitle, body);
      musicEngine.playCompletionChime();
    },
    []
  );

  const applyFocusCompletionRef = useRef<
    (payload: SessionCompletePayload, isRetry: boolean) => Promise<void>
  >(async () => {});
  applyFocusCompletionRef.current = applyFocusCompletion;

  const handleSessionComplete = useCallback(
    (payload: SessionCompletePayload) => {
      const { completedMode, nextMode, cycleCount, completedWhileAway } = payload;
      if (completedMode === 'gaming') {
        // Gaming sessions are credited by the server just like focus sessions
        if (!sessionRef.current || !cloudLoadedRef.current) {
          pendingCompletionRef.current = payload;
          return;
        }
        void applyFocusCompletion(payload, false);
        return;
      }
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

      // A finished Duo session hands the timer back (the break that follows is personal)
      if (duoOwnerRef.current) setDuoOwner(null);
      if (!sessionRef.current || !cloudLoadedRef.current) {
        // Queue until auth + cloud save finish hydrating (e.g. tab reopened after timer ended)
        pendingCompletionRef.current = payload;
        return;
      }
      void applyFocusCompletion(payload, false);
    },
    [applyFocusCompletion, setDuoOwner]
  );

  const pomodoro = useBackgroundPomodoro({
    onSessionComplete: handleSessionComplete,
  });

  // Drink reminder: a plain repeating reminder next to the timer (no rewards, no server)
  const drinkReminder = useDrinkReminder(
    useCallback(() => {
      showNotice('info', 'Hydration check: time for a glass of water.');
      sendWindowsNotification(
        'Time to drink water',
        'Hydration check from PomoPond: grab a glass of water.',
        'pomopond-drink-reminder'
      );
      musicEngine.playCompletionChime();
    }, [showNotice])
  );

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

    // A fresh focus / gaming session is registered with the server so its reward can be
    // verified. Both share one server slot, so their rewards never stack. If the previous
    // session had already finished without being credited (e.g. the tab was closed), the
    // server credits it first.
    const { mode, status, presetMinutes, gamingMinutes } = pomodoro.timer;
    if ((mode === 'focus' || mode === 'gaming') && status === 'idle' && sessionRef.current) {
      const kind = mode === 'gaming' ? 'gaming' : 'focus';
      const registerWithRetry = async (attempt: number): Promise<void> => {
        const res =
          mode === 'gaming'
            ? await startGamingSessionRpc(gamingMinutes)
            : await startFocusSessionRpc(presetMinutes);
        if (res.ok) {
          if (res.data.autoCreditedPrevious && res.data.state) {
            setGameState(res.data.state);
            showNotice('success', 'Your previous completed session was credited to your incubator.');
          }
          return;
        }
        if (attempt < 1) {
          window.setTimeout(() => void registerWithRetry(attempt + 1), 2000);
          return;
        }
        showNotice(
          'error',
          `Couldn't register this ${kind} session with the server, so it may not earn a reward. ${res.error}`
        );
      };
      void registerWithRetry(0);
    }
    pomodoro.start();
  }, [notificationPermission, pomodoro, showNotice]);

  const activeFish = useMemo(
    () => gameState.ownedFish.filter((f) => f.inTank),
    [gameState.ownedFish]
  );

  // --- Social tank rooms (0.3.0-B) -------------------------------------------------------

  const myUserId = session?.user.id ?? null;
  const myDisplayName = profile?.display_name ?? null;
  const myAvatarUrl = profile?.avatar_url ?? null;

  useEffect(() => {
    tankRoom.setServerOffset(serverTimeOffsetMs);
  }, [serverTimeOffsetMs]);

  useEffect(() => {
    tankRoom.setIdentity(
      myUserId && myDisplayName !== null
        ? { userId: myUserId, displayName: myDisplayName, avatarUrl: myAvatarUrl }
        : null
    );
  }, [myUserId, myDisplayName, myAvatarUrl]);

  // In the game you are always in exactly one room: the friend's tank you visit, or your own
  // (so friends can see you are online and join you).
  const roomHostId =
    screenPhase === 'playing' && myUserId && cloudLoaded && myDisplayName !== null
      ? visiting?.id ?? myUserId
      : null;
  useEffect(() => {
    if (roomHostId && !signingOutRef.current) void tankRoom.enter(roomHostId);
    else void tankRoom.leave();
  }, [roomHostId]);
  useEffect(() => () => void tankRoom.leave(false), []);

  const loadFriendTank = useCallback(async (friendId: string) => {
    setFriendTank((prev) => (prev.status === 'ready' ? prev : { status: 'loading' }));
    const res = await fetchFriendTank(friendId);
    if (visitingRef.current?.id !== friendId) return; // left or switched tanks meanwhile
    if (!res.ok) {
      setFriendTank({ status: 'error', message: res.error });
      return;
    }
    setFriendFish(res.data.fishInTank);
    setFriendTank({
      status: 'ready',
      fishCount: res.data.fishInTank.length,
      tankCapacity: res.data.tankCapacity,
    });
  }, []);

  const visitingId = visiting?.id ?? null;
  const { tankVersion } = room;
  useEffect(() => {
    if (visitingId) void loadFriendTank(visitingId);
  }, [visitingId, tankVersion, loadFriendTank]);

  const handleVisitTank = useCallback((friend: UserProfile) => {
    setFriendFish([]);
    setFriendTank({ status: 'loading' });
    setVisiting(friend);
    setActiveTab('aquarium');
  }, []);

  const handleReturnToMyTank = useCallback(() => {
    setVisiting(null);
    setFriendFish([]);
  }, []);

  // Host: let visitors reload the tank when the fish in it change
  const tankSignature = useMemo(
    () => activeFish.map((f) => `${f.id}:${f.stars}:${f.isShiny ? 1 : 0}`).join('|'),
    [activeFish]
  );
  useEffect(() => {
    tankRoom.notifyTankChanged();
  }, [tankSignature]);

  // Duo Timer: the room's shared timer drives the local focus timer, so the normal
  // completion path (and the server's verification) credits everyone who took part.
  const duoActive = room.isCoop && room.config.timerMode === 'duo';
  const pomodoroTimerRef = useRef(pomodoro.timer);
  pomodoroTimerRef.current = pomodoro.timer;
  const { syncExternalFocus, selectPreset: selectLocalPreset } = pomodoro;
  const syncExternalFocusRef = useRef(syncExternalFocus);
  syncExternalFocusRef.current = syncExternalFocus;
  const resumeGamingRef = useRef(pomodoro.resumeGamingSession);
  resumeGamingRef.current = pomodoro.resumeGamingSession;
  const { duo: roomDuo, hostId: roomHost } = room;

  useEffect(() => {
    if (!duoActive || !roomHost) {
      // Leaving Duo mode never stops a running session: it simply continues as a solo timer
      appliedDuoKeyRef.current = '';
      if (duoOwnerRef.current) setDuoOwner(null);
      return;
    }
    const d = roomDuo;
    const key = `${d.sessionId}|${d.status}|${d.startedAtServerMs}|${d.remainingMs}|${d.durationSec}`;
    if (key === appliedDuoKeyRef.current) return;
    appliedDuoKeyRef.current = key;
    const minutes = d.durationSec / 60;
    if (!isDuoMinutes(minutes)) return;

    if ((d.status === 'running' || d.status === 'paused') && d.sessionId) {
      const endLocal =
        d.status === 'running' && d.startedAtServerMs !== null
          ? d.startedAtServerMs + d.durationSec * 1000 - serverTimeOffsetMs
          : null;
      if (endLocal !== null && endLocal <= Date.now() + 500) return; // already finished
      if (registeredDuoRef.current !== d.sessionId) {
        registeredDuoRef.current = d.sessionId;
        const local = pomodoroTimerRef.current;
        const replacedLocal = !duoOwnerRef.current && local.status !== 'idle';
        const leftMs = endLocal !== null ? endLocal - Date.now() : d.remainingMs;
        const joinedLate = d.durationSec * 1000 - leftMs > 90_000;
        void startFocusSessionRpc(minutes, { sessionId: d.sessionId, roomHostId: roomHost }).then(
          (res) => {
            if (!res.ok) {
              showNotice(
                'error',
                `Couldn't register this Duo session with the server, so it may not earn a reward. ${res.error}`
              );
            } else if (res.data?.resumed) {
              // Page reload mid-Duo: the server kept your session, nothing was replaced or lost
            } else if (replacedLocal) {
              showNotice('info', 'The Duo Timer started and replaced the timer you were running.');
            } else if (joinedLate) {
              // (After a page reload the server resumes your Duo session: nothing is lost)
              showNotice(
                'info',
                'You joined a Duo Timer that was already running. It ends together with your friends, but on your side it counts as a solo session (rewards need the full focus time, and only a Duo started together counts as a Duo).'
              );
            }
          }
        );
      }
      setDuoOwner(d.sessionId);
      syncExternalFocus({
        status: d.status,
        presetMinutes: minutes,
        endTime: endLocal,
        remainingMs: d.remainingMs,
      });
      return;
    }

    // Idle (reset / new duration)
    const local = pomodoroTimerRef.current;
    if (duoOwnerRef.current) {
      setDuoOwner(null);
      syncExternalFocus({ status: 'idle', presetMinutes: minutes, endTime: null, remainingMs: 0 });
    } else if (local.mode === 'focus' && local.status === 'idle' && local.presetMinutes !== minutes) {
      selectLocalPreset(minutes);
    }
  }, [
    duoActive,
    roomDuo,
    roomHost,
    serverTimeOffsetMs,
    syncExternalFocus,
    selectLocalPreset,
    setDuoOwner,
    showNotice,
  ]);

  // The Duo Timer controls the local focus timer when it owns it, or when it is idle
  const duoControlsTimer =
    duoActive &&
    pomodoro.timer.mode === 'focus' &&
    (duoOwnerSession !== null || pomodoro.timer.status === 'idle');

  const roomPartnerNames = useMemo(() => {
    const others = room.participants.filter((p) => !p.isSelf).map((p) => p.displayName);
    if (others.length <= 2) return others.join(' & ') || 'your friends';
    return `${others.slice(0, 2).join(', ')} +${others.length - 2}`;
  }, [room.participants]);

  const handleDuoStart = useCallback(() => {
    if (notificationPermission === 'default') {
      requestNotificationPermission().then(setNotificationPermission);
    }
    tankRoom.duoCommand('start');
  }, [notificationPermission]);

  const roomHostName =
    room.participants.find((p) => p.role === 'host')?.displayName ?? visiting?.display_name ?? 'Host';

  const handleAddRoomLink = useCallback((url: string): string | null => {
    const parsed = parseYouTubeUrl(url);
    if (!parsed) return 'Paste a valid YouTube or YouTube Music link.';
    if (!parsed.videoId) return 'The room queue takes single videos, not whole playlists.';
    return tankRoom.addToJointQueue(parsed.videoId, 'YouTube video')
      ? null
      : 'The Joint Playlist is not active right now.';
  }, []);

  const listeningTargetName = room.listeningToUserId
    ? room.participants.find((p) => p.userId === room.listeningToUserId)?.displayName ??
      roomHostName
    : roomHostName;

  const musicRoomControls: MusicRoomControls | null = room.isCoop
    ? {
        onAddToJoint:
          room.config.musicMode === 'joint'
            ? (videoId, title) => {
                if (tankRoom.addToJointQueue(videoId, title)) {
                  showNotice('success', `Added “${title}” to the Joint Room Queue.`);
                }
              }
            : undefined,
        listeningAlongWith: room.listeningAlong ? listeningTargetName : undefined,
        onStopListeningAlong: () => void tankRoom.setListeningAlong(false),
      }
    : null;

  const roomBar = room.isCoop ? (
    <RoomParticipantsBar
      room={room}
      onSetTimerMode={(mode) => tankRoom.setTimerMode(mode)}
      onSetMusicMode={(mode) => tankRoom.setMusicMode(mode)}
      onListenAlong={(on, targetUserId) => void tankRoom.setListeningAlong(on, targetUserId)}
      onSkip={() => tankRoom.skipJointTrack()}
      onAddLink={handleAddRoomLink}
    />
  ) : null;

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

    const snap = musicSnapshotRef.current;
    const r = roomRef.current;
    const others = r.participants.filter((p) => !p.isSelf);
    const hatchContext = buildHatchContext({
      lastSessionMinutes: current.incubator.finishedBySessionMinutes ?? 0,
      lastGamingMinutes: current.incubator.finishedByGamingMinutes ?? 0,
      danceMode: snap.danceMode,
      isAudioMutedOrPaused: snap.isSilent,
      // Informational: the server re-derives these from room heartbeats & Duo records
      hasFriendInTank: r.isCoop && others.length > 0,
      isSyncedWithFriend:
        r.myMusicStatus === 'host_sync' && others.some((p) => p.musicStatus === 'host_sync'),
      completedDuoSession: current.incubator.finishedByDuo === true,
    });
    const forceShiny = import.meta.env.DEV && devForceShiny;
    const res = await runEconomyAction(() =>
      hatchEggRpc(toServerHatchContext(hatchContext, resolveTimeZone(), forceShiny))
    );
    if (!res) return;
    if (forceShiny) setDevForceShiny(false);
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
  }, [runEconomyAction, showNotice, devForceShiny]);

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
  const aquariumFish =
    session && cloudLoaded ? (visiting ? friendFish : activeFish) : TITLE_PREVIEW_FISH;

  // Once per page load, after the title screen: show the notes of any version not seen yet
  useEffect(() => {
    if (!showGameChrome || patchNotesCheckedRef.current) return;
    patchNotesCheckedRef.current = true;
    const lastSeen = loadLastSeenVersion();
    const unseen = getUnseenPatchNotes(lastSeen);
    if (unseen.length > 0) setPatchNotesView({ variant: 'update', notes: unseen });
    else if (lastSeen !== APP_VERSION) saveLastSeenVersion(APP_VERSION);
  }, [showGameChrome]);

  const closePatchNotes = useCallback(() => {
    // Seen once = don't show this version's notes again (also covers the history view)
    saveLastSeenVersion(APP_VERSION);
    setPatchNotesView(null);
  }, []);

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
        <AquariumCanvas activeFish={aquariumFish} danceMode={musicSnapshot.danceMode} />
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
          onOpenPatchNotes={handleOpenPatchNotes}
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
            appVersion={APP_VERSION}
            onOpenPatchNotes={handleOpenPatchNotes}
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
              // Scrolls on small screens, where the room cards stack above the timer; the bottom
              // padding keeps the timer clear of the fixed music bar
              <div className="relative z-10 h-full pointer-events-none overflow-y-auto overscroll-contain lg:overflow-visible p-4 sm:p-6 pb-28 sm:pb-28 lg:pb-6">
                <div className="flex flex-col lg:flex-row lg:items-start gap-3">
                  <div className="pointer-events-auto order-2 lg:order-1 shrink-0">
                    <PomodoroWidget
                      timer={pomodoro.timer}
                      displayRemainingMs={pomodoro.displayRemainingMs}
                      progressRatio={pomodoro.progressRatio}
                      incubator={gameState.incubator}
                      notificationPermission={notificationPermission}
                      onSelectPreset={
                        duoControlsTimer
                          ? (minutes) => tankRoom.duoCommand('set_duration', minutes)
                          : pomodoro.selectPreset
                      }
                      onSelectGamingPreset={pomodoro.selectGamingPreset}
                      onSelectMode={pomodoro.selectMode}
                      onSkipBreak={pomodoro.skipBreak}
                      onStart={duoControlsTimer ? handleDuoStart : handleStartFocus}
                      onPause={duoControlsTimer ? () => tankRoom.duoCommand('pause') : pomodoro.pause}
                      onReset={duoControlsTimer ? () => tankRoom.duoCommand('reset') : pomodoro.reset}
                      onHatch={handleHatch}
                      onOpenShop={() => setActiveTab('shop')}
                      onRequestNotifications={handleRequestNotifications}
                      duo={duoControlsTimer ? { partnerNames: roomPartnerNames } : null}
                      drinkReminder={drinkReminder}
                    />
                  </div>
                  {(visiting || roomBar) && (
                    <div className="order-1 lg:order-2 flex-1 min-w-0 flex flex-col items-center lg:items-end">
                      {visiting ? (
                        <FriendTankView
                          friend={visiting}
                          room={room}
                          tank={friendTank}
                          onReturn={handleReturnToMyTank}
                          onReloadTank={() => void loadFriendTank(visiting.id)}
                        >
                          {roomBar}
                        </FriendTankView>
                      ) : (
                        <div className="pointer-events-auto w-full max-w-[420px]">{roomBar}</div>
                      )}
                    </div>
                  )}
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
                    onVisitTank={handleVisitTank}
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
                        : completionToast.mode === 'gaming'
                        ? 'Gaming Session Completed'
                        : completionToast.mode === 'longBreak'
                        ? 'Long Break Completed'
                        : 'Short Break Completed'}
                      {completionToast.completedWhileAway ? ' (Background)' : ''}
                    </div>
                    <div className="text-slate-400 mt-0.5 leading-relaxed">
                      {completionToast.mode !== 'focus' && completionToast.mode !== 'gaming'
                        ? 'Break finished — ready to start your next focus session.'
                        : completionToast.rewardError
                        ? `${completionToast.rewardError} ${breakHintFor(completionToast.nextMode)}`
                        : completionToast.duoVerified && completionToast.goldBonus > 0
                        ? `Duo session complete. Earned +${completionToast.goldBonus} Gold. ${breakHintFor(completionToast.nextMode)}`
                        : completionToast.duoVerified && !completionToast.eggReadyToHatch
                        ? `Duo session complete. Applied -${completionToast.creditedMinutes}m to incubator. ${breakHintFor(completionToast.nextMode)}`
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
            room={musicRoomControls}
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
              fishdex={gameState.fishdex}
              email={session?.user.email}
              onProfileUpdated={setProfile}
              onSignOut={handleSignOut}
              onClose={() => setShowProfileModal(false)}
            />
          )}

          {/* Dev-only tools (never rendered in production builds) */}
          {import.meta.env.DEV && (
            <DevToolsPanel
              forceShiny={devForceShiny}
              onForceShinyChange={setDevForceShiny}
              snapshot={musicSnapshot}
              lastSessionMinutes={gameState.incubator?.finishedBySessionMinutes ?? 0}
              lastGamingMinutes={gameState.incubator?.finishedByGamingMinutes ?? 0}
              friend={{
                inTank: room.isCoop && room.participants.some((p) => !p.isSelf),
                synced:
                  room.myMusicStatus === 'host_sync' &&
                  room.participants.some((p) => !p.isSelf && p.musicStatus === 'host_sync'),
                duo: gameState.incubator?.finishedByDuo === true,
              }}
            />
          )}

          {/* Status / error toast (save failures, server rejections) */}
          <NoticeToast notice={notice} onClose={dismissNotice} />
        </div>
      )}

      {/* Patch notes ("What's new" after an update, or the full history). Rendered outside the
          game chrome so the title screen can open it too. */}
      {patchNotesView && (
        <PatchNotesModal
          notes={patchNotesView.notes}
          variant={patchNotesView.variant}
          currentVersion={APP_VERSION}
          onClose={closePatchNotes}
        />
      )}
    </div>
  );
}
