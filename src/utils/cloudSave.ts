import { User } from '@supabase/supabase-js';
import { normalizeMusicPreferences } from '../audio/musicPreferences';
import { EGG_BY_TIER } from '../data/eggs';
import { supabase } from '../lib/supabase';
import {
  GameState,
  GamingMinutes,
  IncubatorState,
  MusicPreferences,
  OwnedFish,
  Rarity,
  UserProfile,
} from '../types';
import { ServerHatchContext } from './gacha';
import { createStarterGameState, normalizeFishdex } from './storage';

/**
 * Supabase data layer.
 *
 * Game saves are server-authoritative (v1.2.1): the client can read its save but every
 * mutation goes through a PostgreSQL RPC defined in supabase/schema.sql, which validates
 * the action and returns the updated save row.
 */

export type ServerActiveFocus =
  | { kind: 'focus'; startedAtMs: number; minutes: 15 | 25 | 50; duo: boolean }
  | { kind: 'gaming'; startedAtMs: number; minutes: GamingMinutes; duo: false };

interface GameSaveRow {
  user_id: string;
  gold: number | string;
  last_collected_at: string;
  tank_capacity: number;
  incubator: IncubatorState | null;
  owned_fish: OwnedFish[];
  fishdex: Record<
    string,
    { discovered?: boolean; maxStars?: number; totalHatched?: number; hasShiny?: boolean }
  >;
  active_focus?: { startedAt?: string; minutes?: number; duo?: boolean; kind?: string } | null;
  updated_at?: string;
}

function normalizeIncubator(raw: IncubatorState | null | undefined): IncubatorState | null {
  if (!raw || typeof raw !== 'object') return null;
  const tier = raw.eggTier;
  const eggConfig = tier ? EGG_BY_TIER[tier] : undefined;
  if (!eggConfig) return null;
  const totalRaw = Number(raw.totalMinutes);
  const totalMinutes =
    Number.isFinite(totalRaw) && totalRaw > 0 ? Math.round(totalRaw) : eggConfig.incubationMinutes;
  const remRaw = Number(raw.minutesRemaining);
  const minutesRemaining = Number.isFinite(remRaw)
    ? Math.max(0, Math.round(remRaw))
    : totalMinutes;
  return {
    eggTier: tier,
    minutesRemaining,
    totalMinutes,
    ...(typeof raw.finishedBySessionMinutes === 'number'
      ? { finishedBySessionMinutes: raw.finishedBySessionMinutes }
      : {}),
    ...(typeof raw.finishedByGamingMinutes === 'number'
      ? { finishedByGamingMinutes: raw.finishedByGamingMinutes }
      : {}),
    ...(raw.finishedByDuo === true ? { finishedByDuo: true } : {}),
  };
}

function parseServerActiveFocus(
  raw: GameSaveRow['active_focus']
): ServerActiveFocus | null {
  if (!raw || typeof raw !== 'object') return null;
  const minutes = raw.minutes;
  const startedAtMs = typeof raw.startedAt === 'string' ? Date.parse(raw.startedAt) : NaN;
  if (!Number.isFinite(startedAtMs)) return null;
  if (raw.kind === 'gaming') {
    if (minutes !== 45 && minutes !== 60 && minutes !== 90 && minutes !== 120) return null;
    return { kind: 'gaming', startedAtMs, minutes, duo: false };
  }
  if (minutes !== 15 && minutes !== 25 && minutes !== 50) return null;
  return {
    kind: 'focus',
    startedAtMs,
    minutes,
    duo: raw.duo === true,
  };
}

function normalizeOwnedFish(fish: OwnedFish): OwnedFish {
  const stars = fish.stars === 2 || fish.stars === 3 ? fish.stars : 1;
  return {
    id: String(fish.id),
    speciesId: String(fish.speciesId),
    stars,
    inTank: fish.inTank === true,
    ...(fish.isShiny === true ? { isShiny: true } : {}),
  };
}

export function rowToGameState(row: GameSaveRow): GameState {
  const goldNum = typeof row.gold === 'string' ? parseFloat(row.gold) : Number(row.gold);
  const parsedLastCollected = Date.parse(row.last_collected_at);
  return {
    gold: Number.isFinite(goldNum) ? goldNum : 100,
    lastCollectedAt: Number.isFinite(parsedLastCollected)
      ? parsedLastCollected
      : Date.now(),
    tankCapacity:
      typeof row.tank_capacity === 'number' && row.tank_capacity > 0
        ? row.tank_capacity
        : 10,
    incubator: normalizeIncubator(row.incubator),
    ownedFish: Array.isArray(row.owned_fish) ? row.owned_fish.map(normalizeOwnedFish) : [],
    fishdex: normalizeFishdex(
      row.fishdex as Record<
        string,
        { discovered?: boolean; maxStars?: 1 | 2 | 3; totalHatched?: number; hasShiny?: boolean }
      >,
      false
    ),
  };
}

// --- Error handling ------------------------------------------------------------

export type ApiResult<T> = { ok: true; data: T } | { ok: false; error: string };

const SERVER_MESSAGES: Array<[string, string]> = [
  ['Not enough gold', 'Not enough gold for that egg yet.'],
  ['Incubator is already occupied', 'Your incubator already has an egg.'],
  ['Egg is not ready', 'That egg still needs more focus time.'],
  ['No egg in the incubator', 'There is no egg to hatch.'],
  ['Tank is full', 'Your tank is full. Move a fish out first.'],
  ['three matching', 'You need three matching fish to merge.'],
  ['Fish not found', 'That fish is no longer in your collection.'],
  ['Not authenticated', 'Your session expired. Please sign in again.'],
  ['Fish avatar is locked', 'Discover that fish (or its Shiny) before using it as your avatar.'],
  ['Invalid fish avatar', 'That fish avatar is not available.'],
  ['Not allowed in this tank room', 'You can only join tank rooms of accepted friends.'],
  ['Invalid Duo session', 'That Duo Timer session is not valid. Start a new one.'],
];

function friendlyError(raw: unknown): string {
  const message =
    raw && typeof raw === 'object' && 'message' in raw
      ? String((raw as { message: unknown }).message)
      : '';
  for (const [needle, friendly] of SERVER_MESSAGES) {
    if (message.includes(needle)) return friendly;
  }
  if (/fetch|network|Failed to fetch/i.test(message)) {
    return 'Could not reach the server. Check your connection and try again.';
  }
  if (message.includes('Could not find the function')) {
    return 'The server is out of date. Run the latest supabase/schema.sql.';
  }
  return message || 'Something went wrong. Please try again.';
}

async function callRpc<T>(fn: string, args?: Record<string, unknown>): Promise<ApiResult<T>> {
  try {
    const { data, error } = await supabase.rpc(fn, args);
    if (error) return { ok: false, error: friendlyError(error) };
    return { ok: true, data: data as T };
  } catch (err) {
    return { ok: false, error: friendlyError(err) };
  }
}

// --- Account rows ----------------------------------------------------------------

async function ensureUserRows(): Promise<void> {
  await callRpc<null>('ensure_user_rows');
}

function fallbackProfile(user: User): UserProfile {
  const meta = user.user_metadata || {};
  const name =
    (typeof meta.full_name === 'string' && meta.full_name.trim()) ||
    (typeof meta.name === 'string' && meta.name.trim()) ||
    (user.email ? user.email.split('@')[0] : 'Angler');
  const avatar =
    (typeof meta.avatar_url === 'string' && meta.avatar_url.trim()) ||
    (typeof meta.picture === 'string' && meta.picture.trim()) ||
    null;
  return {
    id: user.id,
    display_name: name,
    avatar_url: avatar,
    total_focus_minutes: 0,
    total_sessions_completed: 0,
    created_at: new Date().toISOString(),
  };
}

export async function fetchOrCreateProfile(user: User): Promise<UserProfile> {
  const select = () =>
    supabase.from('profiles').select('*').eq('id', user.id).maybeSingle();

  let { data } = await select();
  if (!data) {
    await ensureUserRows();
    ({ data } = await select());
  }
  return (data as UserProfile | null) ?? fallbackProfile(user);
}

export interface LoadedGameSave {
  state: GameState;
  activeFocus: ServerActiveFocus | null;
}

export async function fetchOrCreateGameSave(userId: string): Promise<LoadedGameSave> {
  const select = () =>
    supabase
      .from('game_saves')
      .select(
        'user_id, gold, last_collected_at, tank_capacity, incubator, owned_fish, fishdex, active_focus, updated_at'
      )
      .eq('user_id', userId)
      .maybeSingle();

  let { data } = await select();
  if (!data) {
    await ensureUserRows();
    ({ data } = await select());
  }
  if (!data) {
    return { state: createStarterGameState(), activeFocus: null };
  }
  const row = data as GameSaveRow;
  return {
    state: rowToGameState(row),
    activeFocus: parseServerActiveFocus(row.active_focus),
  };
}

// --- Music preferences (private user_settings table) ----------------------------

/**
 * Loads the user's music library. Returns `null` when the read FAILED (network, auth, 5xx),
 * which callers must not confuse with "no library yet" — treating a failed read as empty and
 * saving afterwards would wipe the user's cloud playlists.
 */
export async function fetchMusicPreferences(userId: string): Promise<MusicPreferences | null> {
  try {
    const { data, error } = await supabase
      .from('user_settings')
      .select('music_preferences')
      .eq('user_id', userId)
      .maybeSingle();
    if (error) {
      console.warn('[PomoPond] Failed to load music preferences:', error.message);
      return null;
    }
    return normalizeMusicPreferences(
      (data as { music_preferences?: unknown } | null)?.music_preferences
    );
  } catch (err) {
    console.warn('[PomoPond] Failed to load music preferences:', err);
    return null;
  }
}

export async function saveMusicPreferencesToCloud(
  userId: string,
  musicPreferences: MusicPreferences
): Promise<boolean> {
  try {
    const { error } = await supabase.from('user_settings').upsert(
      {
        user_id: userId,
        music_preferences: musicPreferences,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id' }
    );
    return !error;
  } catch {
    return false;
  }
}

// --- Server time -------------------------------------------------------------------

/**
 * Fetches PostgreSQL NOW() via RPC and returns (serverMs - localMs) offset
 * so the client's 8-hour offline gold bar stays synced with server time.
 */
export async function fetchServerTimeOffsetMs(): Promise<number> {
  try {
    const before = Date.now();
    const { data, error } = await supabase.rpc('get_server_time');
    const after = Date.now();
    if (error || typeof data !== 'string') return 0;
    const serverMs = Date.parse(data);
    if (!Number.isFinite(serverMs)) return 0;
    const midpoint = (before + after) / 2;
    return serverMs - midpoint;
  } catch {
    return 0;
  }
}

// --- Economy RPCs ----------------------------------------------------------------------

export interface CollectOfflineGoldResult {
  gold: number;
  earnedGold: number;
  lastCollectedAt: number;
}

interface CollectRow {
  gold: number | string;
  earned_gold: number | string;
  last_collected_at: string;
}

/** Banks idle gold; the hourly rate and 8-hour cap are computed on the server. */
export async function collectOfflineGoldRpc(): Promise<ApiResult<CollectOfflineGoldResult>> {
  const res = await callRpc<CollectRow[] | CollectRow>('collect_offline_gold');
  if (!res.ok) return res;
  const row = Array.isArray(res.data) ? res.data[0] : res.data;
  if (!row) return { ok: false, error: 'Unexpected server response.' };
  const gold = Number(row.gold);
  const earnedGold = Number(row.earned_gold);
  const lastCollectedAt = Date.parse(row.last_collected_at);
  if (!Number.isFinite(gold) || !Number.isFinite(lastCollectedAt)) {
    return { ok: false, error: 'Unexpected server response.' };
  }
  return {
    ok: true,
    data: {
      gold,
      earnedGold: Number.isFinite(earnedGold) ? earnedGold : 0,
      lastCollectedAt,
    },
  };
}

interface SaveEnvelope {
  save: GameSaveRow;
}

async function callSaveRpc<E extends SaveEnvelope>(
  fn: string,
  args?: Record<string, unknown>
): Promise<ApiResult<E & { state: GameState }>> {
  const res = await callRpc<E>(fn, args);
  if (!res.ok) return res;
  if (!res.data || !res.data.save) {
    return { ok: false, error: 'Unexpected server response.' };
  }
  return { ok: true, data: { ...res.data, state: rowToGameState(res.data.save) } };
}

export function buyEggRpc(tier: Rarity) {
  return callSaveRpc<SaveEnvelope>('buy_egg', { p_tier: tier });
}

export interface HatchEnvelope extends SaveEnvelope {
  fish: OwnedFish;
  is_new_discovery: boolean;
  placed_in_tank: boolean;
  is_shiny?: boolean;
}

/** Hatches the ready egg. The server rolls rarity, species (incl. conditional fish) and Shiny. */
export async function hatchEggRpc(context: ServerHatchContext) {
  const res = await callSaveRpc<HatchEnvelope>('hatch_egg', { p_context: context });
  if (!res.ok) return res;
  return { ...res, data: { ...res.data, fish: normalizeOwnedFish(res.data.fish) } };
}

export function toggleFishInTankRpc(fishId: string) {
  return callSaveRpc<SaveEnvelope>('toggle_fish_in_tank', { p_fish_id: fishId });
}

export function mergeFishRpc(speciesId: string, stars: 1 | 2) {
  return callSaveRpc<SaveEnvelope & { fish: OwnedFish }>('merge_fish', {
    p_species_id: speciesId,
    p_stars: stars,
  });
}

export function releaseFishRpc(fishId: string) {
  return callSaveRpc<SaveEnvelope & { refund: number }>('release_fish', { p_fish_id: fishId });
}

/** Shared Duo Timer session in a tank room (0.3.0-B). */
export interface DuoSessionRef {
  sessionId: string;
  roomHostId: string;
}

export async function startFocusSessionRpc(minutes: 15 | 25 | 50, duo?: DuoSessionRef) {
  // duo: registered as a Duo; resumed: this Duo session was already running (page reload)
  const res = await callRpc<{
    started_at: string;
    minutes: number;
    duo?: boolean;
    resumed?: boolean;
    auto_credited_previous?: boolean;
    save?: GameSaveRow | null;
  }>('start_focus_session', {
    p_minutes: minutes,
    ...(duo ? { p_duo: { sessionId: duo.sessionId, roomHostId: duo.roomHostId } } : {}),
  });
  if (!res.ok) return res;
  return {
    ok: true as const,
    data: {
      started_at: res.data.started_at,
      minutes: res.data.minutes,
      duo: res.data.duo,
      resumed: res.data.resumed,
      autoCreditedPrevious: res.data.auto_credited_previous === true,
      state: res.data.save ? rowToGameState(res.data.save) : undefined,
    },
  };
}

/**
 * Registers a Gaming Timer session (45 / 60 / 90 / 120 min). It takes the same server slot as
 * a focus session, so the two never run (or get rewarded) at the same time.
 */
export async function startGamingSessionRpc(minutes: GamingMinutes) {
  const res = await callRpc<{
    started_at: string;
    minutes: number;
    kind: 'gaming';
    auto_credited_previous?: boolean;
    save?: GameSaveRow | null;
  }>('start_gaming_session', { p_minutes: minutes });
  if (!res.ok) return res;
  return {
    ok: true as const,
    data: {
      started_at: res.data.started_at,
      minutes: res.data.minutes,
      kind: 'gaming' as const,
      autoCreditedPrevious: res.data.auto_credited_previous === true,
      state: res.data.save ? rowToGameState(res.data.save) : undefined,
    },
  };
}

export type FocusCompletionResult =
  | {
      ok: true;
      state: GameState;
      profile: UserProfile | null;
      creditedMinutes: number;
      goldBonus: number;
      eggReady: boolean;
      eggTier: Rarity | null;
      minutesRemaining: number | null;
      /** The session was a Duo Timer session verified with a friend */
      duoVerified: boolean;
      /** What the server credited: a focus or a gaming session */
      kind: 'focus' | 'gaming';
    }
  | { ok: false; reason: 'no_active_session' | 'too_early' | 'error'; retryAfterSeconds?: number; error?: string };

interface CompleteFocusResponse {
  ok: boolean;
  reason?: 'no_active_session' | 'too_early';
  retry_after_seconds?: number;
  save?: GameSaveRow;
  profile?: UserProfile;
  credited_minutes?: number;
  gold_bonus?: number | string;
  egg_ready?: boolean;
  egg_tier?: Rarity | null;
  minutes_remaining?: number | null;
  duo_verified?: boolean;
  kind?: 'focus' | 'gaming';
}

export async function completeFocusSessionRpc(): Promise<FocusCompletionResult> {
  const res = await callRpc<CompleteFocusResponse>('complete_focus_session');
  if (!res.ok) return { ok: false, reason: 'error', error: res.error };
  const d = res.data;
  if (!d || !d.ok || !d.save) {
    return {
      ok: false,
      reason: d?.reason ?? 'error',
      retryAfterSeconds: d?.retry_after_seconds,
    };
  }
  return {
    ok: true,
    state: rowToGameState(d.save),
    profile: d.profile ?? null,
    creditedMinutes: Number(d.credited_minutes ?? 0),
    goldBonus: Number(d.gold_bonus ?? 0),
    eggReady: Boolean(d.egg_ready),
    eggTier: d.egg_tier ?? null,
    minutesRemaining: typeof d.minutes_remaining === 'number' ? d.minutes_remaining : null,
    duoVerified: d.duo_verified === true,
    kind: d.kind === 'gaming' ? 'gaming' : 'focus',
  };
}

// --- Social tank rooms (0.3.0-B) ---------------------------------------------------------

/**
 * Tells the server who shares a live tank room (used by the friend hatch conditions).
 * Failures are ignored: the room keeps working, only the friend conditions wait for the
 * next heartbeat.
 */
export async function roomHeartbeatRpc(
  roomHostId: string,
  musicStatus: 'none' | 'host_sync' | 'own_music'
): Promise<boolean> {
  const res = await callRpc<unknown>('room_heartbeat', {
    p_room_host: roomHostId,
    p_music_status: musicStatus,
  });
  return res.ok;
}

export async function roomLeaveRpc(): Promise<void> {
  await callRpc<null>('room_leave');
}

export interface FriendTank {
  fishInTank: OwnedFish[];
  tankCapacity: number;
  updatedAt: number;
}

/**
 * Reads an accepted friend's tank. Row Level Security only returns the save for accepted
 * friends; anyone else gets "not found".
 */
export async function fetchFriendTank(friendId: string): Promise<ApiResult<FriendTank>> {
  try {
    const { data, error } = await supabase
      .from('game_saves')
      .select('owned_fish, tank_capacity, updated_at')
      .eq('user_id', friendId)
      .maybeSingle();
    if (error) return { ok: false, error: friendlyError(error) };
    if (!data) {
      return { ok: false, error: "This tank isn't visible. You can only visit accepted friends." };
    }
    const row = data as { owned_fish: unknown; tank_capacity: unknown; updated_at?: string };
    const owned = Array.isArray(row.owned_fish) ? (row.owned_fish as OwnedFish[]) : [];
    return {
      ok: true,
      data: {
        fishInTank: owned
          .filter((f) => f && typeof f === 'object' && typeof f.speciesId === 'string')
          .map(normalizeOwnedFish)
          .filter((f) => f.inTank),
        tankCapacity:
          typeof row.tank_capacity === 'number' && row.tank_capacity > 0 ? row.tank_capacity : 10,
        updatedAt: row.updated_at ? Date.parse(row.updated_at) || 0 : 0,
      },
    };
  } catch (err) {
    return { ok: false, error: friendlyError(err) };
  }
}
