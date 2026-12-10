import { MusicProvider, TrackInfo } from '../types';

export type { MusicProvider, TrackInfo };

export interface AudioProviderAdapter {
  readonly id: MusicProvider;
  play(): Promise<void>;
  pause(): void;
  next(): Promise<void>;
  previous(): Promise<void>;
  getVolume(): number; // 0-100
  setVolume(vol: number): void; // 0-100
  isPlaying(): boolean;
  getTrackInfo(): TrackInfo;
  hasPlaylist(): boolean;
  onEnded(cb: () => void): () => void;
  onStateChange(cb: () => void): () => void;
  destroy(): void;
}

export interface ParsedYouTubeSource {
  url: string;
  videoId?: string;
  listId?: string;
}

export interface YouTubePreset {
  id: string;
  name: string;
  subtitle: string;
  url: string;
  videoId?: string;
  listId?: string;
}
