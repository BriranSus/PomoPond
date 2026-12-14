import { describe, expect, it } from 'vitest';
import {
  appendToJointQueue,
  applyDuoAction,
  computeMusicStatus,
  duoRemainingMs,
  effectiveDuo,
  expectedPositionSec,
  headsetColorFor,
  HOST_HEADSET_COLOR,
  initialDuoState,
  JointQueueItem,
  MAX_JOINT_QUEUE,
  OWN_MUSIC_HEADSET_COLOR,
  parsePresenceMeta,
  parseRoomMessage,
  participantsFromPresence,
  roomTopic,
} from './roomProtocol';

const HOST = '11111111-1111-4111-8111-111111111111';
const VISITOR = '22222222-2222-4222-8222-222222222222';
const OTHER = '33333333-3333-4333-8333-333333333333';
const SESSION = 'aaaaaaaa-0000-4000-8000-000000000001';
const VIDEO = 'jfKfPfyJRdk';

let n = 0;
const newId = () => `bbbbbbbb-0000-4000-8000-${String(++n).padStart(12, '0')}`;

describe('headsets', () => {
  const base = { provider: 'youtube' as const, isPlaying: true, muted: false, masterVolume: 50 };

  it('the host and listeners share the blue host headset; own music is red', () => {
    expect(computeMusicStatus({ ...base, isHost: true, listeningAlong: false })).toBe('host_sync');
    expect(computeMusicStatus({ ...base, isHost: false, listeningAlong: true })).toBe('host_sync');
    expect(computeMusicStatus({ ...base, isHost: false, listeningAlong: false })).toBe('own_music');
    expect(headsetColorFor('host_sync')).toBe(HOST_HEADSET_COLOR);
    expect(HOST_HEADSET_COLOR).toBe('#3b82f6');
    expect(headsetColorFor('own_music')).toBe(OWN_MUSIC_HEADSET_COLOR);
    expect(OWN_MUSIC_HEADSET_COLOR).toBe('#ef4444');
  });

  it('no headset for the Default OST, paused, muted or volume 0', () => {
    const cases = [
      { ...base, provider: 'default' as const },
      { ...base, isPlaying: false },
      { ...base, muted: true },
      { ...base, masterVolume: 0 },
    ];
    for (const c of cases) {
      expect(computeMusicStatus({ ...c, isHost: true, listeningAlong: false })).toBe('none');
    }
    expect(headsetColorFor('none')).toBeNull();
  });
});

describe('presence', () => {
  it('derives the headset colour from the status and ignores a spoofed colour / role', () => {
    const meta = parsePresenceMeta({
      userId: VISITOR,
      role: 'host',
      displayName: '  Ana  ',
      musicStatus: 'own_music',
      headsetColor: '#000000',
      trackTitle: 'Song',
      joinedAt: 5,
    });
    expect(meta?.headsetColor).toBe(OWN_MUSIC_HEADSET_COLOR);
    expect(meta?.displayName).toBe('Ana');
    const list = participantsFromPresence({ [VISITOR]: [meta], [HOST]: [{ userId: HOST, joinedAt: 9 }] }, HOST, VISITOR);
    expect(list.map((p) => [p.userId, p.role, p.isSelf])).toEqual([
      [HOST, 'host', false],
      [VISITOR, 'visitor', true],
    ]);
  });

  it('drops malformed metas and merges several tabs of one user', () => {
    expect(parsePresenceMeta({ userId: 'nope' })).toBeNull();
    const list = participantsFromPresence(
      { [HOST]: [{ userId: HOST, musicStatus: 'none' }, { userId: HOST, musicStatus: 'host_sync' }], x: [42] },
      HOST,
      HOST
    );
    expect(list).toHaveLength(1);
    expect(list[0].musicStatus).toBe('host_sync');
  });

  it('drops a presence meta that claims another user id than its presence key', () => {
    // A visitor tracking { userId: HOST } must not make the host look online
    const list = participantsFromPresence({ [VISITOR]: [{ userId: HOST, role: 'host' }] }, HOST, OTHER);
    expect(list).toEqual([]);
  });

  it('room topic', () => {
    expect(roomTopic(HOST)).toBe(`tank:${HOST}`);
  });
});

describe('Duo Timer', () => {
  const t0 = 1_000_000;

  it('start -> pause -> resume keeps the same session and the remaining time', () => {
    let s = applyDuoAction(initialDuoState(25), 'start', t0, newId);
    expect(s.status).toBe('running');
    expect(s.sessionId).toMatch(/^bbbbbbbb/);
    const session = s.sessionId;
    expect(duoRemainingMs(s, t0 + 60_000)).toBe(24 * 60_000);

    s = applyDuoAction(s, 'pause', t0 + 60_000, newId);
    expect(s.status).toBe('paused');
    expect(s.remainingMs).toBe(24 * 60_000);

    s = applyDuoAction(s, 'start', t0 + 600_000, newId);
    expect(s.status).toBe('running');
    expect(s.sessionId).toBe(session);
    // Ends 24 minutes after the resume
    expect(duoRemainingMs(s, t0 + 600_000)).toBe(24 * 60_000);
  });

  it('duration can only change while not running, and resets the session', () => {
    const running = applyDuoAction(initialDuoState(25), 'start', t0, newId);
    expect(applyDuoAction(running, 'set_duration', t0, newId, 50)).toBe(running);
    const idle = applyDuoAction(running, 'reset', t0, newId);
    expect(idle.status).toBe('idle');
    expect(idle.sessionId).toBeNull();
    const fifty = applyDuoAction(idle, 'set_duration', t0, newId, 50);
    expect(fifty.durationSec).toBe(3000);
    expect(applyDuoAction(idle, 'set_duration', t0, newId, 7 as 15)).toBe(idle);
  });

  it('a finished session counts as idle and a new start gets a new session id', () => {
    const s = applyDuoAction(initialDuoState(15), 'start', t0, newId);
    const after = t0 + 15 * 60_000 + 1;
    expect(effectiveDuo(s, after).status).toBe('idle');
    const again = applyDuoAction(s, 'start', after, newId);
    expect(again.status).toBe('running');
    expect(again.sessionId).not.toBe(s.sessionId);
  });
});

describe('room music', () => {
  it('listeners aim for the host position plus elapsed time while playing', () => {
    const m = { videoId: VIDEO, title: 't', isPlaying: true, timestampSec: 30, updatedAt: 10_000, jointKey: null };
    expect(expectedPositionSec(m, 15_000)).toBe(35);
    expect(expectedPositionSec({ ...m, isPlaying: false }, 15_000)).toBe(30);
  });

  it('joint queue is capped and never drops the playing entry', () => {
    const item = (i: number): JointQueueItem => ({ key: `k${i}`, videoId: VIDEO, title: `T${i}`, addedBy: HOST, addedByName: 'H' });
    let q: JointQueueItem[] = [];
    for (let i = 0; i < MAX_JOINT_QUEUE; i++) q = appendToJointQueue(q, item(i), null);
    q = appendToJointQueue(q, item(999), 'k0');
    expect(q).toHaveLength(MAX_JOINT_QUEUE);
    expect(q[0].key).toBe('k0');
    expect(q.some((x) => x.key === 'k1')).toBe(false);
    expect(q[q.length - 1].key).toBe('k999');
  });
});

describe('message validation', () => {
  it('accepts well-formed messages', () => {
    expect(parseRoomMessage({ type: 'state_request', from: VISITOR })).toEqual({ type: 'state_request', from: VISITOR });
    const t = parseRoomMessage({
      type: 'timer_sync', from: HOST, status: 'running', durationSec: 1500,
      startedAtServerMs: 5, remainingMs: 1_500_000, sessionId: SESSION, updatedAt: 6,
    });
    expect(t?.type).toBe('timer_sync');
    const q = parseRoomMessage({ type: 'queue_add', from: VISITOR, fromName: 'Ana', videoId: VIDEO, title: 'x'.repeat(500) });
    expect(q && q.type === 'queue_add' && q.title.length).toBe(200);
    const c = parseRoomMessage({
      type: 'room_config', from: HOST, timerMode: 'duo', musicMode: 'joint', updatedAt: 1,
      jointQueue: [{ key: 'a', videoId: VIDEO, title: 'ok', addedBy: OTHER, addedByName: 'O' }, { key: 'b', videoId: 'bad' }],
    });
    expect(c && c.type === 'room_config' && c.jointQueue.map((x) => x.key)).toEqual(['a']);
  });

  it('rejects malformed or unsafe payloads', () => {
    const bad = [
      null,
      'x',
      { type: 'state_request', from: 'not-a-uuid' },
      { type: 'nope', from: HOST },
      { type: 'queue_add', from: VISITOR, videoId: '"><script>' },
      { type: 'timer_command', from: VISITOR, action: 'explode' },
      { type: 'timer_command', from: VISITOR, action: 'set_duration', minutes: 1 },
      { type: 'timer_sync', from: HOST, status: 'running', durationSec: 1500, startedAtServerMs: null, sessionId: SESSION },
      { type: 'timer_sync', from: HOST, status: 'paused', durationSec: 1500, sessionId: null },
      { type: 'timer_sync', from: HOST, status: 'idle', durationSec: 60 },
      { type: 'music_sync', from: HOST, videoId: 'bad', timestampSec: 1, updatedAt: 1 },
      { type: 'music_sync', from: HOST, videoId: VIDEO, timestampSec: Number.NaN, updatedAt: 1 },
      { type: 'room_config', from: HOST, timerMode: 'triple', musicMode: 'host' },
    ];
    for (const b of bad) expect(parseRoomMessage(b)).toBeNull();
  });

  it('music_sync without a video is never "playing"', () => {
    const m = parseRoomMessage({ type: 'music_sync', from: HOST, videoId: null, isPlaying: true, timestampSec: 0, updatedAt: 1 });
    expect(m && m.type === 'music_sync' && m.isPlaying).toBe(false);
  });

  it('validates participant_music messages sent by guests', () => {
    const ok = parseRoomMessage({
      type: 'participant_music',
      from: VISITOR,
      videoId: VIDEO,
      title: 'Guest Track',
      isPlaying: true,
      timestampSec: 12,
      updatedAt: 5000,
    });
    expect(ok).toEqual({
      type: 'participant_music',
      from: VISITOR,
      videoId: VIDEO,
      title: 'Guest Track',
      isPlaying: true,
      timestampSec: 12,
      updatedAt: 5000,
      jointKey: null,
    });
    expect(
      parseRoomMessage({ type: 'participant_music', from: VISITOR, videoId: 'bad', timestampSec: 0, updatedAt: 1 })
    ).toBeNull();
  });
});
