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
import { MigrationModal } from './components/MigrationModal';
import { MusicPlayerBar } from './components/MusicPlayerBar';
import { PomodoroWidget } from './components/PomodoroWidget';
import { ProfileModal } from './components/ProfileModal';
import { TitleScreen } from './components/TitleScreen';
import { TopBar } from './components/TopBar';
import { EGG_BY_TIER } from './data/eggs';
import { getFishReleaseRefund } from './data/species';
import {
  SessionCompletePayload,
  useBackgroundPomodoro,
} from './hooks/useBackgroundPomodoro';
import { isSupabaseConfigured, supabase } from './lib/supabase';
import {
  GameState,
  HatchResult,
  MusicPreferences,
  MusicProvider,
  OwnedFish,
  Rarity,
  SavedYouTubePlaylist,
  SessionCompletionEvent,
  StarRank,
  UserProfile,
} from './types';
import { musicEngine, MusicEngineSnapshot } from './audio/MusicEngine';
import {
  collectOfflineGoldRpc,
  DEFAULT_MUSIC_PREFERENCES,
  fetchOrCreateGameSave,
  fetchOrCreateProfile,
  fetchServerTimeOffsetMs,
  isFreshStarterCloudSave,
  normalizeMusicPreferences,
  recordFocusCompletionRpc,
  saveGameStateToCloud,
  saveMusicPreferencesToCloud,
} from './utils/cloudSave';
import { rollEggGacha } from './utils/gacha';
import {
  getNotificationPermission,
  NotificationPermissionState,
  registerNotificationServiceWorker,
  requestNotificationPermission,
  sendWindowsNotification,
} from './utils/notifications';
import { calculateOfflineGold, getTankGoldPerHour } from './utils/offlineGold';
import {
  clearLegacyLocalSave,
  createStarterGameState,
  detectLegacyLocalSave,
  dismissLegacyMigration,
  loadPrefs,
  savePrefs,
  UserPrefs,
} from './utils/storage';

type TabId = 'aquarium' | 'shop' | 'fish' | 'fishdex' | 'friends';
type ScreenPhase = 'title' | 'entering' | 'playing';

const NO_EGG_POMODORO_BONUS = 25;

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

export default function App() {
  // Auth & Profile state
  const [session, setSession] = useState<Session | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(isSupabaseConfigured);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authModalMode, setAuthModalMode] = useState<AuthModalMode | null>(null);
  const [showProfileModal, setShowProfileModal] = useState(false);

  // Title Screen & Fade/Zoom transition phase
  const [screenPhase, setScreenPhase] = useState<ScreenPhase>('title');

  // Cloud Game State + Migration state
  const [gameState, setGameState] = useState<GameState>(() =>
    createStarterGameState()
  );
  const [cloudLoaded, setCloudLoaded] = useState(false);
  const [legacySaveToMigrate, setLegacySaveToMigrate] =
    useState<GameState | null>(null);
  const [serverTimeOffsetMs, setServerTimeOffsetMs] = useState(0);
  const [collectingGold, setCollectingGold] = useState(false);
  const [pendingFriendRequests, setPendingFriendRequests] = useState(0);

  // Local device preferences & unified MusicEngine state
  const [prefs, setPrefs] = useState<UserPrefs>(() => loadPrefs());
  const [musicPrefs, setMusicPrefs] = useState<MusicPreferences>(() => ({
    ...DEFAULT_MUSIC_PREFERENCES,
    masterVolume: Math.round(loadPrefs().audioVolume * 100),
  }));
  const [musicSnapshot, setMusicSnapshot] = useState<MusicEngineSnapshot>(() =>
    musicEngine.getSnapshot()
  );
  const [activeTab, setActiveTab] = useState<TabId>('aquarium');
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [hatchResult, setHatchResult] = useState<HatchResult | null>(null);
  const [completionToast, setCompletionToast] =
    useState<SessionCompletionEvent | null>(null);
  const [notificationPermission, setNotificationPermission] =
    useState<NotificationPermissionState>(() => getNotificationPermission());

  const stateRef = useRef<GameState>(gameState);
  const sessionRef = useRef<Session | null>(session);
  const cloudLoadedRef = useRef<boolean>(cloudLoaded);
  const serverOffsetRef = useRef<number>(serverTimeOffsetMs);
  const saveDebounceRef = useRef<number | null>(null);
  const musicSaveDebounceRef = useRef<number | null>(null);
  const musicPrefsRef = useRef<MusicPreferences>(musicPrefs);

  stateRef.current = gameState;
  sessionRef.current = session;
  cloudLoadedRef.current = cloudLoaded;
  serverOffsetRef.current = serverTimeOffsetMs;
  musicPrefsRef.current = musicPrefs;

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

  // Immediate cloud save helper (for gacha hatches, merges, purchases, completions)
  const flushCloudSave = useCallback((nextState: GameState) => {
    const uid = sessionRef.current?.user.id;
    if (!uid || !cloudLoadedRef.current) return;
    if (saveDebounceRef.current !== null) {
      window.clearTimeout(saveDebounceRef.current);
      saveDebounceRef.current = null;
    }
    saveGameStateToCloud(uid, nextState);
  }, []);

  // Debounced cloud save helper (for frequent or secondary mutations)
  const scheduleCloudSave = useCallback((nextState: GameState) => {
    const uid = sessionRef.current?.user.id;
    if (!uid || !cloudLoadedRef.current) return;
    if (saveDebounceRef.current !== null) {
      window.clearTimeout(saveDebounceRef.current);
    }
    saveDebounceRef.current = window.setTimeout(() => {
      saveDebounceRef.current = null;
      saveGameStateToCloud(uid, nextState);
    }, 650);
  }, []);

  // Persist music_preferences to Supabase profiles (debounced for volume slider, immediate for playlists/source)
  const persistMusicPrefs = useCallback(
    (next: MusicPreferences, immediate = false) => {
      setMusicPrefs(next);
      musicPrefsRef.current = next;
      const uid = sessionRef.current?.user.id;
      if (!uid) return;
      if (musicSaveDebounceRef.current !== null) {
        window.clearTimeout(musicSaveDebounceRef.current);
        musicSaveDebounceRef.current = null;
      }
      if (immediate) {
        void saveMusicPreferencesToCloud(uid, next);
      } else {
        musicSaveDebounceRef.current = window.setTimeout(() => {
          musicSaveDebounceRef.current = null;
          void saveMusicPreferencesToCloud(uid, next);
        }, 700);
      }
    },
    []
  );

  // Load user's profile, cloud game save, server clock offset & friend request badge
  const hydrateUserSession = useCallback(async (activeSession: Session) => {
    const user = activeSession.user;
    const [loadedProfile, loadedSave, offsetMs, incomingReqCountRes] =
      await Promise.all([
        fetchOrCreateProfile(user),
        fetchOrCreateGameSave(user.id),
        fetchServerTimeOffsetMs(),
        supabase
          .from('friendships')
          .select('id', { count: 'exact', head: true })
          .eq('addressee_id', user.id)
          .eq('status', 'pending'),
      ]);

    setProfile(loadedProfile);
    setGameState(loadedSave);
    setServerTimeOffsetMs(offsetMs);
    setPendingFriendRequests(incomingReqCountRes.count ?? 0);
    setCloudLoaded(true);

    // Hydrate cloud music preferences into unified MusicEngine
    const cloudMusic = normalizeMusicPreferences(loadedProfile.music_preferences);
    setMusicPrefs(cloudMusic);
    musicPrefsRef.current = cloudMusic;
    musicEngine.applyPreferences({
      preferredProvider: cloudMusic.preferredProvider,
      masterVolume: cloudMusic.masterVolume,
      fadeDurationMs: cloudMusic.fadeDurationMs,
      smoothFadeEnabled: cloudMusic.smoothFadeEnabled !== false,
    });
    setPrefs((p) => ({
      ...p,
      audioVolume: cloudMusic.masterVolume / 100,
    }));

    // Check v1.0 localStorage migration if cloud save is still at fresh starter state
    if (isFreshStarterCloudSave(loadedSave)) {
      const legacy = detectLegacyLocalSave();
      if (legacy) {
        setLegacySaveToMigrate(legacy);
      }
    }
  }, []);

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
          hydrateUserSession(newSession);
        } else {
          setProfile(null);
          setCloudLoaded(false);
          setLegacySaveToMigrate(null);
          setPendingFriendRequests(0);
          setShowProfileModal(false);
          setScreenPhase('title');
          void musicEngine.stopAll();
        }
      }
    );

    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, [hydrateUserSession]);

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
      persistMusicPrefs(
        {
          ...musicPrefsRef.current,
          masterVolume: vol0to100,
        },
        false
      );
    },
    [persistMusicPrefs]
  );

  const handleMusicMuteToggled = useCallback(() => {
    const nextMuted = !musicEngine.getSnapshot().muted;
    void musicEngine.setMuted(nextMuted);
    setPrefs((p) => ({ ...p, audioMuted: nextMuted }));
  }, []);

  const handleMusicProviderChanged = useCallback(
    (provider: MusicProvider) => {
      persistMusicPrefs(
        {
          ...musicPrefsRef.current,
          preferredProvider: provider,
        },
        true
      );
    },
    [persistMusicPrefs]
  );

  const handleMusicFadeChanged = useCallback(
    (enabled: boolean, durationMs: number) => {
      musicEngine.setSmoothFadeEnabled(enabled);
      musicEngine.setFadeDurationMs(durationMs);
      persistMusicPrefs(
        {
          ...musicPrefsRef.current,
          smoothFadeEnabled: enabled,
          fadeDurationMs: durationMs,
        },
        true
      );
    },
    [persistMusicPrefs]
  );

  const handleSaveYouTubePlaylist = useCallback(
    (playlist: SavedYouTubePlaylist) => {
      const next: MusicPreferences = {
        ...musicPrefsRef.current,
        savedYoutubePlaylists: [
          playlist,
          ...musicPrefsRef.current.savedYoutubePlaylists,
        ],
      };
      persistMusicPrefs(next, true);
    },
    [persistMusicPrefs]
  );

  const handleDeleteYouTubePlaylist = useCallback(
    (id: string) => {
      const next: MusicPreferences = {
        ...musicPrefsRef.current,
        savedYoutubePlaylists:
          musicPrefsRef.current.savedYoutubePlaylists.filter((p) => p.id !== id),
      };
      persistMusicPrefs(next, true);
    },
    [persistMusicPrefs]
  );

  const handleImportLegacySave = useCallback(async () => {
    if (!legacySaveToMigrate || !sessionRef.current) return;
    const serverNow = Date.now() + serverOffsetRef.current;
    const migrated: GameState = {
      ...legacySaveToMigrate,
      lastCollectedAt: Math.min(legacySaveToMigrate.lastCollectedAt, serverNow),
    };
    const ok = await saveGameStateToCloud(sessionRef.current.user.id, migrated);
    if (ok) {
      setGameState(migrated);
      clearLegacyLocalSave();
      setLegacySaveToMigrate(null);
    }
  }, [legacySaveToMigrate]);

  const handleStartFresh = useCallback(() => {
    dismissLegacyMigration();
    setLegacySaveToMigrate(null);
  }, []);

  const handleSessionComplete = useCallback(
    ({
      completedMode,
      nextMode,
      creditMinutes,
      cycleCount,
      completedWhileAway,
    }: SessionCompletePayload) => {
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

      const current = stateRef.current;
      const hasActiveIncubatingEgg =
        current.incubator !== null && current.incubator.minutesRemaining > 0;

      let nextEggReady = false;
      let nextEggRemaining = 0;
      const eggTier: Rarity | null = current.incubator?.eggTier ?? null;
      let goldBonus = 0;
      let updatedState: GameState;

      if (hasActiveIncubatingEgg && current.incubator) {
        nextEggRemaining = Math.max(
          0,
          current.incubator.minutesRemaining - creditMinutes
        );
        nextEggReady = nextEggRemaining <= 0;
        updatedState = {
          ...current,
          incubator: {
            ...current.incubator,
            minutesRemaining: nextEggRemaining,
          },
        };
      } else {
        goldBonus = NO_EGG_POMODORO_BONUS;
        updatedState = {
          ...current,
          gold: current.gold + NO_EGG_POMODORO_BONUS,
        };
      }

      setGameState(updatedState);
      flushCloudSave(updatedState);

      // Increment user's cloud Focus Statistics in Supabase profiles
      const uid = sessionRef.current?.user.id;
      if (uid && creditMinutes > 0) {
        recordFocusCompletionRpc(uid, creditMinutes).then((updatedProfile) => {
          if (updatedProfile) {
            setProfile(updatedProfile);
          }
        });
      }

      const event: SessionCompletionEvent = {
        id: makeId(),
        mode: 'focus',
        nextMode,
        completedAt: Date.now(),
        creditedMinutes: creditMinutes,
        goldBonus,
        eggReadyToHatch: nextEggReady,
        eggTier,
        completedWhileAway,
        cycleCount,
      };
      setCompletionToast(event);

      const breakHint =
        nextMode === 'longBreak'
          ? '4/4 done — 15m long break ready.'
          : `${cycleCount}/4 done — 5m break ready.`;

      let body = `${creditMinutes}m focus finished. ${breakHint}`;
      if (hasActiveIncubatingEgg && eggTier) {
        const eggName = EGG_BY_TIER[eggTier].name;
        body = nextEggReady
          ? `${eggName} is ready to hatch! ${breakHint}`
          : `${eggName} has ${nextEggRemaining}m left. ${breakHint}`;
      } else {
        body = `Earned +${NO_EGG_POMODORO_BONUS} Gold. ${breakHint}`;
      }

      sendWindowsNotification('Pomodoro Completed', body);
      musicEngine.playCompletionChime();
    },
    [flushCloudSave]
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
    pomodoro.start();
  }, [notificationPermission, pomodoro]);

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
    const hourlyRate = getTankGoldPerHour(stateRef.current.ownedFish);
    if (hourlyRate <= 0 || collectingGold) return;

    setCollectingGold(true);
    try {
      const rpcResult = await collectOfflineGoldRpc(hourlyRate);
      if (rpcResult) {
        setGameState((prev) => ({
          ...prev,
          gold: rpcResult.gold,
          lastCollectedAt: rpcResult.lastCollectedAt,
        }));
        setServerTimeOffsetMs(rpcResult.lastCollectedAt - Date.now());
        setNowMs(Date.now());
      }
    } finally {
      setCollectingGold(false);
    }
  }, [collectingGold]);

  const handleBuyEgg = useCallback(
    (tier: Rarity) => {
      const config = EGG_BY_TIER[tier];
      const prev = stateRef.current;
      if (prev.incubator !== null) return;
      if (prev.gold < config.cost) return;

      const next: GameState = {
        ...prev,
        gold: prev.gold - config.cost,
        incubator: {
          eggTier: tier,
          minutesRemaining: config.incubationMinutes,
          totalMinutes: config.incubationMinutes,
        },
      };
      setGameState(next);
      flushCloudSave(next);
      setActiveTab('aquarium');
    },
    [flushCloudSave]
  );

  const handleHatch = useCallback(async () => {
    const current = stateRef.current;
    if (!current.incubator || current.incubator.minutesRemaining > 0) return;

    const rolledSpecies = rollEggGacha(current.incubator.eggTier);
    const activeCount = current.ownedFish.filter((f) => f.inTank).length;
    const placedInTank = activeCount < current.tankCapacity;
    const prevDex = current.fishdex[rolledSpecies.id];
    const isNewDiscovery = !prevDex?.discovered;

    const newFish: OwnedFish = {
      id: makeId(),
      speciesId: rolledSpecies.id,
      stars: 1,
      inTank: placedInTank,
    };

    // Bank server-validated offline gold before tank Gold/hr rate increases
    let baseGold = current.gold;
    let baseLastCollected = current.lastCollectedAt;
    if (placedInTank) {
      const oldRate = getTankGoldPerHour(current.ownedFish);
      const rpcRes = await collectOfflineGoldRpc(oldRate);
      if (rpcRes) {
        baseGold = rpcRes.gold;
        baseLastCollected = rpcRes.lastCollectedAt;
        setServerTimeOffsetMs(rpcRes.lastCollectedAt - Date.now());
      }
    }

    const existingDex = current.fishdex[rolledSpecies.id] ?? {
      discovered: false,
      maxStars: 1 as StarRank,
      totalHatched: 0,
    };

    const next: GameState = {
      ...current,
      gold: baseGold,
      lastCollectedAt: baseLastCollected,
      incubator: null,
      ownedFish: [...current.ownedFish, newFish],
      fishdex: {
        ...current.fishdex,
        [rolledSpecies.id]: {
          discovered: true,
          maxStars: existingDex.maxStars,
          totalHatched: existingDex.totalHatched + 1,
        },
      },
    };

    setGameState(next);
    flushCloudSave(next);

    setHatchResult({
      fish: newFish,
      species: rolledSpecies,
      isNewDiscovery,
      placedInTank,
    });
  }, [flushCloudSave]);

  const handleToggleInTank = useCallback(
    async (fishId: string) => {
      const prev = stateRef.current;
      const target = prev.ownedFish.find((f) => f.id === fishId);
      if (!target) return;
      const activeCount = prev.ownedFish.filter((f) => f.inTank).length;
      if (!target.inTank && activeCount >= prev.tankCapacity) return;

      const oldRate = getTankGoldPerHour(prev.ownedFish);
      const rpcRes = await collectOfflineGoldRpc(oldRate);
      const baseGold = rpcRes ? rpcRes.gold : prev.gold;
      const baseLastCollected = rpcRes
        ? rpcRes.lastCollectedAt
        : prev.lastCollectedAt;
      if (rpcRes) {
        setServerTimeOffsetMs(rpcRes.lastCollectedAt - Date.now());
      }

      const next: GameState = {
        ...prev,
        gold: baseGold,
        lastCollectedAt: baseLastCollected,
        ownedFish: prev.ownedFish.map((f) =>
          f.id === fishId ? { ...f, inTank: !f.inTank } : f
        ),
      };
      setGameState(next);
      scheduleCloudSave(next);
    },
    [scheduleCloudSave]
  );

  const handleMerge = useCallback(
    async (speciesId: string, stars: 1 | 2) => {
      const prev = stateRef.current;
      const matching = prev.ownedFish.filter(
        (f) => f.speciesId === speciesId && f.stars === stars
      );
      if (matching.length < 3) return;

      const oldRate = getTankGoldPerHour(prev.ownedFish);
      const rpcRes = await collectOfflineGoldRpc(oldRate);
      const baseGold = rpcRes ? rpcRes.gold : prev.gold;
      const baseLastCollected = rpcRes
        ? rpcRes.lastCollectedAt
        : prev.lastCollectedAt;
      if (rpcRes) {
        setServerTimeOffsetMs(rpcRes.lastCollectedAt - Date.now());
      }

      const sorted = [...matching].sort(
        (a, b) => Number(a.inTank) - Number(b.inTank)
      );
      const toConsume = sorted.slice(0, 3);
      const consumeIds = new Set(toConsume.map((f) => f.id));

      const remainingFish = prev.ownedFish.filter((f) => !consumeIds.has(f.id));
      const remainingActiveCount = remainingFish.filter((f) => f.inTank).length;
      const anyWasInTank = toConsume.some((f) => f.inTank);
      const resultInTank =
        anyWasInTank || remainingActiveCount < prev.tankCapacity;

      const nextStars = (stars + 1) as StarRank;
      const mergedFish: OwnedFish = {
        id: makeId(),
        speciesId,
        stars: nextStars,
        inTank: resultInTank && remainingActiveCount < prev.tankCapacity,
      };

      const existingDex = prev.fishdex[speciesId] ?? {
        discovered: true,
        maxStars: 1 as StarRank,
        totalHatched: 1,
      };
      const updatedMaxStars = Math.max(
        existingDex.maxStars,
        nextStars
      ) as StarRank;

      const next: GameState = {
        ...prev,
        gold: baseGold,
        lastCollectedAt: baseLastCollected,
        ownedFish: [...remainingFish, mergedFish],
        fishdex: {
          ...prev.fishdex,
          [speciesId]: {
            ...existingDex,
            discovered: true,
            maxStars: updatedMaxStars,
          },
        },
      };

      setGameState(next);
      flushCloudSave(next);
    },
    [flushCloudSave]
  );

  const handleRelease = useCallback(
    async (fishId: string) => {
      const prev = stateRef.current;
      const target = prev.ownedFish.find((f) => f.id === fishId);
      if (!target) return;
      const refund = getFishReleaseRefund(target.speciesId, target.stars);

      let baseGold = prev.gold;
      let baseLastCollected = prev.lastCollectedAt;
      if (target.inTank) {
        const oldRate = getTankGoldPerHour(prev.ownedFish);
        const rpcRes = await collectOfflineGoldRpc(oldRate);
        if (rpcRes) {
          baseGold = rpcRes.gold;
          baseLastCollected = rpcRes.lastCollectedAt;
          setServerTimeOffsetMs(rpcRes.lastCollectedAt - Date.now());
        }
      }

      const next: GameState = {
        ...prev,
        gold: baseGold + refund,
        lastCollectedAt: baseLastCollected,
        ownedFish: prev.ownedFish.filter((f) => f.id !== fishId),
      };
      setGameState(next);
      flushCloudSave(next);
    },
    [flushCloudSave]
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
                        : completionToast.goldBonus > 0
                        ? `Earned +${completionToast.goldBonus} Gold. ${
                            completionToast.nextMode === 'longBreak'
                              ? '15m long break ready.'
                              : '5m short break ready.'
                          }`
                        : completionToast.eggReadyToHatch
                        ? `Egg is ready to hatch! ${
                            completionToast.nextMode === 'longBreak'
                              ? '15m long break ready.'
                              : '5m short break ready.'
                          }`
                        : `Applied -${completionToast.creditedMinutes}m to incubator. ${
                            completionToast.nextMode === 'longBreak'
                              ? '15m long break ready.'
                              : '5m short break ready.'
                          }`}
                    </div>
                    {completionToast.eggReadyToHatch && (
                      <button
                        type="button"
                        onClick={() => {
                          setCompletionToast(null);
                          setActiveTab('aquarium');
                          handleHatch();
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
            savedPlaylists={musicPrefs.savedYoutubePlaylists}
            onSavePlaylist={handleSaveYouTubePlaylist}
            onDeletePlaylist={handleDeleteYouTubePlaylist}
            onProviderChanged={handleMusicProviderChanged}
            onVolumeChanged={handleMusicVolumeChanged}
            onMuteToggled={handleMusicMuteToggled}
            onFadeSettingsChanged={handleMusicFadeChanged}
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

          {/* LocalStorage -> Supabase Migration Modal */}
          {legacySaveToMigrate && (
            <MigrationModal
              localSave={legacySaveToMigrate}
              onImport={handleImportLegacySave}
              onStartFresh={handleStartFresh}
            />
          )}
        </div>
      )}
    </div>
  );
}
