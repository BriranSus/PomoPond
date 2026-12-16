import { FISH_SPECIES } from '../data/species';
import { FishdexEntry, GameState, GAMING_PRESETS, GamingMinutes, TimerPersistedState } from '../types';

export const TIMER_STATE_KEY = 'pomopond_timer_state_v1';
export const PREFS_KEY = 'pomopond_prefs_v1';

export interface UserPrefs {
  audioMuted: boolean;
  audioVolume: number; // 0..1
}

export function createInitialFishdex(starterDiscovered = true): Record<string, FishdexEntry> {
  const dex: Record<string, FishdexEntry> = {};
  for (const species of FISH_SPECIES) {
    const isStarter = starterDiscovered && species.id === 'guppy';
    dex[species.id] = {
      discovered: isStarter,
      maxStars: 1,
      totalHatched: isStarter ? 1 : 0,
    };
  }
  return dex;
}

export function normalizeFishdex(
  raw: Record<string, Partial<FishdexEntry>> | null | undefined,
  starterDiscovered = false
): Record<string, FishdexEntry> {
  const merged = createInitialFishdex(starterDiscovered);
  if (raw && typeof raw === 'object') {
    for (const species of FISH_SPECIES) {
      const entry = raw[species.id];
      if (entry) {
        merged[species.id] = {
          discovered: Boolean(entry.discovered),
          maxStars: entry.maxStars === 2 || entry.maxStars === 3 ? entry.maxStars : 1,
          totalHatched: typeof entry.totalHatched === 'number' ? entry.totalHatched : 0,
          ...(entry.hasShiny === true ? { hasShiny: true } : {}),
        };
      }
    }
  }
  return merged;
}

/**
 * Starter cloud state (mirrors the game_saves column defaults): 100 Gold + starter 1-Star Guppy swimming in tank.
 */
export function createStarterGameState(): GameState {
  return {
    gold: 100,
    lastCollectedAt: Date.now(),
    tankCapacity: 10,
    incubator: null,
    ownedFish: [
      {
        id: 'starter-guppy',
        speciesId: 'guppy',
        stars: 1,
        inTank: true,
      },
    ],
    fishdex: createInitialFishdex(true),
  };
}

export function createInitialTimerState(): TimerPersistedState {
  const defaultMinutes = 25;
  return {
    mode: 'focus',
    presetMinutes: defaultMinutes,
    gamingMinutes: 60,
    completedFocusInCycle: 0,
    status: 'idle',
    endTime: null,
    remainingMs: defaultMinutes * 60 * 1000,
    sessionTotalMs: defaultMinutes * 60 * 1000,
    sessionCreditMinutes: defaultMinutes,
  };
}

export function loadTimerState(): TimerPersistedState {
  const fallback = createInitialTimerState();
  try {
    const raw = localStorage.getItem(TIMER_STATE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<TimerPersistedState>;
    const mode =
      parsed.mode === 'shortBreak' || parsed.mode === 'longBreak' || parsed.mode === 'gaming'
        ? parsed.mode
        : 'focus';
    const preset: 15 | 25 | 50 =
      parsed.presetMinutes === 15 || parsed.presetMinutes === 50
        ? parsed.presetMinutes
        : 25;
    const gamingMinutes: GamingMinutes = GAMING_PRESETS.includes(parsed.gamingMinutes as GamingMinutes)
      ? (parsed.gamingMinutes as GamingMinutes)
      : 60;
    const defaultDurationMinutes =
      mode === 'shortBreak' ? 5 : mode === 'longBreak' ? 15 : mode === 'gaming' ? gamingMinutes : preset;
    const completedFocusInCycle =
      typeof parsed.completedFocusInCycle === 'number' &&
      parsed.completedFocusInCycle >= 0 &&
      parsed.completedFocusInCycle <= 4
        ? Math.floor(parsed.completedFocusInCycle)
        : 0;

    return {
      mode,
      presetMinutes: preset,
      gamingMinutes,
      completedFocusInCycle,
      status:
        parsed.status === 'running' || parsed.status === 'paused'
          ? parsed.status
          : 'idle',
      endTime: typeof parsed.endTime === 'number' ? parsed.endTime : null,
      remainingMs:
        typeof parsed.remainingMs === 'number' && parsed.remainingMs >= 0
          ? parsed.remainingMs
          : defaultDurationMinutes * 60 * 1000,
      sessionTotalMs:
        typeof parsed.sessionTotalMs === 'number' && parsed.sessionTotalMs > 0
          ? parsed.sessionTotalMs
          : defaultDurationMinutes * 60 * 1000,
      sessionCreditMinutes:
        typeof parsed.sessionCreditMinutes === 'number' &&
        parsed.sessionCreditMinutes >= 0
          ? parsed.sessionCreditMinutes
          : mode === 'focus'
          ? preset
          : mode === 'gaming'
          ? gamingMinutes
          : 0,
    };
  } catch {
    return fallback;
  }
}

export function saveTimerState(state: TimerPersistedState): void {
  try {
    localStorage.setItem(TIMER_STATE_KEY, JSON.stringify(state));
  } catch {
    // Ignore
  }
}

export function loadPrefs(): UserPrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return { audioMuted: false, audioVolume: 0.45 };
    const parsed = JSON.parse(raw) as Partial<UserPrefs & { soundEnabled?: boolean }>;
    return {
      audioMuted:
        typeof parsed.audioMuted === 'boolean'
          ? parsed.audioMuted
          : parsed.soundEnabled === false,
      audioVolume:
        typeof parsed.audioVolume === 'number' && Number.isFinite(parsed.audioVolume)
          ? Math.max(0, Math.min(1, parsed.audioVolume))
          : 0.45,
    };
  } catch {
    return { audioMuted: false, audioVolume: 0.45 };
  }
}

export function savePrefs(prefs: UserPrefs): void {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore
  }
}
