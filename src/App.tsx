import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, CheckCircle2, Fish, ShoppingBag, Waves, X } from 'lucide-react';
import { AquariumCanvas } from './components/AquariumCanvas';
import { EggShopView } from './components/EggShopView';
import { FishdexView } from './components/FishdexView';
import { FishManagerView } from './components/FishManagerView';
import { HatchRevealModal } from './components/HatchRevealModal';
import { PomodoroWidget } from './components/PomodoroWidget';
import { TopBar } from './components/TopBar';
import { EGG_BY_TIER } from './data/eggs';
import { getFishReleaseRefund } from './data/species';
import {
  SessionCompletePayload,
  useBackgroundPomodoro,
} from './hooks/useBackgroundPomodoro';
import {
  GameState,
  HatchResult,
  OwnedFish,
  Rarity,
  SessionCompletionEvent,
  StarRank,
} from './types';
import { rollEggGacha } from './utils/gacha';
import {
  getNotificationPermission,
  NotificationPermissionState,
  playCompletionChime,
  registerNotificationServiceWorker,
  requestNotificationPermission,
  sendWindowsNotification,
} from './utils/notifications';
import { calculateOfflineGold } from './utils/offlineGold';
import {
  loadGameState,
  loadPrefs,
  saveGameState,
  savePrefs,
  UserPrefs,
} from './utils/storage';

type TabId = 'aquarium' | 'shop' | 'fish' | 'fishdex';

const NO_EGG_POMODORO_BONUS = 25;

function makeId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export default function App() {
  const [gameState, setGameState] = useState<GameState>(() => loadGameState());
  const [prefs, setPrefs] = useState<UserPrefs>(() => loadPrefs());
  const [activeTab, setActiveTab] = useState<TabId>('aquarium');
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [hatchResult, setHatchResult] = useState<HatchResult | null>(null);
  const [completionToast, setCompletionToast] =
    useState<SessionCompletionEvent | null>(null);
  const [notificationPermission, setNotificationPermission] =
    useState<NotificationPermissionState>(() => getNotificationPermission());

  const stateRef = useRef<GameState>(gameState);
  const prefsRef = useRef<UserPrefs>(prefs);
  stateRef.current = gameState;
  prefsRef.current = prefs;

  // Register Service Worker for native Windows desktop notifications
  useEffect(() => {
    registerNotificationServiceWorker();
  }, []);

  // Auto-save GameState to localStorage on every change
  useEffect(() => {
    saveGameState(gameState);
  }, [gameState]);

  // Auto-save UserPrefs
  useEffect(() => {
    savePrefs(prefs);
  }, [prefs]);

  // Live 1-second ticker for offline gold accumulation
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

  const handleSessionComplete = useCallback(
    ({
      completedMode,
      nextMode,
      creditMinutes,
      cycleCount,
      completedWhileAway,
    }: SessionCompletePayload) => {
      if (completedMode !== 'focus') {
        // Short or Long Break completed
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
        if (prefsRef.current.soundEnabled) {
          playCompletionChime();
        }
        return;
      }

      const current = stateRef.current;
      const hasActiveIncubatingEgg =
        current.incubator !== null && current.incubator.minutesRemaining > 0;

      let nextEggReady = false;
      let nextEggRemaining = 0;
      const eggTier: Rarity | null = current.incubator?.eggTier ?? null;
      let goldBonus = 0;

      if (hasActiveIncubatingEgg && current.incubator) {
        nextEggRemaining = Math.max(
          0,
          current.incubator.minutesRemaining - creditMinutes
        );
        nextEggReady = nextEggRemaining <= 0;
        setGameState((prev) => {
          if (!prev.incubator) return prev;
          return {
            ...prev,
            incubator: {
              ...prev.incubator,
              minutesRemaining: Math.max(
                0,
                prev.incubator.minutesRemaining - creditMinutes
              ),
            },
          };
        });
      } else {
        goldBonus = NO_EGG_POMODORO_BONUS;
        setGameState((prev) => ({
          ...prev,
          gold: prev.gold + NO_EGG_POMODORO_BONUS,
        }));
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

      // Build native Windows notification text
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
      if (prefsRef.current.soundEnabled) {
        playCompletionChime();
      }
    },
    []
  );

  const pomodoro = useBackgroundPomodoro({
    devFastMode: prefs.devFastMode,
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
    // Smoothly request Windows notification permission when starting if still default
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

  const offlineSnapshot = useMemo(
    () => calculateOfflineGold(gameState.ownedFish, gameState.lastCollectedAt, nowMs),
    [gameState.ownedFish, gameState.lastCollectedAt, nowMs]
  );

  const handleCollectGold = useCallback(() => {
    const now = Date.now();
    const snapshot = calculateOfflineGold(
      stateRef.current.ownedFish,
      stateRef.current.lastCollectedAt,
      now
    );
    if (snapshot.accumulatedGold < 0.1) return;

    setGameState((prev) => ({
      ...prev,
      gold: prev.gold + snapshot.accumulatedGold,
      lastCollectedAt: now,
    }));
    setNowMs(now);
  }, []);

  const handleBuyEgg = useCallback((tier: Rarity) => {
    const config = EGG_BY_TIER[tier];
    setGameState((prev) => {
      if (prev.incubator !== null) return prev;
      if (prev.gold < config.cost) return prev;
      return {
        ...prev,
        gold: prev.gold - config.cost,
        incubator: {
          eggTier: tier,
          minutesRemaining: config.incubationMinutes,
          totalMinutes: config.incubationMinutes,
        },
      };
    });
    setActiveTab('aquarium');
  }, []);

  const handleHatch = useCallback(() => {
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

    setGameState((prev) => {
      // Bank any pending offline gold seamlessly before changing tank rate
      const now = Date.now();
      const pending = calculateOfflineGold(prev.ownedFish, prev.lastCollectedAt, now);
      const existingDex = prev.fishdex[rolledSpecies.id] ?? {
        discovered: false,
        maxStars: 1 as StarRank,
        totalHatched: 0,
      };
      return {
        ...prev,
        gold: prev.gold + (placedInTank ? pending.accumulatedGold : 0),
        lastCollectedAt: placedInTank ? now : prev.lastCollectedAt,
        incubator: null,
        ownedFish: [...prev.ownedFish, newFish],
        fishdex: {
          ...prev.fishdex,
          [rolledSpecies.id]: {
            discovered: true,
            maxStars: existingDex.maxStars,
            totalHatched: existingDex.totalHatched + 1,
          },
        },
      };
    });

    setHatchResult({
      fish: newFish,
      species: rolledSpecies,
      isNewDiscovery,
      placedInTank,
    });
  }, []);

  const handleToggleInTank = useCallback((fishId: string) => {
    setGameState((prev) => {
      const target = prev.ownedFish.find((f) => f.id === fishId);
      if (!target) return prev;
      const activeCount = prev.ownedFish.filter((f) => f.inTank).length;
      if (!target.inTank && activeCount >= prev.tankCapacity) return prev;

      const now = Date.now();
      const pending = calculateOfflineGold(prev.ownedFish, prev.lastCollectedAt, now);

      return {
        ...prev,
        gold: prev.gold + pending.accumulatedGold,
        lastCollectedAt: now,
        ownedFish: prev.ownedFish.map((f) =>
          f.id === fishId ? { ...f, inTank: !f.inTank } : f
        ),
      };
    });
  }, []);

  const handleMerge = useCallback((speciesId: string, stars: 1 | 2) => {
    setGameState((prev) => {
      const matching = prev.ownedFish.filter(
        (f) => f.speciesId === speciesId && f.stars === stars
      );
      if (matching.length < 3) return prev;

      // Prefer consuming reserve fish first if possible, while keeping merged result in tank if any consumed fish was in tank
      const sorted = [...matching].sort((a, b) => Number(a.inTank) - Number(b.inTank));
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

      const now = Date.now();
      const pending = calculateOfflineGold(prev.ownedFish, prev.lastCollectedAt, now);

      const existingDex = prev.fishdex[speciesId] ?? {
        discovered: true,
        maxStars: 1 as StarRank,
        totalHatched: 1,
      };
      const updatedMaxStars = (Math.max(existingDex.maxStars, nextStars) as StarRank);

      return {
        ...prev,
        gold: prev.gold + pending.accumulatedGold,
        lastCollectedAt: now,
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
    });
  }, []);

  const handleRelease = useCallback((fishId: string) => {
    setGameState((prev) => {
      const target = prev.ownedFish.find((f) => f.id === fishId);
      if (!target) return prev;
      const refund = getFishReleaseRefund(target.speciesId, target.stars);

      const now = Date.now();
      const pending = target.inTank
        ? calculateOfflineGold(prev.ownedFish, prev.lastCollectedAt, now).accumulatedGold
        : 0;

      return {
        ...prev,
        gold: prev.gold + refund + pending,
        lastCollectedAt: target.inTank ? now : prev.lastCollectedAt,
        ownedFish: prev.ownedFish.filter((f) => f.id !== fishId),
      };
    });
  }, []);

  // Subtle badge indicators for bottom navigation dock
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

  return (
    <div className="relative flex flex-col h-screen w-screen overflow-hidden bg-[#081217] text-slate-100">
      {/* Top Status Bar */}
      <TopBar
        gold={gameState.gold}
        activeTankCount={activeFish.length}
        tankCapacity={gameState.tankCapacity}
        offlineSnapshot={offlineSnapshot}
        onCollectGold={handleCollectGold}
        devFastMode={prefs.devFastMode}
        onToggleDevFastMode={() =>
          setPrefs((p) => ({ ...p, devFastMode: !p.devFastMode }))
        }
        onDevAddGold={() =>
          setGameState((prev) => ({ ...prev, gold: prev.gold + 5000 }))
        }
        soundEnabled={prefs.soundEnabled}
        onToggleSound={() =>
          setPrefs((p) => ({ ...p, soundEnabled: !p.soundEnabled }))
        }
        notificationPermission={notificationPermission}
        onRequestNotifications={handleRequestNotifications}
        onTestNotification={handleTestNotification}
      />

      {/* Main Content Area */}
      <main className="relative flex-1 overflow-hidden">
        {/* Live Aquarium always mounted in the background so swimmers keep natural positions */}
        <div className="absolute inset-0">
          <AquariumCanvas activeFish={activeFish} />
        </div>

        {/* Aquarium View Overlay: Docked Focus Timer + Incubator */}
        {activeTab === 'aquarium' && (
          <div className="relative z-10 h-full pointer-events-none p-4 sm:p-6 flex flex-col justify-between">
            <div className="pointer-events-auto">
              <PomodoroWidget
                timer={pomodoro.timer}
                displayRemainingMs={pomodoro.displayRemainingMs}
                progressRatio={pomodoro.progressRatio}
                incubator={gameState.incubator}
                devFastMode={prefs.devFastMode}
                notificationPermission={notificationPermission}
                onSelectPreset={pomodoro.selectPreset}
                onSelectMode={pomodoro.selectMode}
                onSkipBreak={pomodoro.skipBreak}
                onStart={handleStartFocus}
                onPause={pomodoro.pause}
                onReset={pomodoro.reset}
                onDevCompleteNow={pomodoro.completeImmediately}
                onHatch={handleHatch}
                onOpenShop={() => setActiveTab('shop')}
                onRequestNotifications={handleRequestNotifications}
              />
            </div>

            {activeFish.length === 0 && (
              <div className="pointer-events-none self-end hidden md:block mb-14 px-3 py-1.5 rounded-lg bg-[#08151d]/65 border border-white/[0.06] text-[11px] text-slate-400 backdrop-blur-sm">
                Tank calm · Visit Egg Shop with your starter 100 G to hatch your first fish
              </div>
            )}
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
          </div>
        )}

        {/* Subtle Pomodoro Completion Toast (in-app mirror of Windows notification) */}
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
          ]
        ).map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`relative flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium transition-all cursor-pointer ${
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

      {/* Specimen Hatch Reveal Modal */}
      <HatchRevealModal
        result={hatchResult}
        onClose={() => setHatchResult(null)}
      />
    </div>
  );
}
