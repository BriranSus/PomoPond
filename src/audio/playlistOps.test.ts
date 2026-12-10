import { describe, expect, it } from 'vitest';
import { CustomPlaylist } from '../types';
import { MAX_PLAYLISTS, MAX_TRACKS_PER_PLAYLIST, normalizeMusicPreferences } from './musicPreferences';
import {
  addTracks,
  createPlaylist,
  deletePlaylist,
  moveTrack,
  playlistToQueue,
  removeTrack,
  renamePlaylist,
} from './playlistOps';

const VID = 'dQw4w9WgXcQ';
const VID2 = 'jfKfPfyJRdk';

function okPlaylists(res: ReturnType<typeof createPlaylist>): CustomPlaylist[] {
  if (!res.ok) throw new Error(res.error);
  return res.playlists;
}

describe('playlistOps', () => {
  it('creates multiple named playlists and trims names', () => {
    let lib = okPlaylists(createPlaylist([], '  Deep   Work  ', 1));
    lib = okPlaylists(createPlaylist(lib, 'Late Night Lo-Fi', 2));
    expect(lib.map((p) => p.name)).toEqual(['Deep Work', 'Late Night Lo-Fi']);
    expect(lib[0].id).not.toBe(lib[1].id);
  });

  it('rejects empty names and enforces the playlist limit', () => {
    expect(createPlaylist([], '   ').ok).toBe(false);
    const many: CustomPlaylist[] = Array.from({ length: MAX_PLAYLISTS }, (_, i) => ({
      id: `p${i}`,
      name: `P${i}`,
      tracks: [],
      createdAt: 0,
    }));
    expect(createPlaylist(many, 'One more').ok).toBe(false);
  });

  it('renames and deletes', () => {
    const lib = okPlaylists(createPlaylist([], 'Old'));
    const id = lib[0].id;
    const renamed = renamePlaylist(lib, id, 'New');
    expect(renamed.ok && renamed.playlists[0].name).toBe('New');
    expect(renamePlaylist(lib, id, ' ').ok).toBe(false);
    const deleted = deletePlaylist(lib, id);
    expect(deleted.ok && deleted.playlists).toEqual([]);
    expect(deletePlaylist(lib, 'missing').ok).toBe(false);
  });

  it('adds tracks with unique entry ids, allowing the same video twice', () => {
    const lib = okPlaylists(createPlaylist([], 'Mix'));
    const id = lib[0].id;
    const res = addTracks(lib, id, [
      { videoId: VID, title: 'A' },
      { videoId: VID, title: 'A again' },
      { videoId: 'bad', title: 'invalid id' },
    ]);
    if (!res.ok) throw new Error(res.error);
    const t = res.playlists[0].tracks;
    expect(t).toHaveLength(2);
    expect(t[0].id).not.toBe(t[1].id);
    expect(t[0].thumbnail).toBe(`https://i.ytimg.com/vi/${VID}/mqdefault.jpg`);
    expect(res.added).toBe(2);
    expect(res.skipped).toBe(1);
  });

  it('caps tracks per playlist', () => {
    const lib = okPlaylists(createPlaylist([], 'Big'));
    const id = lib[0].id;
    const inputs = Array.from({ length: MAX_TRACKS_PER_PLAYLIST + 5 }, () => ({ videoId: VID, title: 'x' }));
    const res = addTracks(lib, id, inputs);
    if (!res.ok) throw new Error(res.error);
    expect(res.playlists[0].tracks).toHaveLength(MAX_TRACKS_PER_PLAYLIST);
    expect(res.skipped).toBe(5);
    expect(addTracks(res.playlists, id, [{ videoId: VID, title: 'y' }]).ok).toBe(false);
  });

  it('removes and reorders tracks immutably', () => {
    const lib = okPlaylists(createPlaylist([], 'Order'));
    const id = lib[0].id;
    const added = addTracks(lib, id, [
      { videoId: VID, title: '1' },
      { videoId: VID2, title: '2' },
      { videoId: VID, title: '3' },
    ]);
    if (!added.ok) throw new Error(added.error);
    const [a, b, c] = added.playlists[0].tracks;

    const down = moveTrack(added.playlists, id, a.id, 1);
    expect(down.ok && down.playlists[0].tracks.map((t) => t.title)).toEqual(['2', '1', '3']);
    const up = moveTrack(added.playlists, id, c.id, -1);
    expect(up.ok && up.playlists[0].tracks.map((t) => t.title)).toEqual(['1', '3', '2']);
    const noop = moveTrack(added.playlists, id, a.id, -1);
    expect(noop.ok && noop.playlists).toBe(added.playlists);

    const removed = removeTrack(added.playlists, id, b.id);
    expect(removed.ok && removed.playlists[0].tracks.map((t) => t.title)).toEqual(['1', '3']);
    // original untouched
    expect(added.playlists[0].tracks).toHaveLength(3);
  });

  it('maps playlists to engine queue entries keyed by entry id', () => {
    const lib = okPlaylists(createPlaylist([], 'Q'));
    const added = addTracks(lib, lib[0].id, [{ videoId: VID, title: 'T', channel: 'C' }]);
    if (!added.ok) throw new Error(added.error);
    const [entry] = playlistToQueue(added.playlists[0]);
    expect(entry).toMatchObject({ key: added.playlists[0].tracks[0].id, videoId: VID, title: 'T', channel: 'C' });
  });
});

describe('normalizeMusicPreferences', () => {
  it('returns defaults for garbage', () => {
    const p = normalizeMusicPreferences('nope');
    expect(p.loopMode).toBe('playlist');
    expect(p.customPlaylists).toEqual([]);
  });

  it('keeps v1.2 data and fills in new v1.2.1 fields', () => {
    const p = normalizeMusicPreferences({
      preferredProvider: 'youtube',
      masterVolume: 70,
      fadeDurationMs: 2000,
      savedYoutubePlaylists: [{ id: 'x', name: 'Mix', url: 'https://youtu.be/jfKfPfyJRdk', videoId: VID2 }],
    });
    expect(p.preferredProvider).toBe('youtube');
    expect(p.masterVolume).toBe(70);
    expect(p.savedYoutubePlaylists).toHaveLength(1);
    expect(p.loopMode).toBe('playlist');
    expect(p.isShuffled).toBe(false);
    expect(p.customPlaylists).toEqual([]);
  });

  it('round-trips a playlist library and drops invalid entries', () => {
    const p = normalizeMusicPreferences({
      loopMode: 'one',
      isShuffled: true,
      customPlaylists: [
        {
          id: 'p1',
          name: 'Anime OST',
          createdAt: 5,
          tracks: [
            { id: 't1', videoId: VID, title: 'Song', channel: 'Ch', thumbnail: 'https://evil.example/x.png' },
            { id: 't2', videoId: 'not-valid', title: 'bad' },
            { id: 't1', videoId: VID2, title: 'duplicate id' },
          ],
        },
        { id: 'p1', name: 'duplicate playlist id', tracks: [] },
        { name: 'missing id', tracks: [] },
      ],
    });
    expect(p.loopMode).toBe('one');
    expect(p.isShuffled).toBe(true);
    expect(p.customPlaylists).toHaveLength(1);
    expect(p.customPlaylists[0].tracks).toHaveLength(1);
    // thumbnails are always re-derived from the video id
    expect(p.customPlaylists[0].tracks[0].thumbnail).toBe(`https://i.ytimg.com/vi/${VID}/mqdefault.jpg`);
    // normalizing twice is stable
    expect(normalizeMusicPreferences(p)).toEqual(p);
  });

  it('clamps numeric settings', () => {
    const p = normalizeMusicPreferences({ masterVolume: 400, fadeDurationMs: 10, loopMode: 'forever' });
    expect(p.masterVolume).toBe(100);
    expect(p.fadeDurationMs).toBe(500);
    expect(p.loopMode).toBe('playlist');
  });
});
