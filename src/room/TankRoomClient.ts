import type { RealtimeChannel } from '@supabase/supabase-js';
import { ListeningSnapshot, musicEngine, MusicEngineSnapshot } from '../audio/MusicEngine';
import type { QueueTrack } from '../audio/playbackQueue';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { roomHeartbeatRpc, roomLeaveRpc } from '../utils/cloudSave';
import {
  appendToJointQueue,
  applyDuoAction,
  computeMusicStatus,
  DuoAction,
  DuoMinutes,
  DuoTimerState,
  expectedPositionSec,
  headsetColorFor,
  HOST_MESSAGE_TYPES,
  initialDuoState,
  initialRoomConfig,
  JOINT_QUEUE_SOURCE_ID,
  JointQueueItem,
  MusicStatus,
  MusicSyncState,
  parseRoomMessage,
  participantsFromPresence,
  PresenceMeta,
  ROOM_BROADCAST_EVENT,
  ROOM_FOLLOW_SOURCE_ID,
  RoomConfig,
  RoomMessage,
  RoomMusicMode,
  RoomParticipant,
  roomTopic,
  RoomTimerMode,
} from './roomProtocol';

export type RoomConnection = 'idle' | 'connecting' | 'live' | 'error';

export interface RoomIdentity {
  userId: string;
  displayName: string;
  avatarUrl: string | null;
}

export interface RoomSnapshot {
  /** Owner of the room we are in (null when not in a room) */
  hostId: string | null;
  isHost: boolean;
  connection: RoomConnection;
  errorMessage: string | null;
  participants: RoomParticipant[];
  hostOnline: boolean;
  /** Live room with the host and at least one other person: Duo Timer / room music unlock */
  isCoop: boolean;
  config: RoomConfig;
  duo: DuoTimerState;
  /** The room's music (what the host's YouTube player is doing) */
  music: MusicSyncState | null;
  /** Latest YouTube playback state per participant (host and guests), keyed by userId */
  participantMusic: Record<string, MusicSyncState>;
  listeningAlong: boolean;
  /** Which participant we are currently listening along with (null when not following anyone) */
  listeningToUserId: string | null;
  myMusicStatus: MusicStatus;
  /** Bumped when the host announces that their tank changed */
  tankVersion: number;
  /** False when Supabase Realtime is not configured: friend tanks are read-only */
  realtimeAvailable: boolean;
}

const HEARTBEAT_MS = 25_000;
const MUSIC_REFRESH_MS = 10_000;
const DRIFT_TOLERANCE_SEC = 3;
const DRIFT_CHECK_MS = 2_000;
/** The periodic check reloads a listener stuck on another video at most this often. */
const FOLLOW_RELOAD_THROTTLE_MS = 5_000;
const PRESENCE_DEBOUNCE_MS = 400;
const JOINT_LABEL = 'Joint Room Queue';

function makeUuid(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const b = new Uint8Array(16);
  crypto.getRandomValues(b);
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** The parts of the MusicEngine a room uses (injectable for tests). */
export type RoomMusicEngine = Pick<
  typeof musicEngine,
  | 'getSnapshot'
  | 'subscribe'
  | 'play'
  | 'pause'
  | 'next'
  | 'playQueue'
  | 'syncPlaylist'
  | 'followRoomTrack'
  | 'seekYouTube'
  | 'adoptYouTubeQueue'
  | 'captureListening'
  | 'restoreListening'
>;

/** The parts of a Supabase Realtime channel a room uses. */
export type RoomChannel = Pick<
  RealtimeChannel,
  'on' | 'subscribe' | 'track' | 'untrack' | 'presenceState' | 'send'
>;

export interface RoomDeps {
  engine: RoomMusicEngine;
  realtime: {
    isConfigured: boolean;
    setAuth: () => Promise<void>;
    channel: (topic: string, opts: Parameters<typeof supabase.channel>[1]) => RoomChannel;
    removeChannel: (channel: RoomChannel) => Promise<unknown>;
  };
  server: {
    heartbeat: (roomHostId: string, status: MusicStatus) => Promise<unknown>;
    leave: () => Promise<unknown>;
    /**
     * Trusted names / avatars from `profiles` for the given user ids. Presence payloads are
     * written by clients, so what the room shows comes from here when available.
     */
    profiles?: (userIds: string[]) => Promise<TrustedProfile[]>;
  };
}

export interface TrustedProfile {
  userId: string;
  displayName: string;
  avatarUrl: string | null;
}

async function fetchTrustedProfiles(userIds: string[]): Promise<TrustedProfile[]> {
  const { data, error } = await supabase
    .from('profiles')
    .select('id, display_name, avatar_url')
    .in('id', userIds);
  if (error || !data) return [];
  return (data as { id: string; display_name: string | null; avatar_url: string | null }[]).map(
    (p) => ({ userId: p.id, displayName: p.display_name || 'Angler', avatarUrl: p.avatar_url })
  );
}

const defaultDeps = (): RoomDeps => ({
  engine: musicEngine,
  realtime: {
    isConfigured: isSupabaseConfigured,
    setAuth: () => supabase.realtime.setAuth(),
    channel: (topic, opts) => supabase.channel(topic, opts),
    removeChannel: (channel) => supabase.removeChannel(channel as RealtimeChannel),
  },
  server: { heartbeat: roomHeartbeatRpc, leave: roomLeaveRpc, profiles: fetchTrustedProfiles },
});

function jointToQueue(items: JointQueueItem[]): QueueTrack[] {
  return items.map((q) => ({ key: q.key, videoId: q.videoId, title: q.title }));
}

/**
 * One live tank room at a time: the private Realtime channel `tank:<hostUserId>`.
 *
 * - Presence: who is here, their avatar and what they listen to (headset colour).
 * - Broadcast: the host's client owns the room state (timer mode, music mode, Duo Timer,
 *   Joint Room Queue) and broadcasts it; visitors send requests.
 * - The host's YouTube player is the room's music; listeners follow it (listen along).
 * - While the room is co-op, a heartbeat tells the server who shares the room, which the
 *   friend hatch conditions use.
 */
export class TankRoomClient {
  private identity: RoomIdentity | null = null;
  private serverOffsetMs = 0;

  private readonly deps: RoomDeps;
  private channel: RoomChannel | null = null;
  private generation = 0;
  private enterRequest = 0;
  private hostId: string | null = null;
  private connection: RoomConnection = 'idle';
  private errorMessage: string | null = null;
  private participants: RoomParticipant[] = [];
  private config: RoomConfig = initialRoomConfig();
  private duo: DuoTimerState = initialDuoState();
  private music: MusicSyncState | null = null;
  private participantMusic: Record<string, MusicSyncState> = {};
  private listeningAlong = false;
  private listeningToUserId: string | null = null;
  private listeningBefore: ListeningSnapshot | null = null;
  private followLoading = false;
  /** The follow load in progress, so leaving can wait for it before restoring music. */
  private followInFlight: Promise<void> | null = null;
  /** The followed participant changed something while a follow load was still running. */
  private followPending = false;
  private lastFollowLoadAt = 0;
  private followEstablished = false;
  private myMusicStatus: MusicStatus = 'none';
  private myTrackTitle: string | null = null;
  private tankVersion = 0;
  private readonly profileCache = new Map<string, TrustedProfile>();
  private readonly profileRequested = new Set<string>();
  private joinedAt = 0;

  private lastPublishedMusic: MusicSyncState | null = null;
  private lastPublishedVisitorMusic: MusicSyncState | null = null;
  private lastDriftCheck = 0;
  private presenceTimer: ReturnType<typeof setTimeout> | null = null;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private heartbeatSent = false;
  private lastHeartbeatStatus: MusicStatus | null = null;

  private snapshot: RoomSnapshot;
  private listeners = new Set<(snap: RoomSnapshot) => void>();
  private engineUnsub: (() => void) | null = null;

  constructor(deps: Partial<RoomDeps> = {}) {
    this.deps = { ...defaultDeps(), ...deps };
    this.snapshot = this.buildSnapshot();
  }

  // --- public API -------------------------------------------------------------------------

  public subscribe(cb: (snap: RoomSnapshot) => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  public getSnapshot(): RoomSnapshot {
    return this.snapshot;
  }

  public setServerOffset(ms: number): void {
    this.serverOffsetMs = Number.isFinite(ms) ? ms : 0;
  }

  /** Updates who we are (display name / avatar changes are re-announced in the room). */
  public setIdentity(identity: RoomIdentity | null): void {
    const prev = this.identity;
    this.identity = identity;
    if (!identity) {
      // Signed out: never start the previous user's music again
      void this.leave(false);
      return;
    }
    if (
      prev &&
      prev.userId === identity.userId &&
      (prev.displayName !== identity.displayName || prev.avatarUrl !== identity.avatarUrl)
    ) {
      this.schedulePresence();
    }
  }

  /** Joins the room of `hostId` (your own id = your own tank). */
  public async enter(hostId: string): Promise<void> {
    if (!this.identity || !this.deps.realtime.isConfigured) return;
    if (this.hostId === hostId && this.channel) return;
    const request = ++this.enterRequest;
    await this.teardown(true);
    // A newer enter()/leave() happened while the old room was being cleaned up
    if (!this.identity || request !== this.enterRequest) return;

    const gen = ++this.generation;
    const me = this.identity.userId;
    const isHost = hostId === me;
    this.hostId = hostId;
    this.connection = 'connecting';
    this.errorMessage = null;
    this.joinedAt = Date.now();
    this.resetRoomState(isHost);
    this.ensureEngineSubscription();
    this.refreshMusicStatus(this.deps.engine.getSnapshot());
    this.emit();

    try {
      await this.deps.realtime.setAuth();
    } catch {
      // The channel join reports the error below
    }
    if (gen !== this.generation) return;

    const channel = this.deps.realtime.channel(roomTopic(hostId), {
      config: {
        private: true,
        presence: { key: me, enabled: true },
        broadcast: { self: false, ack: false },
      },
    });
    this.channel = channel;

    channel.on('presence', { event: 'sync' }, () => {
      if (gen === this.generation) this.onPresenceSync();
    });
    channel.on('presence', { event: 'join' }, ({ key, currentPresences }) => {
      if (gen !== this.generation) return;
      // Bring newcomers up to date with the room state. realtime-js also reports a join when
      // someone already here updates their presence (headset change): skip those.
      const alreadyHere = Array.isArray(currentPresences) && currentPresences.length > 0;
      if (key !== me && !alreadyHere) {
        if (this.isHost()) this.sendFullState();
        else this.publishVisitorMusic(true);
      }
    });
    channel.on('broadcast', { event: ROOM_BROADCAST_EVENT }, ({ payload }) => {
      if (gen === this.generation) this.onBroadcast(payload);
    });

    channel.subscribe((status, err) => {
      if (gen !== this.generation) return;
      if (status === 'SUBSCRIBED') {
        this.connection = 'live';
        this.errorMessage = null;
        void channel.track(this.presenceMeta());
        if (!this.isHost()) {
          this.send({ type: 'state_request', from: me });
          this.publishVisitorMusic(true);
        }
        this.emit();
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        this.connection = 'error';
        this.errorMessage =
          status === 'TIMED_OUT'
            ? 'The live room timed out. Reconnecting…'
            : err?.message?.includes('nauthorized')
            ? 'You are not allowed in this room.'
            : 'Live room unavailable. Reconnecting…';
        this.onPresenceLost();
        this.emit();
      } else if (status === 'CLOSED' && this.connection !== 'idle') {
        this.connection = 'error';
        this.errorMessage = 'Disconnected from the live room.';
        this.onPresenceLost();
        this.emit();
      }
    });
  }

  /**
   * Leaves the room: unsubscribes, clears the server heartbeat and stops the room audio
   * override (`restoreMusic` gives a listener their own music back).
   */
  public async leave(restoreMusic = true): Promise<void> {
    // Cancels an enter() that is still cleaning up the previous room
    this.enterRequest += 1;
    await this.teardown(restoreMusic);
  }

  private async teardown(restoreMusic: boolean): Promise<void> {
    const channel = this.channel;
    const wasInRoom = this.hostId !== null;
    this.generation += 1;
    this.channel = null;
    this.hostId = null;
    this.connection = 'idle';
    this.errorMessage = null;
    this.participants = [];
    this.clearPresenceTimer();
    this.stopHeartbeat(true);
    await this.stopListeningAlong(restoreMusic);
    this.resetRoomState(false);
    if (wasInRoom) this.emit();

    if (channel) {
      try {
        await channel.untrack();
      } catch {
        // Ignore: the socket may already be closed
      }
      try {
        await this.deps.realtime.removeChannel(channel);
      } catch {
        // Ignore
      }
    }
  }

  // Host controls ---------------------------------------------------------------------------

  public setTimerMode(mode: RoomTimerMode): void {
    if (!this.isHost() || this.config.timerMode === mode) return;
    this.config = { ...this.config, timerMode: mode, updatedAt: this.nowServer() };
    this.broadcastConfig();
    this.emit();
  }

  public setMusicMode(mode: RoomMusicMode): void {
    if (!this.isHost() || this.config.musicMode === mode) return;
    let jointQueue: JointQueueItem[] = [];
    if (mode === 'joint' && this.identity) {
      // Start the Joint Room Queue with whatever the host is playing, without restarting it
      const snap = this.deps.engine.getSnapshot();
      const videoId = snap.activeProvider === 'youtube' ? snap.track.videoId : undefined;
      if (videoId) {
        const item: JointQueueItem = {
          key: `joint-${makeUuid()}`,
          videoId,
          title: snap.track.title || 'YouTube video',
          addedBy: this.identity.userId,
          addedByName: this.identity.displayName,
        };
        jointQueue = [item];
        this.deps.engine.adoptYouTubeQueue(jointToQueue(jointQueue), 0, JOINT_QUEUE_SOURCE_ID, JOINT_LABEL);
      }
    }
    this.config = { ...this.config, musicMode: mode, jointQueue, updatedAt: this.nowServer() };
    this.broadcastConfig();
    this.publishHostMusic(true);
    this.emit();
  }

  // Shared controls -------------------------------------------------------------------------

  public duoCommand(action: DuoAction, minutes?: DuoMinutes): void {
    if (!this.identity || !this.snapshot.isCoop) return;
    if (this.isHost()) {
      this.applyDuo(action, minutes);
    } else {
      this.send({
        type: 'timer_command',
        from: this.identity.userId,
        action,
        ...(action === 'set_duration' && minutes ? { minutes } : {}),
      });
    }
  }

  /** Adds a single video to the Joint Room Queue (host applies it, visitors request it). */
  public addToJointQueue(videoId: string, title: string): boolean {
    if (!this.identity || !this.snapshot.isCoop || this.config.musicMode !== 'joint') return false;
    if (this.isHost()) {
      this.hostAddToQueue(this.identity.userId, this.identity.displayName, videoId, title);
    } else {
      this.send({
        type: 'queue_add',
        from: this.identity.userId,
        fromName: this.identity.displayName,
        videoId,
        title,
      });
    }
    return true;
  }

  public skipJointTrack(): void {
    if (!this.identity || !this.snapshot.isCoop || this.config.musicMode !== 'joint') return;
    if (this.isHost()) this.hostSkip();
    else this.send({ type: 'queue_skip', from: this.identity.userId });
  }

  /**
   * Follow another participant's YouTube music (defaults to the host; hosts can pass a
   * guest's userId to listen along with the guest), or stop and go back to your own music.
   */
  public async setListeningAlong(on: boolean, targetUserId?: string): Promise<void> {
    if (!this.hostId || !this.identity) return;
    if (on) {
      const target = targetUserId ?? this.hostId;
      if (!target || target === this.identity.userId || !this.snapshot.isCoop) return;
      if (this.listeningAlong && this.listeningToUserId === target) return;
      if (!this.listeningAlong) {
        this.listeningBefore = this.deps.engine.captureListening();
      }
      this.listeningAlong = true;
      this.listeningToUserId = target;
      this.followEstablished = false;
      this.emit();
      await this.followRoomMusic(true);
    } else {
      await this.stopListeningAlong(true);
    }
  }

  /** Host: tell visitors to reload the tank (fish moved in/out, hatch, merge…). */
  public notifyTankChanged(): void {
    if (!this.identity || !this.isHost() || this.participants.length < 2) return;
    this.send({ type: 'tank_changed', from: this.identity.userId });
  }

  // --- internals ----------------------------------------------------------------------------

  private isHost(): boolean {
    return Boolean(this.identity && this.hostId && this.identity.userId === this.hostId);
  }

  private nowServer(): number {
    return Date.now() + this.serverOffsetMs;
  }

  private resetRoomState(isHost: boolean): void {
    // A host starts with a fresh timestamp so its state always wins over stale visitor caches
    const stamp = isHost ? this.nowServer() : 0;
    this.config = { ...initialRoomConfig(), updatedAt: stamp };
    this.duo = { ...initialDuoState(), updatedAt: stamp };
    this.music = null;
    this.participantMusic = {};
    this.lastPublishedMusic = null;
    this.lastPublishedVisitorMusic = null;
    this.tankVersion = 0;
  }

  private presenceMeta(): PresenceMeta {
    const id = this.identity;
    return {
      userId: id?.userId ?? '',
      role: this.isHost() ? 'host' : 'visitor',
      displayName: id?.displayName ?? 'Angler',
      avatarUrl: id?.avatarUrl ?? null,
      musicStatus: this.myMusicStatus,
      headsetColor: headsetColorFor(this.myMusicStatus),
      trackTitle: this.myMusicStatus === 'none' ? null : this.myTrackTitle,
      joinedAt: this.joinedAt,
    };
  }

  private schedulePresence(): void {
    if (!this.channel || this.connection !== 'live') return;
    this.clearPresenceTimer();
    this.presenceTimer = setTimeout(() => {
      this.presenceTimer = null;
      if (this.channel && this.connection === 'live') void this.channel.track(this.presenceMeta());
    }, PRESENCE_DEBOUNCE_MS);
  }

  private clearPresenceTimer(): void {
    if (this.presenceTimer !== null) {
      clearTimeout(this.presenceTimer);
      this.presenceTimer = null;
    }
  }

  private send(message: RoomMessage): void {
    if (!this.channel || this.connection !== 'live') return;
    void this.channel.send({ type: 'broadcast', event: ROOM_BROADCAST_EVENT, payload: message });
  }

  private broadcastConfig(): void {
    if (!this.identity) return;
    this.send({ type: 'room_config', from: this.identity.userId, ...this.config });
  }

  private broadcastDuo(): void {
    if (!this.identity) return;
    this.send({ type: 'timer_sync', from: this.identity.userId, ...this.duo });
  }

  private sendFullState(): void {
    if (!this.isHost() || !this.identity) return;
    this.broadcastConfig();
    this.broadcastDuo();
    this.publishHostMusic(true);
  }

  private onPresenceSync(): void {
    if (!this.channel || !this.identity || !this.hostId) return;
    const state = this.channel.presenceState() as Record<string, unknown[]>;
    const wasHostOnline = this.snapshot.hostOnline;
    this.participants = this.withTrustedProfiles(
      participantsFromPresence(state, this.hostId, this.identity.userId)
    );
    this.loadMissingProfiles();
    const hostOnline = this.participants.some((p) => p.userId === this.hostId);
    const presentIds = new Set(this.participants.map((p) => p.userId));
    for (const uid of Object.keys(this.participantMusic)) {
      if (!presentIds.has(uid)) {
        delete this.participantMusic[uid];
      }
    }

    if (!this.isHost()) {
      if (hostOnline && !wasHostOnline) {
        // The host (re)joined: forget any cached state and ask for the current one
        this.resetRoomState(false);
        this.send({ type: 'state_request', from: this.identity.userId });
        this.publishVisitorMusic(true);
      } else if (!hostOnline && wasHostOnline) {
        this.music = null;
        void this.stopListeningAlong(true);
      }
    }
    if (
      this.listeningAlong &&
      this.listeningToUserId &&
      !presentIds.has(this.listeningToUserId)
    ) {
      void this.stopListeningAlong(true);
    }
    this.emit();
    this.updateHeartbeat();
  }

  /** Names and avatars from `profiles` (loaded once per user) override the presence payload. */
  private withTrustedProfiles(list: RoomParticipant[]): RoomParticipant[] {
    return list.map((p) => {
      // Your own entry follows your live identity (it may have just changed)
      const trusted = p.isSelf ? undefined : this.profileCache.get(p.userId);
      return trusted
        ? { ...p, displayName: trusted.displayName.slice(0, 40), avatarUrl: trusted.avatarUrl }
        : p;
    });
  }

  private loadMissingProfiles(): void {
    const fetchProfiles = this.deps.server.profiles;
    if (!fetchProfiles) return;
    const missing = this.participants
      .filter((p) => !p.isSelf)
      .map((p) => p.userId)
      .filter((id) => !this.profileCache.has(id) && !this.profileRequested.has(id));
    if (missing.length === 0) return;
    missing.forEach((id) => this.profileRequested.add(id));
    const gen = this.generation;
    void fetchProfiles(missing)
      .then((rows) => {
        rows.forEach((row) => this.profileCache.set(row.userId, row));
        if (gen !== this.generation || rows.length === 0) return;
        this.participants = this.withTrustedProfiles(this.participants);
        this.emit();
      })
      .catch(() => {
        // Keep the presence names; try again on the next presence change
        missing.forEach((id) => this.profileRequested.delete(id));
      });
  }

  private onPresenceLost(): void {
    this.participants = this.participants.filter((p) => p.isSelf);
    this.participantMusic = {};
    if (!this.isHost()) {
      this.music = null;
    }
    if (this.listeningAlong) {
      void this.stopListeningAlong(true);
    }
    this.updateHeartbeat();
  }

  private onBroadcast(payload: unknown): void {
    const msg = parseRoomMessage(payload);
    if (!msg || !this.identity || !this.hostId) return;

    if (HOST_MESSAGE_TYPES.has(msg.type)) {
      // Only the room owner may change the room state (another tab of the host included)
      if (msg.from !== this.hostId) return;
      switch (msg.type) {
        case 'room_config':
          if (msg.updatedAt < this.config.updatedAt) return;
          this.config = {
            timerMode: msg.timerMode,
            musicMode: msg.musicMode,
            jointQueue: msg.jointQueue,
            updatedAt: msg.updatedAt,
          };
          break;
        case 'timer_sync':
          if (msg.updatedAt < this.duo.updatedAt) return;
          this.duo = {
            status: msg.status,
            durationSec: msg.durationSec,
            startedAtServerMs: msg.startedAtServerMs,
            remainingMs: msg.remainingMs,
            sessionId: msg.sessionId,
            updatedAt: msg.updatedAt,
          };
          break;
        case 'music_sync': {
          if (this.isHost()) return;
          if (this.music && msg.updatedAt < this.music.updatedAt) return;
          const prev = this.music;
          const nextMusic: MusicSyncState = {
            videoId: msg.videoId,
            title: msg.title,
            isPlaying: msg.isPlaying,
            timestampSec: msg.timestampSec,
            updatedAt: msg.updatedAt,
            jointKey: msg.jointKey,
          };
          this.music = nextMusic;
          this.participantMusic = { ...this.participantMusic, [msg.from]: nextMusic };
          const changed =
            !prev || prev.videoId !== msg.videoId || prev.isPlaying !== msg.isPlaying;
          if (this.listeningAlong && this.listeningToUserId === msg.from) {
            void this.followRoomMusic(changed);
          }
          break;
        }
        case 'tank_changed':
          this.tankVersion += 1;
          break;
        default:
          break;
      }
      this.emit();
      return;
    }

    // Visitor music broadcast: anyone in the room (including the host!) can listen along
    if (msg.type === 'participant_music') {
      if (msg.from === this.identity.userId) return;
      if (!this.participants.some((p) => p.userId === msg.from)) return;
      const prev = this.participantMusic[msg.from];
      if (prev && msg.updatedAt < prev.updatedAt) return;
      const nextMusic: MusicSyncState = {
        videoId: msg.videoId,
        title: msg.title,
        isPlaying: msg.isPlaying,
        timestampSec: msg.timestampSec,
        updatedAt: msg.updatedAt,
        jointKey: null,
      };
      this.participantMusic = { ...this.participantMusic, [msg.from]: nextMusic };
      const changed =
        !prev || prev.videoId !== msg.videoId || prev.isPlaying !== msg.isPlaying;
      if (this.listeningAlong && this.listeningToUserId === msg.from) {
        void this.followRoomMusic(changed);
      }
      this.emit();
      return;
    }

    // Requests from visitors: state_request also prompts other visitors to share their track
    if (msg.type === 'state_request' && !this.isHost()) {
      if (this.participants.some((p) => p.userId === msg.from)) {
        this.publishVisitorMusic(true);
      }
      return;
    }

    // Requests from visitors: only the host handles them, only from people in the room
    if (!this.isHost()) return;
    if (!this.participants.some((p) => p.userId === msg.from)) return;
    switch (msg.type) {
      case 'state_request':
        this.sendFullState();
        break;
      case 'timer_command':
        this.applyDuo(msg.action, msg.minutes);
        break;
      case 'queue_add':
        if (this.config.musicMode === 'joint') {
          const name =
            this.participants.find((p) => p.userId === msg.from)?.displayName ?? msg.fromName;
          this.hostAddToQueue(msg.from, name, msg.videoId, msg.title);
        }
        break;
      case 'queue_skip':
        if (this.config.musicMode === 'joint') this.hostSkip();
        break;
      default:
        break;
    }
  }

  private applyDuo(action: DuoAction, minutes?: DuoMinutes): void {
    if (this.config.timerMode !== 'duo') return;
    const next = applyDuoAction(this.duo, action, this.nowServer(), makeUuid, minutes);
    if (next === this.duo) return;
    this.duo = next;
    this.broadcastDuo();
    this.emit();
  }

  private hostAddToQueue(addedBy: string, addedByName: string, videoId: string, title: string): void {
    const snap = this.deps.engine.getSnapshot();
    const playingJoint =
      snap.activeProvider === 'youtube' && snap.queue.sourceId === JOINT_QUEUE_SOURCE_ID;
    const item: JointQueueItem = {
      key: `joint-${makeUuid()}`,
      videoId,
      title: title || 'YouTube video',
      addedBy,
      addedByName,
    };
    const queue = appendToJointQueue(
      this.config.jointQueue,
      item,
      playingJoint ? snap.queue.currentKey : null
    );
    this.config = { ...this.config, jointQueue: queue, updatedAt: this.nowServer() };
    this.broadcastConfig();
    this.emit();

    const tracks = jointToQueue(queue);
    if (playingJoint) {
      this.deps.engine.syncPlaylist(JOINT_QUEUE_SOURCE_ID, tracks);
      const t = snap.track;
      const finished = !snap.isPlaying && t.durationSec > 0 && t.currentTimeSec >= t.durationSec - 1.5;
      if (finished) void this.deps.engine.next();
    } else {
      // The host was not playing the room queue: start it at the new track
      void this.deps.engine.playQueue(tracks, queue.length - 1, JOINT_QUEUE_SOURCE_ID, JOINT_LABEL);
    }
  }

  private hostSkip(): void {
    const snap = this.deps.engine.getSnapshot();
    if (snap.activeProvider === 'youtube' && snap.queue.sourceId === JOINT_QUEUE_SOURCE_ID) {
      void this.deps.engine.next();
    } else if (this.config.jointQueue.length > 0) {
      void this.deps.engine.playQueue(
        jointToQueue(this.config.jointQueue),
        0,
        JOINT_QUEUE_SOURCE_ID,
        JOINT_LABEL
      );
    }
  }

  // Music ----------------------------------------------------------------------------------

  private ensureEngineSubscription(): void {
    if (this.engineUnsub) return;
    this.engineUnsub = this.deps.engine.subscribe((snap) => this.onEngineSnapshot(snap));
  }

  private onEngineSnapshot(snap: MusicEngineSnapshot): void {
    if (!this.hostId) return;

    if (this.listeningAlong && !this.followLoading && !snap.isTransitioning) {
      const onFollow =
        snap.activeProvider === 'youtube' && snap.queue.sourceId === ROOM_FOLLOW_SOURCE_ID;
      if (onFollow) {
        this.followEstablished = true;
      } else if (this.followEstablished) {
        // The listener picked their own music: they left the followed participant's audio
        this.listeningAlong = false;
        this.listeningToUserId = null;
        this.listeningBefore = null;
        this.followEstablished = false;
        this.emit();
      }
    }

    this.refreshMusicStatus(snap);

    if (this.isHost()) {
      this.learnJointTitle(snap);
      this.publishHostMusic(false);
    } else if (!this.listeningAlong) {
      this.publishVisitorMusic(false);
    }
    if (this.listeningAlong && Date.now() - this.lastDriftCheck > DRIFT_CHECK_MS) {
      this.lastDriftCheck = Date.now();
      void this.followRoomMusic(false);
    }
  }

  private refreshMusicStatus(snap: MusicEngineSnapshot): void {
    const onFollow =
      snap.activeProvider === 'youtube' && snap.queue.sourceId === ROOM_FOLLOW_SOURCE_ID;
    const status = computeMusicStatus({
      isHost: this.isHost(),
      listeningAlong: this.listeningAlong && onFollow,
      provider: snap.activeProvider,
      isPlaying: snap.isPlaying,
      muted: snap.muted,
      masterVolume: snap.masterVolume,
    });
    const title = status === 'none' ? null : snap.track.title || null;
    if (status !== this.myMusicStatus || title !== this.myTrackTitle) {
      const statusChanged = status !== this.myMusicStatus;
      this.myMusicStatus = status;
      this.myTrackTitle = title;
      this.schedulePresence();
      if (statusChanged) {
        this.emit();
        this.updateHeartbeat();
      }
    }
  }

  private hostMusicFromEngine(): MusicSyncState {
    const snap = this.deps.engine.getSnapshot();
    const videoId = snap.activeProvider === 'youtube' ? snap.track.videoId ?? null : null;
    return {
      videoId,
      title: videoId ? snap.track.title : '',
      isPlaying: Boolean(videoId) && snap.isPlaying,
      timestampSec: videoId ? snap.track.currentTimeSec : 0,
      updatedAt: this.nowServer(),
      jointKey:
        videoId && snap.queue.sourceId === JOINT_QUEUE_SOURCE_ID ? snap.queue.currentKey : null,
    };
  }

  /** Host: broadcast the room music when it changes (and every 10s while playing). */
  private publishHostMusic(force: boolean): void {
    if (!this.isHost() || !this.identity) return;
    const next = this.hostMusicFromEngine();
    this.music = next;
    this.participantMusic = { ...this.participantMusic, [this.identity.userId]: next };
    const last = this.lastPublishedMusic;
    const shouldSend =
      force ||
      !last ||
      last.videoId !== next.videoId ||
      last.isPlaying !== next.isPlaying ||
      last.jointKey !== next.jointKey ||
      last.title !== next.title ||
      (next.isPlaying &&
        (Math.abs(expectedPositionSec(last, next.updatedAt) - next.timestampSec) > 2 ||
          next.updatedAt - last.updatedAt > MUSIC_REFRESH_MS));
    if (!shouldSend) return;
    this.lastPublishedMusic = next;
    if (this.participants.length >= 2 || force) {
      this.send({ type: 'music_sync', from: this.identity.userId, ...next });
    }
    this.emit();
  }

  /** Visitor: share own YouTube playback state so the host (or another guest) can listen along. */
  private publishVisitorMusic(force: boolean): void {
    if (this.isHost() || !this.identity) return;
    const snap = this.deps.engine.getSnapshot();
    const isOwnYouTube =
      snap.activeProvider === 'youtube' &&
      snap.queue.sourceId !== ROOM_FOLLOW_SOURCE_ID &&
      Boolean(snap.track.videoId);
    const next: MusicSyncState = {
      videoId: isOwnYouTube ? snap.track.videoId ?? null : null,
      title: isOwnYouTube ? snap.track.title : '',
      isPlaying: isOwnYouTube && snap.isPlaying,
      timestampSec: isOwnYouTube ? snap.track.currentTimeSec : 0,
      updatedAt: this.nowServer(),
      jointKey: null,
    };
    this.participantMusic = { ...this.participantMusic, [this.identity.userId]: next };
    const last = this.lastPublishedVisitorMusic;
    const shouldSend =
      force ||
      !last ||
      last.videoId !== next.videoId ||
      last.isPlaying !== next.isPlaying ||
      last.title !== next.title ||
      (next.isPlaying &&
        (Math.abs(expectedPositionSec(last, next.updatedAt) - next.timestampSec) > 2 ||
          next.updatedAt - last.updatedAt > MUSIC_REFRESH_MS));
    if (!shouldSend) return;
    this.lastPublishedVisitorMusic = next;
    if (this.participants.length >= 2 || force) {
      this.send({ type: 'participant_music', from: this.identity.userId, ...next });
    }
  }

  /** Host: replace the "YouTube video" placeholder of link-added tracks with the real title. */
  private learnJointTitle(snap: MusicEngineSnapshot): void {
    if (this.config.musicMode !== 'joint' || snap.queue.sourceId !== JOINT_QUEUE_SOURCE_ID) return;
    const key = snap.queue.currentKey;
    const title = snap.track.title;
    if (!key || !title || title === JOINT_LABEL) return;
    const idx = this.config.jointQueue.findIndex((q) => q.key === key);
    if (idx < 0 || this.config.jointQueue[idx].title !== 'YouTube video') return;
    const jointQueue = [...this.config.jointQueue];
    jointQueue[idx] = { ...jointQueue[idx], title: title.slice(0, 200) };
    this.config = { ...this.config, jointQueue, updatedAt: this.nowServer() };
    this.broadcastConfig();
    this.emit();
  }

  /**
   * Listener: load / play / pause / seek to match the host. Play-state changes are only
   * applied when the host changed something (`hostChanged`), so a listener who pauses their
   * own player is not forced to resume by the periodic refresh.
   */
  private async followRoomMusic(sourceChanged: boolean): Promise<void> {
    if (!this.listeningAlong || !this.listeningToUserId) return;
    if (this.followLoading) {
      // Re-applied as soon as the current load finishes (see below)
      if (sourceChanged) this.followPending = true;
      return;
    }
    const targetId = this.listeningToUserId;
    const m = targetId === this.hostId ? this.music : this.participantMusic[targetId] ?? null;
    const snap = this.deps.engine.getSnapshot();
    const onFollow =
      snap.activeProvider === 'youtube' && snap.queue.sourceId === ROOM_FOLLOW_SOURCE_ID;

    if (!m || !m.videoId) {
      if (onFollow && snap.isPlaying && sourceChanged) await this.deps.engine.pause();
      return;
    }

    const expected = expectedPositionSec(m, this.nowServer());
    if (!onFollow || snap.track.videoId !== m.videoId) {
      // The periodic check also repairs a listener stuck on the wrong video, throttled so a
      // slow player is not reloaded over and over
      if (!sourceChanged && Date.now() - this.lastFollowLoadAt < FOLLOW_RELOAD_THROTTLE_MS) return;
      const gen = this.generation;
      const loadedVideoId = m.videoId;
      this.followLoading = true;
      this.followPending = false;
      this.lastFollowLoadAt = Date.now();
      const load = (async () => {
        try {
          // Small lead for the time the player needs to buffer. Leaving the room or stopping
          // Listen Along mid-load keeps the video cued instead of letting it start.
          await this.deps.engine.followRoomTrack(
            loadedVideoId,
            m.title,
            m.isPlaying ? expected + 1 : expected,
            m.isPlaying,
            ROOM_FOLLOW_SOURCE_ID,
            () => !this.listeningAlong || this.listeningToUserId !== targetId || gen !== this.generation
          );
        } finally {
          this.followLoading = false;
        }
      })();
      this.followInFlight = load;
      try {
        await load;
      } finally {
        if (this.followInFlight === load) this.followInFlight = null;
      }
      // The followed participant moved on while we were loading: catch up right away
      const latest =
        this.listeningToUserId === this.hostId
          ? this.music
          : this.listeningToUserId
          ? this.participantMusic[this.listeningToUserId] ?? null
          : null;
      if (
        this.listeningAlong &&
        gen === this.generation &&
        (this.followPending ||
          this.listeningToUserId !== targetId ||
          (latest?.videoId ?? null) !== loadedVideoId)
      ) {
        this.followPending = false;
        await this.followRoomMusic(true);
      }
      return;
    }

    if (sourceChanged) {
      if (m.isPlaying && !snap.isPlaying) await this.deps.engine.play();
      else if (!m.isPlaying && snap.isPlaying) await this.deps.engine.pause();
    }
    const now = this.deps.engine.getSnapshot();
    if (
      m.isPlaying &&
      now.isPlaying &&
      !now.isTransitioning &&
      Math.abs(now.track.currentTimeSec - expectedPositionSec(m, this.nowServer())) >
        DRIFT_TOLERANCE_SEC
    ) {
      this.deps.engine.seekYouTube(expectedPositionSec(m, this.nowServer()));
    }
  }

  private async stopListeningAlong(restore: boolean): Promise<void> {
    if (!this.listeningAlong && !this.listeningBefore) return;
    const before = this.listeningBefore;
    const wasFollowing = this.listeningAlong;
    this.listeningAlong = false;
    this.listeningToUserId = null;
    this.listeningBefore = null;
    this.followEstablished = false;
    this.followPending = false;
    this.emit();
    // A follow load may still be fading out the old source: let it finish (it now only cues
    // the room video) so the restore below sees, and replaces, the room track
    if (this.followInFlight) {
      try {
        await this.followInFlight;
      } catch {
        // Ignore: a failed load leaves nothing to undo
      }
    }
    const snap = this.deps.engine.getSnapshot();
    const onFollow =
      snap.activeProvider === 'youtube' && snap.queue.sourceId === ROOM_FOLLOW_SOURCE_ID;
    if (restore && wasFollowing && onFollow) {
      // Stop the room audio override and give the listener their own music back
      if (before) await this.deps.engine.restoreListening(before);
      else await this.deps.engine.pause();
    }
  }

  // Server heartbeat ------------------------------------------------------------------------

  private computeCoop(): boolean {
    const hostOnline =
      this.hostId !== null && this.participants.some((p) => p.userId === this.hostId);
    return this.connection === 'live' && hostOnline && this.participants.length >= 2;
  }

  private updateHeartbeat(): void {
    if (!this.computeCoop()) {
      this.stopHeartbeat(true);
      return;
    }
    if (this.heartbeatTimer === null) {
      this.heartbeatTimer = setInterval(() => this.sendHeartbeat(), HEARTBEAT_MS);
      this.sendHeartbeat();
    } else if (this.lastHeartbeatStatus !== this.myMusicStatus) {
      this.sendHeartbeat();
    }
  }

  private sendHeartbeat(): void {
    if (!this.hostId || !this.computeCoop()) return;
    this.heartbeatSent = true;
    this.lastHeartbeatStatus = this.myMusicStatus;
    void this.deps.server.heartbeat(this.hostId, this.myMusicStatus);
  }

  private stopHeartbeat(clearServer: boolean): void {
    if (this.heartbeatTimer !== null) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    this.lastHeartbeatStatus = null;
    if (clearServer && this.heartbeatSent) {
      this.heartbeatSent = false;
      void this.deps.server.leave();
    }
  }

  // Snapshot -------------------------------------------------------------------------------

  private buildSnapshot(): RoomSnapshot {
    const hostOnline =
      this.hostId !== null && this.participants.some((p) => p.userId === this.hostId);
    const isCoop = this.computeCoop();
    return {
      hostId: this.hostId,
      isHost: this.isHost(),
      connection: this.connection,
      errorMessage: this.errorMessage,
      participants: this.participants,
      hostOnline,
      isCoop,
      config: this.config,
      duo: this.duo,
      music: this.music,
      participantMusic: this.participantMusic,
      listeningAlong: this.listeningAlong,
      listeningToUserId: this.listeningToUserId,
      myMusicStatus: this.myMusicStatus,
      tankVersion: this.tankVersion,
      realtimeAvailable: this.deps.realtime.isConfigured,
    };
  }

  private emit(): void {
    this.snapshot = this.buildSnapshot();
    for (const cb of this.listeners) cb(this.snapshot);
  }
}

export const tankRoom = new TankRoomClient();
