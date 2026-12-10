import { LoopMode, MusicProvider, TrackInfo } from '../types';
import { AdvanceAction } from './playbackQueue';

export type { LoopMode, MusicProvider, TrackInfo, AdvanceAction };

export interface QueueInfo {
  /** Custom playlist id currently loaded (null for ad-hoc queues / OST) */
  sourceId: string | null;
  /** 0-based position in playback order (-1 when unknown) */
  position: number;
  length: number;
  /** Queue key of the track that is playing (playlist entry id for custom playlists) */
  currentKey: string | null;
}

export interface AudioProviderAdapter {
  readonly id: MusicProvider;
  play(): Promise<void>;
  pause(): void;
  /**
   * Moves to the next track. `auto` is true when triggered by the current track ending.
   * Resolves false when there is nothing to play next (playback should stop).
   */
  next(auto: boolean): Promise<boolean>;
  previous(): Promise<void>;
  /** What an automatic (end-of-track) advance would do with the current loop mode. */
  peekAutoAdvance(): AdvanceAction;
  setLoopMode(mode: LoopMode): void;
  setShuffle(on: boolean): void;
  supportsShuffle(): boolean;
  getQueueInfo(): QueueInfo;
  getVolume(): number; // 0-100
  setVolume(vol: number): void; // 0-100
  isPlaying(): boolean;
  getTrackInfo(): TrackInfo;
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
