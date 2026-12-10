import { AdvanceAction, AudioProviderAdapter, LoopMode, QueueInfo, TrackInfo } from '../types';

const LORELEI_CHANCE = 0.1;

export class DefaultProvider implements AudioProviderAdapter {
  public readonly id = 'default' as const;

  private audio: HTMLAudioElement | null = null;
  private tracksChecked = false;
  private ostAvailable = false;
  private loreleiAvailable = false;
  private currentTrackFile: 'ost.mp3' | 'lorelei.mp3' = 'ost.mp3';
  private volume = 45; // 0-100
  private loopMode: LoopMode = 'playlist';
  private endedListeners = new Set<() => void>();
  private stateListeners = new Set<() => void>();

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

  private async ensureTracksChecked(): Promise<void> {
    if (this.tracksChecked || typeof window === 'undefined') return;
    this.tracksChecked = true;
    const [ostOk, loreleiOk] = await Promise.all([
      this.checkTrackAvailable(this.getTrackUrl('ost.mp3')),
      this.checkTrackAvailable(this.getTrackUrl('lorelei.mp3')),
    ]);
    this.ostAvailable = ostOk;
    this.loreleiAvailable = loreleiOk;
  }

  private rollTrackFile(): 'ost.mp3' | 'lorelei.mp3' | null {
    if (this.ostAvailable && this.loreleiAvailable) {
      return Math.random() < LORELEI_CHANCE ? 'lorelei.mp3' : 'ost.mp3';
    }
    if (this.ostAvailable) return 'ost.mp3';
    if (this.loreleiAvailable) return 'lorelei.mp3';
    return null;
  }

  private ensureAudioElement(trackFile: 'ost.mp3' | 'lorelei.mp3'): HTMLAudioElement {
    if (!this.audio) {
      const el = new Audio(this.getTrackUrl(trackFile));
      el.loop = false;
      el.preload = 'auto';
      el.volume = this.volume / 100;

      el.addEventListener('error', () => {
        if (this.currentTrackFile === 'lorelei.mp3') {
          this.loreleiAvailable = false;
        } else {
          this.ostAvailable = false;
        }
        this.emitState();
      });

      el.addEventListener('play', () => this.emitState());
      el.addEventListener('pause', () => this.emitState());
      el.addEventListener('loadedmetadata', () => this.emitState());
      el.addEventListener('ended', () => {
        this.emitState();
        for (const cb of this.endedListeners) cb();
      });

      this.audio = el;
    }
    return this.audio;
  }

  private emitState(): void {
    for (const cb of this.stateListeners) cb();
  }

  public async play(): Promise<void> {
    await this.ensureTracksChecked();
    if (!this.ostAvailable && !this.loreleiAvailable) return;

    if (!this.audio) {
      const picked = this.rollTrackFile();
      if (!picked) return;
      this.currentTrackFile = picked;
      this.ensureAudioElement(picked);
    }

    if (!this.audio) return;
    this.audio.volume = Math.max(0, Math.min(1, this.volume / 100));
    try {
      await this.audio.play();
    } catch {
      // Autoplay blocked or interrupted — handled cleanly
    }
    this.emitState();
  }

  public pause(): void {
    if (this.audio && !this.audio.paused) {
      this.audio.pause();
    }
    this.emitState();
  }

  public setLoopMode(mode: LoopMode): void {
    this.loopMode = mode;
  }

  /** The OST already rotates randomly, so shuffle is not applicable. */
  public setShuffle(_on: boolean): void {
    // no-op
  }

  public supportsShuffle(): boolean {
    return false;
  }

  public getQueueInfo(): QueueInfo {
    return { sourceId: null, position: -1, length: 0, currentKey: null };
  }

  public peekAutoAdvance(): AdvanceAction {
    if (this.loopMode === 'one') return 'replay';
    if (this.loopMode === 'off') return 'stop';
    return 'next';
  }

  private async restartCurrent(): Promise<void> {
    if (!this.audio) return;
    this.audio.currentTime = 0;
    this.audio.volume = Math.max(0, Math.min(1, this.volume / 100));
    try {
      await this.audio.play();
    } catch {
      // Ignore play interruption
    }
    this.emitState();
  }

  public async next(auto: boolean): Promise<boolean> {
    if (auto) {
      const action = this.peekAutoAdvance();
      if (action === 'stop') return false;
      if (action === 'replay' && this.audio) {
        await this.restartCurrent();
        return true;
      }
    }

    await this.ensureTracksChecked();
    const picked = this.rollTrackFile();
    if (!picked) return false;
    this.currentTrackFile = picked;

    const el = this.ensureAudioElement(picked);
    const nextUrl = this.getTrackUrl(picked);
    if (!el.src.endsWith(nextUrl)) {
      el.src = nextUrl;
    }
    el.currentTime = 0;
    el.volume = Math.max(0, Math.min(1, this.volume / 100));
    try {
      await el.play();
    } catch {
      // Ignore play interruption
    }
    this.emitState();
    return true;
  }

  public async previous(): Promise<void> {
    // Restart current track if past 3 seconds (or when looping one), otherwise roll a fresh track
    if (this.audio && (this.audio.currentTime > 3 || this.loopMode === 'one')) {
      await this.restartCurrent();
      return;
    }
    await this.next(false);
  }

  public getVolume(): number {
    return this.volume;
  }

  public setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(100, vol));
    if (this.audio) {
      this.audio.volume = this.volume / 100;
    }
  }

  public isPlaying(): boolean {
    return Boolean(this.audio && !this.audio.paused && !this.audio.ended);
  }

  public getTrackInfo(): TrackInfo {
    const durationSec =
      this.audio && Number.isFinite(this.audio.duration) ? this.audio.duration : 0;
    const currentTimeSec =
      this.audio && Number.isFinite(this.audio.currentTime)
        ? this.audio.currentTime
        : 0;
    const title = this.currentTrackFile === 'lorelei.mp3' ? 'Lorelei' : 'PomoPond OST';

    return {
      title,
      source: 'default',
      durationSec,
      currentTimeSec,
      artist: 'PomoPond Original Soundtrack',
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
    if (this.audio) {
      this.audio.pause();
      this.audio.src = '';
      this.audio = null;
    }
    this.endedListeners.clear();
    this.stateListeners.clear();
  }
}
