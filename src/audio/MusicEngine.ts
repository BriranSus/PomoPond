import { DefaultProvider } from './providers/DefaultProvider';
import {
  CURATED_YOUTUBE_PRESETS,
  parseYouTubeUrl,
  YouTubeProvider,
} from './providers/YouTubeProvider';
import {
  AudioProviderAdapter,
  MusicProvider,
  ParsedYouTubeSource,
  TrackInfo,
} from './types';

export type { MusicProvider, TrackInfo };

export interface FadeAbortSignal {
  aborted: boolean;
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
  youtubeError: string | null;
  hasStarted: boolean;
}

const SOURCE_SWITCH_FADE_MS = 1200;
const TRACK_END_THRESHOLD_SEC = 2.5;
const POLL_INTERVAL_MS = 500;

class MusicEngine {
  private readonly defaultProvider = new DefaultProvider();
  private readonly youtubeProvider = new YouTubeProvider();
  private activeProviderId: MusicProvider = 'default';

  private masterVolume = 45; // 0-100
  private muted = false;
  private smoothFadeEnabled = true;
  private fadeDurationMs = 1500;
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
        this.handleNaturalTrackEnd();
      }
    });

    this.youtubeProvider.onEnded(() => {
      if (this.activeProviderId === 'youtube' && this.hasStarted && !this.isTransitioning) {
        this.handleNaturalTrackEnd();
      }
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

  private beginTransition(): FadeAbortSignal {
    if (this.activeAbort) {
      this.activeAbort.aborted = true;
    }
    const signal: FadeAbortSignal = { aborted: false };
    this.activeAbort = signal;
    return signal;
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

    // Reset ending guard once we're safely back near the start of a track
    if (info.durationSec > 0 && info.durationSec - info.currentTimeSec > 4) {
      this.endingGuard = false;
    }

    // Track-to-track smooth transition when within 2.5s of ending
    if (
      this.hasStarted &&
      playing &&
      !this.isTransitioning &&
      !this.endingGuard &&
      info.durationSec > 10 &&
      info.durationSec - info.currentTimeSec <= TRACK_END_THRESHOLD_SEC &&
      info.durationSec - info.currentTimeSec > 0
    ) {
      // Only auto-advance YouTube if it's a playlist (single live streams/videos have duration 0 or replay cleanly)
      if (this.activeProviderId === 'default' || active.hasPlaylist()) {
        this.endingGuard = true;
        void this.next();
      }
    }

    this.emit();
  }

  private async handleNaturalTrackEnd(): Promise<void> {
    if (this.endingGuard) return;
    this.endingGuard = true;

    const signal = this.beginTransition();
    this.isTransitioning = true;
    this.emit();

    try {
      const active = this.getActiveProvider();
      const targetVol = this.getEffectiveVolume();
      const fadeMs = this.smoothFadeEnabled ? this.fadeDurationMs : 0;

      active.setVolume(0);
      await active.next();
      if (signal.aborted) return;

      await fadeVolume(
        () => active.getVolume(),
        (v) => active.setVolume(v),
        targetVol,
        fadeMs,
        signal
      );
    } finally {
      if (!signal.aborted) {
        this.isTransitioning = false;
        this.endingGuard = false;
        this.emit();
      }
    }
  }

  public attachYouTubeContainer(el: HTMLElement | null): void {
    this.youtubeProvider.attachContainer(el);
  }

  public getSnapshot(): MusicEngineSnapshot {
    const active = this.getActiveProvider();
    return {
      activeProvider: this.activeProviderId,
      track: active.getTrackInfo(),
      isPlaying: active.isPlaying(),
      isTransitioning: this.isTransitioning,
      masterVolume: this.masterVolume,
      muted: this.muted,
      smoothFadeEnabled: this.smoothFadeEnabled,
      fadeDurationMs: this.fadeDurationMs,
      youtubeError: this.youtubeProvider.getLastError(),
      hasStarted: this.hasStarted,
    };
  }

  public subscribe(cb: (snap: MusicEngineSnapshot) => void): () => void {
    this.listeners.add(cb);
    cb(this.getSnapshot());
    return () => this.listeners.delete(cb);
  }

  private emit(): void {
    const snap = this.getSnapshot();
    for (const cb of this.listeners) cb(snap);
  }

  /**
   * Hydrates persisted preferences (from Supabase profiles.music_preferences or local prefs).
   */
  public applyPreferences(opts: {
    preferredProvider?: MusicProvider;
    masterVolume?: number;
    muted?: boolean;
    fadeDurationMs?: number;
    smoothFadeEnabled?: boolean;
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
    if (opts.preferredProvider && !this.hasStarted) {
      this.activeProviderId = opts.preferredProvider;
    }

    if (!this.isTransitioning) {
      this.getActiveProvider().setVolume(this.getEffectiveVolume());
    }
    this.emit();
  }

  /**
   * Called from "Click to Start" user gesture — unlocks Web Audio, plays water chime,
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
    } finally {
      if (!signal.aborted) {
        this.isTransitioning = false;
        this.emit();
      }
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
    } finally {
      if (!signal.aborted) {
        this.isTransitioning = false;
        this.emit();
      }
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
    } finally {
      if (!signal.aborted) {
        this.isTransitioning = false;
        this.emit();
      }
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
   * Switches between Default OST and YouTube with smooth 1200ms fade-out -> pause -> fade-in.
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
    this.endingGuard = false;
    this.emit();

    try {
      const outgoing = this.getProvider(this.activeProviderId);
      const incoming = this.getProvider(nextProviderId);
      const fadeMs = this.smoothFadeEnabled
        ? Math.max(SOURCE_SWITCH_FADE_MS, Math.min(this.fadeDurationMs, 3000))
        : 0;

      // 1. Fade out active provider to 0, then pause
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

      // 2. Switch pointer, start incoming at volume 0, fade up to masterVolume
      this.activeProviderId = nextProviderId;
      this.emit();

      incoming.setVolume(0);
      await incoming.play();
      if (signal.aborted) return;

      await fadeVolume(
        () => incoming.getVolume(),
        (v) => incoming.setVolume(v),
        this.getEffectiveVolume(),
        fadeMs,
        signal
      );
    } finally {
      if (!signal.aborted) {
        this.isTransitioning = false;
        this.emit();
      }
    }
  }

  /**
   * Loads and plays a YouTube / YouTube Music URL or preset with smooth cross-provider fade.
   */
  public async playYouTubeUrl(
    rawUrl: string,
    label?: string
  ): Promise<{ ok: boolean; error?: string; parsed?: ParsedYouTubeSource }> {
    const parsed = parseYouTubeUrl(rawUrl);
    if (!parsed) {
      return {
        ok: false,
        error:
          'Please paste a valid YouTube or YouTube Music video/playlist link.',
      };
    }

    this.hasStarted = true;
    this.ensurePoller();

    const signal = this.beginTransition();
    this.isTransitioning = true;
    this.endingGuard = false;
    this.emit();

    try {
      const outgoing = this.getActiveProvider();
      const fadeOutMs = this.smoothFadeEnabled ? SOURCE_SWITCH_FADE_MS : 0;

      if (outgoing.isPlaying() && outgoing.getVolume() > 0) {
        await fadeVolume(
          () => outgoing.getVolume(),
          (v) => outgoing.setVolume(v),
          0,
          fadeOutMs,
          signal
        );
        if (signal.aborted) return { ok: false };
      }

      if (this.activeProviderId !== 'youtube') {
        outgoing.setVolume(0);
        outgoing.pause();
        this.activeProviderId = 'youtube';
      }

      this.youtubeProvider.setVolume(0);
      await this.youtubeProvider.loadSource(parsed, label);
      if (signal.aborted) return { ok: false };

      this.emit();

      const fadeInMs = this.smoothFadeEnabled
        ? Math.max(SOURCE_SWITCH_FADE_MS, Math.min(this.fadeDurationMs, 3000))
        : 0;

      await fadeVolume(
        () => this.youtubeProvider.getVolume(),
        (v) => this.youtubeProvider.setVolume(v),
        this.getEffectiveVolume(),
        fadeInMs,
        signal
      );

      return { ok: true, parsed };
    } catch (err) {
      return {
        ok: false,
        error:
          err instanceof Error ? err.message : 'Unable to load YouTube source.',
      };
    } finally {
      if (!signal.aborted) {
        this.isTransitioning = false;
        this.emit();
      }
    }
  }

  public async next(): Promise<void> {
    this.hasStarted = true;
    const signal = this.beginTransition();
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
          Math.min(fadeMs, 1200),
          signal
        );
        if (signal.aborted) return;
      }

      active.setVolume(0);
      await active.next();
      if (signal.aborted) return;

      await fadeVolume(
        () => active.getVolume(),
        (v) => active.setVolume(v),
        this.getEffectiveVolume(),
        fadeMs,
        signal
      );
    } finally {
      if (!signal.aborted) {
        this.isTransitioning = false;
        this.endingGuard = false;
        this.emit();
      }
    }
  }

  public async previous(): Promise<void> {
    this.hasStarted = true;
    const signal = this.beginTransition();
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
          Math.min(fadeMs, 1000),
          signal
        );
        if (signal.aborted) return;
      }

      active.setVolume(0);
      await active.previous();
      if (signal.aborted) return;

      await fadeVolume(
        () => active.getVolume(),
        (v) => active.setVolume(v),
        this.getEffectiveVolume(),
        fadeMs,
        signal
      );
    } finally {
      if (!signal.aborted) {
        this.isTransitioning = false;
        this.endingGuard = false;
        this.emit();
      }
    }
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
    } else {
      this.getActiveProvider().setVolume(this.getEffectiveVolume());
    }
    this.emit();
  }

  public toggleMute(): void {
    void this.setMuted(!this.muted);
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
    this.hasStarted = false;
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
    } finally {
      if (!signal.aborted) {
        this.isTransitioning = false;
        this.emit();
      }
    }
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
