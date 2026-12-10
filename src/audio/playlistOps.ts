import { CustomPlaylist, PlaylistTrack } from '../types';
import {
  isValidVideoId,
  MAX_PLAYLIST_NAME_LENGTH,
  MAX_PLAYLISTS,
  MAX_TRACK_TITLE_LENGTH,
  MAX_TRACKS_PER_PLAYLIST,
  youTubeThumbnail,
} from './musicPreferences';

/** Pure, immutable operations on the custom playlist library. */

export type PlaylistOpResult =
  | { ok: true; playlists: CustomPlaylist[]; added?: number; skipped?: number }
  | { ok: false; error: string };

export interface NewTrackInput {
  videoId: string;
  title: string;
  channel?: string;
}

export function makeEntryId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function cleanName(name: string): string {
  return name.trim().replace(/\s+/g, ' ').slice(0, MAX_PLAYLIST_NAME_LENGTH);
}

export function createPlaylist(
  playlists: CustomPlaylist[],
  name: string,
  now = Date.now()
): PlaylistOpResult & { playlistId?: string } {
  const cleaned = cleanName(name);
  if (!cleaned) return { ok: false, error: 'Give your playlist a name.' };
  if (playlists.length >= MAX_PLAYLISTS) {
    return { ok: false, error: `You can keep up to ${MAX_PLAYLISTS} playlists.` };
  }
  const playlist: CustomPlaylist = {
    id: makeEntryId(),
    name: cleaned,
    tracks: [],
    createdAt: now,
  };
  return { ok: true, playlists: [...playlists, playlist], playlistId: playlist.id };
}

export function renamePlaylist(
  playlists: CustomPlaylist[],
  playlistId: string,
  name: string
): PlaylistOpResult {
  const cleaned = cleanName(name);
  if (!cleaned) return { ok: false, error: 'Playlist name cannot be empty.' };
  if (!playlists.some((p) => p.id === playlistId)) {
    return { ok: false, error: 'Playlist not found.' };
  }
  return {
    ok: true,
    playlists: playlists.map((p) => (p.id === playlistId ? { ...p, name: cleaned } : p)),
  };
}

export function deletePlaylist(
  playlists: CustomPlaylist[],
  playlistId: string
): PlaylistOpResult {
  if (!playlists.some((p) => p.id === playlistId)) {
    return { ok: false, error: 'Playlist not found.' };
  }
  return { ok: true, playlists: playlists.filter((p) => p.id !== playlistId) };
}

export function addTracks(
  playlists: CustomPlaylist[],
  playlistId: string,
  inputs: NewTrackInput[]
): PlaylistOpResult {
  const target = playlists.find((p) => p.id === playlistId);
  if (!target) return { ok: false, error: 'Playlist not found.' };

  const valid = inputs.filter((t) => isValidVideoId(t.videoId));
  if (valid.length === 0) return { ok: false, error: 'No valid YouTube videos to add.' };

  const room = MAX_TRACKS_PER_PLAYLIST - target.tracks.length;
  if (room <= 0) {
    return {
      ok: false,
      error: `"${target.name}" is full (${MAX_TRACKS_PER_PLAYLIST} tracks max).`,
    };
  }

  const accepted = valid.slice(0, room);
  const newTracks: PlaylistTrack[] = accepted.map((t) => ({
    id: makeEntryId(),
    videoId: t.videoId,
    title: t.title.trim().slice(0, MAX_TRACK_TITLE_LENGTH) || 'YouTube video',
    channel: t.channel?.trim().slice(0, 120) || undefined,
    thumbnail: youTubeThumbnail(t.videoId),
  }));

  return {
    ok: true,
    playlists: playlists.map((p) =>
      p.id === playlistId ? { ...p, tracks: [...p.tracks, ...newTracks] } : p
    ),
    added: newTracks.length,
    skipped: inputs.length - newTracks.length,
  };
}

export function removeTrack(
  playlists: CustomPlaylist[],
  playlistId: string,
  trackId: string
): PlaylistOpResult {
  const target = playlists.find((p) => p.id === playlistId);
  if (!target) return { ok: false, error: 'Playlist not found.' };
  if (!target.tracks.some((t) => t.id === trackId)) {
    return { ok: false, error: 'Track not found.' };
  }
  return {
    ok: true,
    playlists: playlists.map((p) =>
      p.id === playlistId ? { ...p, tracks: p.tracks.filter((t) => t.id !== trackId) } : p
    ),
  };
}

/** Moves a track by `delta` positions (-1 = up, +1 = down). Out-of-range moves are no-ops. */
export function moveTrack(
  playlists: CustomPlaylist[],
  playlistId: string,
  trackId: string,
  delta: number
): PlaylistOpResult {
  const target = playlists.find((p) => p.id === playlistId);
  if (!target) return { ok: false, error: 'Playlist not found.' };
  const from = target.tracks.findIndex((t) => t.id === trackId);
  if (from < 0) return { ok: false, error: 'Track not found.' };
  const to = Math.max(0, Math.min(target.tracks.length - 1, from + delta));
  if (to === from) return { ok: true, playlists };

  const tracks = [...target.tracks];
  const [moved] = tracks.splice(from, 1);
  tracks.splice(to, 0, moved);
  return {
    ok: true,
    playlists: playlists.map((p) => (p.id === playlistId ? { ...p, tracks } : p)),
  };
}

/** Converts a custom playlist into engine queue entries (entry id doubles as the queue key). */
export function playlistToQueue(playlist: CustomPlaylist): Array<{
  key: string;
  videoId: string;
  title: string;
  channel?: string;
  thumbnail?: string;
}> {
  return playlist.tracks.map((t) => ({
    key: t.id,
    videoId: t.videoId,
    title: t.title,
    channel: t.channel,
    thumbnail: t.thumbnail,
  }));
}
