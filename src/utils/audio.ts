/**
 * PomoPond AudioManager
 * - Unlocks Web Audio & HTML5 Audio cleanly on the "Click to Start" user gesture
 * - Synthesizes a soft water-chime + bubble SFX on start and Pomodoro completion
 * - Loops background OST from `${BASE_URL}audio/ost.mp3` when present (handles missing file gracefully)
 */

const LORELEI_CHANCE = 0.1;

class AudioManager {
  private audioCtx: AudioContext | null = null;
  private bgm: HTMLAudioElement | null = null;
  private tracksChecked = false;
  private ostAvailable = false;
  private loreleiAvailable = false;
  private started = false;
  private muted = false;
  private volume = 0.45;
  private fadeTimer: number | null = null;

  constructor() {
    this.muted = false;
    this.volume = 0.45;
  }

  private getTrackUrl(filename: string): string {
    const base = import.meta.env.BASE_URL || '/';
    return `${base}audio/${filename}`;
  }

  private async checkTrackAvailable(url: string): Promise<boolean> {
    try {
      const res = await fetch(url, { method: 'HEAD' });
      const ct = res.headers.get('content-type') || '';
      return (
        res.ok &&
        !ct.includes('text/html') &&
        (ct.includes('audio') || ct.includes('octet-stream') || ct === '')
      );
    } catch {
      return false;
    }
  }

  private pickNextTrackUrl(): string | null {
    if (this.loreleiAvailable && this.ostAvailable) {
      return Math.random() < LORELEI_CHANCE
        ? this.getTrackUrl('lorelei.mp3')
        : this.getTrackUrl('ost.mp3');
    }
    if (this.ostAvailable) return this.getTrackUrl('ost.mp3');
    if (this.loreleiAvailable) return this.getTrackUrl('lorelei.mp3');
    return null;
  }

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

  public initPreferences(muted: boolean, volume: number): void {
    this.muted = muted;
    this.volume = Math.max(0, Math.min(1, volume));
    this.applyBgmState();
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public getVolume(): number {
    return this.volume;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    this.applyBgmState();
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    this.applyBgmState();
    return this.muted;
  }

  public setVolume(volume: number): void {
    this.volume = Math.max(0, Math.min(1, volume));
    if (this.volume > 0 && this.muted) {
      this.muted = false;
    }
    this.applyBgmState();
  }

  private clearFade(): void {
    if (this.fadeTimer !== null) {
      window.clearInterval(this.fadeTimer);
      this.fadeTimer = null;
    }
  }

  /** Ramps the OST volume up from silence so playback never starts abruptly. */
  private fadeInBgm(durationMs = 3000): void {
    if (!this.bgm) return;
    this.clearFade();
    const audio = this.bgm;
    const t0 = performance.now();
    audio.volume = 0;
    this.fadeTimer = window.setInterval(() => {
      const k = Math.min(1, (performance.now() - t0) / durationMs);
      audio.volume = (this.muted ? 0 : this.volume) * k * k;
      if (k >= 1) this.clearFade();
    }, 50);
  }

  private applyBgmState(): void {
    if (!this.bgm) return;
    this.clearFade();
    this.bgm.volume = this.muted ? 0 : this.volume;
    this.bgm.muted = this.muted;

    if (this.started && (this.ostAvailable || this.loreleiAvailable)) {
      if (this.muted || this.volume <= 0) {
        if (!this.bgm.paused) {
          this.bgm.pause();
        }
      } else if (this.bgm.paused) {
        this.fadeInBgm();
        this.bgm.play().catch(() => {});
      }
    }
  }

  /**
   * Called directly from the "Click to Start" user gesture.
   * Plays the soft water-chime + bubble SFX and begins looping the OST if present.
   */
  public async unlockAndStart(): Promise<void> {
    this.started = true;
    this.ensureContext();
    this.playStartChime();
    await this.startOstIfAvailable();
  }

  private async startOstIfAvailable(): Promise<void> {
    if (typeof window === 'undefined') return;

    if (!this.tracksChecked) {
      this.tracksChecked = true;
      const [ostOk, loreleiOk] = await Promise.all([
        this.checkTrackAvailable(this.getTrackUrl('ost.mp3')),
        this.checkTrackAvailable(this.getTrackUrl('lorelei.mp3')),
      ]);
      this.ostAvailable = ostOk;
      this.loreleiAvailable = loreleiOk;
    }

    const initialUrl = this.pickNextTrackUrl();
    if (!initialUrl) return;

    if (!this.bgm) {
      const audio = new Audio(initialUrl);
      audio.loop = false;
      audio.preload = 'auto';
      audio.addEventListener('error', () => {
        if (audio.src.includes('lorelei.mp3')) {
          this.loreleiAvailable = false;
        } else {
          this.ostAvailable = false;
        }
      });
      audio.addEventListener('ended', () => {
        if (!this.started || this.muted || this.volume <= 0) return;
        const nextUrl = this.pickNextTrackUrl();
        if (!nextUrl) return;
        audio.src = nextUrl;
        audio.currentTime = 0;
        this.fadeInBgm();
        audio.play().catch(() => {});
      });
      this.bgm = audio;
    } else if (this.bgm.paused && this.bgm.currentTime === 0) {
      this.bgm.src = initialUrl;
    }

    // Starts playback (with a gentle volume fade-in) when not muted
    this.applyBgmState();
  }

  /**
   * Soft water-chime + gentle rising bubble effect on "Click to Start".
   */
  public playStartChime(): void {
    if (this.muted || this.volume <= 0) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    try {
      const now = ctx.currentTime;
      const gainScale = Math.max(0.15, this.volume) * 0.22;

      // Delicate harmonic water-chime triad (D5 -> A5 -> F#6)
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
        gain.gain.exponentialRampToValueAtTime(gainScale * 0.55, now + n.delay + 0.025);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + n.delay + n.dur);

        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + n.delay);
        osc.stop(now + n.delay + n.dur + 0.05);
      }

      // Subtle rising water bubble bloop
      const bubbleOsc = ctx.createOscillator();
      const bubbleGain = ctx.createGain();
      bubbleOsc.type = 'sine';
      bubbleOsc.frequency.setValueAtTime(310, now + 0.06);
      bubbleOsc.frequency.exponentialRampToValueAtTime(740, now + 0.19);

      bubbleGain.gain.setValueAtTime(0.0001, now + 0.06);
      bubbleGain.gain.exponentialRampToValueAtTime(gainScale * 0.45, now + 0.09);
      bubbleGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.21);

      bubbleOsc.connect(bubbleGain);
      bubbleGain.connect(ctx.destination);
      bubbleOsc.start(now + 0.06);
      bubbleOsc.stop(now + 0.23);
    } catch {
      // Ignore audio errors
    }
  }

  /**
   * Gentle workplace-friendly chime for Pomodoro / break completion.
   */
  public playCompletionChime(): void {
    if (this.muted || this.volume <= 0) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    try {
      const now = ctx.currentTime;
      const gainScale = Math.max(0.15, this.volume) * 0.2;
      const notes = [523.25, 659.25]; // C5 -> E5

      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + idx * 0.16);

        gain.gain.setValueAtTime(0.0001, now + idx * 0.16);
        gain.gain.exponentialRampToValueAtTime(gainScale, now + idx * 0.16 + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.16 + 0.55);

        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + idx * 0.16);
        osc.stop(now + idx * 0.16 + 0.6);
      });
    } catch {
      // Ignore audio errors
    }
  }

  public stopBgm(): void {
    this.started = false;
    this.clearFade();
    if (this.bgm && !this.bgm.paused) {
      this.bgm.pause();
      this.bgm.currentTime = 0;
    }
  }
}

export const audioManager = new AudioManager();
