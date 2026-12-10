import { FISH_SPECIES } from '../data/species';
import { FishdexEntry, GameState, TimerPersistedState } from '../types';

export const LEGACY_GAME_STATE_KEY = 'pomopond_game_state_v1';
export const MIGRATION_DISMISSED_KEY = 'pomopond_migration_dismissed_v1';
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
        };
      }
    }
  }
  return merged;
}

/**
 * Starter v1.1 cloud state: 100 Gold + starter 1-Star Guppy swimming in tank.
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

/**
 * Checks whether a legacy v1.0 localStorage save exists and hasn't been dismissed.
 */
export function detectLegacyLocalSave(): GameState | null {
  try {
    if (localStorage.getItem(MIGRATION_DISMISSED_KEY) === '1') {
      return null;
    }
    const raw = localStorage.getItem(LEGACY_GAME_STATE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<GameState>;
    const ownedFish = Array.isArray(parsed.ownedFish) ? parsed.ownedFish : [];
    const gold =
      typeof parsed.gold === 'number' && Number.isFinite(parsed.gold)
        ? parsed.gold
        : 100;
    const incubator = parsed.incubator ?? null;

    // Only prompt if the legacy save actually has progress beyond an untouched blank screen
    const hasProgress =
      ownedFish.length > 0 || incubator !== null || Math.round(gold) !== 100;
    if (!hasProgress) return null;

    return {
      gold,
      lastCollectedAt:
        typeof parsed.lastCollectedAt === 'number' &&
        Number.isFinite(parsed.lastCollectedAt)
          ? parsed.lastCollectedAt
          : Date.now(),
      tankCapacity:
        typeof parsed.tankCapacity === 'number' && parsed.tankCapacity > 0
          ? parsed.tankCapacity
          : 10,
      incubator,
      ownedFish,
      fishdex: normalizeFishdex(parsed.fishdex, false),
    };
  } catch {
    return null;
  }
}

export function clearLegacyLocalSave(): void {
  try {
    localStorage.removeItem(LEGACY_GAME_STATE_KEY);
  } catch {
    // Ignore
  }
}

export function dismissLegacyMigration(): void {
  try {
    localStorage.setItem(MIGRATION_DISMISSED_KEY, '1');
  } catch {
    // Ignore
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
      parsed.presetMinutes === 15 || parsed.presetMinutes === 50
        ? parsed.presetMinutes
        : 25;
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
