import { User } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import {
  GameState,
  IncubatorState,
  MusicPreferences,
  OwnedFish,
  SavedYouTubePlaylist,
  UserProfile,
} from '../types';
import { createStarterGameState, normalizeFishdex } from './storage';

interface GameSaveRow {
  user_id: string;
  gold: number | string;
  last_collected_at: string;
  tank_capacity: number;
  incubator: IncubatorState | null;
  owned_fish: OwnedFish[];
  fishdex: Record<string, { discovered?: boolean; maxStars?: number; totalHatched?: number }>;
  updated_at: string;
}

function rowToGameState(row: GameSaveRow): GameState {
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

/**
 * Checks if a cloud game_saves state is still at the untouched fresh starter state
 * (100 Gold, empty incubator, and only the single starter 1-Star Guppy).
 */
export function isFreshStarterCloudSave(state: GameState): boolean {
  if (state.incubator !== null) return false;
  if (state.gold > 110) return false;
  if (state.ownedFish.length > 1) return false;
  if (state.ownedFish.length === 1) {
    const only = state.ownedFish[0];
    if (only.id !== 'starter-guppy' || only.speciesId !== 'guppy' || only.stars !== 1) {
      return false;
    }
  }
  const discoveredIds = Object.entries(state.fishdex)
    .filter(([, entry]) => entry.discovered)
    .map(([id]) => id);
  if (discoveredIds.length > 1) return false;
  if (discoveredIds.length === 1 && discoveredIds[0] !== 'guppy') return false;
  return true;
}

export async function fetchOrCreateProfile(user: User): Promise<UserProfile> {
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .maybeSingle();

  if (data && !error) {
    return data as UserProfile;
  }

  const meta = user.user_metadata || {};
  const fallbackName =
    (typeof meta.full_name === 'string' && meta.full_name.trim()) ||
    (typeof meta.name === 'string' && meta.name.trim()) ||
    (user.email ? user.email.split('@')[0] : 'Angler');
  const fallbackAvatar =
    (typeof meta.avatar_url === 'string' && meta.avatar_url.trim()) ||
    (typeof meta.picture === 'string' && meta.picture.trim()) ||
    null;

  const { data: inserted, error: insertError } = await supabase
    .from('profiles')
    .upsert(
      {
        id: user.id,
        display_name: fallbackName,
        avatar_url: fallbackAvatar,
      },
      { onConflict: 'id' }
    )
    .select('*')
    .single();

  if (insertError || !inserted) {
    return {
      id: user.id,
      display_name: fallbackName,
      avatar_url: fallbackAvatar,
      total_focus_minutes: 0,
      total_sessions_completed: 0,
      created_at: new Date().toISOString(),
    };
  }

  return inserted as UserProfile;
}

export async function fetchOrCreateGameSave(userId: string): Promise<GameState> {
  const { data, error } = await supabase
    .from('game_saves')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle();

  if (data && !error) {
    return rowToGameState(data as GameSaveRow);
  }

  const starter = createStarterGameState();
  const { data: inserted, error: insertError } = await supabase
    .from('game_saves')
    .upsert(
      {
        user_id: userId,
        gold: starter.gold,
        last_collected_at: new Date(starter.lastCollectedAt).toISOString(),
        tank_capacity: starter.tankCapacity,
        incubator: starter.incubator,
        owned_fish: starter.ownedFish,
        fishdex: starter.fishdex,
      },
      { onConflict: 'user_id' }
    )
    .select('*')
    .single();

  if (insertError || !inserted) {
    return starter;
  }
  return rowToGameState(inserted as GameSaveRow);
}

export async function saveGameStateToCloud(
  userId: string,
  state: GameState
): Promise<boolean> {
  const { error } = await supabase.from('game_saves').upsert(
    {
      user_id: userId,
      gold: state.gold,
      last_collected_at: new Date(state.lastCollectedAt).toISOString(),
      tank_capacity: state.tankCapacity,
      incubator: state.incubator,
      owned_fish: state.ownedFish,
      fishdex: state.fishdex,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'user_id' }
  );
  return !error;
}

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

export interface CollectOfflineGoldResult {
  gold: number;
  earnedGold: number;
  lastCollectedAt: number;
}

/**
 * Calls server-side PostgreSQL RPC `collect_offline_gold(hourly_rate)` so elapsed time
 * and the strict 8-hour cap (28,800s) are calculated with PostgreSQL NOW().
 */
export async function collectOfflineGoldRpc(
  hourlyRate: number
): Promise<CollectOfflineGoldResult | null> {
  const { data, error } = await supabase.rpc('collect_offline_gold', {
    hourly_rate: hourlyRate,
  });

  if (error || !data) return null;

  const row = Array.isArray(data) ? data[0] : data;
  if (!row) return null;

  const gold = typeof row.gold === 'string' ? parseFloat(row.gold) : Number(row.gold);
  const earnedGold =
    typeof row.earned_gold === 'string'
      ? parseFloat(row.earned_gold)
      : Number(row.earned_gold);
  const lastCollectedAt = Date.parse(row.last_collected_at);

  if (!Number.isFinite(gold) || !Number.isFinite(lastCollectedAt)) {
    return null;
  }

  return {
    gold,
    earnedGold: Number.isFinite(earnedGold) ? earnedGold : 0,
    lastCollectedAt,
  };
}

export const DEFAULT_MUSIC_PREFERENCES: MusicPreferences = {
  preferredProvider: 'default',
  masterVolume: 45,
  fadeDurationMs: 1500,
  smoothFadeEnabled: true,
  savedYoutubePlaylists: [],
};

export function normalizeMusicPreferences(
  raw: Partial<MusicPreferences> | null | undefined
): MusicPreferences {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_MUSIC_PREFERENCES };
  const preferredProvider =
    raw.preferredProvider === 'youtube' ? 'youtube' : 'default';
  const masterVolume =
    typeof raw.masterVolume === 'number' && Number.isFinite(raw.masterVolume)
      ? Math.max(0, Math.min(100, Math.round(raw.masterVolume)))
      : DEFAULT_MUSIC_PREFERENCES.masterVolume;
  const fadeDurationMs =
    typeof raw.fadeDurationMs === 'number' && Number.isFinite(raw.fadeDurationMs)
      ? Math.max(500, Math.min(5000, Math.round(raw.fadeDurationMs)))
      : DEFAULT_MUSIC_PREFERENCES.fadeDurationMs;
  const smoothFadeEnabled = raw.smoothFadeEnabled !== false;
  const savedYoutubePlaylists: SavedYouTubePlaylist[] = Array.isArray(
    raw.savedYoutubePlaylists
  )
    ? raw.savedYoutubePlaylists.filter(
        (item): item is SavedYouTubePlaylist =>
          Boolean(item && typeof item.id === 'string' && typeof item.url === 'string')
      )
    : [];

  return {
    preferredProvider,
    masterVolume,
    fadeDurationMs,
    smoothFadeEnabled,
    savedYoutubePlaylists,
  };
}

export async function saveMusicPreferencesToCloud(
  userId: string,
  musicPreferences: MusicPreferences
): Promise<boolean> {
  const { error } = await supabase
    .from('profiles')
    .update({ music_preferences: musicPreferences })
    .eq('id', userId);
  return !error;
}

/**
 * Atomically increments profiles.total_focus_minutes & total_sessions_completed in Supabase.
 */
export async function recordFocusCompletionRpc(
  userId: string,
  sessionMinutes: number
): Promise<UserProfile | null> {
  const { data, error } = await supabase.rpc('record_focus_completion', {
    session_minutes: sessionMinutes,
  });

  if (!error && data) {
    return data as UserProfile;
  }

  // Fallback direct update if RPC isn't present yet
  const { data: current } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', userId)
    .maybeSingle();

  if (!current) return null;
  const profile = current as UserProfile;
  const { data: updated } = await supabase
    .from('profiles')
    .update({
      total_focus_minutes: profile.total_focus_minutes + sessionMinutes,
      total_sessions_completed: profile.total_sessions_completed + 1,
    })
    .eq('id', userId)
    .select('*')
    .single();

  return (updated as UserProfile) ?? null;
}
