import { isValidVideoId } from '../audio/musicPreferences';

/**
 * Social tank rooms (Beta 0.3.0-B): pure types, message validation and the Duo Timer state
 * machine. Everything here is free of Supabase / React so it can be unit tested.
 *
 * A room is the private Realtime channel `tank:<hostUserId>`. The host's client is the
 * authority for the room state (timer mode, music mode, Duo Timer, Joint Room Queue);
 * visitors send requests and apply what the host broadcasts.
 */

export const ROOM_TOPIC_PREFIX = 'tank:';
export const ROOM_BROADCAST_EVENT = 'room';

export function roomTopic(hostUserId: string): string {
  return `${ROOM_TOPIC_PREFIX}${hostUserId}`;
}

export type RoomTimerMode = 'single' | 'duo';
export type RoomMusicMode = 'host' | 'joint';
export type ParticipantRole = 'host' | 'visitor';

/** none: no YouTube audible · host_sync: playing the room's music · own_music: own YouTube */
export type MusicStatus = 'none' | 'host_sync' | 'own_music';

export const HOST_HEADSET_COLOR = '#3b82f6'; // blue: the room's (host's) music
export const OWN_MUSIC_HEADSET_COLOR = '#ef4444'; // red: their own YouTube music

export function headsetColorFor(status: MusicStatus): string | null {
  if (status === 'host_sync') return HOST_HEADSET_COLOR;
  if (status === 'own_music') return OWN_MUSIC_HEADSET_COLOR;
  return null;
}

/**
 * Headsets only show for YouTube / YouTube Music that is actually audible (never for the
 * Default OST, a paused player, mute or volume 0). The host's YouTube *is* the room music,
 * so the host and everyone listening along share the blue headset.
 */
export function computeMusicStatus(input: {
  isHost: boolean;
  listeningAlong: boolean;
  provider: 'default' | 'youtube';
  isPlaying: boolean;
  muted: boolean;
  masterVolume: number;
}): MusicStatus {
  const audibleYouTube =
    input.provider === 'youtube' && input.isPlaying && !input.muted && input.masterVolume > 0;
  if (!audibleYouTube) return 'none';
  if (input.isHost || input.listeningAlong) return 'host_sync';
  return 'own_music';
}

// --- Presence ------------------------------------------------------------------------------

export interface PresenceMeta {
  userId: string;
  role: ParticipantRole;
  displayName: string;
  avatarUrl: string | null;
  musicStatus: MusicStatus;
  headsetColor: string | null;
  /** Title of what they are listening to (YouTube only) */
  trackTitle: string | null;
  joinedAt: number;
}

export interface RoomParticipant extends PresenceMeta {
  isSelf: boolean;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_RE.test(value);
}

function str(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, max) : null;
}

function finiteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

const MUSIC_STATUSES: MusicStatus[] = ['none', 'host_sync', 'own_music'];

export function parsePresenceMeta(raw: unknown): PresenceMeta | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (!isUuid(r.userId)) return null;
  const role: ParticipantRole = r.role === 'host' ? 'host' : 'visitor';
  const musicStatus = MUSIC_STATUSES.includes(r.musicStatus as MusicStatus)
    ? (r.musicStatus as MusicStatus)
    : 'none';
  return {
    userId: r.userId,
    role,
    displayName: str(r.displayName, 40) ?? 'Angler',
    avatarUrl: str(r.avatarUrl, 600),
    musicStatus,
    // The colour is derived from the status, never trusted from the payload
    headsetColor: headsetColorFor(musicStatus),
    trackTitle: musicStatus === 'none' ? null : str(r.trackTitle, 200),
    joinedAt: finiteNumber(r.joinedAt) ?? 0,
  };
}

/**
 * Flattens a Supabase presence state (key -> metas[]) into one participant per user.
 * Only the host may claim the host role; the host is listed first, then by join time.
 */
export function participantsFromPresence(
  state: Record<string, unknown[]>,
  hostUserId: string,
  selfUserId: string
): RoomParticipant[] {
  const byUser = new Map<string, PresenceMeta>();
  for (const [key, metas] of Object.entries(state)) {
    if (!Array.isArray(metas)) continue;
    for (const raw of metas) {
      const meta = parsePresenceMeta(raw);
      // Each client joins with its own user id as the presence key: a meta claiming to be
      // someone else (e.g. the host) is dropped
      if (!meta || meta.userId !== key) continue;
      const fixed: PresenceMeta = {
        ...meta,
        role: meta.userId === hostUserId ? 'host' : 'visitor',
      };
      const prev = byUser.get(fixed.userId);
      // Several tabs of one user: prefer the one that is listening to something
      if (!prev || (prev.musicStatus === 'none' && fixed.musicStatus !== 'none')) {
        byUser.set(fixed.userId, fixed);
      }
    }
  }
  return [...byUser.values()]
    .map((m) => ({ ...m, isSelf: m.userId === selfUserId }))
    .sort((a, b) => {
      if (a.role !== b.role) return a.role === 'host' ? -1 : 1;
      return a.joinedAt - b.joinedAt;
    });
}

// --- Duo Timer -----------------------------------------------------------------------------

export type DuoMinutes = 15 | 25 | 50;
export const DUO_MINUTES: DuoMinutes[] = [15, 25, 50];

export function isDuoMinutes(value: unknown): value is DuoMinutes {
  return value === 15 || value === 25 || value === 50;
}

export interface DuoTimerState {
  status: 'idle' | 'running' | 'paused';
  durationSec: number;
  /**
   * Server-clock ms at which the running session effectively started, so it always ends at
   * startedAtServerMs + durationSec * 1000 (a resume after a pause shifts it forward).
   */
  startedAtServerMs: number | null;
  /** Time left while paused / idle */
  remainingMs: number;
  /** New for every fresh start; shared with the server to verify the Duo */
  sessionId: string | null;
  updatedAt: number;
}

export function initialDuoState(minutes: DuoMinutes = 25): DuoTimerState {
  return {
    status: 'idle',
    durationSec: minutes * 60,
    startedAtServerMs: null,
    remainingMs: minutes * 60_000,
    sessionId: null,
    updatedAt: 0,
  };
}

export function duoEndsAtServerMs(state: DuoTimerState): number | null {
  if (state.status !== 'running' || state.startedAtServerMs === null) return null;
  return state.startedAtServerMs + state.durationSec * 1000;
}

/** A running session whose end time has passed counts as finished (idle, same duration). */
export function effectiveDuo(state: DuoTimerState, nowServerMs: number): DuoTimerState {
  const endsAt = duoEndsAtServerMs(state);
  if (endsAt !== null && nowServerMs >= endsAt) {
    return {
      ...state,
      status: 'idle',
      startedAtServerMs: null,
      remainingMs: state.durationSec * 1000,
      sessionId: null,
    };
  }
  return state;
}

export function duoRemainingMs(state: DuoTimerState, nowServerMs: number): number {
  const endsAt = duoEndsAtServerMs(state);
  if (endsAt === null) return Math.max(0, state.remainingMs);
  return Math.max(0, endsAt - nowServerMs);
}

export type DuoAction = 'start' | 'pause' | 'reset' | 'set_duration';

export function applyDuoAction(
  current: DuoTimerState,
  action: DuoAction,
  nowServerMs: number,
  newSessionId: () => string,
  minutes?: DuoMinutes
): DuoTimerState {
  const state = effectiveDuo(current, nowServerMs);
  const durationMs = state.durationSec * 1000;
  switch (action) {
    case 'start': {
      if (state.status === 'running') return state;
      if (state.status === 'paused' && state.sessionId) {
        const remaining = Math.max(1000, Math.min(durationMs, state.remainingMs));
        return {
          ...state,
          status: 'running',
          startedAtServerMs: nowServerMs - (durationMs - remaining),
          remainingMs: remaining,
          updatedAt: nowServerMs,
        };
      }
      return {
        ...state,
        status: 'running',
        startedAtServerMs: nowServerMs,
        remainingMs: durationMs,
        sessionId: newSessionId(),
        updatedAt: nowServerMs,
      };
    }
    case 'pause': {
      if (state.status !== 'running') return state;
      return {
        ...state,
        status: 'paused',
        startedAtServerMs: null,
        remainingMs: duoRemainingMs(state, nowServerMs),
        updatedAt: nowServerMs,
      };
    }
    case 'reset':
      return {
        ...state,
        status: 'idle',
        startedAtServerMs: null,
        remainingMs: durationMs,
        sessionId: null,
        updatedAt: nowServerMs,
      };
    case 'set_duration': {
      if (!isDuoMinutes(minutes) || state.status === 'running') return state;
      return {
        status: 'idle',
        durationSec: minutes * 60,
        startedAtServerMs: null,
        remainingMs: minutes * 60_000,
        sessionId: null,
        updatedAt: nowServerMs,
      };
    }
    default:
      return state;
  }
}

// --- Room music --------------------------------------------------------------------------

/** What the host's YouTube player is doing (the room's music). */
export interface MusicSyncState {
  videoId: string | null;
  title: string;
  isPlaying: boolean;
  timestampSec: number;
  updatedAt: number;
  /** Joint Room Queue entry that is playing, when the host plays the joint queue */
  jointKey: string | null;
}

/** Where a listener's player should be right now. */
export function expectedPositionSec(music: MusicSyncState, nowServerMs: number): number {
  if (!music.isPlaying) return Math.max(0, music.timestampSec);
  return Math.max(0, music.timestampSec + (nowServerMs - music.updatedAt) / 1000);
}

export interface JointQueueItem {
  key: string;
  videoId: string;
  title: string;
  addedBy: string;
  addedByName: string;
}

export const MAX_JOINT_QUEUE = 50;
export const JOINT_QUEUE_SOURCE_ID = 'room-joint';
export const ROOM_FOLLOW_SOURCE_ID = 'room-follow';

/** Appends a track; when full, drops the oldest entries that are not playing. */
export function appendToJointQueue(
  queue: JointQueueItem[],
  item: JointQueueItem,
  playingKey: string | null
): JointQueueItem[] {
  const next = [...queue, item];
  while (next.length > MAX_JOINT_QUEUE) {
    const dropAt = next.findIndex((q) => q.key !== playingKey);
    if (dropAt < 0) break;
    next.splice(dropAt, 1);
  }
  return next;
}

export interface RoomConfig {
  timerMode: RoomTimerMode;
  musicMode: RoomMusicMode;
  jointQueue: JointQueueItem[];
  updatedAt: number;
}

export function initialRoomConfig(): RoomConfig {
  return { timerMode: 'single', musicMode: 'host', jointQueue: [], updatedAt: 0 };
}

// --- Broadcast messages -----------------------------------------------------------------

/** Host -> room */
export interface TimerSyncMessage extends DuoTimerState {
  type: 'timer_sync';
  from: string;
}
export interface MusicSyncMessage extends MusicSyncState {
  type: 'music_sync';
  from: string;
}
export interface RoomConfigMessage extends RoomConfig {
  type: 'room_config';
  from: string;
}
export interface TankChangedMessage {
  type: 'tank_changed';
  from: string;
}

/** Visitor -> host */
export interface StateRequestMessage {
  type: 'state_request';
  from: string;
}
export interface TimerCommandMessage {
  type: 'timer_command';
  from: string;
  action: DuoAction;
  minutes?: DuoMinutes;
}
export interface QueueAddMessage {
  type: 'queue_add';
  from: string;
  fromName: string;
  videoId: string;
  title: string;
}
export interface QueueSkipMessage {
  type: 'queue_skip';
  from: string;
}
/** Visitor -> room: lets the host (or other visitors) listen along to a guest's YouTube music */
export interface ParticipantMusicMessage extends MusicSyncState {
  type: 'participant_music';
  from: string;
}

export type RoomMessage =
  | TimerSyncMessage
  | MusicSyncMessage
  | RoomConfigMessage
  | TankChangedMessage
  | StateRequestMessage
  | TimerCommandMessage
  | QueueAddMessage
  | QueueSkipMessage
  | ParticipantMusicMessage;

export const HOST_MESSAGE_TYPES: ReadonlySet<RoomMessage['type']> = new Set([
  'timer_sync',
  'music_sync',
  'room_config',
  'tank_changed',
]);

function parseJointItem(raw: unknown): JointQueueItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const key = str(r.key, 80);
  if (!key || !isValidVideoId(r.videoId) || !isUuid(r.addedBy)) return null;
  return {
    key,
    videoId: r.videoId,
    title: str(r.title, 200) ?? 'YouTube video',
    addedBy: r.addedBy,
    addedByName: str(r.addedByName, 40) ?? 'Angler',
  };
}

function parseDuoFields(r: Record<string, unknown>): DuoTimerState | null {
  const status = r.status;
  if (status !== 'idle' && status !== 'running' && status !== 'paused') return null;
  const durationSec = finiteNumber(r.durationSec);
  if (durationSec === null || !isDuoMinutes(durationSec / 60)) return null;
  const startedAt = finiteNumber(r.startedAtServerMs);
  if (status === 'running' && startedAt === null) return null;
  const sessionId = r.sessionId === null || r.sessionId === undefined ? null : r.sessionId;
  if (sessionId !== null && !isUuid(sessionId)) return null;
  if (status !== 'idle' && sessionId === null) return null;
  const remaining = finiteNumber(r.remainingMs) ?? durationSec * 1000;
  return {
    status,
    durationSec,
    startedAtServerMs: status === 'running' ? startedAt : null,
    remainingMs: Math.max(0, Math.min(durationSec * 1000, remaining)),
    sessionId: sessionId as string | null,
    updatedAt: finiteNumber(r.updatedAt) ?? 0,
  };
}

/** Validates an incoming broadcast payload. Anything malformed is dropped. */
export function parseRoomMessage(raw: unknown): RoomMessage | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (!isUuid(r.from)) return null;
  const from = r.from;

  switch (r.type) {
    case 'timer_sync': {
      const duo = parseDuoFields(r);
      return duo ? { type: 'timer_sync', from, ...duo } : null;
    }
    case 'music_sync':
    case 'participant_music': {
      const videoId = r.videoId === null || r.videoId === undefined ? null : r.videoId;
      if (videoId !== null && !isValidVideoId(videoId)) return null;
      const ts = finiteNumber(r.timestampSec);
      const updatedAt = finiteNumber(r.updatedAt);
      if (ts === null || updatedAt === null) return null;
      return {
        type: r.type,
        from,
        videoId: videoId as string | null,
        title: str(r.title, 200) ?? '',
        isPlaying: r.isPlaying === true && videoId !== null,
        timestampSec: Math.max(0, ts),
        updatedAt,
        jointKey: r.type === 'music_sync' ? str(r.jointKey, 80) : null,
      };
    }
    case 'room_config': {
      if (r.timerMode !== 'single' && r.timerMode !== 'duo') return null;
      if (r.musicMode !== 'host' && r.musicMode !== 'joint') return null;
      const queue = Array.isArray(r.jointQueue)
        ? r.jointQueue
            .slice(0, MAX_JOINT_QUEUE)
            .map(parseJointItem)
            .filter((q): q is JointQueueItem => q !== null)
        : [];
      return {
        type: 'room_config',
        from,
        timerMode: r.timerMode,
        musicMode: r.musicMode,
        jointQueue: queue,
        updatedAt: finiteNumber(r.updatedAt) ?? 0,
      };
    }
    case 'tank_changed':
      return { type: 'tank_changed', from };
    case 'state_request':
      return { type: 'state_request', from };
    case 'timer_command': {
      const action = r.action;
      if (action !== 'start' && action !== 'pause' && action !== 'reset' && action !== 'set_duration') {
        return null;
      }
      if (action === 'set_duration' && !isDuoMinutes(r.minutes)) return null;
      return {
        type: 'timer_command',
        from,
        action,
        ...(action === 'set_duration' ? { minutes: r.minutes as DuoMinutes } : {}),
      };
    }
    case 'queue_add': {
      if (!isValidVideoId(r.videoId)) return null;
      return {
        type: 'queue_add',
        from,
        fromName: str(r.fromName, 40) ?? 'Angler',
        videoId: r.videoId,
        title: str(r.title, 200) ?? 'YouTube video',
      };
    }
    case 'queue_skip':
      return { type: 'queue_skip', from };
    default:
      return null;
  }
}
