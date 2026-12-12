import { LoopMode } from '../types';

export interface QueueTrack {
  /** Stable entry key (playlist entry id, or a generated id for ad-hoc queues) */
  key: string;
  videoId: string;
  title: string;
  channel?: string;
  thumbnail?: string;
}

/** What advancing would do: replay current, go to next, wrap to start, or stop. */
export type AdvanceAction = 'replay' | 'next' | 'wrap' | 'stop';

/**
 * Pure playback queue with 3-mode loop and non-repeating Fisher-Yates shuffle.
 *
 * - `order` is a permutation of track indices; `pos` points into it.
 * - Shuffle ON keeps the current track first and shuffles the rest, so Next/Previous walk
 *   the shuffled order without immediately repeating the current song.
 * - Shuffle OFF restores the original order positioned at the current track.
 * - When the playing track is removed from the underlying playlist it stays "orphaned" as
 *   the current track until the next navigation, so playback is never interrupted.
 */
export class PlaybackQueue {
  private tracks: QueueTrack[] = [];
  private order: number[] = [];
  private pos = -1;
  private shuffled = false;
  private sourceId: string | null = null;
  private orphan: QueueTrack | null = null;

  constructor(private readonly rng: () => number = Math.random) {}

  public load(
    tracks: QueueTrack[],
    startIndex = 0,
    shuffled = false,
    sourceId: string | null = null
  ): QueueTrack | null {
    this.tracks = [...tracks];
    this.sourceId = sourceId;
    this.shuffled = shuffled;
    this.orphan = null;
    if (this.tracks.length === 0) {
      this.order = [];
      this.pos = -1;
      return null;
    }
    const start = Math.max(0, Math.min(this.tracks.length - 1, startIndex));
    if (shuffled) {
      this.order = this.shuffledOrderStartingWith(start);
      this.pos = 0;
    } else {
      this.order = this.identityOrder();
      this.pos = start;
    }
    return this.current();
  }

  public clear(): void {
    this.load([], 0, this.shuffled, null);
  }

  public current(): QueueTrack | null {
    if (this.orphan) return this.orphan;
    if (this.pos < 0 || this.pos >= this.order.length) return null;
    return this.tracks[this.order[this.pos]] ?? null;
  }

  public get length(): number {
    return this.tracks.length;
  }

  /** 0-based position of the current track in playback order (-1 when none). */
  public get position(): number {
    return this.orphan ? -1 : this.pos;
  }

  public getSourceId(): string | null {
    return this.sourceId;
  }

  public isShuffled(): boolean {
    return this.shuffled;
  }

  public setShuffle(on: boolean): void {
    if (on === this.shuffled) return;
    this.shuffled = on;
    if (this.tracks.length === 0) return;

    if (this.orphan) {
      // No current index in the list: just re-derive the order and stay "before" it.
      const nextIndex = this.order[Math.max(0, this.pos + 1)] ?? 0;
      this.order = on ? this.shuffledOrderStartingWith(nextIndex) : this.identityOrder();
      this.pos = (on ? 0 : nextIndex) - 1;
      return;
    }

    const currentIndex = this.order[this.pos] ?? 0;
    if (on) {
      this.order = this.shuffledOrderStartingWith(currentIndex);
      this.pos = 0;
    } else {
      this.order = this.identityOrder();
      this.pos = currentIndex;
    }
  }

  public peekAdvance(loopMode: LoopMode, auto: boolean): AdvanceAction {
    if (this.tracks.length === 0) {
      return auto && loopMode === 'one' && this.orphan ? 'replay' : 'stop';
    }
    if (auto && loopMode === 'one') return 'replay';
    if (this.pos < this.order.length - 1) return 'next';
    if (loopMode === 'playlist' || loopMode === 'one') return 'wrap';
    // Loop off: natural end stops; an explicit Next press wraps to the first track.
    return auto ? 'stop' : 'wrap';
  }

  /** Moves forward according to the loop mode. Returns the new current track, or null to stop. */
  public advance(loopMode: LoopMode, auto: boolean): QueueTrack | null {
    const action = this.peekAdvance(loopMode, auto);
    switch (action) {
      case 'replay':
        return this.current();
      case 'next':
        this.pos += 1;
        this.orphan = null;
        return this.current();
      case 'wrap': {
        const lastIndex = this.orphan ? -1 : this.order[this.pos];
        if (this.shuffled && this.tracks.length > 1) {
          this.order = this.shuffledOrderAvoidingFirst(lastIndex);
        }
        this.pos = 0;
        this.orphan = null;
        return this.current();
      }
      case 'stop':
      default:
        return null;
    }
  }

  /** Moves back one track; at the start it wraps (loop on) or restarts the first track. */
  public retreat(loopMode: LoopMode): QueueTrack | null {
    if (this.tracks.length === 0) return this.current();
    if (this.orphan) {
      this.orphan = null;
      this.pos = Math.max(0, this.pos);
      return this.current();
    }
    if (this.pos > 0) {
      this.pos -= 1;
    } else if (loopMode !== 'off' && this.order.length > 1) {
      this.pos = this.order.length - 1;
    }
    return this.current();
  }

  /**
   * Replaces the tracks (e.g. the active playlist was edited) while keeping the current track.
   */
  public replaceTracks(tracks: QueueTrack[]): void {
    const current = this.current();
    const oldTracks = this.tracks;
    const oldTrackIndex = this.orphan ? -1 : (this.order[this.pos] ?? -1);
    this.tracks = [...tracks];

    if (this.tracks.length === 0) {
      this.order = [];
      this.pos = -1;
      this.orphan = current;
      return;
    }

    const newIndex = current ? this.tracks.findIndex((t) => t.key === current.key) : -1;

    if (this.shuffled) {
      this.replaceShuffled(oldTracks, current, newIndex);
      return;
    }

    if (newIndex >= 0) {
      this.orphan = null;
      this.order = this.identityOrder();
      this.pos = newIndex;
      return;
    }

    // Current track was removed: keep it playing; Next continues where it used to be.
    this.orphan = current;
    this.order = this.identityOrder();
    const resumeAt = oldTrackIndex < 0 ? 0 : Math.min(oldTrackIndex, this.tracks.length);
    this.pos = resumeAt - 1;
  }

  /**
   * Shuffle-preserving edit: tracks already played in this pass stay played, the upcoming
   * shuffled order keeps its sequence, and newly added tracks are dropped at random spots in
   * the unplayed tail — so an edit never makes recently played songs come up again.
   */
  private replaceShuffled(
    oldTracks: QueueTrack[],
    current: QueueTrack | null,
    newIndex: number
  ): void {
    const indexByKey = new Map(this.tracks.map((t, i) => [t.key, i] as const));
    const toNew = (oldIdx: number): number | undefined => {
      const key = oldTracks[oldIdx]?.key;
      return key === undefined ? undefined : indexByKey.get(key);
    };
    const isDefined = (i: number | undefined): i is number => i !== undefined;

    const played = this.order.slice(0, this.pos + 1).map(toNew).filter(isDefined);
    const upcoming = this.order.slice(this.pos + 1).map(toNew).filter(isDefined);
    const seen = new Set([...played, ...upcoming]);
    for (let i = 0; i < this.tracks.length; i++) {
      if (seen.has(i)) continue;
      upcoming.splice(Math.floor(this.rng() * (upcoming.length + 1)), 0, i);
    }

    if (newIndex >= 0) {
      // The current track must be the last "played" entry (it may have been an orphan that
      // was re-added, in which case it landed in the upcoming list).
      const pi = played.indexOf(newIndex);
      if (pi >= 0) played.splice(pi, 1);
      const ui = upcoming.indexOf(newIndex);
      if (ui >= 0) upcoming.splice(ui, 1);
      played.push(newIndex);
      this.orphan = null;
    } else {
      this.orphan = current;
    }
    this.order = [...played, ...upcoming];
    this.pos = played.length - 1;
  }

  /** Fills in metadata learned while playing (e.g. titles of native YouTube playlist items). */
  public updateTrackMeta(key: string, meta: Partial<Pick<QueueTrack, 'title' | 'channel'>>): void {
    const idx = this.tracks.findIndex((t) => t.key === key);
    if (idx >= 0) {
      this.tracks[idx] = { ...this.tracks[idx], ...meta };
    }
    if (this.orphan && this.orphan.key === key) {
      this.orphan = { ...this.orphan, ...meta };
    }
  }

  /** All tracks in list order (a copy). */
  public getTracks(): QueueTrack[] {
    return [...this.tracks];
  }

  /** Index of the current track in list order (-1 when none or orphaned). */
  public currentIndex(): number {
    if (this.orphan || this.pos < 0) return -1;
    return this.order[this.pos] ?? -1;
  }

  /** Tracks in current playback order (for an "Up next" view or tests). */
  public playbackOrder(): QueueTrack[] {
    return this.order.map((i) => this.tracks[i]);
  }

  // --- helpers -------------------------------------------------------------

  private identityOrder(): number[] {
    return this.tracks.map((_, i) => i);
  }

  private shuffleInPlace(arr: number[]): number[] {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  private shuffledOrderStartingWith(firstIndex: number): number[] {
    const rest = this.identityOrder().filter((i) => i !== firstIndex);
    return [firstIndex, ...this.shuffleInPlace(rest)];
  }

  private shuffledOrderAvoidingFirst(avoidIndex: number): number[] {
    const order = this.shuffleInPlace(this.identityOrder());
    if (order.length > 1 && order[0] === avoidIndex) {
      const swapWith = 1 + Math.floor(this.rng() * (order.length - 1));
      [order[0], order[swapWith]] = [order[swapWith], order[0]];
    }
    return order;
  }
}
