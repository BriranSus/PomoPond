import { isValidVideoId, youTubeThumbnail } from './musicPreferences';

/**
 * YouTube Data API v3 client (search + playlist import), built to be quota-safe:
 * - Only called on explicit user action (Enter / Search button), never per keystroke.
 * - Results are cached for the session (memory + sessionStorage).
 * - After a quotaExceeded response, further calls are paused for the session window
 *   so we don't burn requests that are guaranteed to fail.
 */

export interface YouTubeVideoResult {
  videoId: string;
  title: string;
  channel: string;
  thumbnail: string;
}

export type YouTubeApiErrorCode =
  | 'missing_key'
  | 'quota'
  | 'invalid_key'
  | 'forbidden'
  | 'not_found'
  | 'network'
  | 'bad_request'
  | 'unknown';

export class YouTubeApiError extends Error {
  constructor(
    public readonly code: YouTubeApiErrorCode,
    message: string
  ) {
    super(message);
    this.name = 'YouTubeApiError';
  }
}

const API_BASE = 'https://www.googleapis.com/youtube/v3';
const SEARCH_MAX_RESULTS = 8;
const CACHE_LIMIT = 40;
const CACHE_STORAGE_KEY = 'pomopond_yt_search_cache_v1';
const QUOTA_BLOCK_KEY = 'pomopond_yt_quota_block_until_v1';
const QUOTA_BLOCK_MS = 60 * 60 * 1000; // re-try at most once an hour after quota errors
export const MAX_PLAYLIST_IMPORT = 200;

const FRIENDLY: Record<YouTubeApiErrorCode, string> = {
  missing_key:
    'YouTube search is not set up on this site (missing VITE_YOUTUBE_API_KEY). You can still paste a YouTube link.',
  quota:
    "YouTube search has reached today's quota. Paste a YouTube link instead, or try again later.",
  invalid_key:
    'The YouTube API key is invalid. Paste a YouTube link instead.',
  forbidden:
    'YouTube search is unavailable for this site right now. Paste a YouTube link instead.',
  not_found: 'That YouTube playlist was not found or is private.',
  network: 'Could not reach YouTube. Check your connection and try again.',
  bad_request: 'YouTube could not process that request.',
  unknown: 'YouTube search failed. Please try again.',
};

export function youTubeErrorMessage(code: YouTubeApiErrorCode): string {
  return FRIENDLY[code];
}

export function friendlyYouTubeError(err: unknown): string {
  if (err instanceof YouTubeApiError) return err.message || FRIENDLY[err.code];
  return FRIENDLY.unknown;
}

function getApiKey(): string | null {
  const raw = (import.meta.env.VITE_YOUTUBE_API_KEY as string | undefined)?.trim();
  if (!raw || raw.includes('your-youtube-api-key')) return null;
  return raw;
}

export function isYouTubeSearchConfigured(): boolean {
  return getApiKey() !== null;
}

// --- quota circuit breaker ---------------------------------------------------

function readQuotaBlockUntil(): number {
  try {
    const raw = sessionStorage.getItem(QUOTA_BLOCK_KEY);
    const n = raw ? Number(raw) : 0;
    return Number.isFinite(n) ? n : 0;
  } catch {
    return 0;
  }
}

function setQuotaBlocked(): void {
  try {
    sessionStorage.setItem(QUOTA_BLOCK_KEY, String(Date.now() + QUOTA_BLOCK_MS));
  } catch {
    // ignore storage errors
  }
}

export function isQuotaBlocked(): boolean {
  return readQuotaBlockUntil() > Date.now();
}

// --- session cache -------------------------------------------------------------

const memoryCache = new Map<string, YouTubeVideoResult[]>();
let cacheHydrated = false;

function hydrateCache(): void {
  if (cacheHydrated) return;
  cacheHydrated = true;
  try {
    const raw = sessionStorage.getItem(CACHE_STORAGE_KEY);
    if (!raw) return;
    const entries = JSON.parse(raw) as Array<[string, YouTubeVideoResult[]]>;
    if (!Array.isArray(entries)) return;
    for (const [key, results] of entries) {
      if (typeof key === 'string' && Array.isArray(results)) {
        memoryCache.set(key, results.filter((r) => isValidVideoId(r?.videoId)));
      }
    }
  } catch {
    // corrupted cache: start fresh
  }
}

function persistCache(): void {
  try {
    sessionStorage.setItem(CACHE_STORAGE_KEY, JSON.stringify([...memoryCache.entries()]));
  } catch {
    // storage full / unavailable: memory cache still works
  }
}

function cacheGet(key: string): YouTubeVideoResult[] | undefined {
  hydrateCache();
  const hit = memoryCache.get(key);
  if (hit) {
    // refresh LRU position
    memoryCache.delete(key);
    memoryCache.set(key, hit);
  }
  return hit;
}

function cacheSet(key: string, value: YouTubeVideoResult[]): void {
  hydrateCache();
  memoryCache.delete(key);
  memoryCache.set(key, value);
  while (memoryCache.size > CACHE_LIMIT) {
    const oldest = memoryCache.keys().next().value;
    if (oldest === undefined) break;
    memoryCache.delete(oldest);
  }
  persistCache();
}

export function normalizeQuery(query: string): string {
  return query.trim().replace(/\s+/g, ' ').toLowerCase();
}

// --- HTTP helpers --------------------------------------------------------------

/** The API returns HTML-escaped titles (e.g. &#39;). React escapes again on render. */
export function decodeHtmlEntities(text: string): string {
  if (!text.includes('&')) return text;
  if (typeof DOMParser !== 'undefined') {
    const doc = new DOMParser().parseFromString(`<!doctype html><body>${text}`, 'text/html');
    return doc.body.textContent ?? text;
  }
  return text
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

interface ApiErrorBody {
  error?: { code?: number; message?: string; errors?: Array<{ reason?: string }> };
}

export function classifyApiError(status: number, body: ApiErrorBody | null): YouTubeApiErrorCode {
  const reasons = (body?.error?.errors ?? []).map((e) => e.reason ?? '');
  if (reasons.some((r) => r === 'quotaExceeded' || r === 'dailyLimitExceeded')) {
    return 'quota';
  }
  if (reasons.some((r) => r === 'keyInvalid' || r === 'keyExpired')) return 'invalid_key';
  if (status === 404 || reasons.includes('playlistNotFound')) return 'not_found';
  if (status === 403) return 'forbidden';
  if (status === 400) {
    // Google reports a bad key as 400 "API key not valid"
    if ((body?.error?.message ?? '').toLowerCase().includes('api key')) return 'invalid_key';
    return 'bad_request';
  }
  return 'unknown';
}

async function apiGet<T>(path: string, params: Record<string, string>, signal?: AbortSignal): Promise<T> {
  const key = getApiKey();
  if (!key) throw new YouTubeApiError('missing_key', FRIENDLY.missing_key);
  if (isQuotaBlocked()) throw new YouTubeApiError('quota', FRIENDLY.quota);

  const url = new URL(`${API_BASE}/${path}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  url.searchParams.set('key', key);

  let res: Response;
  try {
    res = await fetch(url.toString(), { signal });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
    throw new YouTubeApiError('network', FRIENDLY.network);
  }

  if (!res.ok) {
    let body: ApiErrorBody | null = null;
    try {
      body = (await res.json()) as ApiErrorBody;
    } catch {
      body = null;
    }
    const code = classifyApiError(res.status, body);
    if (code === 'quota') setQuotaBlocked();
    throw new YouTubeApiError(code, FRIENDLY[code]);
  }

  try {
    return (await res.json()) as T;
  } catch {
    throw new YouTubeApiError('unknown', FRIENDLY.unknown);
  }
}

interface SearchResponse {
  items?: Array<{
    id?: { videoId?: string };
    snippet?: { title?: string; channelTitle?: string };
  }>;
}

export async function searchYouTubeVideos(
  query: string,
  signal?: AbortSignal
): Promise<YouTubeVideoResult[]> {
  const normalized = normalizeQuery(query);
  if (!normalized) return [];
  const cached = cacheGet(normalized);
  if (cached) return cached;

  const data = await apiGet<SearchResponse>(
    'search',
    {
      part: 'snippet',
      type: 'video',
      videoEmbeddable: 'true',
      maxResults: String(SEARCH_MAX_RESULTS),
      q: query.trim().slice(0, 200),
    },
    signal
  );

  const results: YouTubeVideoResult[] = [];
  for (const item of data.items ?? []) {
    const videoId = item.id?.videoId;
    if (!isValidVideoId(videoId)) continue;
    results.push({
      videoId,
      title: decodeHtmlEntities(item.snippet?.title ?? 'YouTube video'),
      channel: decodeHtmlEntities(item.snippet?.channelTitle ?? ''),
      thumbnail: youTubeThumbnail(videoId),
    });
  }
  cacheSet(normalized, results);
  return results;
}

interface PlaylistItemsResponse {
  nextPageToken?: string;
  items?: Array<{
    snippet?: {
      title?: string;
      videoOwnerChannelTitle?: string;
      resourceId?: { videoId?: string };
    };
  }>;
}

/** Imports up to MAX_PLAYLIST_IMPORT videos from a native YouTube playlist (1 quota unit per 50). */
export async function fetchYouTubePlaylistItems(
  listId: string,
  signal?: AbortSignal
): Promise<YouTubeVideoResult[]> {
  const results: YouTubeVideoResult[] = [];
  let pageToken: string | undefined;
  do {
    const params: Record<string, string> = {
      part: 'snippet',
      maxResults: '50',
      playlistId: listId,
    };
    if (pageToken) params.pageToken = pageToken;
    const data = await apiGet<PlaylistItemsResponse>('playlistItems', params, signal);
    for (const item of data.items ?? []) {
      const videoId = item.snippet?.resourceId?.videoId;
      const title = item.snippet?.title ?? '';
      // Deleted / private entries come back with these placeholder titles
      if (!isValidVideoId(videoId) || title === 'Deleted video' || title === 'Private video') continue;
      results.push({
        videoId,
        title: decodeHtmlEntities(title || 'YouTube video'),
        channel: decodeHtmlEntities(item.snippet?.videoOwnerChannelTitle ?? ''),
        thumbnail: youTubeThumbnail(videoId),
      });
      if (results.length >= MAX_PLAYLIST_IMPORT) return results;
    }
    pageToken = data.nextPageToken;
  } while (pageToken);
  return results;
}

interface VideosResponse {
  items?: Array<{ snippet?: { title?: string; channelTitle?: string } }>;
}

/**
 * Looks up a single video's title/channel for links pasted into a playlist.
 * Tries the free, key-less oEmbed endpoint first, then the Data API (1 unit) if configured.
 * Never throws: falls back to a placeholder title (the real one is learned on playback).
 */
export async function fetchVideoMeta(videoId: string): Promise<YouTubeVideoResult> {
  const fallback: YouTubeVideoResult = {
    videoId,
    title: 'YouTube video',
    channel: '',
    thumbnail: youTubeThumbnail(videoId),
  };
  if (!isValidVideoId(videoId)) return fallback;

  try {
    const target = encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`);
    const res = await fetch(`https://www.youtube.com/oembed?format=json&url=${target}`);
    if (res.ok) {
      const data = (await res.json()) as { title?: string; author_name?: string };
      if (data.title) {
        return { ...fallback, title: data.title, channel: data.author_name ?? '' };
      }
    }
  } catch {
    // CORS / network: try the Data API next
  }

  if (isYouTubeSearchConfigured() && !isQuotaBlocked()) {
    try {
      const data = await apiGet<VideosResponse>('videos', { part: 'snippet', id: videoId });
      const snippet = data.items?.[0]?.snippet;
      if (snippet?.title) {
        return {
          ...fallback,
          title: decodeHtmlEntities(snippet.title),
          channel: decodeHtmlEntities(snippet.channelTitle ?? ''),
        };
      }
    } catch {
      // keep placeholder
    }
  }
  return fallback;
}
