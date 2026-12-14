import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MusicEngineSnapshot } from '../audio/MusicEngine';
import {
  HOST_HEADSET_COLOR,
  JOINT_QUEUE_SOURCE_ID,
  OWN_MUSIC_HEADSET_COLOR,
  ROOM_BROADCAST_EVENT,
  ROOM_FOLLOW_SOURCE_ID,
} from './roomProtocol';
import { RoomChannel, RoomDeps, RoomMusicEngine, TankRoomClient } from './TankRoomClient';

/*
 * Two (or three) TankRoomClients talking through an in-memory stand-in for Supabase Realtime
 * (presence + broadcast, delivered asynchronously, with a join check that mimics the
 * realtime.messages RLS policy). Each client has its own fake MusicEngine.
 */

const HOST = '11111111-1111-4111-8111-111111111111';
const VISITOR = '22222222-2222-4222-8222-222222222222';
const STRANGER = '33333333-3333-4333-8333-333333333333';
const VIDEO_A = 'jfKfPfyJRdk';
const VIDEO_B = 'WHPEKLQID4U';
const VIDEO_C = 'M-igWTryeY8';

type Handler = { kind: 'presence' | 'broadcast'; event: string; cb: (payload: any) => void };

class FakeBus {
  channels = new Set<FakeChannel>();
  constructor(public canJoin: (userId: string, topic: string) => boolean) {}

  onTopic(topic: string): FakeChannel[] {
    return [...this.channels].filter((c) => c.topic === topic && c.joined);
  }

  syncPresence(topic: string, joinedKey?: string): void {
    queueMicrotask(() => {
      for (const ch of this.onTopic(topic)) {
        if (joinedKey) ch.fire('presence', 'join', { key: joinedKey });
        ch.fire('presence', 'sync', {});
      }
    });
  }
}

class FakeChannel {
  handlers: Handler[] = [];
  joined = false;
  meta: Record<string, unknown> | null = null;
  constructor(
    private bus: FakeBus,
    public topic: string,
    public userId: string
  ) {}

  on(kind: 'presence' | 'broadcast', filter: { event: string }, cb: (p: any) => void) {
    this.handlers.push({ kind, event: filter.event, cb });
    return this;
  }
  fire(kind: Handler['kind'], event: string, payload: unknown) {
    for (const h of this.handlers) if (h.kind === kind && h.event === event) h.cb(payload);
  }
  subscribe(cb: (status: string, err?: Error) => void) {
    queueMicrotask(() => {
      if (!this.bus.canJoin(this.userId, this.topic)) {
        cb('CHANNEL_ERROR', new Error('Unauthorized: you do not have permissions to read from this Channel topic'));
        return;
      }
      this.joined = true;
      this.bus.channels.add(this);
      cb('SUBSCRIBED');
    });
    return this;
  }
  async track(meta: Record<string, unknown>) {
    const first = this.meta === null;
    this.meta = meta;
    this.bus.syncPresence(this.topic, first ? this.userId : undefined);
    return 'ok';
  }
  async untrack() {
    this.meta = null;
    this.bus.syncPresence(this.topic);
    return 'ok';
  }
  presenceState() {
    const state: Record<string, unknown[]> = {};
    for (const ch of this.bus.onTopic(this.topic)) {
      if (ch.meta) (state[ch.userId] ??= []).push(ch.meta);
    }
    return state;
  }
  async send(msg: { type: string; event: string; payload: unknown }) {
    const copy = JSON.parse(JSON.stringify(msg.payload));
    queueMicrotask(() => {
      for (const ch of this.bus.onTopic(this.topic)) {
        if (ch !== this) ch.fire('broadcast', msg.event, { payload: copy });
      }
    });
    return 'ok';
  }
  leave() {
    this.joined = false;
    this.meta = null;
    this.bus.channels.delete(this);
    this.bus.syncPresence(this.topic);
  }
}

function baseSnapshot(): MusicEngineSnapshot {
  return {
    activeProvider: 'default',
    track: { title: 'PomoPond OST', source: 'default', durationSec: 200, currentTimeSec: 0 },
    isPlaying: false,
    isTransitioning: false,
    masterVolume: 50,
    muted: false,
    smoothFadeEnabled: true,
    fadeDurationMs: 1500,
    loopMode: 'playlist',
    isShuffled: false,
    shuffleAvailable: false,
    queue: { sourceId: null, position: -1, length: 0, currentKey: null },
    youtubeError: null,
    hasStarted: true,
    danceMode: 'normal',
    isSilent: true,
  };
}

function makeEngine() {
  let snap = baseSnapshot();
  let followDelayMs = 0;
  const subs = new Set<(s: MusicEngineSnapshot) => void>();
  const calls: string[] = [];
  const emit = () => subs.forEach((cb) => cb(snap));
  const playYouTube = (videoId: string, title: string, sourceId: string | null, key: string, playing = true, at = 0) => {
    snap = {
      ...snap,
      activeProvider: 'youtube',
      isPlaying: playing,
      isSilent: !playing,
      track: { title, source: 'youtube', durationSec: 240, currentTimeSec: at, videoId },
      queue: { sourceId, position: 0, length: 1, currentKey: key },
    };
    emit();
  };
  const engine = {
    getSnapshot: () => snap,
    subscribe(cb: (s: MusicEngineSnapshot) => void) {
      subs.add(cb);
      cb(snap);
      return () => subs.delete(cb);
    },
    async play() {
      calls.push('play');
      snap = { ...snap, isPlaying: true, isSilent: false };
      emit();
    },
    async pause() {
      calls.push('pause');
      snap = { ...snap, isPlaying: false, isSilent: true };
      emit();
    },
    async next() {
      calls.push('next');
    },
    async playQueue(tracks: { key: string; videoId: string; title: string }[], index: number, sourceId: string | null) {
      calls.push(`playQueue:${sourceId}:${index}:${tracks.length}`);
      const t = tracks[index];
      playYouTube(t.videoId, t.title, sourceId, t.key);
      return { ok: true };
    },
    syncPlaylist(sourceId: string, tracks: unknown[] | null) {
      calls.push(`sync:${sourceId}:${tracks?.length ?? 'null'}`);
    },
    async followRoomTrack(
      videoId: string,
      title: string,
      startSec: number,
      autoplay: boolean,
      sourceId: string,
      cancelled: () => boolean = () => false
    ) {
      calls.push(`follow:${videoId}:${autoplay}`);
      if (followDelayMs > 0) {
        // Like the real engine: the old source fades out before the provider switches
        snap = { ...snap, isTransitioning: true };
        emit();
        await new Promise((r) => setTimeout(r, followDelayMs));
        snap = { ...snap, isTransitioning: false };
      }
      const play = autoplay && !cancelled();
      calls.push(`followed:${videoId}:${play}`);
      playYouTube(videoId, title, sourceId, `${sourceId}-${videoId}`, play, startSec);
      return { ok: true };
    },
    seekYouTube(sec: number) {
      calls.push(`seek:${Math.round(sec)}`);
      snap = { ...snap, track: { ...snap.track, currentTimeSec: sec } };
    },
    adoptYouTubeQueue(_tracks: unknown[], _index: number, sourceId: string) {
      calls.push(`adopt:${sourceId}`);
      snap = { ...snap, queue: { ...snap.queue, sourceId } };
      emit();
    },
    captureListening() {
      return { provider: snap.activeProvider, wasPlaying: snap.isPlaying, youtube: null };
    },
    async restoreListening() {
      calls.push('restore');
      snap = { ...baseSnapshot(), isPlaying: true, isSilent: false };
      emit();
    },
  };
  return {
    engine: engine as unknown as RoomMusicEngine,
    calls,
    playYouTube,
    set(partial: Partial<MusicEngineSnapshot>) {
      snap = { ...snap, ...partial };
      emit();
    },
    snap: () => snap,
    /** Makes followRoomTrack take this long, like a real fade-out + video load. */
    slowFollow(ms: number) {
      followDelayMs = ms;
    },
  };
}

function makeClient(
  bus: FakeBus,
  userId: string,
  name: string,
  profiles?: (ids: string[]) => Promise<{ userId: string; displayName: string; avatarUrl: string | null }[]>
) {
  const music = makeEngine();
  const server = { heartbeats: [] as string[], leaves: 0 };
  const deps: Partial<RoomDeps> = {
    engine: music.engine,
    realtime: {
      isConfigured: true,
      setAuth: async () => {},
      channel: (topic) => new FakeChannel(bus, topic, userId) as unknown as RoomChannel,
      removeChannel: async (ch) => (ch as unknown as FakeChannel).leave(),
    },
    server: {
      heartbeat: async (host, status) => {
        server.heartbeats.push(`${host === HOST ? 'H' : host}:${status}`);
      },
      leave: async () => {
        server.leaves += 1;
      },
      profiles,
    },
  };
  const client = new TankRoomClient(deps);
  client.setIdentity({ userId, displayName: name, avatarUrl: null });
  return { client, music, server };
}

async function settle(ms = 1500) {
  await vi.advanceTimersByTimeAsync(ms);
}

let bus: FakeBus;
beforeEach(() => {
  vi.useFakeTimers();
  // Mimics the realtime.messages policy: own room or an accepted friend's room
  bus = new FakeBus((user, topic) => topic === `tank:${user}` || (user === VISITOR && topic === `tank:${HOST}`) || (user === HOST && topic === `tank:${VISITOR}`));
});
afterEach(() => {
  vi.useRealTimers();
});

async function liveRoom() {
  const host = makeClient(bus, HOST, 'Hana');
  const visitor = makeClient(bus, VISITOR, 'Vino');
  await host.client.enter(HOST);
  await settle();
  await visitor.client.enter(HOST);
  await settle();
  return { host, visitor };
}

describe('TankRoomClient (two clients over a fake Realtime bus)', () => {
  it('online co-op: both see each other, the visitor sees the host online', async () => {
    const { host, visitor } = await liveRoom();
    const h = host.client.getSnapshot();
    const v = visitor.client.getSnapshot();
    expect(h.isHost).toBe(true);
    expect(h.participants.map((p) => p.userId)).toEqual([HOST, VISITOR]);
    expect(v.hostOnline).toBe(true);
    expect(v.isCoop).toBe(true);
    expect(v.participants[0]).toMatchObject({ userId: HOST, role: 'host', displayName: 'Hana' });
    // Server heartbeat for the friend hatch conditions
    expect(host.server.heartbeats.length).toBeGreaterThan(0);
    expect(visitor.server.heartbeats.length).toBeGreaterThan(0);
  });

  it('offline host: read-only (no co-op, no heartbeat)', async () => {
    const visitor = makeClient(bus, VISITOR, 'Vino');
    await visitor.client.enter(HOST);
    await settle();
    const v = visitor.client.getSnapshot();
    expect(v.connection).toBe('live');
    expect(v.hostOnline).toBe(false);
    expect(v.isCoop).toBe(false);
    expect(visitor.server.heartbeats).toEqual([]);
    visitor.client.duoCommand('start');
    await settle();
    expect(visitor.client.getSnapshot().duo.status).toBe('idle');
  });

  it('names and avatars come from profiles, not from the presence payload', async () => {
    const host = makeClient(bus, HOST, 'Hana');
    const visitor = makeClient(bus, VISITOR, 'Vino', async (ids) =>
      ids.filter((id) => id === HOST).map((id) => ({ userId: id, displayName: 'Hana (profile)', avatarUrl: 'fish:clownfish' }))
    );
    // A modified host client advertises a fake name and a tracking-pixel avatar
    host.client.setIdentity({ userId: HOST, displayName: 'Admin', avatarUrl: 'https://evil.example/pixel.png' });
    await host.client.enter(HOST);
    await settle();
    await visitor.client.enter(HOST);
    await settle();
    const h = visitor.client.getSnapshot().participants.find((p) => p.userId === HOST)!;
    expect(h).toMatchObject({ displayName: 'Hana (profile)', avatarUrl: 'fish:clownfish' });
    // Your own entry keeps your own (current) identity
    const me = visitor.client.getSnapshot().participants.find((p) => p.isSelf)!;
    expect(me.displayName).toBe('Vino');
  });

  it('a visitor cannot impersonate the absent host through presence', async () => {
    const visitor = makeClient(bus, VISITOR, 'Vino');
    await visitor.client.enter(HOST);
    await settle();
    const ch = (visitor.client as unknown as { channel: FakeChannel }).channel;
    await ch.track({ ...ch.meta, userId: HOST, role: 'host' });
    await settle();
    expect(visitor.client.getSnapshot().hostOnline).toBe(false);
  });

  it('a stranger cannot join (RLS) and gets a clear error', async () => {
    const stranger = makeClient(bus, STRANGER, 'Sam');
    await stranger.client.enter(HOST);
    await settle();
    const s = stranger.client.getSnapshot();
    expect(s.connection).toBe('error');
    expect(s.errorMessage).toMatch(/not allowed/i);
  });

  it('Duo Timer: host switches mode, the visitor starts / pauses, both stay in sync', async () => {
    const { host, visitor } = await liveRoom();
    visitor.client.setTimerMode('duo'); // visitors cannot change modes
    await settle();
    expect(host.client.getSnapshot().config.timerMode).toBe('single');

    host.client.setTimerMode('duo');
    await settle();
    expect(visitor.client.getSnapshot().config.timerMode).toBe('duo');

    visitor.client.duoCommand('set_duration', 50);
    await settle();
    visitor.client.duoCommand('start');
    await settle();
    const hd = host.client.getSnapshot().duo;
    const vd = visitor.client.getSnapshot().duo;
    expect(hd.status).toBe('running');
    expect(hd.durationSec).toBe(3000);
    expect(vd).toEqual(hd);
    expect(hd.sessionId).toMatch(/^[0-9a-f-]{36}$/);

    await settle(60_000);
    host.client.duoCommand('pause');
    await settle();
    expect(visitor.client.getSnapshot().duo.status).toBe('paused');
    expect(visitor.client.getSnapshot().duo.sessionId).toBe(hd.sessionId);
    expect(visitor.client.getSnapshot().duo.remainingMs).toBeLessThan(3000 * 1000);
  });

  it('headsets + listen along: blue when following the host, red for own music', async () => {
    const { host, visitor } = await liveRoom();
    host.music.playYouTube(VIDEO_A, 'Lo-fi beats', 'pl-1', 'k1');
    await settle();
    const vRoom = visitor.client.getSnapshot();
    expect(vRoom.music).toMatchObject({ videoId: VIDEO_A, isPlaying: true });
    const hostInV = vRoom.participants.find((p) => p.userId === HOST)!;
    expect(hostInV.musicStatus).toBe('host_sync');
    expect(hostInV.headsetColor).toBe(HOST_HEADSET_COLOR);

    // Visitor plays their own YouTube: red headset
    visitor.music.playYouTube(VIDEO_C, 'My song', 'mine', 'm1');
    await settle();
    let vInH = host.client.getSnapshot().participants.find((p) => p.userId === VISITOR)!;
    expect(vInH.headsetColor).toBe(OWN_MUSIC_HEADSET_COLOR);

    // Listen along: the visitor's player follows the host track -> blue for both
    await visitor.client.setListeningAlong(true);
    await settle();
    expect(visitor.music.calls).toContain(`follow:${VIDEO_A}:true`);
    expect(visitor.music.snap().queue.sourceId).toBe(ROOM_FOLLOW_SOURCE_ID);
    vInH = host.client.getSnapshot().participants.find((p) => p.userId === VISITOR)!;
    expect(vInH.musicStatus).toBe('host_sync');
    expect(vInH.headsetColor).toBe(HOST_HEADSET_COLOR);

    // Host changes track: the listener follows
    host.music.playYouTube(VIDEO_B, 'Ocean', 'pl-1', 'k2');
    await settle();
    expect(visitor.music.calls).toContain(`follow:${VIDEO_B}:true`);

    // Host pauses: listener pauses, headsets disappear
    host.music.set({ isPlaying: false, isSilent: true });
    await settle();
    expect(visitor.music.snap().isPlaying).toBe(false);
    expect(host.client.getSnapshot().participants.every((p) => p.headsetColor === null)).toBe(true);

    // Host resumes; listener picks their own song -> leaves the host audio (red, no restore)
    host.music.set({ isPlaying: true, isSilent: false });
    await settle();
    visitor.music.playYouTube(VIDEO_C, 'My song', 'mine', 'm1');
    await settle();
    expect(visitor.client.getSnapshot().listeningAlong).toBe(false);
    expect(visitor.music.calls).not.toContain('restore');
    vInH = host.client.getSnapshot().participants.find((p) => p.userId === VISITOR)!;
    expect(vInH.headsetColor).toBe(OWN_MUSIC_HEADSET_COLOR);
  });

  it('no headset for the Default OST or muted audio', async () => {
    const { host, visitor } = await liveRoom();
    host.music.set({ isPlaying: true, isSilent: false }); // OST playing
    await settle();
    expect(visitor.client.getSnapshot().participants[0].headsetColor).toBeNull();
    host.music.playYouTube(VIDEO_A, 'x', null, 'k');
    host.music.set({ muted: true });
    await settle();
    expect(visitor.client.getSnapshot().participants[0].headsetColor).toBeNull();
  });

  it('Joint Playlist: the visitor adds and skips, the host player plays the shared queue', async () => {
    const { host, visitor } = await liveRoom();
    host.music.playYouTube(VIDEO_A, 'Lo-fi beats', 'pl-1', 'k1');
    host.client.setMusicMode('joint');
    await settle();
    expect(host.music.calls).toContain(`adopt:${JOINT_QUEUE_SOURCE_ID}`);
    expect(visitor.client.getSnapshot().config.musicMode).toBe('joint');
    expect(visitor.client.getSnapshot().config.jointQueue.map((q) => q.videoId)).toEqual([VIDEO_A]);

    expect(visitor.client.addToJointQueue(VIDEO_B, 'Ocean')).toBe(true);
    await settle();
    const q = visitor.client.getSnapshot().config.jointQueue;
    expect(q.map((x) => [x.videoId, x.addedByName])).toEqual([
      [VIDEO_A, 'Hana'],
      [VIDEO_B, 'Vino'],
    ]);
    expect(host.music.calls).toContain(`sync:${JOINT_QUEUE_SOURCE_ID}:2`);

    visitor.client.skipJointTrack();
    await settle();
    expect(host.music.calls).toContain('next');

    host.client.setMusicMode('host');
    await settle();
    expect(visitor.client.addToJointQueue(VIDEO_C, 'x')).toBe(false);
  });

  it('ignores room state sent by someone who is not the host', async () => {
    const { host, visitor } = await liveRoom();
    // A modified visitor client broadcasting a fake config
    const ch = (visitor.client as unknown as { channel: FakeChannel }).channel;
    await ch.send({
      type: 'broadcast',
      event: ROOM_BROADCAST_EVENT,
      payload: { type: 'room_config', from: VISITOR, timerMode: 'duo', musicMode: 'joint', jointQueue: [], updatedAt: Date.now() + 1e9 },
    });
    await ch.send({
      type: 'broadcast',
      event: ROOM_BROADCAST_EVENT,
      payload: { type: 'room_config', from: HOST, timerMode: 'duo', musicMode: 'joint', jointQueue: [], updatedAt: 1 },
    });
    await settle();
    expect(host.client.getSnapshot().config.timerMode).toBe('single');
  });

  it('leaving: visitor stops the room audio and gets their music back; host sees them go', async () => {
    const { host, visitor } = await liveRoom();
    host.music.playYouTube(VIDEO_A, 'Lo-fi beats', 'pl-1', 'k1');
    await settle();
    await visitor.client.setListeningAlong(true);
    await settle();
    await visitor.client.leave();
    await settle();
    expect(visitor.music.calls).toContain('restore');
    expect(visitor.client.getSnapshot()).toMatchObject({ hostId: null, connection: 'idle', listeningAlong: false });
    expect(visitor.server.leaves).toBeGreaterThan(0);
    expect(host.client.getSnapshot().participants.map((p) => p.userId)).toEqual([HOST]);
    expect(host.client.getSnapshot().isCoop).toBe(false);
  });

  it('listen along: a host track change during a slow follow load is caught up', async () => {
    const { host, visitor } = await liveRoom();
    host.music.playYouTube(VIDEO_A, 'Lo-fi beats', 'pl-1', 'k1');
    await settle();
    visitor.music.slowFollow(1000);
    const joining = visitor.client.setListeningAlong(true);
    await settle(300);
    // Two quick skips in Joint mode / the host changing song while the listener loads
    host.music.playYouTube(VIDEO_B, 'Ocean', 'pl-1', 'k2');
    await settle(200);
    host.music.playYouTube(VIDEO_C, 'Rain', 'pl-1', 'k3');
    await settle(4000);
    await joining;
    expect(visitor.music.snap().track.videoId).toBe(VIDEO_C);
    expect(visitor.music.snap().isPlaying).toBe(true);
    expect(visitor.music.snap().queue.sourceId).toBe(ROOM_FOLLOW_SOURCE_ID);
    expect(visitor.client.getSnapshot().myMusicStatus).toBe('host_sync');
  });

  it('listen along: a listener stuck on another video is repaired by the periodic check', async () => {
    const { host, visitor } = await liveRoom();
    host.music.playYouTube(VIDEO_A, 'Lo-fi beats', 'pl-1', 'k1');
    await settle();
    await visitor.client.setListeningAlong(true);
    await settle();
    // Simulate a lost update: the follow player is on B while the host plays A
    visitor.music.playYouTube(VIDEO_B, 'Ocean', ROOM_FOLLOW_SOURCE_ID, `${ROOM_FOLLOW_SOURCE_ID}-${VIDEO_B}`);
    await settle(6000);
    visitor.music.set({}); // next engine tick runs the drift check
    await settle();
    expect(visitor.music.snap().track.videoId).toBe(VIDEO_A);
  });

  it('leaving or stopping during a follow load does not leave the room audio playing', async () => {
    for (const how of ['leave', 'stop'] as const) {
      const { host, visitor } = await liveRoom();
      host.music.playYouTube(VIDEO_A, 'Lo-fi beats', 'pl-1', 'k1');
      await settle();
      visitor.music.playYouTube(VIDEO_C, 'My song', 'mine', 'm1');
      await settle();
      visitor.music.slowFollow(1000);
      const joining = visitor.client.setListeningAlong(true);
      await settle(300);
      const stopping =
        how === 'leave' ? visitor.client.leave() : visitor.client.setListeningAlong(false);
      await settle(3000);
      await joining;
      await stopping;
      const calls = visitor.music.calls;
      // The room video was only cued, then the listener's own music came back
      expect(calls).toContain(`followed:${VIDEO_A}:false`);
      expect(calls.lastIndexOf('restore')).toBeGreaterThan(calls.indexOf(`followed:${VIDEO_A}:false`));
      expect(visitor.music.snap().queue.sourceId).not.toBe(ROOM_FOLLOW_SOURCE_ID);
      expect(visitor.client.getSnapshot().listeningAlong).toBe(false);
      await host.client.leave();
      await visitor.client.leave();
      await settle();
    }
  });

  it('host leaves: the visitor drops to read-only and their own music comes back', async () => {
    const { host, visitor } = await liveRoom();
    host.music.playYouTube(VIDEO_A, 'Lo-fi beats', 'pl-1', 'k1');
    await settle();
    await visitor.client.setListeningAlong(true);
    await settle();
    await host.client.leave();
    await settle();
    const v = visitor.client.getSnapshot();
    expect(v.hostOnline).toBe(false);
    expect(v.isCoop).toBe(false);
    expect(v.listeningAlong).toBe(false);
    expect(visitor.music.calls).toContain('restore');
  });

  it('a late joiner receives the current room state from the host', async () => {
    const host = makeClient(bus, HOST, 'Hana');
    await host.client.enter(HOST);
    await settle();
    const other = makeClient(bus, VISITOR, 'Vino');
    // host prepares the room before anyone is there
    await other.client.enter(HOST);
    await settle();
    host.client.setTimerMode('duo');
    host.client.duoCommand('start');
    await settle();
    await other.client.leave();
    await settle();
    await other.client.enter(HOST);
    await settle();
    expect(other.client.getSnapshot().config.timerMode).toBe('duo');
    expect(other.client.getSnapshot().duo.status).toBe('running');
    expect(other.client.getSnapshot().duo.sessionId).toBe(host.client.getSnapshot().duo.sessionId);
  });

  it('switching rooms quickly ends in the last requested room', async () => {
    const visitor = makeClient(bus, VISITOR, 'Vino');
    const first = visitor.client.enter(HOST);
    const second = visitor.client.enter(VISITOR);
    await Promise.all([first, second]);
    await settle();
    expect(visitor.client.getSnapshot().hostId).toBe(VISITOR);
    expect([...bus.channels].filter((c) => c.userId === VISITOR).map((c) => c.topic)).toEqual([`tank:${VISITOR}`]);
  });

  it('host can listen along to a guest music, follow track changes, and restore when guest leaves', async () => {
    const { host, visitor } = await liveRoom();
    // Guest plays their own YouTube track
    visitor.music.playYouTube(VIDEO_C, 'Guest Song', 'mine', 'g1');
    await settle();

    // Host sees the guest's track in participantMusic
    expect(host.client.getSnapshot().participantMusic[VISITOR]).toMatchObject({
      videoId: VIDEO_C,
      title: 'Guest Song',
      isPlaying: true,
    });

    // Host chooses to listen along with the guest
    await host.client.setListeningAlong(true, VISITOR);
    await settle();
    expect(host.client.getSnapshot().listeningAlong).toBe(true);
    expect(host.client.getSnapshot().listeningToUserId).toBe(VISITOR);
    expect(host.music.calls).toContain(`follow:${VIDEO_C}:true`);
    expect(host.music.snap().track.videoId).toBe(VIDEO_C);

    // Guest switches track: host follows automatically
    visitor.music.playYouTube(VIDEO_B, 'Guest Song 2', 'mine', 'g2');
    await settle();
    expect(host.music.calls).toContain(`follow:${VIDEO_B}:true`);
    expect(host.music.snap().track.videoId).toBe(VIDEO_B);

    // Guest leaves the tank: host stops listening along and gets their own music back
    await visitor.client.leave();
    await settle();
    expect(host.client.getSnapshot().listeningAlong).toBe(false);
    expect(host.client.getSnapshot().listeningToUserId).toBeNull();
    expect(host.music.calls).toContain('restore');
  });
});
