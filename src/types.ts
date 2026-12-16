export type Rarity = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary';

/** 'conditional' species only join their tier's hatch pool while their condition is met. */
export type SubRarity = 'standard' | 'variant' | 'rare-in-tier' | 'conditional';

/** Fish dance tier derived from the playing YouTube track (0.3.0-A Auto-BPM). */
export type DanceMode = 'normal' | 'bounce' | 'spin';

/** Ids of the hatch conditions evaluated by the server gacha (see src/utils/gacha.ts). */
export type HatchConditionId =
  | 'dawn'
  | 'weekend'
  | 'bounce-tempo'
  | 'midnight'
  | 'friend-in-tank'
  | 'calendar-turn'
  | 'midday'
  | 'spin-tempo'
  | 'silence'
  | 'long-dive'
  | 'friend-sync'
  | 'mirror-date'
  | 'twilight'
  | 'hyperdrive'
  | 'duo-vigil'
  | 'game-on'
  | 'weekend-raid'
  | 'final-boss';

export type StarRank = 1 | 2 | 3;

export interface FishSpecies {
  id: string;
  name: string;
  rarity: Rarity;
  subRarity: SubRarity;
  baseGoldPerHour: number;
  description: string;
  /** Evocative 2-3 sentence Fishdex lore / short story */
  story: string;
  /** Conditional species only: the hatch condition that unlocks it */
  condition?: HatchConditionId;
  /** Conditional species only: cryptic Fishdex hint shown while still locked */
  hint?: string;
  /** Hue rotation (degrees) used to derive this species' Shiny palette */
  shinyHue: number;
  /** Visual styling hints for both Canvas aquarium and SVG Fishdex/cards */
  colors: {
    primary: string;
    secondary: string;
    accent: string;
    fin: string;
  };
  /** Relative body scale in the aquarium */
  size: number;
  /** Base swim speed in px/sec */
  speed: number;
  /** Preferred depth band (0 = top, 1 = bottom) */
  depthRange: [number, number];
  /** Shape archetype used by the renderer */
  shape:
    | 'guppy'
    | 'tetra'
    | 'corydoras'
    | 'clownfish'
    | 'tang'
    | 'dragonet'
    | 'seahorse'
    | 'lionfish'
    | 'seadragon'
    | 'manta'
    | 'jellyfish'
    | 'oarfish'
    | 'coelacanth'
    | 'leviathan'
    | 'koi'
    | 'minnow'
    | 'betta'
    | 'rasbora'
    | 'lanternfish'
    | 'loach'
    | 'shrimp'
    | 'angelfish'
    | 'triggerfish'
    | 'monkfish'
    | 'nautilus'
    | 'dragon'
    | 'eagleray'
    | 'twinjelly'
    | 'eclipsekoi'
    | 'hyperleviathan';
}

export interface EggTierConfig {
  tier: Rarity;
  name: string;
  cost: number;
  incubationMinutes: number;
  description: string;
  probabilities: Record<Rarity, number>;
}

export interface OwnedFish {
  id: string;
  speciesId: string;
  stars: StarRank;
  inTank: boolean;
  /** 1/512 cosmetic palette swap — same Gold/hr as a normal fish */
  isShiny?: boolean;
}

export interface FishdexEntry {
  discovered: boolean;
  maxStars: StarRank;
  totalHatched: number;
  /** True once a Shiny of this species has been owned */
  hasShiny?: boolean;
}

export interface IncubatorState {
  eggTier: Rarity;
  minutesRemaining: number;
  totalMinutes: number;
  /** Length of the focus session that finished incubation (set by the server; 0 if a gaming session did) */
  finishedBySessionMinutes?: number;
  /** Length of the gaming session that finished incubation (set by the server; 0 if a focus session did) */
  finishedByGamingMinutes?: number;
  /** True when that session was a Duo Timer session verified with a friend (set by the server) */
  finishedByDuo?: boolean;
}

export interface GameState {
  gold: number;
  lastCollectedAt: number; // Unix ms
  tankCapacity: number; // default 10
  incubator: IncubatorState | null;
  ownedFish: OwnedFish[];
  fishdex: Record<string, FishdexEntry>;
}

export type TimerMode = 'focus' | 'shortBreak' | 'longBreak' | 'gaming';

export type FocusMinutes = 15 | 25 | 50;
/** Gaming Timer durations (the gaming session also incubates eggs, but never stacks with focus) */
export type GamingMinutes = 45 | 60 | 90 | 120;
export const GAMING_PRESETS: GamingMinutes[] = [45, 60, 90, 120];

export interface TimerPersistedState {
  mode: TimerMode;
  presetMinutes: FocusMinutes;
  /** Selected Gaming Timer duration */
  gamingMinutes: GamingMinutes;
  /** Number of completed focus sessions in the current 4-session cycle (0..4) */
  completedFocusInCycle: number;
  status: 'idle' | 'running' | 'paused';
  /** Unix ms timestamp when the current running session finishes (used for background/closed-tab persistence) */
  endTime: number | null;
  /** Remaining duration in ms when paused or idle */
  remainingMs: number;
  /** Total real duration in ms for the started session */
  sessionTotalMs: number;
  /** Minutes credited to incubator upon focus / gaming completion (0 for breaks) */
  sessionCreditMinutes: number;
}

export interface HatchResult {
  fish: OwnedFish;
  species: FishSpecies;
  isNewDiscovery: boolean;
  placedInTank: boolean;
}

export type MusicProvider = 'default' | 'youtube';

/** off: stop at the end of the queue · playlist: wrap around · one: repeat the current track */
export type LoopMode = 'off' | 'playlist' | 'one';

export const LOOP_MODES: LoopMode[] = ['off', 'playlist', 'one'];

export interface TrackInfo {
  title: string;
  source: MusicProvider;
  durationSec: number;
  currentTimeSec: number;
  /** Channel / artist name when known */
  artist?: string;
  /** Artwork URL when known (YouTube thumbnail) */
  artwork?: string;
  /** YouTube video id of the current track (YouTube only) */
  videoId?: string;
}

/** Legacy v1.2 bookmark of a pasted YouTube link (video or native YouTube playlist) */
export interface SavedYouTubePlaylist {
  id: string;
  name: string;
  url: string;
  listId?: string;
  videoId?: string;
}

export interface PlaylistTrack {
  /** Unique entry id (the same video can appear twice in one playlist) */
  id: string;
  videoId: string;
  title: string;
  channel?: string;
  thumbnail?: string;
}

export interface CustomPlaylist {
  id: string;
  name: string;
  tracks: PlaylistTrack[];
  createdAt: number;
}

export interface MusicPreferences {
  preferredProvider: MusicProvider;
  masterVolume: number; // 0-100
  fadeDurationMs: number; // default 1500
  smoothFadeEnabled?: boolean;
  loopMode: LoopMode;
  isShuffled: boolean;
  savedYoutubePlaylists: SavedYouTubePlaylist[];
  customPlaylists: CustomPlaylist[];
}

export interface UserProfile {
  id: string;
  display_name: string;
  avatar_url: string | null;
  total_focus_minutes: number;
  total_sessions_completed: number;
  created_at: string;
}

export type FriendshipStatus = 'pending' | 'accepted' | 'declined';

export interface FriendshipRecord {
  id: string;
  requester_id: string;
  addressee_id: string;
  status: FriendshipStatus;
  created_at: string;
}

export interface FriendshipWithProfile extends FriendshipRecord {
  otherProfile: UserProfile;
}

export interface SessionCompletionEvent {
  id: string;
  mode: TimerMode;
  nextMode: TimerMode;
  completedAt: number;
  creditedMinutes: number;
  goldBonus: number;
  eggReadyToHatch: boolean;
  eggTier: Rarity | null;
  completedWhileAway: boolean;
  cycleCount: number;
  /** Set when the server could not verify / credit a focus session */
  rewardError?: string;
  /** The session was a Duo Timer session verified with a friend */
  duoVerified?: boolean;
}

export const RARITY_ORDER: Rarity[] = [
  'common',
  'uncommon',
  'rare',
  'epic',
  'legendary',
];

export const RARITY_META: Record<
  Rarity,
  {
    label: string;
    text: string;
    border: string;
    bg: string;
    badgeBg: string;
    dot: string;
    glow: string;
    hex: string;
  }
> = {
  common: {
    label: 'Common',
    text: 'text-slate-300',
    border: 'border-slate-400/25',
    bg: 'bg-slate-400/[0.06]',
    badgeBg: 'bg-slate-400/15 text-slate-300 border-slate-400/25',
    dot: 'bg-slate-400',
    glow: 'shadow-slate-400/10',
    hex: '#94a3b8',
  },
  uncommon: {
    label: 'Uncommon',
    text: 'text-emerald-300',
    border: 'border-emerald-400/25',
    bg: 'bg-emerald-400/[0.06]',
    badgeBg: 'bg-emerald-400/15 text-emerald-300 border-emerald-400/25',
    dot: 'bg-emerald-400',
    glow: 'shadow-emerald-400/15',
    hex: '#34d399',
  },
  rare: {
    label: 'Rare',
    text: 'text-sky-300',
    border: 'border-sky-400/25',
    bg: 'bg-sky-400/[0.06]',
    badgeBg: 'bg-sky-400/15 text-sky-300 border-sky-400/25',
    dot: 'bg-sky-400',
    glow: 'shadow-sky-400/15',
    hex: '#38bdf8',
  },
  epic: {
    label: 'Epic',
    text: 'text-violet-300',
    border: 'border-violet-400/30',
    bg: 'bg-violet-400/[0.07]',
    badgeBg: 'bg-violet-400/15 text-violet-300 border-violet-400/30',
    dot: 'bg-violet-400',
    glow: 'shadow-violet-400/20',
    hex: '#a78bfa',
  },
  legendary: {
    label: 'Legendary',
    text: 'text-amber-300',
    border: 'border-amber-400/35',
    bg: 'bg-amber-400/[0.08]',
    badgeBg: 'bg-amber-400/15 text-amber-300 border-amber-400/35',
    dot: 'bg-amber-400',
    glow: 'shadow-amber-400/20',
    hex: '#fbbf24',
  },
};

export const SUB_RARITY_LABELS: Record<SubRarity, string> = {
  standard: 'Standard',
  variant: 'Variant',
  'rare-in-tier': 'Rare-in-Tier',
  conditional: 'Conditional',
};

export const STAR_MULTIPLIERS: Record<StarRank, number> = {
  1: 1.0,
  2: 2.5,
  3: 6.5,
};
