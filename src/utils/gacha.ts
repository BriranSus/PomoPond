import { FISH_SPECIES } from '../data/species';
import { DanceMode, FishSpecies, HatchConditionId, Rarity } from '../types';

/**
 * Conditional-fish gacha rules (Beta 0.3.0-A).
 *
 * The real roll happens on the server (`public.hatch_egg` in supabase/schema.sql) so that
 * rewards stay cheat-resistant. This module is the client-side mirror of those rules:
 *  - it builds the HatchContext that is sent to the server,
 *  - it lets the UI show which conditions are active right now (dev tools),
 *  - and its unit tests pin down every boundary of the 18 conditions.
 * The SQL function `pomopond_internal.hatch_condition_met` implements the same table.
 */
export interface HatchContext {
  now: Date; // local date/time (hour, dayOfWeek, date, month, isLastDayOfMonth)
  lastSessionMinutes: number; // duration of the focus session that finished the egg (0 if gaming did)
  lastGamingMinutes: number; // duration of the gaming session that finished the egg (0 if focus did)
  danceMode: 'normal' | 'bounce' | 'spin'; // current music BPM tier (YouTube, or the OST's Lorelei)
  isAudioMutedOrPaused: boolean; // true if no music is actively playing or audio is muted
  hasFriendInTank: boolean; // 0.3.0-B: an accepted friend shares your live tank room (Realtime Presence)
  isSyncedWithFriend: boolean; // 0.3.0-B: you and that friend both listen to the room's music
  completedDuoSession: boolean; // 0.3.0-B: the session that finished the egg was a verified Duo Timer
}

/** Production Shiny rate. Purely cosmetic: a Shiny earns exactly the same Gold/hr. */
export const SHINY_RATE = 1 / 512;

/** Weight of the three base species of a tier (standard / variant / rare-in-tier). */
export const BASE_SUB_RARITY_WEIGHTS = { standard: 70, variant: 25, 'rare-in-tier': 5 } as const;

/**
 * Weight each *eligible* conditional species adds to its tier's pool (base pool = 100).
 * One active condition ≈ 23% of that tier's hatches; two ≈ 37.5%.
 */
export const CONDITIONAL_WEIGHT = 30;

export const LONG_SESSION_MINUTES = 50;

/** Gaming session lengths the three gaming fish need (rare / epic / legendary). */
export const GAMING_CONDITION_MINUTES = { 'game-on': 45, 'weekend-raid': 90, 'final-boss': 120 } as const;

/** Local-time facts the conditions depend on. */
export interface LocalTimeParts {
  hour: number; // 0-23
  dayOfWeek: number; // 0 = Sunday … 6 = Saturday
  date: number; // 1-31
  month: number; // 1-12
  isLastDayOfMonth: boolean;
}

export function getLocalTimeParts(now: Date): LocalTimeParts {
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  return {
    hour: now.getHours(),
    dayOfWeek: now.getDay(),
    date: now.getDate(),
    month: now.getMonth() + 1,
    isLastDayOfMonth: tomorrow.getMonth() !== now.getMonth(),
  };
}

/**
 * Single source of truth for the 18 conditions on the client.
 * Keep in sync with `pomopond_internal.hatch_condition_met` in supabase/schema.sql.
 */
export function isConditionMet(condition: HatchConditionId, ctx: HatchContext): boolean {
  const t = getLocalTimeParts(ctx.now);
  // Silence always wins over a stale BPM tier
  const dance: DanceMode = ctx.isAudioMutedOrPaused ? 'normal' : ctx.danceMode;
  const longSession = ctx.lastSessionMinutes >= LONG_SESSION_MINUTES;
  const night = t.hour >= 20 || t.hour < 4;
  const weekend = t.dayOfWeek === 0 || t.dayOfWeek === 6;
  const midnight = t.hour >= 22 || t.hour < 4;
  const gaming = ctx.lastGamingMinutes;

  switch (condition) {
    case 'dawn':
      return t.hour >= 5 && t.hour < 8;
    case 'weekend':
      return weekend;
    case 'bounce-tempo':
      return dance === 'bounce';
    case 'midnight':
      return midnight;
    case 'friend-in-tank':
      return ctx.hasFriendInTank;
    case 'calendar-turn':
      return t.date === 1 || t.date === 15 || t.isLastDayOfMonth;
    case 'midday':
      return t.hour >= 12 && t.hour < 14;
    case 'spin-tempo':
      return dance === 'spin';
    case 'silence':
      return ctx.isAudioMutedOrPaused;
    case 'long-dive':
      return longSession;
    case 'friend-sync':
      return ctx.hasFriendInTank && ctx.isSyncedWithFriend;
    case 'mirror-date':
      return t.month === t.date || t.date === 11 || t.date === 22;
    case 'twilight':
      return (t.hour >= 17 && t.hour < 19) || (longSession && night);
    case 'hyperdrive':
      return longSession && dance === 'spin';
    case 'duo-vigil':
      return ctx.hasFriendInTank && ctx.completedDuoSession;
    case 'game-on':
      return gaming >= GAMING_CONDITION_MINUTES['game-on'];
    case 'weekend-raid':
      return gaming >= GAMING_CONDITION_MINUTES['weekend-raid'] && weekend;
    case 'final-boss':
      return gaming >= GAMING_CONDITION_MINUTES['final-boss'] && weekend && midnight;
    default: {
      const exhaustive: never = condition;
      return exhaustive;
    }
  }
}

export function getConditionalSpecies(rarity?: Rarity): FishSpecies[] {
  return FISH_SPECIES.filter(
    (s) => s.subRarity === 'conditional' && (!rarity || s.rarity === rarity)
  );
}

/** Conditional species whose condition is met for this context (all tiers or one tier). */
export function getEligibleConditionalSpecies(ctx: HatchContext, rarity?: Rarity): FishSpecies[] {
  return getConditionalSpecies(rarity).filter(
    (s) => s.condition !== undefined && isConditionMet(s.condition, ctx)
  );
}

/** Chance (0-1) that a hatch of `rarity` yields each eligible conditional species. */
export function conditionalShareOfTier(eligibleCount: number): number {
  if (eligibleCount <= 0) return 0;
  const total = 100 + eligibleCount * CONDITIONAL_WEIGHT;
  return (eligibleCount * CONDITIONAL_WEIGHT) / total;
}

export function resolveTimeZone(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return typeof tz === 'string' && tz ? tz : 'UTC';
  } catch {
    return 'UTC';
  }
}

/**
 * What the client tells the server about the hatch moment. The server uses its own clock
 * (in this time zone) and its own record of the session that finished the egg; it only
 * trusts the client for the audio state, which it cannot observe. The three friend flags
 * are informational: the server re-derives them from room heartbeats and Duo records.
 */
export interface ServerHatchContext {
  timeZone: string;
  danceMode: DanceMode;
  isAudioMutedOrPaused: boolean;
  hasFriendInTank: boolean;
  isSyncedWithFriend: boolean;
  completedDuoSession: boolean;
  /** Dev tools only; the server ignores it unless the account is a registered dev tester */
  forceShiny?: boolean;
}

export function toServerHatchContext(
  ctx: HatchContext,
  timeZone: string = resolveTimeZone(),
  forceShiny = false
): ServerHatchContext {
  return {
    timeZone,
    danceMode: ctx.isAudioMutedOrPaused ? 'normal' : ctx.danceMode,
    isAudioMutedOrPaused: ctx.isAudioMutedOrPaused,
    hasFriendInTank: ctx.hasFriendInTank,
    isSyncedWithFriend: ctx.isSyncedWithFriend,
    completedDuoSession: ctx.completedDuoSession,
    ...(forceShiny ? { forceShiny: true } : {}),
  };
}

/** Builds the hatch context. Friend flags default to false (no live room). */
export function buildHatchContext(input: {
  now?: Date;
  lastSessionMinutes?: number;
  lastGamingMinutes?: number;
  danceMode: DanceMode;
  isAudioMutedOrPaused: boolean;
  hasFriendInTank?: boolean;
  isSyncedWithFriend?: boolean;
  completedDuoSession?: boolean;
}): HatchContext {
  const hasFriendInTank = input.hasFriendInTank === true;
  return {
    now: input.now ?? new Date(),
    lastSessionMinutes: Math.max(0, input.lastSessionMinutes ?? 0),
    lastGamingMinutes: Math.max(0, input.lastGamingMinutes ?? 0),
    danceMode: input.isAudioMutedOrPaused ? 'normal' : input.danceMode,
    isAudioMutedOrPaused: input.isAudioMutedOrPaused,
    hasFriendInTank,
    // Syncing needs a friend to sync with
    isSyncedWithFriend: hasFriendInTank && input.isSyncedWithFriend === true,
    completedDuoSession: input.completedDuoSession === true,
  };
}
