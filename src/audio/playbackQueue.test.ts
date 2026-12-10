import { describe, expect, it } from 'vitest';
import { PlaybackQueue, QueueTrack } from './playbackQueue';

const tracks = (n: number): QueueTrack[] =>
  Array.from({ length: n }, (_, i) => ({
    key: `k${i}`,
    videoId: `video${String(i).padStart(6, '0')}`.slice(0, 11),
    title: `Track ${i}`,
  }));

/** Deterministic PRNG so shuffle tests are reproducible. */
function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

const keys = (q: PlaybackQueue) => q.playbackOrder().map((t) => t.key);

describe('PlaybackQueue loop modes', () => {
  it('loop off: plays through once and stops at the natural end', () => {
    const q = new PlaybackQueue();
    q.load(tracks(3), 0);
    expect(q.advance('off', true)?.key).toBe('k1');
    expect(q.advance('off', true)?.key).toBe('k2');
    expect(q.peekAdvance('off', true)).toBe('stop');
    expect(q.advance('off', true)).toBeNull();
    expect(q.current()?.key).toBe('k2');
  });

  it('loop off: an explicit Next at the end wraps to the first track', () => {
    const q = new PlaybackQueue();
    q.load(tracks(2), 1);
    expect(q.advance('off', false)?.key).toBe('k0');
  });

  it('loop playlist: wraps continuously', () => {
    const q = new PlaybackQueue();
    q.load(tracks(2), 0);
    expect(q.advance('playlist', true)?.key).toBe('k1');
    expect(q.advance('playlist', true)?.key).toBe('k0');
    expect(q.advance('playlist', true)?.key).toBe('k1');
  });

  it('loop one: natural end replays the same track, inside a playlist', () => {
    const q = new PlaybackQueue();
    q.load(tracks(3), 1);
    expect(q.peekAdvance('one', true)).toBe('replay');
    expect(q.advance('one', true)?.key).toBe('k1');
    expect(q.advance('one', true)?.key).toBe('k1');
    // A manual Next still moves on
    expect(q.advance('one', false)?.key).toBe('k2');
  });

  it('loop one: works for a single standalone video', () => {
    const q = new PlaybackQueue();
    q.load(tracks(1), 0);
    expect(q.advance('one', true)?.key).toBe('k0');
    expect(q.peekAdvance('off', true)).toBe('stop');
    expect(q.peekAdvance('playlist', true)).toBe('wrap');
  });

  it('previous: steps back, wraps when looping, restarts first track when off', () => {
    const q = new PlaybackQueue();
    q.load(tracks(3), 1);
    expect(q.retreat('off')?.key).toBe('k0');
    expect(q.retreat('off')?.key).toBe('k0');
    expect(q.retreat('playlist')?.key).toBe('k2');
  });

  it('empty queue never throws', () => {
    const q = new PlaybackQueue();
    expect(q.load([], 0)).toBeNull();
    expect(q.advance('playlist', true)).toBeNull();
    expect(q.retreat('playlist')).toBeNull();
    expect(q.peekAdvance('one', true)).toBe('stop');
  });
});

describe('PlaybackQueue shuffle', () => {
  it('produces a non-repeating permutation starting with the current track', () => {
    const q = new PlaybackQueue(seeded(42));
    q.load(tracks(10), 4);
    q.setShuffle(true);
    const order = keys(q);
    expect(order[0]).toBe('k4');
    expect(new Set(order).size).toBe(10);
    expect(q.current()?.key).toBe('k4');
  });

  it('Next walks the shuffled order without repeating until the end', () => {
    const q = new PlaybackQueue(seeded(7));
    q.load(tracks(8), 0, true);
    const seen = [q.current()!.key];
    for (let i = 0; i < 7; i++) seen.push(q.advance('off', true)!.key);
    expect(new Set(seen).size).toBe(8);
    expect(q.advance('off', true)).toBeNull();
  });

  it('Previous walks back through the shuffled order', () => {
    const q = new PlaybackQueue(seeded(3));
    q.load(tracks(5), 0, true);
    const a = q.current()!.key;
    const b = q.advance('playlist', false)!.key;
    expect(q.retreat('playlist')?.key).toBe(a);
    expect(q.advance('playlist', false)?.key).toBe(b);
  });

  it('reshuffles on wrap without immediately repeating the last track', () => {
    for (let seed = 1; seed < 60; seed++) {
      const q = new PlaybackQueue(seeded(seed));
      q.load(tracks(4), 0, true);
      let last = q.current()!.key;
      for (let i = 0; i < 3; i++) last = q.advance('playlist', true)!.key;
      const afterWrap = q.advance('playlist', true)!.key;
      expect(afterWrap).not.toBe(last);
    }
  });

  it('turning shuffle off restores original order from the current track', () => {
    const q = new PlaybackQueue(seeded(11));
    q.load(tracks(6), 0, true);
    q.advance('playlist', false);
    q.advance('playlist', false);
    const current = q.current()!.key;
    q.setShuffle(false);
    expect(keys(q)).toEqual(['k0', 'k1', 'k2', 'k3', 'k4', 'k5']);
    expect(q.current()?.key).toBe(current);
    const idx = Number(current.slice(1));
    if (idx < 5) expect(q.advance('off', true)?.key).toBe(`k${idx + 1}`);
  });
});

describe('PlaybackQueue live playlist edits', () => {
  it('keeps the current track when tracks are reordered or added', () => {
    const q = new PlaybackQueue();
    const t = tracks(3);
    q.load(t, 1, false, 'pl');
    q.replaceTracks([t[2], t[0], t[1], ...tracks(4).slice(3)]);
    expect(q.current()?.key).toBe('k1');
    expect(q.advance('off', false)?.key).toBe('k3');
  });

  it('keeps playing a removed current track, then continues where it was', () => {
    const q = new PlaybackQueue();
    const t = tracks(4);
    q.load(t, 1, false, 'pl');
    q.replaceTracks([t[0], t[2], t[3]]);
    expect(q.current()?.key).toBe('k1'); // still "playing"
    expect(q.advance('off', true)?.key).toBe('k2');
  });

  it('previous after removing the current track goes to the one before it', () => {
    const q = new PlaybackQueue();
    const t = tracks(4);
    q.load(t, 2, false, 'pl');
    q.replaceTracks([t[0], t[1], t[3]]);
    expect(q.retreat('off')?.key).toBe('k1');
  });

  it('handles the playlist being emptied or deleted', () => {
    const q = new PlaybackQueue();
    q.load(tracks(2), 0, false, 'pl');
    q.replaceTracks([]);
    expect(q.current()?.key).toBe('k0');
    expect(q.advance('playlist', true)).toBeNull();
    expect(q.advance('one', true)?.key).toBe('k0');
  });

  it('shuffle: editing the playlist keeps played history and upcoming order', () => {
    const t = tracks(8);
    const q = new PlaybackQueue(seeded(42));
    q.load(t, 0, true, 'pl');
    q.advance('playlist', false);
    q.advance('playlist', false); // 3 tracks played/current
    const before = keys(q);
    const playedBefore = before.slice(0, 3);
    const upcomingBefore = before.slice(3);
    const extra = { key: 'new', videoId: 'newvideo000', title: 'New' };
    // remove one upcoming track, add a new one
    const removed = upcomingBefore[0];
    q.replaceTracks([...t.filter((x) => x.key !== removed), extra]);
    const after = keys(q);
    expect(after.slice(0, 3)).toEqual(playedBefore);
    expect(q.current()?.key).toBe(playedBefore[2]);
    expect(after.slice(3).filter((k) => k !== 'new')).toEqual(
      upcomingBefore.filter((k) => k !== removed)
    );
    expect(after).toContain('new');
    expect(new Set(after).size).toBe(8);
  });

  it('shuffle: removing the current track keeps it as orphan and continues the order', () => {
    const t = tracks(5);
    const q = new PlaybackQueue(seeded(7));
    q.load(t, 2, true, 'pl');
    const order = keys(q);
    q.replaceTracks(t.filter((x) => x.key !== 'k2'));
    expect(q.current()?.key).toBe('k2');
    expect(q.advance('playlist', false)?.key).toBe(order[1]);
  });

  it('fills in metadata learned during playback', () => {
    const q = new PlaybackQueue();
    q.load([{ key: 'a', videoId: 'aaaaaaaaaaa', title: '' }], 0);
    q.updateTrackMeta('a', { title: 'Real title', channel: 'Channel' });
    expect(q.current()).toMatchObject({ title: 'Real title', channel: 'Channel' });
  });
});
