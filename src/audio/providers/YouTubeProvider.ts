import {
  AudioProviderAdapter,
  ParsedYouTubeSource,
  TrackInfo,
  YouTubePreset,
} from '../types';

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
  loadVideoById(videoId: string): void;
  cueVideoById(videoId: string): void;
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
  getVolume(): number;
  mute(): void;
  unMute(): void;
  getPlayerState(): number;
  getDuration(): number;
  getCurrentTime(): number;
  getPlaylist?(): string[] | null;
  getVideoData?(): { title?: string; video_id?: string };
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

let ytApiPromise: Promise<YTGlobal> | null = null;

function loadYouTubeIframeApi(): Promise<YTGlobal> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Window unavailable'));
  }
  if (window.YT && window.YT.Player) {
    return Promise.resolve(window.YT);
  }
  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise<YTGlobal>((resolve, reject) => {
    const prevCallback = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prevCallback?.();
      if (window.YT && window.YT.Player) {
        resolve(window.YT);
      } else {
        reject(new Error('YouTube IFrame API failed to initialize.'));
      }
    };

    const existingScript = document.querySelector(
      'script[src="https://www.youtube.com/iframe_api"]'
    );
    if (!existingScript) {
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      script.onerror = () => {
        ytApiPromise = null;
        reject(new Error('Failed to load YouTube IFrame API.'));
      };
      document.head.appendChild(script);
    }
  });

  return ytApiPromise;
}

export class YouTubeProvider implements AudioProviderAdapter {
  public readonly id = 'youtube' as const;

  private containerEl: HTMLElement | null = null;
  private player: YTPlayerInstance | null = null;
  private initPromise: Promise<YTPlayerInstance> | null = null;
  private volume = 45; // 0-100
  private playerState = -1;
  private currentSource: ParsedYouTubeSource | null = null;
  private fallbackTitle = 'YouTube / YT Music';
  private lastError: string | null = null;
  private endedListeners = new Set<() => void>();
  private stateListeners = new Set<() => void>();

  /**
   * Registers the 200x200px container element where the compliant YT.Player embeds.
   */
  public attachContainer(el: HTMLElement | null): void {
    this.containerEl = el;
  }

  public getLastError(): string | null {
    return this.lastError;
  }

  public getCurrentSource(): ParsedYouTubeSource | null {
    return this.currentSource;
  }

  private emitState(): void {
    for (const cb of this.stateListeners) cb();
  }

  private async ensurePlayer(): Promise<YTPlayerInstance> {
    if (this.player) return this.player;
    if (this.initPromise) return this.initPromise;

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
        mountNode.style.width = '200px';
        mountNode.style.height = '200px';
        mountNode.style.position = 'fixed';
        mountNode.style.left = '-9999px';
        mountNode.style.top = '-9999px';
        document.body.appendChild(mountNode);
      }

      const initialVideoId =
        this.currentSource?.videoId || CURATED_YOUTUBE_PRESETS[0].videoId;

      return await new Promise<YTPlayerInstance>((resolve) => {
        const instance = new YT.Player(mountNode, {
          width: 200,
          height: 200,
          videoId: initialVideoId,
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
              this.player = ev.target;
              ev.target.setVolume(Math.round(this.volume));
              if (this.volume <= 0) ev.target.mute();
              else ev.target.unMute();
              this.emitState();
              resolve(ev.target);
            },
            onStateChange: (ev) => {
              this.playerState = ev.data;
              if (ev.data === 1) {
                this.lastError = null;
              }
              this.emitState();
              // 0 === YT.PlayerState.ENDED
              if (ev.data === 0) {
                for (const cb of this.endedListeners) cb();
              }
            },
            onError: (ev) => {
              const code = ev.data;
              if (code === 101 || code === 150) {
                this.lastError =
                  'This YouTube track does not allow embedded playback. Try another link or preset.';
              } else if (code === 100) {
                this.lastError = 'YouTube video or playlist not found or private.';
              } else {
                this.lastError = 'Unable to play this YouTube link.';
              }
              this.emitState();
            },
          },
        });

        this.player = instance;
      });
    })();

    try {
      return await this.initPromise;
    } catch (err) {
      this.initPromise = null;
      throw err;
    }
  }

  public async loadSource(
    source: ParsedYouTubeSource,
    label?: string
  ): Promise<void> {
    this.currentSource = source;
    this.lastError = null;
    if (label) this.fallbackTitle = label;

    const player = await this.ensurePlayer();
    player.setVolume(Math.round(this.volume));
    if (this.volume <= 0) player.mute();
    else player.unMute();

    if (source.listId) {
      player.loadPlaylist({
        listType: 'playlist',
        list: source.listId,
      });
    } else if (source.videoId) {
      player.loadVideoById(source.videoId);
    }

    this.emitState();
  }

  public async play(): Promise<void> {
    this.lastError = null;
    const player = await this.ensurePlayer();
    player.setVolume(Math.round(this.volume));
    if (this.volume <= 0) player.mute();
    else player.unMute();

    if (!this.currentSource) {
      const preset = CURATED_YOUTUBE_PRESETS[0];
      await this.loadSource(
        { url: preset.url, videoId: preset.videoId, listId: preset.listId },
        preset.name
      );
      return;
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

  public async next(): Promise<void> {
    const player = await this.ensurePlayer();
    if (this.hasPlaylist()) {
      player.nextVideo();
    } else {
      // Cycle through curated presets when playing a single video
      const curIdx = CURATED_YOUTUBE_PRESETS.findIndex(
        (p) => p.videoId && p.videoId === this.currentSource?.videoId
      );
      const nextPreset =
        CURATED_YOUTUBE_PRESETS[(curIdx + 1) % CURATED_YOUTUBE_PRESETS.length];
      await this.loadSource(
        {
          url: nextPreset.url,
          videoId: nextPreset.videoId,
          listId: nextPreset.listId,
        },
        nextPreset.name
      );
    }
    this.emitState();
  }

  public async previous(): Promise<void> {
    const player = await this.ensurePlayer();
    if (this.hasPlaylist()) {
      player.previousVideo();
    } else {
      const curIdx = CURATED_YOUTUBE_PRESETS.findIndex(
        (p) => p.videoId && p.videoId === this.currentSource?.videoId
      );
      const prevIdx =
        curIdx <= 0 ? CURATED_YOUTUBE_PRESETS.length - 1 : curIdx - 1;
      const prevPreset = CURATED_YOUTUBE_PRESETS[prevIdx];
      await this.loadSource(
        {
          url: prevPreset.url,
          videoId: prevPreset.videoId,
          listId: prevPreset.listId,
        },
        prevPreset.name
      );
    }
    this.emitState();
  }

  public getVolume(): number {
    return this.volume;
  }

  public setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(100, vol));
    if (this.player) {
      try {
        this.player.setVolume(Math.round(this.volume));
        if (this.volume <= 0) this.player.mute();
        else this.player.unMute();
      } catch {
        // Ignore while initializing
      }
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

  public hasPlaylist(): boolean {
    if (this.currentSource?.listId) return true;
    try {
      const list = this.player?.getPlaylist?.();
      return Array.isArray(list) && list.length > 1;
    } catch {
      return false;
    }
  }

  public getTrackInfo(): TrackInfo {
    let title = this.fallbackTitle;
    let durationSec = 0;
    let currentTimeSec = 0;

    if (this.player) {
      try {
        const videoTitle = this.player.getVideoData?.()?.title?.trim();
        if (videoTitle) title = videoTitle;
        const d = this.player.getDuration();
        const t = this.player.getCurrentTime();
        if (Number.isFinite(d) && d > 0) durationSec = d;
        if (Number.isFinite(t) && t >= 0) currentTimeSec = t;
      } catch {
        // Ignore while player boots
      }
    }

    return {
      title,
      source: 'youtube',
      durationSec,
      currentTimeSec,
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

  public destroy(): void {
    if (this.player) {
      try {
        this.player.destroy();
      } catch {
        // Ignore
      }
      this.player = null;
    }
    this.initPromise = null;
    this.endedListeners.clear();
    this.stateListeners.clear();
  }
}
