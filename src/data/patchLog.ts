export type PatchChangeKind = 'added' | 'fixed' | 'improved';

export interface PatchChange {
  kind: PatchChangeKind;
  text: string;
}

export interface PatchRelease {
  version: string;
  date: string;
  title: string;
  summary: string;
  changes: PatchChange[];
}

export const PATCH_LOG_SEEN_KEY = 'pomopond_last_seen_patch_v1';

/**
 * Single source of truth for PomoPond's user-facing Patch Log.
 * Add a new entry at index 0 before each push so players automatically see the new version badge.
 */
export const PATCH_LOG: PatchRelease[] = [
  {
    version: '0.3.1-b',
    date: '2026-12-14',
    title: 'Co-op Music, Spin Dance & Egg Incubation Fixes',
    summary:
      'Fixes three production bugs reported in Beta 0.3.0-B and introduces an in-app Patch Log so you can always see what changed after an update.',
    changes: [
      {
        kind: 'fixed',
        text: 'Tank hosts can now click any guest avatar in the live room bar to see their YouTube track and click "Listen Along" to listen to a guest’s music in real time.',
      },
      {
        kind: 'fixed',
        text: 'Fixed the high-BPM fish "spin" dance into a clean 3D turntable spin (with proper transform order, subtle depth perspective, and a rounded front/back profile) so fish no longer elongate or shear horizontally.',
      },
      {
        kind: 'fixed',
        text: 'Fixed multi-session egg incubation (including Legendary Eggs) losing progress when a Pomodoro finished while the tab was closed, reloading, or before auth finished hydrating — completed sessions are now automatically recovered and credited.',
      },
      {
        kind: 'added',
        text: 'Added this Patch Log viewer accessible from both the Title Screen and Top Bar, with an automatic unread badge after every new release.',
      },
    ],
  },
  {
    version: '0.3.0-b',
    date: '2026-12-12',
    title: 'Social Tank Rooms, Duo Timer, Conditional & Shiny Fish',
    summary:
      'Major co-op & collection update featuring live friend tank visits, synchronized Duo Timers, Listen Along rooms, 15 conditional species, Shiny fish, and BPM-reactive fish dances.',
    changes: [
      {
        kind: 'added',
        text: 'Visit accepted friends’ live aquariums, see who is online with colored music headsets, and run synchronized Duo Pomodoro Timers together.',
      },
      {
        kind: 'added',
        text: 'Listen Along & Joint Room Playlist mode in live co-op tank rooms.',
      },
      {
        kind: 'added',
        text: '15 new conditional fish species (30 total) unlocked by time of day, calendar dates, session length, music tempo, silence, or co-op play, plus rare 1/512 Shiny fish variants and unlockable fish profile avatars.',
      },
      {
        kind: 'added',
        text: 'Auto-BPM fish dances (gentle bounce & spin) driven by your playing YouTube track.',
      },
    ],
  },
  {
    version: '1.2.1',
    date: '2026-12-11',
    title: 'YouTube Search, Custom Playlists & Server-Authoritative Economy',
    summary:
      'Expanded the free music player with built-in YouTube search and custom playlist libraries, plus server-verified focus and economy actions.',
    changes: [
      {
        kind: 'added',
        text: 'Built-in YouTube Search panel, custom multi-track playlists, shuffle, and loop modes (Off / Playlist / Repeat One).',
      },
      {
        kind: 'improved',
        text: 'Moved egg purchases, hatches, merges, releases, and focus rewards to server-validated Supabase RPCs.',
      },
    ],
  },
  {
    version: '1.2.0',
    date: '2026-12-10',
    title: 'Unified Music Player & Fishdex Descriptions',
    summary:
      'Added YouTube / YouTube Music playback alongside the local OST with smooth volume crossfades and expanded Fishdex entries.',
    changes: [
      {
        kind: 'added',
        text: 'Collapsible glassmorphic Music Player Bar supporting both Default OST (with rare Lorelei track) and free YouTube / YT Music playback with smooth fading.',
      },
      {
        kind: 'added',
        text: 'Displayed species descriptions alongside Field Notes stories in the Fishdex.',
      },
    ],
  },
  {
    version: '1.1.0',
    date: '2026-12-10',
    title: 'Cloud Saves, Accounts, Friends & Fishdex Lore',
    summary:
      'Upgraded PomoPond with Supabase accounts, server-synced 8-hour offline gold, Friends system, animated Title Screen, and Fishdex stories.',
    changes: [
      {
        kind: 'added',
        text: 'Email/Password and Google Login with Supabase cloud saves, Profile customization, and Friend List / Requests.',
      },
      {
        kind: 'added',
        text: 'Animated Fade & Zoom Title Screen and evocative short stories for all original fish species.',
      },
    ],
  },
  {
    version: '1.0.0',
    date: '2026-12-08',
    title: 'Initial Release',
    summary:
      'Launched PomoPond with background Pomodoro & break cycles, Windows notifications, weighted egg gacha, animated HTML5 Canvas aquarium, 3-to-1 fish merging, and Fishdex.',
    changes: [
      {
        kind: 'added',
        text: 'Background Web Worker Pomodoro timer (15m / 25m / 50m) with 5m short breaks, 15m long breaks every 4 sessions, and native Windows notifications.',
      },
      {
        kind: 'added',
        text: '5 weighted egg tiers, 15 aquatic species, 3-to-1 star merging (1★ → 3★), and 8-hour idle gold vault.',
      },
    ],
  },
];

export const LATEST_PATCH: PatchRelease = PATCH_LOG[0];

export function getLastSeenPatchVersion(): string | null {
  try {
    return localStorage.getItem(PATCH_LOG_SEEN_KEY);
  } catch {
    return null;
  }
}

export function markPatchLogSeen(version: string = LATEST_PATCH.version): void {
  try {
    localStorage.setItem(PATCH_LOG_SEEN_KEY, version);
  } catch {
    // Ignore storage errors
  }
}

export function hasUnreadPatch(): boolean {
  return getLastSeenPatchVersion() !== LATEST_PATCH.version;
}
