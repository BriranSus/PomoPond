import {
  CustomPlaylist,
  LoopMode,
  LOOP_MODES,
  MusicPreferences,
  PlaylistTrack,
  SavedYouTubePlaylist,
} from '../types';

export const MAX_PLAYLISTS = 50;
export const MAX_TRACKS_PER_PLAYLIST = 300;
export const MAX_PLAYLIST_NAME_LENGTH = 40;
export const MAX_TRACK_TITLE_LENGTH = 200;

const VIDEO_ID_RE = /^[a-zA-Z0-9_-]{11}$/;

export const DEFAULT_MUSIC_PREFERENCES: MusicPreferences = {
  preferredProvider: 'default',
  masterVolume: 45,
  fadeDurationMs: 1500,
  smoothFadeEnabled: true,
  loopMode: 'playlist',
  isShuffled: false,
  savedYoutubePlaylists: [],
  customPlaylists: [],
};

export function isValidVideoId(value: unknown): value is string {
  return typeof value === 'string' && VIDEO_ID_RE.test(value);
}

/** Thumbnails are always derived from the video id so stored data can't point <img> anywhere else. */
export function youTubeThumbnail(videoId: string): string {
  return `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`;
}

function cleanString(value: unknown, maxLength: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, maxLength) : undefined;
}

function normalizeTrack(raw: unknown): PlaylistTrack | null {
  if (!raw || typeof raw !== 'object') return null;
  const t = raw as Partial<PlaylistTrack>;
  if (!isValidVideoId(t.videoId)) return null;
  const id = cleanString(t.id, 80);
  if (!id) return null;
  return {
    id,
    videoId: t.videoId,
    title: cleanString(t.title, MAX_TRACK_TITLE_LENGTH) ?? 'YouTube video',
    channel: cleanString(t.channel, 120),
    thumbnail: youTubeThumbnail(t.videoId),
  };
}

function normalizePlaylist(raw: unknown): CustomPlaylist | null {
  if (!raw || typeof raw !== 'object') return null;
  const p = raw as Partial<CustomPlaylist>;
  const id = cleanString(p.id, 80);
  if (!id) return null;
  const seenTrackIds = new Set<string>();
  const tracks: PlaylistTrack[] = [];
  for (const rawTrack of Array.isArray(p.tracks) ? p.tracks : []) {
    const track = normalizeTrack(rawTrack);
    if (!track || seenTrackIds.has(track.id)) continue;
    seenTrackIds.add(track.id);
    tracks.push(track);
    if (tracks.length >= MAX_TRACKS_PER_PLAYLIST) break;
  }
  return {
    id,
    name: cleanString(p.name, MAX_PLAYLIST_NAME_LENGTH) ?? 'Untitled playlist',
    tracks,
    createdAt:
      typeof p.createdAt === 'number' && Number.isFinite(p.createdAt)
        ? p.createdAt
        : 0,
  };
}

function normalizeSavedLink(raw: unknown): SavedYouTubePlaylist | null {
  if (!raw || typeof raw !== 'object') return null;
  const l = raw as Partial<SavedYouTubePlaylist>;
  const id = cleanString(l.id, 80);
  const url = cleanString(l.url, 500);
  if (!id || !url) return null;
  return {
    id,
    name: cleanString(l.name, MAX_PLAYLIST_NAME_LENGTH) ?? 'Saved link',
    url,
    listId: cleanString(l.listId, 128),
    videoId: isValidVideoId(l.videoId) ? l.videoId : undefined,
  };
}

/** Accepts anything read from storage and returns a fully valid MusicPreferences object. */
export function normalizeMusicPreferences(raw: unknown): MusicPreferences {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_MUSIC_PREFERENCES };
  }
  const r = raw as Partial<MusicPreferences>;

  const preferredProvider = r.preferredProvider === 'youtube' ? 'youtube' : 'default';
  const masterVolume =
    typeof r.masterVolume === 'number' && Number.isFinite(r.masterVolume)
      ? Math.max(0, Math.min(100, Math.round(r.masterVolume)))
      : DEFAULT_MUSIC_PREFERENCES.masterVolume;
  const fadeDurationMs =
    typeof r.fadeDurationMs === 'number' && Number.isFinite(r.fadeDurationMs)
      ? Math.max(500, Math.min(5000, Math.round(r.fadeDurationMs)))
      : DEFAULT_MUSIC_PREFERENCES.fadeDurationMs;
  const loopMode: LoopMode = LOOP_MODES.includes(r.loopMode as LoopMode)
    ? (r.loopMode as LoopMode)
    : DEFAULT_MUSIC_PREFERENCES.loopMode;

  const seenPlaylistIds = new Set<string>();
  const customPlaylists: CustomPlaylist[] = [];
  for (const rawPlaylist of Array.isArray(r.customPlaylists) ? r.customPlaylists : []) {
    const playlist = normalizePlaylist(rawPlaylist);
    if (!playlist || seenPlaylistIds.has(playlist.id)) continue;
    seenPlaylistIds.add(playlist.id);
    customPlaylists.push(playlist);
    if (customPlaylists.length >= MAX_PLAYLISTS) break;
  }

  const savedYoutubePlaylists = (Array.isArray(r.savedYoutubePlaylists) ? r.savedYoutubePlaylists : [])
    .map(normalizeSavedLink)
    .filter((l): l is SavedYouTubePlaylist => l !== null)
    .slice(0, MAX_PLAYLISTS);

  return {
    preferredProvider,
    masterVolume,
    fadeDurationMs,
    smoothFadeEnabled: r.smoothFadeEnabled !== false,
    loopMode,
    isShuffled: r.isShuffled === true,
    savedYoutubePlaylists,
    customPlaylists,
  };
}
