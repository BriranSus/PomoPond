import { DanceMode } from '../types';
import { resolveDanceMode } from '../utils/bpmEstimator';
import { MediaSessionController } from './mediaSession';
import { QueueTrack } from './playbackQueue';
import { DefaultProvider } from './providers/DefaultProvider';
import {
  CURATED_YOUTUBE_PRESETS,
  parseYouTubeUrl,
  YouTubeProvider,
  YouTubeSessionSnapshot,
} from './providers/YouTubeProvider';
import {
  AudioProviderAdapter,
  LoopMode,
  MusicProvider,
  ParsedYouTubeSource,
  QueueInfo,
  TrackInfo,
} from './types';

export type { LoopMode, MusicProvider, TrackInfo, QueueTrack };

export interface FadeAbortSignal {
  aborted: boolean;
  /** Set when the only thing that superseded this transition was a mute toggle. */
  supersededByMute?: boolean;
}

function easeInOutQuad(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
}

/**
 * Cancellable async ease-in-out volume fade helper (works in foreground AND background tabs).
 */
export function fadeVolume(
  getVol: () => number,
  setVol: (vol: number) => void,
  targetVolume: number,
  durationMs = 1500,
  signal?: FadeAbortSignal
): Promise<boolean> {
  const target = Math.max(0, Math.min(100, targetVolume));
  const start = Math.max(0, Math.min(100, getVol()));

  if (signal?.aborted) return Promise.resolve(false);
  if (durationMs <= 20 || Math.abs(target - start) < 0.5) {
    setVol(target);
    return Promise.resolve(true);
  }

  return new Promise<boolean>((resolve) => {
    const t0 = performance.now();
    const timer = window.setInterval(() => {
      if (signal?.aborted) {
        window.clearInterval(timer);
        resolve(false);
        return;
      }
      const progress = Math.min(1, (performance.now() - t0) / durationMs);
      const eased = easeInOutQuad(progress);
      setVol(start + (target - start) * eased);

      if (progress >= 1) {
        window.clearInterval(timer);
        setVol(target);
        resolve(true);
      }
    }, 30);
  });
}

export interface MusicEngineSnapshot {
  activeProvider: MusicProvider;
  track: TrackInfo;
  isPlaying: boolean;
  isTransitioning: boolean;
  masterVolume: number; // 0-100
  muted: boolean;
  smoothFadeEnabled: boolean;
  fadeDurationMs: number;
  loopMode: LoopMode;
  isShuffled: boolean;
  /** Shuffle only applies to YouTube queues (the OST already rotates randomly) */
  shuffleAvailable: boolean;
  queue: QueueInfo;
  youtubeError: string | null;
  hasStarted: boolean;
  /** Auto-BPM fish dance tier ('normal' when paused / muted; the OST only dances on Lorelei) */
  danceMode: DanceMode;
  /** True when nothing is audible: paused, not started, muted or volume 0 */
  isSilent: boolean;
}

export interface PlayResult {
  ok: boolean;
  error?: string;
}

/** What the user was listening to before a room took over their player (listen along). */
export interface ListeningSnapshot {
  provider: MusicProvider;
  wasPlaying: boolean;
  youtube: YouTubeSessionSnapshot | null;
}

const SOURCE_SWITCH_FADE_MS = 1200;
const TRACK_END_THRESHOLD_SEC = 2.5;
const POLL_INTERVAL_MS = 500;

class MusicEngine {
  private readonly defaultProvider = new DefaultProvider();
  private readonly youtubeProvider = new YouTubeProvider();
  private readonly mediaSession = new MediaSessionController();
  private activeProviderId: MusicProvider = 'default';

  private masterVolume = 45; // 0-100
  private muted = false;
  private smoothFadeEnabled = true;
  private fadeDurationMs = 1500;
  private loopMode: LoopMode = 'playlist';
  private isShuffled = false;
  private hasStarted = false;
  private isTransitioning = false;
  private endingGuard = false;

  private activeAbort: FadeAbortSignal | null = null;
  private pollTimer: number | null = null;
  private audioCtx: AudioContext | null = null;
  private listeners = new Set<(snap: MusicEngineSnapshot) => void>();

  constructor() {
    this.defaultProvider.onStateChange(() => this.emit());
    this.youtubeProvider.onStateChange(() => this.emit());

    this.defaultProvider.onEnded(() => {
      if (this.activeProviderId === 'default' && this.hasStarted && !this.isTransitioning) {
        void this.handleNaturalTrackEnd();
      }
    });

    this.youtubeProvider.onEnded(() => {
      if (this.activeProviderId === 'youtube' && this.hasStarted && !this.isTransitioning) {
        void this.handleNaturalTrackEnd();
      }
    });

    this.applyLoopAndShuffleToProviders();

    this.mediaSession.registerHandlers({
      play: () => void this.play(),
      pause: () => void this.pause(),
      previous: () => void this.previous(),
      next: () => void this.next(),
    });
  }

  private getProvider(id: MusicProvider): AudioProviderAdapter {
    return id === 'youtube' ? this.youtubeProvider : this.defaultProvider;
  }

  private getActiveProvider(): AudioProviderAdapter {
    return this.getProvider(this.activeProviderId);
  }

  private getOtherProvider(): AudioProviderAdapter {
    return this.activeProviderId === 'youtube'
      ? this.defaultProvider
      : this.youtubeProvider;
  }

  private getEffectiveVolume(): number {
    return this.muted ? 0 : this.masterVolume;
  }

  private applyLoopAndShuffleToProviders(): void {
    this.defaultProvider.setLoopMode(this.loopMode);
    this.youtubeProvider.setLoopMode(this.loopMode);
    this.defaultProvider.setShuffle(this.isShuffled);
    this.youtubeProvider.setShuffle(this.isShuffled);
  }

  private beginTransition(): FadeAbortSignal {
    if (this.activeAbort) {
      this.activeAbort.aborted = true;
    }
    const signal: FadeAbortSignal = { aborted: false };
    this.activeAbort = signal;
    // Any new transition supersedes a pending end-of-track auto-advance. Auto-advance paths
    // re-arm the guard right after calling this, so an aborted crossfade (Pause / Mute / media
    // key mid-fade) can never leave the guard stuck and silently stop the playlist.
    this.endingGuard = false;
    return signal;
  }

  private endTransition(signal: FadeAbortSignal, resetEndingGuard = false): void {
    if (signal.aborted) return;
    this.isTransitioning = false;
    if (resetEndingGuard) this.endingGuard = false;
    this.emit();
  }

  private ensurePoller(): void {
    if (this.pollTimer !== null || typeof window === 'undefined') return;
    this.pollTimer = window.setInterval(() => {
      this.pollPlayback();
    }, POLL_INTERVAL_MS);
  }

  private pollPlayback(): void {
    const active = this.getActiveProvider();
    const info = active.getTrackInfo();
    const playing = active.isPlaying();
    const remaining = info.durationSec - info.currentTimeSec;

    // Reset ending guard once we're safely back away from the end of a track
    if (info.durationSec > 0 && remaining > 4) {
      this.endingGuard = false;
    }

    // Smooth crossfade into the next track ~2.5s before the end — unless the loop mode says
    // to stop at the end, in which case the track simply finishes.
    if (
      this.hasStarted &&
      playing &&
      !this.isTransitioning &&
      !this.endingGuard &&
      info.durationSec > 10 &&
      remaining <= TRACK_END_THRESHOLD_SEC &&
      remaining > 0 &&
      active.peekAutoAdvance() !== 'stop'
    ) {
      void this.advance(true);
    }

    this.emit();
  }

  private async handleNaturalTrackEnd(): Promise<void> {
    if (this.endingGuard) return;
    const active = this.getActiveProvider();
    if (active.peekAutoAdvance() === 'stop') {
      // Loop off and nothing left: stay stopped.
      this.emit();
      return;
    }

    const signal = this.beginTransition();
    this.endingGuard = true;
    this.isTransitioning = true;
    this.emit();

    try {
      const fadeMs = this.smoothFadeEnabled ? this.fadeDurationMs : 0;
      active.setVolume(0);
      const continued = await active.next(true);
      if (signal.aborted || !continued) return;

      await fadeVolume(
        () => active.getVolume(),
        (v) => active.setVolume(v),
        this.getEffectiveVolume(),
        fadeMs,
        signal
      );
    } finally {
      this.endTransition(signal, true);
    }
  }

  /** Fade out → move to next/replay/previous → fade in. */
  private async advance(auto: boolean, direction: 'next' | 'previous' = 'next'): Promise<void> {
    this.hasStarted = true;
    const signal = this.beginTransition();
    if (auto) this.endingGuard = true;
    this.isTransitioning = true;
    this.emit();

    try {
      const active = this.getActiveProvider();
      const fadeMs = this.smoothFadeEnabled ? this.fadeDurationMs : 0;

      if (active.isPlaying() && active.getVolume() > 0) {
        await fadeVolume(
          () => active.getVolume(),
          (v) => active.setVolume(v),
          0,
          Math.min(fadeMs, direction === 'next' ? 1200 : 1000),
          signal
        );
        if (signal.aborted) return;
      }

      active.setVolume(0);
      if (direction === 'previous') {
        await active.previous();
      } else {
        const continued = await active.next(auto);
        if (!continued) {
          // Nothing to play: restore volume so a later Play is audible.
          active.setVolume(this.getEffectiveVolume());
          return;
        }
      }
      if (signal.aborted) return;

      await fadeVolume(
        () => active.getVolume(),
        (v) => active.setVolume(v),
        this.getEffectiveVolume(),
        fadeMs,
        signal
      );
    } finally {
      this.endTransition(signal, true);
    }
  }

  public attachYouTubeContainer(el: HTMLElement | null): void {
    this.youtubeProvider.attachContainer(el);
  }

  public getSnapshot(): MusicEngineSnapshot {
    const active = this.getActiveProvider();
    const track = active.getTrackInfo();
    const isPlaying = active.isPlaying();
    return {
      activeProvider: this.activeProviderId,
      track,
      isPlaying,
      isTransitioning: this.isTransitioning,
      masterVolume: this.masterVolume,
      muted: this.muted,
      smoothFadeEnabled: this.smoothFadeEnabled,
      fadeDurationMs: this.fadeDurationMs,
      loopMode: this.loopMode,
      isShuffled: this.isShuffled,
      shuffleAvailable: active.supportsShuffle(),
      queue: active.getQueueInfo(),
      youtubeError: this.youtubeProvider.getLastError(),
      hasStarted: this.hasStarted,
      danceMode: resolveDanceMode({
        provider: this.activeProviderId,
        isPlaying,
        muted: this.muted,
        masterVolume: this.masterVolume,
        title: track.title,
      }),
      isSilent: !isPlaying || this.muted || this.masterVolume <= 0,
    };
  }

  public subscribe(cb: (snap: MusicEngineSnapshot) => void): () => void {
    this.listeners.add(cb);
    cb(this.getSnapshot());
    return () => this.listeners.delete(cb);
  }

  private emit(): void {
    const snap = this.getSnapshot();
    this.syncMediaSession(snap);
    for (const cb of this.listeners) cb(snap);
  }

  private syncMediaSession(snap: MusicEngineSnapshot): void {
    if (!this.hasStarted) return;
    this.mediaSession.update(
      {
        title: snap.track.title,
        artist: snap.track.artist,
        artwork: snap.track.artwork,
      },
      snap.isPlaying
    );
    this.mediaSession.setKeepAlive(snap.activeProvider === 'youtube' && snap.isPlaying);
  }

  /**
   * Hydrates persisted preferences (from Supabase user_settings or local prefs).
   */
  public applyPreferences(opts: {
    preferredProvider?: MusicProvider;
    masterVolume?: number;
    muted?: boolean;
    fadeDurationMs?: number;
    smoothFadeEnabled?: boolean;
    loopMode?: LoopMode;
    isShuffled?: boolean;
  }): void {
    if (typeof opts.masterVolume === 'number' && Number.isFinite(opts.masterVolume)) {
      this.masterVolume = Math.max(0, Math.min(100, Math.round(opts.masterVolume)));
    }
    if (typeof opts.muted === 'boolean') {
      this.muted = opts.muted;
    }
    if (typeof opts.fadeDurationMs === 'number' && opts.fadeDurationMs >= 0) {
      this.fadeDurationMs = opts.fadeDurationMs;
    }
    if (typeof opts.smoothFadeEnabled === 'boolean') {
      this.smoothFadeEnabled = opts.smoothFadeEnabled;
    }
    if (opts.loopMode) {
      this.loopMode = opts.loopMode;
    }
    if (typeof opts.isShuffled === 'boolean') {
      this.isShuffled = opts.isShuffled;
    }
    this.applyLoopAndShuffleToProviders();
    if (opts.preferredProvider && !this.hasStarted) {
      this.activeProviderId = opts.preferredProvider;
    }

    if (!this.isTransitioning) {
      this.getActiveProvider().setVolume(this.getEffectiveVolume());
    }
    this.emit();
  }

  /**
   * Called from the Title Screen user gesture — unlocks Web Audio, plays the water chime,
   * and smoothly fades in the active audio source.
   */
  public async unlockAndStart(): Promise<void> {
    this.hasStarted = true;
    this.ensureContext();
    this.ensurePoller();
    this.playStartChime();

    // Ensure non-active provider is silent
    this.getOtherProvider().setVolume(0);
    this.getOtherProvider().pause();

    if (this.muted || this.masterVolume <= 0) {
      this.emit();
      return;
    }

    const signal = this.beginTransition();
    this.isTransitioning = true;
    this.emit();

    try {
      const active = this.getActiveProvider();
      active.setVolume(0);
      await active.play();
      if (signal.aborted) return;

      const fadeMs = this.smoothFadeEnabled
        ? Math.max(1200, this.fadeDurationMs)
        : 0;

      await fadeVolume(
        () => active.getVolume(),
        (v) => active.setVolume(v),
        this.getEffectiveVolume(),
        fadeMs,
        signal
      );
    } catch {
      // Provider failed to start (e.g. YouTube API blocked): stay silent but usable
    } finally {
      this.endTransition(signal);
    }
  }

  public async play(): Promise<void> {
    this.hasStarted = true;
    this.ensurePoller();

    const signal = this.beginTransition();
    this.isTransitioning = true;
    this.emit();

    try {
      this.getOtherProvider().setVolume(0);
      this.getOtherProvider().pause();

      const active = this.getActiveProvider();
      const fadeMs = this.smoothFadeEnabled
        ? Math.min(this.fadeDurationMs, 1200)
        : 0;

      active.setVolume(0);
      await active.play();
      if (signal.aborted) return;

      await fadeVolume(
        () => active.getVolume(),
        (v) => active.setVolume(v),
        this.getEffectiveVolume(),
        fadeMs,
        signal
      );
    } catch {
      // Ignore provider start failures; the snapshot exposes youtubeError
    } finally {
      this.endTransition(signal);
    }
  }

  public async pause(): Promise<void> {
    const signal = this.beginTransition();
    this.isTransitioning = true;
    this.emit();

    try {
      const active = this.getActiveProvider();
      const fadeMs = this.smoothFadeEnabled ? 500 : 0;

      await fadeVolume(
        () => active.getVolume(),
        (v) => active.setVolume(v),
        0,
        fadeMs,
        signal
      );
      if (signal.aborted) return;

      active.pause();
      // Restore the provider's level so resuming outside the engine isn't silent
      active.setVolume(this.getEffectiveVolume());
    } finally {
      this.endTransition(signal);
    }
  }

  public async togglePlayPause(): Promise<void> {
    if (this.getActiveProvider().isPlaying()) {
      await this.pause();
    } else {
      await this.play();
    }
  }

  /**
   * Switches between Default OST and YouTube with smooth fade-out -> pause -> fade-in.
   */
  public async switchProvider(nextProviderId: MusicProvider): Promise<void> {
    this.hasStarted = true;
    this.ensurePoller();

    if (nextProviderId === this.activeProviderId) {
      if (!this.getActiveProvider().isPlaying()) {
        await this.play();
      }
      return;
    }

    const signal = this.beginTransition();
    this.isTransitioning = true;
    this.emit();

    try {
      const incoming = this.getProvider(nextProviderId);
      await this.fadeOutAndPauseActive(signal);
      if (signal.aborted) return;

      this.activeProviderId = nextProviderId;
      this.emit();

      incoming.setVolume(0);
      await incoming.play();
      if (signal.aborted) return;
      await this.fadeInActive(signal);
    } catch {
      // Ignore provider start failures
    } finally {
      this.endTransition(signal);
    }
  }

  private async fadeOutAndPauseActive(signal: FadeAbortSignal): Promise<void> {
    const outgoing = this.getActiveProvider();
    if (outgoing.isPlaying() && outgoing.getVolume() > 0) {
      await fadeVolume(
        () => outgoing.getVolume(),
        (v) => outgoing.setVolume(v),
        0,
        this.smoothFadeEnabled ? SOURCE_SWITCH_FADE_MS : 0,
        signal
      );
      if (signal.aborted) return;
    }
    outgoing.setVolume(0);
    outgoing.pause();
  }

  private async fadeInActive(signal: FadeAbortSignal): Promise<void> {
    const active = this.getActiveProvider();
    const fadeInMs = this.smoothFadeEnabled
      ? Math.max(SOURCE_SWITCH_FADE_MS, Math.min(this.fadeDurationMs, 3000))
      : 0;
    await fadeVolume(
      () => active.getVolume(),
      (v) => active.setVolume(v),
      this.getEffectiveVolume(),
      fadeInMs,
      signal
    );
  }

  /** Shared flow for anything that starts YouTube playback: fade out → load → fade in. */
  private async startYouTube(
    load: (shouldAbort: () => boolean) => Promise<void>
  ): Promise<PlayResult> {
    this.hasStarted = true;
    this.ensurePoller();

    const signal = this.beginTransition();
    this.isTransitioning = true;
    this.emit();

    // Pause / source switch / another play cancels this start; a mute toggle does not.
    const cancelled = () => signal.aborted && !signal.supersededByMute;

    try {
      await this.fadeOutAndPauseActive(signal);
      if (cancelled()) return { ok: false };
      if (signal.aborted) {
        // Mute interrupted the fade-out before the outgoing source was paused
        const outgoing = this.getActiveProvider();
        outgoing.setVolume(0);
        outgoing.pause();
      }

      this.activeProviderId = 'youtube';
      this.youtubeProvider.setVolume(0);
      // The provider checks this before starting playback, so pressing Pause (or switching
      // source) while a slow playlist resolves never lets the music start afterwards.
      await load(cancelled);
      if (cancelled()) return { ok: false };
      this.emit();

      if (signal.aborted) {
        // Muted / unmuted mid-load: jump straight to the current target level
        this.youtubeProvider.setVolume(this.getEffectiveVolume());
        this.isTransitioning = false;
        this.emit();
        return { ok: true };
      }
      await this.fadeInActive(signal);
      return { ok: true };
    } catch (err) {
      // Make sure a failed load doesn't leave the player muted
      this.youtubeProvider.setVolume(this.getEffectiveVolume());
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to load YouTube source.',
      };
    } finally {
      this.endTransition(signal);
    }
  }

  /**
   * Loads and plays a YouTube / YouTube Music URL (video or native playlist).
   */
  public async playYouTubeUrl(
    rawUrl: string,
    label?: string
  ): Promise<PlayResult & { parsed?: ParsedYouTubeSource }> {
    const parsed = parseYouTubeUrl(rawUrl);
    if (!parsed) {
      return {
        ok: false,
        error: 'Please paste a valid YouTube or YouTube Music video/playlist link.',
      };
    }
    const res = await this.startYouTube((shouldAbort) =>
      this.youtubeProvider.loadSource(parsed, label, this.isShuffled, shouldAbort)
    );
    return { ...res, parsed };
  }

  /**
   * Plays an explicit track list: a custom playlist (sourceId = playlist id),
   * or a single search result (sourceId = null).
   */
  public async playQueue(
    tracks: QueueTrack[],
    startIndex = 0,
    sourceId: string | null = null,
    label?: string
  ): Promise<PlayResult> {
    if (tracks.length === 0) {
      return { ok: false, error: 'This playlist is empty. Add some tracks first.' };
    }
    return this.startYouTube((shouldAbort) =>
      this.youtubeProvider.playQueue(
        tracks,
        startIndex,
        sourceId,
        this.isShuffled,
        label,
        shouldAbort
      )
    );
  }

  /** Call after editing a custom playlist so a live queue reflects the change. */
  public syncPlaylist(sourceId: string, tracks: QueueTrack[] | null): void {
    if (tracks === null) {
      this.youtubeProvider.detachQueueSource(sourceId);
    } else {
      this.youtubeProvider.syncQueue(sourceId, tracks);
    }
  }

  // --- Social tank rooms (0.3.0-B) -----------------------------------------------------

  /**
   * Plays (or, when the host is paused, cues) the room's current video at the host's position,
   * as a one-track queue tagged with `sourceId` so the room can tell it apart from the
   * listener's own music.
   */
  public async followRoomTrack(
    videoId: string,
    title: string,
    startSec: number,
    autoplay: boolean,
    sourceId: string,
    /** True once the room no longer wants this track playing (left / stopped listening). */
    cancelled: () => boolean = () => false
  ): Promise<PlayResult> {
    const track: QueueTrack = { key: `${sourceId}-${videoId}`, videoId, title };
    return this.startYouTube((shouldAbort) =>
      this.youtubeProvider.playQueue(
        [track],
        0,
        sourceId,
        false,
        title || 'Room music',
        // Cancelled: the video is only cued, so the room's restore can replace it silently
        () => !autoplay || shouldAbort() || cancelled(),
        startSec
      )
    );
  }

  /** Seeks the YouTube player (room drift correction). */
  public seekYouTube(seconds: number): void {
    if (this.activeProviderId !== 'youtube') return;
    this.youtubeProvider.seekTo(seconds);
    this.emit();
  }

  /** Turns what is playing into a named queue without restarting the video. */
  public adoptYouTubeQueue(tracks: QueueTrack[], index: number, sourceId: string, label: string): void {
    this.youtubeProvider.adoptQueue(tracks, index, sourceId, label);
    this.emit();
  }

  public captureListening(): ListeningSnapshot {
    return {
      provider: this.activeProviderId,
      wasPlaying: this.getActiveProvider().isPlaying(),
      youtube: this.youtubeProvider.exportSession(),
    };
  }

  /** Puts the user's own music back after listening along in a room. */
  public async restoreListening(snap: ListeningSnapshot): Promise<void> {
    if (snap.provider === 'youtube' && snap.youtube && snap.youtube.tracks.length > 0) {
      const yt = snap.youtube;
      await this.startYouTube((shouldAbort) =>
        this.youtubeProvider.playQueue(
          yt.tracks,
          yt.index,
          yt.sourceId,
          this.isShuffled,
          yt.label,
          () => !snap.wasPlaying || shouldAbort(),
          yt.timeSec
        )
      );
      return;
    }
    if (snap.provider === 'default' && snap.wasPlaying) {
      await this.switchProvider('default');
      return;
    }
    // Nothing was playing before: stop the room audio and go back to the previous source
    if (this.getActiveProvider().isPlaying()) await this.pause();
    this.youtubeProvider.pause();
    this.activeProviderId = snap.provider;
    this.emit();
  }

  public async next(): Promise<void> {
    await this.advance(false, 'next');
  }

  public async previous(): Promise<void> {
    await this.advance(false, 'previous');
  }

  public setLoopMode(mode: LoopMode): void {
    this.loopMode = mode;
    this.applyLoopAndShuffleToProviders();
    this.emit();
  }

  public setShuffle(on: boolean): void {
    this.isShuffled = on;
    this.applyLoopAndShuffleToProviders();
    this.emit();
  }

  public setMasterVolume(vol: number): void {
    const clamped = Math.max(0, Math.min(100, Math.round(vol)));
    this.masterVolume = clamped;
    if (clamped > 0 && this.muted) {
      this.muted = false;
    } else if (clamped === 0) {
      this.muted = true;
    }

    if (!this.isTransitioning) {
      this.getActiveProvider().setVolume(this.getEffectiveVolume());
    }
    this.emit();
  }

  public async setMuted(muted: boolean): Promise<void> {
    this.muted = muted;
    if (this.hasStarted && this.getActiveProvider().isPlaying()) {
      // A mute toggle must not cancel a track that is still loading: mark the superseded
      // transition so startYouTube still starts playback (the mute fade sets the level).
      if (this.activeAbort && !this.activeAbort.aborted) this.activeAbort.supersededByMute = true;
      const signal = this.beginTransition();
      const active = this.getActiveProvider();
      const fadeMs = this.smoothFadeEnabled ? 350 : 0;
      await fadeVolume(
        () => active.getVolume(),
        (v) => active.setVolume(v),
        this.getEffectiveVolume(),
        fadeMs,
        signal
      );
      if (!signal.aborted) this.isTransitioning = false;
    } else {
      this.getActiveProvider().setVolume(this.getEffectiveVolume());
    }
    this.emit();
  }

  public setSmoothFadeEnabled(enabled: boolean): void {
    this.smoothFadeEnabled = enabled;
    this.emit();
  }

  public setFadeDurationMs(ms: number): void {
    this.fadeDurationMs = Math.max(500, Math.min(5000, ms));
    this.emit();
  }

  public async stopAll(): Promise<void> {
    const signal = this.beginTransition();
    this.isTransitioning = true;
    this.emit();

    try {
      const active = this.getActiveProvider();
      if (active.isPlaying() && active.getVolume() > 0) {
        await fadeVolume(
          () => active.getVolume(),
          (v) => active.setVolume(v),
          0,
          450,
          signal
        );
      }
      this.defaultProvider.setVolume(0);
      this.defaultProvider.pause();
      this.youtubeProvider.setVolume(0);
      this.youtubeProvider.pause();
      this.mediaSession.setKeepAlive(false);
    } finally {
      this.hasStarted = false;
      this.endTransition(signal);
    }
  }

  /**
   * Stops everything and forgets the signed-in user's queue / now-playing info, so the next
   * account on a shared device never resumes (or sees) the previous user's playlist.
   */
  public async resetForSignOut(): Promise<void> {
    await this.stopAll();
    this.youtubeProvider.resetSession();
    this.activeProviderId = 'default';
    this.emit();
  }

  // --- Synthesized Web Audio SFX (Start Chime & Pomodoro Completion Chime) ---

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.audioCtx) {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (Ctx) {
        this.audioCtx = new Ctx();
      }
    }
    if (this.audioCtx && this.audioCtx.state === 'suspended') {
      this.audioCtx.resume().catch(() => {});
    }
    return this.audioCtx;
  }

  public playStartChime(): void {
    if (this.muted || this.masterVolume <= 0) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    try {
      const now = ctx.currentTime;
      const gainScale = Math.max(0.15, this.masterVolume / 100) * 0.22;

      const notes = [
        { freq: 587.33, delay: 0.0, dur: 0.9 },
        { freq: 880.0, delay: 0.11, dur: 0.95 },
        { freq: 1174.66, delay: 0.22, dur: 1.05 },
      ];

      for (const n of notes) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(n.freq, now + n.delay);

        gain.gain.setValueAtTime(0.0001, now + n.delay);
        gain.gain.exponentialRampToValueAtTime(
          gainScale * 0.55,
          now + n.delay + 0.025
        );
        gain.gain.exponentialRampToValueAtTime(0.0001, now + n.delay + n.dur);

        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + n.delay);
        osc.stop(now + n.delay + n.dur + 0.05);
      }

      const bubbleOsc = ctx.createOscillator();
      const bubbleGain = ctx.createGain();
      bubbleOsc.type = 'sine';
      bubbleOsc.frequency.setValueAtTime(310, now + 0.06);
      bubbleOsc.frequency.exponentialRampToValueAtTime(740, now + 0.19);

      bubbleGain.gain.setValueAtTime(0.0001, now + 0.06);
      bubbleGain.gain.exponentialRampToValueAtTime(
        gainScale * 0.45,
        now + 0.09
      );
      bubbleGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.21);

      bubbleOsc.connect(bubbleGain);
      bubbleGain.connect(ctx.destination);
      bubbleOsc.start(now + 0.06);
      bubbleOsc.stop(now + 0.23);
    } catch {
      // Ignore Web Audio errors
    }
  }

  public playCompletionChime(): void {
    if (this.muted || this.masterVolume <= 0) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    try {
      const now = ctx.currentTime;
      const gainScale = Math.max(0.15, this.masterVolume / 100) * 0.2;
      const notes = [523.25, 659.25];

      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + idx * 0.16);

        gain.gain.setValueAtTime(0.0001, now + idx * 0.16);
        gain.gain.exponentialRampToValueAtTime(gainScale, now + idx * 0.16 + 0.03);
        gain.gain.exponentialRampToValueAtTime(
          0.0001,
          now + idx * 0.16 + 0.55
        );

        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + idx * 0.16);
        osc.stop(now + idx * 0.16 + 0.6);
      });
    } catch {
      // Ignore Web Audio errors
    }
  }

  public getPresets() {
    return CURATED_YOUTUBE_PRESETS;
  }
}

export const musicEngine = new MusicEngine();
