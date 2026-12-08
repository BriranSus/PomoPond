import { FISH_SPECIES } from '../data/species';
import { FishdexEntry, GameState, TimerPersistedState } from '../types';

export const GAME_STATE_KEY = 'pomopond_game_state_v1';
export const TIMER_STATE_KEY = 'pomopond_timer_state_v1';
export const PREFS_KEY = 'pomopond_prefs_v1';

export interface UserPrefs {
  devFastMode: boolean;
  soundEnabled: boolean;
}

export function createInitialFishdex(): Record<string, FishdexEntry> {
  const dex: Record<string, FishdexEntry> = {};
  for (const species of FISH_SPECIES) {
    dex[species.id] = {
      discovered: false,
      maxStars: 1,
      totalHatched: 0,
    };
  }
  return dex;
}

export function createInitialGameState(): GameState {
  return {
    gold: 100,
    lastCollectedAt: Date.now(),
    tankCapacity: 10,
    incubator: null,
    ownedFish: [],
    fishdex: createInitialFishdex(),
  };
}

export function loadGameState(): GameState {
  const fallback = createInitialGameState();
  try {
    const raw = localStorage.getItem(GAME_STATE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<GameState>;

    const mergedDex = createInitialFishdex();
    if (parsed.fishdex && typeof parsed.fishdex === 'object') {
      for (const species of FISH_SPECIES) {
        const entry = parsed.fishdex[species.id];
        if (entry) {
          mergedDex[species.id] = {
            discovered: Boolean(entry.discovered),
            maxStars: (entry.maxStars === 2 || entry.maxStars === 3 ? entry.maxStars : 1),
            totalHatched: typeof entry.totalHatched === 'number' ? entry.totalHatched : 0,
          };
        }
      }
    }

    return {
      gold: typeof parsed.gold === 'number' && Number.isFinite(parsed.gold) ? parsed.gold : 100,
      lastCollectedAt:
        typeof parsed.lastCollectedAt === 'number' && Number.isFinite(parsed.lastCollectedAt)
          ? parsed.lastCollectedAt
          : Date.now(),
      tankCapacity:
        typeof parsed.tankCapacity === 'number' && parsed.tankCapacity > 0
          ? parsed.tankCapacity
          : 10,
      incubator: parsed.incubator ?? null,
      ownedFish: Array.isArray(parsed.ownedFish) ? parsed.ownedFish : [],
      fishdex: mergedDex,
    };
  } catch {
    return fallback;
  }
}

export function saveGameState(state: GameState): void {
  try {
    localStorage.setItem(GAME_STATE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

export function createInitialTimerState(): TimerPersistedState {
  const defaultMinutes = 25;
  return {
    mode: 'focus',
    presetMinutes: defaultMinutes,
    completedFocusInCycle: 0,
    status: 'idle',
    endTime: null,
    remainingMs: defaultMinutes * 60 * 1000,
    sessionTotalMs: defaultMinutes * 60 * 1000,
    sessionCreditMinutes: defaultMinutes,
    startedInDevMode: false,
  };
}

export function loadTimerState(): TimerPersistedState {
  const fallback = createInitialTimerState();
  try {
    const raw = localStorage.getItem(TIMER_STATE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<TimerPersistedState>;
    const mode =
      parsed.mode === 'shortBreak' || parsed.mode === 'longBreak'
        ? parsed.mode
        : 'focus';
    const preset: 15 | 25 | 50 =
      parsed.presetMinutes === 15 || parsed.presetMinutes === 50 ? parsed.presetMinutes : 25;
    const defaultDurationMinutes =
      mode === 'shortBreak' ? 5 : mode === 'longBreak' ? 15 : preset;
    const completedFocusInCycle =
      typeof parsed.completedFocusInCycle === 'number' &&
      parsed.completedFocusInCycle >= 0 &&
      parsed.completedFocusInCycle <= 4
        ? Math.floor(parsed.completedFocusInCycle)
        : 0;

    return {
      mode,
      presetMinutes: preset,
      completedFocusInCycle,
      status:
        parsed.status === 'running' || parsed.status === 'paused' ? parsed.status : 'idle',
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
        typeof parsed.sessionCreditMinutes === 'number' && parsed.sessionCreditMinutes >= 0
          ? parsed.sessionCreditMinutes
          : mode === 'focus'
          ? preset
          : 0,
      startedInDevMode: Boolean(parsed.startedInDevMode),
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
    if (!raw) return { devFastMode: false, soundEnabled: true };
    const parsed = JSON.parse(raw) as Partial<UserPrefs>;
    return {
      devFastMode: Boolean(parsed.devFastMode),
      soundEnabled: parsed.soundEnabled !== false,
    };
  } catch {
    return { devFastMode: false, soundEnabled: true };
  }
}

export function savePrefs(prefs: UserPrefs): void {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore
  }
}
