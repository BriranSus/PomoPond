import { User } from '@supabase/supabase-js';
import { normalizeMusicPreferences } from '../audio/musicPreferences';
import { supabase } from '../lib/supabase';
import {
  GameState,
  IncubatorState,
  MusicPreferences,
  OwnedFish,
  Rarity,
  UserProfile,
} from '../types';
import { createStarterGameState, normalizeFishdex } from './storage';

/**
 * Supabase data layer.
 *
 * Game saves are server-authoritative (v1.2.1): the client can read its save but every
 * mutation goes through a PostgreSQL RPC defined in supabase/schema.sql, which validates
 * the action and returns the updated save row.
 */

interface GameSaveRow {
  user_id: string;
  gold: number | string;
  last_collected_at: string;
  tank_capacity: number;
  incubator: IncubatorState | null;
  owned_fish: OwnedFish[];
  fishdex: Record<string, { discovered?: boolean; maxStars?: number; totalHatched?: number }>;
  updated_at?: string;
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
    incubator: row.incubator ?? null,
    ownedFish: Array.isArray(row.owned_fish) ? row.owned_fish : [],
    fishdex: normalizeFishdex(
      row.fishdex as Record<string, { discovered?: boolean; maxStars?: 1 | 2 | 3; totalHatched?: number }>,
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

export async function fetchOrCreateGameSave(userId: string): Promise<GameState> {
  const select = () =>
    supabase.from('game_saves').select('*').eq('user_id', userId).maybeSingle();

  let { data } = await select();
  if (!data) {
    await ensureUserRows();
    ({ data } = await select());
  }
  return data ? rowToGameState(data as GameSaveRow) : createStarterGameState();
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
}

export function hatchEggRpc() {
  return callSaveRpc<HatchEnvelope>('hatch_egg');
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

export function startFocusSessionRpc(minutes: 15 | 25 | 50) {
  return callRpc<{ started_at: string; minutes: number }>('start_focus_session', {
    p_minutes: minutes,
  });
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
  };
}
