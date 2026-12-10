/**
 * Hardware media key support (keyboard / headset Play, Pause, Next, Previous) via the
 * Media Session API. Every call is guarded so unsupported browsers never throw.
 *
 * YouTube audio plays inside a cross-origin iframe, which the browser does not treat as
 * this page's media. While YouTube is active we therefore play a silent, looping audio
 * element in the top-level page so the OS keeps routing media keys to PomoPond.
 */

export interface MediaSessionHandlers {
  play: () => void;
  pause: () => void;
  previous: () => void;
  next: () => void;
}

export interface MediaSessionTrack {
  title: string;
  artist?: string;
  artwork?: string;
}

function isSupported(): boolean {
  return typeof navigator !== 'undefined' && 'mediaSession' in navigator;
}

function appIconUrl(): string {
  try {
    return new URL(`${import.meta.env.BASE_URL}pomopond-icon.png`, window.location.href).href;
  } catch {
    return '';
  }
}

/** Builds a 1-second silent 8 kHz / 8-bit mono WAV file. */
function createSilentWavUrl(): string | null {
  if (typeof Blob === 'undefined' || typeof URL === 'undefined' || !URL.createObjectURL) {
    return null;
  }
  const sampleRate = 8000;
  const numSamples = sampleRate;
  const buffer = new ArrayBuffer(44 + numSamples);
  const view = new DataView(buffer);
  const writeAscii = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i));
  };
  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + numSamples, true);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate, true); // byte rate
  view.setUint16(32, 1, true); // block align
  view.setUint16(34, 8, true); // bits per sample
  writeAscii(36, 'data');
  view.setUint32(40, numSamples, true);
  for (let i = 0; i < numSamples; i++) view.setUint8(44 + i, 128); // 8-bit silence
  return URL.createObjectURL(new Blob([buffer], { type: 'audio/wav' }));
}

export class MediaSessionController {
  private handlersRegistered = false;
  private lastMetadataKey = '';
  private lastPlaybackState: MediaSessionPlaybackState | '' = '';
  private keepAliveEl: HTMLAudioElement | null = null;
  private keepAliveWanted = false;

  public registerHandlers(handlers: MediaSessionHandlers): void {
    if (!isSupported() || this.handlersRegistered) return;
    this.handlersRegistered = true;
    const bindings: Array<[MediaSessionAction, () => void]> = [
      ['play', handlers.play],
      ['pause', handlers.pause],
      ['previoustrack', handlers.previous],
      ['nexttrack', handlers.next],
    ];
    for (const [action, handler] of bindings) {
      try {
        navigator.mediaSession.setActionHandler(action, () => handler());
      } catch {
        // Action not supported by this browser
      }
    }
  }

  public update(track: MediaSessionTrack, playing: boolean): void {
    if (!isSupported()) return;

    const artwork = track.artwork || appIconUrl();
    const key = `${track.title}\u0000${track.artist ?? ''}\u0000${artwork}`;
    if (key !== this.lastMetadataKey && typeof MediaMetadata !== 'undefined') {
      this.lastMetadataKey = key;
      try {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: track.title,
          artist: track.artist ?? 'PomoPond',
          album: 'PomoPond',
          artwork: artwork ? [{ src: artwork, sizes: '320x180' }] : [],
        });
      } catch {
        // Ignore invalid metadata
      }
    }

    const state: MediaSessionPlaybackState = playing ? 'playing' : 'paused';
    if (state !== this.lastPlaybackState) {
      this.lastPlaybackState = state;
      try {
        navigator.mediaSession.playbackState = state;
      } catch {
        // Ignore
      }
    }
  }

  /** Holds the page's media session while YouTube (iframe) audio is playing. */
  public setKeepAlive(on: boolean): void {
    if (!isSupported() || typeof Audio === 'undefined') return;
    // Retry play() if a previous attempt was blocked; otherwise only act on changes.
    if (on === this.keepAliveWanted && !(on && this.keepAliveEl?.paused)) return;
    this.keepAliveWanted = on;

    if (on) {
      if (!this.keepAliveEl) {
        const url = createSilentWavUrl();
        if (!url) return;
        const el = new Audio(url);
        el.loop = true;
        el.preload = 'auto';
        this.keepAliveEl = el;
      }
      this.keepAliveEl.play().catch(() => {
        // Autoplay restrictions: media keys still work once the user interacts again
      });
    } else if (this.keepAliveEl && !this.keepAliveEl.paused) {
      this.keepAliveEl.pause();
    }
  }
}
