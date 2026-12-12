import { isValidVideoId, youTubeThumbnail } from '../musicPreferences';
import { PlaybackQueue, QueueTrack } from '../playbackQueue';
import {
  AdvanceAction,
  AudioProviderAdapter,
  LoopMode,
  ParsedYouTubeSource,
  QueueInfo,
  TrackInfo,
  YouTubePreset,
} from '../types';
import { fetchYouTubePlaylistItems, isYouTubeSearchConfigured } from '../youtubeSearch';

export const CURATED_YOUTUBE_PRESETS: YouTubePreset[] = [
  {
    id: 'preset-lofi',
    name: 'Lo-Fi Study Beats',
    subtitle: '24/7 mellow beats for deep focus',
    url: 'https://www.youtube.com/watch?v=jfKfPfyJRdk',
    videoId: 'jfKfPfyJRdk',
  },
  {
    id: 'preset-underwater',
    name: 'Ocean & Underwater Ambient',
    subtitle: 'Soothing waves & calm aquatic atmosphere',
    url: 'https://www.youtube.com/watch?v=WHPEKLQID4U',
    videoId: 'WHPEKLQID4U',
  },
  {
    id: 'preset-piano',
    name: 'Soft Piano Focus',
    subtitle: 'Gentle acoustic piano for relaxed sessions',
    url: 'https://www.youtube.com/watch?v=M-igWTryeY8',
    videoId: 'M-igWTryeY8',
  },
];

/**
 * Parses YouTube & YouTube Music URLs:
 * - youtube.com/watch?v=... (with optional &list=...)
 * - music.youtube.com/watch?v=... (with optional &list=...)
 * - youtu.be/... (with optional ?list=...)
 * - youtube.com/playlist?list=...
 * - music.youtube.com/playlist?list=...
 * - youtube.com/live/... and youtube.com/shorts/...
 */
export function parseYouTubeUrl(rawUrl: string): ParsedYouTubeSource | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  let parsed: URL;
  try {
    parsed = new URL(
      trimmed.startsWith('http://') || trimmed.startsWith('https://')
        ? trimmed
        : `https://${trimmed}`
    );
  } catch {
    return null;
  }

  const host = parsed.hostname.replace(/^www\./, '').toLowerCase();
  const isYouTubeHost =
    host === 'youtube.com' ||
    host === 'm.youtube.com' ||
    host === 'music.youtube.com' ||
    host === 'youtu.be';

  if (!isYouTubeHost) return null;

  let videoId: string | undefined;
  let listId: string | undefined;

  const listParam = parsed.searchParams.get('list')?.trim();
  if (listParam && /^[a-zA-Z0-9_-]{8,128}$/.test(listParam)) {
    listId = listParam;
  }

  if (host === 'youtu.be') {
    const seg = parsed.pathname.split('/').filter(Boolean)[0];
    if (seg && /^[a-zA-Z0-9_-]{11}$/.test(seg)) {
      videoId = seg;
    }
  } else {
    const vParam = parsed.searchParams.get('v')?.trim();
    if (vParam && /^[a-zA-Z0-9_-]{11}$/.test(vParam)) {
      videoId = vParam;
    } else {
      const parts = parsed.pathname.split('/').filter(Boolean);
      if (
        (parts[0] === 'live' || parts[0] === 'shorts' || parts[0] === 'embed') &&
        parts[1] &&
        /^[a-zA-Z0-9_-]{11}$/.test(parts[1])
      ) {
        videoId = parts[1];
      }
    }
  }

  if (!videoId && !listId) return null;

  return {
    url: trimmed,
    videoId,
    listId,
  };
}

// Minimal YT IFrame API typings so we have zero external @types dependencies
interface YTPlayerInstance {
  playVideo(): void;
  pauseVideo(): void;
  stopVideo(): void;
  nextVideo(): void;
  previousVideo(): void;
  loadVideoById(videoId: string, startSeconds?: number): void;
  cueVideoById(videoId: string, startSeconds?: number): void;
  loadPlaylist(opts: {
    listType: 'playlist';
    list: string;
    index?: number;
  }): void;
  cuePlaylist(opts: {
    listType: 'playlist';
    list: string;
    index?: number;
  }): void;
  setVolume(vol: number): void;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  getVolume(): number;
  mute(): void;
  unMute(): void;
  getPlayerState(): number;
  getDuration(): number;
  getCurrentTime(): number;
  getPlaylist?(): string[] | null;
  getVideoData?(): { title?: string; video_id?: string; author?: string };
  getIframe?(): HTMLIFrameElement | null;
  destroy(): void;
}

interface YTGlobal {
  Player: new (
    element: HTMLElement | string,
    options: {
      width?: number | string;
      height?: number | string;
      videoId?: string;
      playerVars?: Record<string, string | number>;
      events?: {
        onReady?: (event: { target: YTPlayerInstance }) => void;
        onStateChange?: (event: { data: number; target: YTPlayerInstance }) => void;
        onError?: (event: { data: number }) => void;
      };
    }
  ) => YTPlayerInstance;
  PlayerState?: {
    UNSTARTED: number;
    ENDED: number;
    PLAYING: number;
    PAUSED: number;
    BUFFERING: number;
    CUED: number;
  };
}

declare global {
  interface Window {
    YT?: YTGlobal;
    onYouTubeIframeAPIReady?: () => void;
  }
}

const YT_API_SRC = 'https://www.youtube.com/iframe_api';
const YT_API_LOAD_TIMEOUT_MS = 12000;

let ytApiPromise: Promise<YTGlobal> | null = null;

/**
 * Loads the YouTube IFrame API. A failed or timed-out attempt is fully cleaned up
 * (stale <script> removed, cached promise cleared) so the next call retries from scratch.
 */
function loadYouTubeIframeApi(): Promise<YTGlobal> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Window unavailable'));
  }
  if (window.YT && window.YT.Player) {
    return Promise.resolve(window.YT);
  }
  if (ytApiPromise) return ytApiPromise;

  const attempt: Promise<YTGlobal> = new Promise<YTGlobal>((resolve, reject) => {
    let settled = false;
    let timer = 0;
    const prevCallback = window.onYouTubeIframeAPIReady;

    const finish = (err: Error | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      // Hand the global callback back so retries don't stack wrappers on top of each other
      if (window.onYouTubeIframeAPIReady === onReady) {
        window.onYouTubeIframeAPIReady = prevCallback;
      }
      if (err) {
        if (ytApiPromise === attempt) ytApiPromise = null;
        reject(err);
      } else {
        resolve(window.YT as YTGlobal);
      }
    };

    const onReady = () => {
      prevCallback?.();
      if (window.YT && window.YT.Player) finish(null);
      else finish(new Error('YouTube IFrame API failed to initialize.'));
    };
    window.onYouTubeIframeAPIReady = onReady;

    // Drop leftovers of an earlier failed attempt; a half-initialized YT global would
    // stop the fresh script from loading the player library again.
    document.querySelectorAll(`script[src="${YT_API_SRC}"]`).forEach((s) => s.remove());
    if (window.YT && !window.YT.Player) window.YT = undefined;

    const script = document.createElement('script');
    script.src = YT_API_SRC;
    script.async = true;
    script.onerror = () => {
      script.remove();
      finish(
        new Error(
          'Failed to load YouTube IFrame API. YouTube may be blocked by your network or an ad blocker.'
        )
      );
    };
    document.head.appendChild(script);

    timer = window.setTimeout(() => {
      finish(
        new Error(
          'Timed out loading YouTube IFrame API. Check your connection or ad blocker, then try again.'
        )
      );
    }, YT_API_LOAD_TIMEOUT_MS);
  });

  ytApiPromise = attempt;
  return attempt;
}

const PLAYLIST_RESOLVE_TIMEOUT_MS = 8000;
const RESTART_THRESHOLD_SEC = 3;

let adHocKeyCounter = 0;
function makeAdHocKey(videoId: string): string {
  adHocKeyCounter += 1;
  return `adhoc-${adHocKeyCounter}-${videoId}`;
}

/** Lets the engine cancel a slow load (e.g. the user pressed Pause while a playlist resolved). */
export type ShouldAbort = () => boolean;

/** Enough of a YouTube queue to put it back later (e.g. after listening along in a room). */
export interface YouTubeSessionSnapshot {
  tracks: QueueTrack[];
  index: number;
  sourceId: string | null;
  label: string;
  timeSec: number;
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

export class YouTubeProvider implements AudioProviderAdapter {
  public readonly id = 'youtube' as const;

  private containerEl: HTMLElement | null = null;
  private player: YTPlayerInstance | null = null;
  private initPromise: Promise<YTPlayerInstance> | null = null;
  /** Bumped whenever the player is released, so a stale onReady can't resurrect it. */
  private playerGeneration = 0;
  private lastResolvedListId: string | null = null;
  /** A loadVideoById was issued and no state event has arrived yet. */
  private loadPending = false;
  private volume = 45; // 0-100
  private playerState = -1;
  private fallbackTitle = 'YouTube / YT Music';
  private lastError: string | null = null;
  private loopMode: LoopMode = 'playlist';
  private consecutiveErrors = 0;
  private loadToken = 0;
  private readonly queue = new PlaybackQueue();
  private endedListeners = new Set<() => void>();
  private stateListeners = new Set<() => void>();

  /**
   * Registers the 200x200px container element where the compliant YT.Player embeds.
   */
  public attachContainer(el: HTMLElement | null): void {
    if (el === this.containerEl) return;
    this.containerEl = el;
    if (!el) {
      // The host element is being unmounted (e.g. sign-out): the iframe goes with it, so drop
      // the player and let the next play create a fresh one.
      this.releasePlayer();
      return;
    }
    // A player created before the visible host mounted lives in the off-screen fallback node:
    // recreate it inside the real container unless it is busy playing/buffering.
    const iframe = this.getPlayerIframe();
    if (
      iframe &&
      !el.contains(iframe) &&
      !this.loadPending &&
      this.playerState !== 1 &&
      this.playerState !== 3
    ) {
      this.releasePlayer();
    }
  }

  private getPlayerIframe(): HTMLIFrameElement | null {
    try {
      return this.player?.getIframe?.() ?? null;
    } catch {
      return null;
    }
  }

  /** Destroys the current YT.Player (listeners registered by the engine are kept). */
  private releasePlayer(): void {
    this.playerGeneration += 1;
    const player = this.player;
    this.player = null;
    this.initPromise = null;
    this.playerState = -1;
    this.lastResolvedListId = null;
    this.loadPending = false;
    if (player) {
      try {
        const iframe = player.getIframe?.();
        player.destroy();
        // Remove the off-screen fallback mount node, if that's where it lived
        const host = iframe?.parentElement;
        if (host && host.dataset.pomopondYtFallback === '1') host.remove();
      } catch {
        // Ignore
      }
    }
    this.emitState();
  }

  public getLastError(): string | null {
    return this.lastError;
  }

  private emitState(): void {
    for (const cb of this.stateListeners) cb();
  }

  private async ensurePlayer(): Promise<YTPlayerInstance> {
    if (this.player) {
      const iframe = this.getPlayerIframe();
      // The host element was removed from the DOM: this player can never play again.
      if (iframe && !iframe.isConnected) this.releasePlayer();
      else return this.player;
    }
    if (this.initPromise) return this.initPromise;

    const generation = this.playerGeneration;
    this.initPromise = (async () => {
      const YT = await loadYouTubeIframeApi();

      // Ensure a dedicated inner mount node inside the 200x200px container
      let mountNode: HTMLElement;
      if (this.containerEl) {
        this.containerEl.innerHTML = '';
        mountNode = document.createElement('div');
        mountNode.style.width = '100%';
        mountNode.style.height = '100%';
        this.containerEl.appendChild(mountNode);
      } else {
        mountNode = document.createElement('div');
        // YT.Player replaces mountNode with its iframe, so position the wrapper off-screen
        const fallbackHost = document.createElement('div');
        fallbackHost.style.width = '200px';
        fallbackHost.style.height = '200px';
        fallbackHost.style.position = 'fixed';
        fallbackHost.style.left = '-9999px';
        fallbackHost.style.top = '-9999px';
        fallbackHost.dataset.pomopondYtFallback = '1';
        fallbackHost.appendChild(mountNode);
        document.body.appendChild(fallbackHost);
      }

      return await new Promise<YTPlayerInstance>((resolve) => {
        new YT.Player(mountNode, {
          width: 200,
          height: 200,
          playerVars: {
            autoplay: 0,
            controls: 1,
            rel: 0,
            modestbranding: 1,
            playsinline: 1,
            origin: window.location.origin,
          },
          events: {
            onReady: (ev) => {
              if (generation !== this.playerGeneration) {
                // Released while booting (host unmounted): discard this instance.
                try {
                  ev.target.destroy();
                } catch {
                  // Ignore
                }
                resolve(ev.target);
                return;
              }
              this.player = ev.target;
              this.applyVolumeToPlayer(ev.target);
              this.emitState();
              resolve(ev.target);
            },
            onStateChange: (ev) => {
              if (generation !== this.playerGeneration) return;
              this.playerState = ev.data;
              this.loadPending = false;
              if (ev.data === 1) {
                this.lastError = null;
                this.consecutiveErrors = 0;
                this.learnCurrentTrackMeta();
              }
              this.emitState();
              // 0 === YT.PlayerState.ENDED
              if (ev.data === 0) {
                for (const cb of this.endedListeners) cb();
              }
            },
            onError: (ev) => {
              if (generation !== this.playerGeneration) return;
              this.loadPending = false;
              this.handlePlayerError(ev.data);
            },
          },
        });
      });
    })();

    try {
      return await this.initPromise;
    } catch (err) {
      this.initPromise = null;
      throw err;
    }
  }

  private applyVolumeToPlayer(player: YTPlayerInstance): void {
    try {
      player.setVolume(Math.round(this.volume));
      if (this.volume <= 0) player.mute();
      else player.unMute();
    } catch {
      // Ignore while initializing
    }
  }

  private handlePlayerError(code: number): void {
    if (code === 101 || code === 150) {
      this.lastError = 'This YouTube video does not allow embedded playback.';
    } else if (code === 100) {
      this.lastError = 'YouTube video not found or private.';
    } else {
      this.lastError = 'Unable to play this YouTube video.';
    }
    this.consecutiveErrors += 1;
    this.emitState();

    // Skip unplayable entries inside a queue, but never loop forever over broken tracks.
    if (this.queue.length > 1 && this.consecutiveErrors < this.queue.length) {
      const loopForSkip: LoopMode = this.loopMode === 'one' ? 'playlist' : this.loopMode;
      if (this.queue.peekAdvance(loopForSkip, true) === 'stop') return;
      const nextTrack = this.queue.advance(loopForSkip, true);
      if (nextTrack) {
        this.lastError = `${this.lastError} Skipped to the next track.`;
        void this.loadTrack(nextTrack);
      }
    }
  }

  /** Fills in title/channel for queue entries that were added without metadata. */
  private learnCurrentTrackMeta(): void {
    const current = this.queue.current();
    if (!current || !this.player) return;
    try {
      const data = this.player.getVideoData?.();
      if (!data || (data.video_id && data.video_id !== current.videoId)) return;
      const meta: Partial<Pick<QueueTrack, 'title' | 'channel'>> = {};
      if (!current.title && data.title?.trim()) meta.title = data.title.trim();
      if (!current.channel && data.author?.trim()) meta.channel = data.author.trim();
      if (meta.title || meta.channel) this.queue.updateTrackMeta(current.key, meta);
    } catch {
      // Ignore while the player boots
    }
  }

  private async loadTrack(
    track: QueueTrack,
    shouldAbort?: ShouldAbort,
    startSec = 0
  ): Promise<void> {
    const token = this.loadToken;
    const player = await this.ensurePlayer();
    if (token !== this.loadToken) return; // superseded by a newer load
    this.applyVolumeToPlayer(player);
    const start = Number.isFinite(startSec) && startSec > 1 ? Math.floor(startSec) : undefined;
    if (shouldAbort?.()) {
      // Cancelled while loading (Pause / source switch): cue it silently instead of playing.
      player.cueVideoById(track.videoId, start);
    } else {
      player.loadVideoById(track.videoId, start);
      this.loadPending = true;
    }
    this.emitState();
  }

  /** Seeks the current video (used to keep listeners in sync with a room host). */
  public seekTo(seconds: number): void {
    if (!this.player || !Number.isFinite(seconds)) return;
    try {
      this.player.seekTo(Math.max(0, seconds), true);
    } catch {
      // Ignore while the player boots
    }
    this.emitState();
  }

  /**
   * Re-labels what is playing as a new queue without reloading the video (the first track
   * must be the video that is playing), e.g. when a room switches to the Joint Playlist.
   */
  public adoptQueue(tracks: QueueTrack[], index: number, sourceId: string, label: string): void {
    this.loadToken += 1;
    this.fallbackTitle = label;
    this.queue.load(tracks, index, false, sourceId);
    this.emitState();
  }

  public exportSession(): YouTubeSessionSnapshot | null {
    const tracks = this.queue.getTracks();
    const current = this.queue.current();
    if (!current) return null;
    const index = this.queue.currentIndex();
    return {
      // An orphaned current track (removed from its playlist) is restored on its own
      tracks: index >= 0 ? tracks : [current],
      index: Math.max(0, index),
      sourceId: index >= 0 ? this.queue.getSourceId() : null,
      label: this.fallbackTitle,
      timeSec: this.getTrackInfo().currentTimeSec,
    };
  }

  private async restartCurrent(): Promise<void> {
    const player = await this.ensurePlayer();
    try {
      player.seekTo(0, true);
      player.playVideo();
    } catch {
      // Ignore
    }
    this.emitState();
  }

  /** Plays an explicit list of tracks (custom playlist, search result, single video). */
  public async playQueue(
    tracks: QueueTrack[],
    startIndex: number,
    sourceId: string | null,
    shuffled: boolean,
    label?: string,
    shouldAbort?: ShouldAbort,
    startSec = 0
  ): Promise<void> {
    this.loadToken += 1;
    this.lastError = null;
    this.consecutiveErrors = 0;
    if (label) this.fallbackTitle = label;
    const first = this.queue.load(tracks, startIndex, shuffled, sourceId);
    if (!first) {
      throw new Error('This playlist is empty. Add some tracks first.');
    }
    await this.loadTrack(first, shouldAbort, startSec);
  }

  /** Keeps the live queue in sync after the active custom playlist is edited. */
  public syncQueue(sourceId: string, tracks: QueueTrack[]): void {
    if (this.queue.getSourceId() !== sourceId) return;
    this.queue.replaceTracks(tracks);
    this.emitState();
  }

  /** Detaches the live queue from a custom playlist that was deleted. */
  public detachQueueSource(sourceId: string): void {
    if (this.queue.getSourceId() !== sourceId) return;
    this.queue.replaceTracks([]);
    this.emitState();
  }

  /**
   * Loads a pasted URL. Native YouTube playlists are converted into our own queue so that
   * loop / shuffle / media keys behave the same everywhere.
   */
  public async loadSource(
    source: ParsedYouTubeSource,
    label: string | undefined,
    shuffled: boolean,
    shouldAbort?: ShouldAbort
  ): Promise<void> {
    const token = ++this.loadToken;
    this.lastError = null;
    this.consecutiveErrors = 0;
    this.fallbackTitle = label || 'YouTube / YT Music';

    if (source.listId) {
      const tracks = await this.resolveNativePlaylist(source.listId, token);
      if (token !== this.loadToken || shouldAbort?.()) return;
      if (tracks.length === 0) {
        if (!source.videoId) {
          throw new Error('Could not load this YouTube playlist (it may be private or empty).');
        }
      } else {
        const startIndex = source.videoId
          ? Math.max(0, tracks.findIndex((t) => t.videoId === source.videoId))
          : 0;
        await this.playQueue(tracks, startIndex, null, shuffled, label, shouldAbort);
        return;
      }
    }

    if (source.videoId) {
      await this.playQueue(
        [{ key: makeAdHocKey(source.videoId), videoId: source.videoId, title: label ?? '' }],
        0,
        null,
        shuffled,
        label,
        shouldAbort
      );
      return;
    }
    throw new Error('Please paste a valid YouTube or YouTube Music video/playlist link.');
  }

  private async resolveNativePlaylist(listId: string, token: number): Promise<QueueTrack[]> {
    // 1) Free path: let the IFrame player resolve the playlist's video ids.
    try {
      const player = await this.ensurePlayer();
      // Ids of a previously cued list may linger briefly; ignore them unless it's the same list.
      const previousIds =
        this.lastResolvedListId !== listId ? (player.getPlaylist?.() ?? null) : null;
      const stalePrefix = previousIds && previousIds.length > 0 ? previousIds.join(',') : null;
      player.cuePlaylist({ listType: 'playlist', list: listId });
      const deadline = Date.now() + PLAYLIST_RESOLVE_TIMEOUT_MS;
      while (Date.now() < deadline && token === this.loadToken) {
        const ids = player.getPlaylist?.();
        if (Array.isArray(ids) && ids.length > 0 && ids.join(',') !== stalePrefix) {
          this.lastResolvedListId = listId;
          return ids
            .filter((id) => isValidVideoId(id))
            .map((videoId, i) => ({ key: `list-${listId}-${i}`, videoId, title: '' }));
        }
        await wait(250);
      }
    } catch {
      // fall through to the Data API
    }
    if (token !== this.loadToken) return [];

    // 2) Fallback: YouTube Data API (1 quota unit per 50 items) when configured.
    if (isYouTubeSearchConfigured()) {
      try {
        const items = await fetchYouTubePlaylistItems(listId);
        return items.map((item, i) => ({
          key: `list-${listId}-${i}`,
          videoId: item.videoId,
          title: item.title,
          channel: item.channel,
          thumbnail: item.thumbnail,
        }));
      } catch {
        return [];
      }
    }
    return [];
  }

  public async play(): Promise<void> {
    this.lastError = null;
    const player = await this.ensurePlayer();
    this.applyVolumeToPlayer(player);

    if (!this.queue.current()) {
      const preset = CURATED_YOUTUBE_PRESETS[0];
      await this.loadSource(
        { url: preset.url, videoId: preset.videoId, listId: preset.listId },
        preset.name,
        this.queue.isShuffled()
      );
      return;
    }

    // Fresh player (e.g. recreated after the host remounted): load the current queue entry.
    const current = this.queue.current();
    let loadedId: string | undefined;
    try {
      loadedId = player.getVideoData?.()?.video_id;
    } catch {
      loadedId = undefined;
    }
    if (current && this.playerState === -1 && loadedId !== current.videoId) {
      await this.loadTrack(current);
      return;
    }

    // Finished the queue with loop off: pressing Play starts again from the top.
    if (this.playerState === 0) {
      const restart = this.queue.advance('playlist', false);
      if (restart) {
        await this.loadTrack(restart);
        return;
      }
    }

    player.playVideo();
    this.emitState();
  }

  public pause(): void {
    if (this.player) {
      try {
        this.player.pauseVideo();
      } catch {
        // Ignore if player not ready
      }
    }
    this.emitState();
  }

  public setLoopMode(mode: LoopMode): void {
    this.loopMode = mode;
  }

  public setShuffle(on: boolean): void {
    this.queue.setShuffle(on);
    this.emitState();
  }

  public supportsShuffle(): boolean {
    return true;
  }

  public getQueueInfo(): QueueInfo {
    return {
      sourceId: this.queue.getSourceId(),
      position: this.queue.position,
      length: this.queue.length,
      currentKey: this.queue.current()?.key ?? null,
    };
  }

  public peekAutoAdvance(): AdvanceAction {
    return this.queue.peekAdvance(this.loopMode, true);
  }

  public async next(auto: boolean): Promise<boolean> {
    if (!this.queue.current()) {
      await this.play();
      return true;
    }
    const action = this.queue.peekAdvance(this.loopMode, auto);
    const track = this.queue.advance(this.loopMode, auto);
    if (!track) return false;
    if (action === 'replay' || this.queue.length <= 1) {
      await this.restartCurrent();
    } else {
      await this.loadTrack(track);
    }
    return true;
  }

  public async previous(): Promise<void> {
    const before = this.queue.current();
    if (!before) {
      await this.play();
      return;
    }
    const { currentTimeSec } = this.getTrackInfo();
    if (currentTimeSec > RESTART_THRESHOLD_SEC || this.loopMode === 'one') {
      await this.restartCurrent();
      return;
    }
    const track = this.queue.retreat(this.loopMode);
    if (!track || track.key === before.key) {
      await this.restartCurrent();
    } else {
      await this.loadTrack(track);
    }
  }

  public getVolume(): number {
    return this.volume;
  }

  public setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(100, vol));
    if (this.player) {
      this.applyVolumeToPlayer(this.player);
    }
  }

  public isPlaying(): boolean {
    if (!this.player) return false;
    try {
      const st = this.player.getPlayerState();
      // 1 = PLAYING, 3 = BUFFERING
      return st === 1 || st === 3;
    } catch {
      return this.playerState === 1 || this.playerState === 3;
    }
  }

  public getTrackInfo(): TrackInfo {
    const current = this.queue.current();
    let title = current?.title || '';
    let artist = current?.channel;
    let durationSec = 0;
    let currentTimeSec = 0;

    if (this.player) {
      try {
        const data = this.player.getVideoData?.();
        const matchesCurrent = !current || !data?.video_id || data.video_id === current.videoId;
        if (matchesCurrent) {
          if (!title) title = data?.title?.trim() || '';
          if (!artist) artist = data?.author?.trim() || undefined;
        }
        const d = this.player.getDuration();
        const t = this.player.getCurrentTime();
        if (Number.isFinite(d) && d > 0) durationSec = d;
        if (Number.isFinite(t) && t >= 0) currentTimeSec = t;
      } catch {
        // Ignore while player boots
      }
    }

    return {
      title: title || this.fallbackTitle,
      source: 'youtube',
      durationSec,
      currentTimeSec,
      artist,
      artwork: current ? youTubeThumbnail(current.videoId) : undefined,
      videoId: current?.videoId,
    };
  }

  public onEnded(cb: () => void): () => void {
    this.endedListeners.add(cb);
    return () => this.endedListeners.delete(cb);
  }

  public onStateChange(cb: () => void): () => void {
    this.stateListeners.add(cb);
    return () => this.stateListeners.delete(cb);
  }

  /** Forgets the signed-in user's queue (sign-out on a shared device). */
  public resetSession(): void {
    this.loadToken += 1;
    this.queue.clear();
    this.fallbackTitle = 'YouTube / YT Music';
    this.lastError = null;
    this.consecutiveErrors = 0;
    try {
      this.player?.stopVideo();
    } catch {
      // Ignore
    }
    this.playerState = -1;
    this.emitState();
  }

  public destroy(): void {
    this.releasePlayer();
    this.endedListeners.clear();
    this.stateListeners.clear();
  }
}
