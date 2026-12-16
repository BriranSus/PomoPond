/**
 * Player-facing patch notes, newest first.
 *
 * HOW TO RELEASE A NEW VERSION
 *   1. Bump "version" in package.json (e.g. 0.3.1 -> 0.3.2).
 *   2. Add an entry for that exact version at the TOP of PATCH_NOTES.
 * `npm test` fails if the newest entry doesn't match package.json, so a version can't ship
 * without its notes. Players see the notes of every version they haven't seen yet once,
 * right after the title screen; the version label in the top bar reopens the full history.
 */

export interface PatchNoteSection {
  heading: string;
  items: string[];
}

export interface PatchNote {
  /** Must match package.json "version" for the newest entry */
  version: string;
  /** Release date, YYYY-MM-DD */
  date?: string;
  /** Optional short headline for the update */
  title?: string;
  sections: PatchNoteSection[];
}

export const PATCH_NOTES: PatchNote[] = [
  {
    version: '0.3.1',
    date: '2026-12-16',
    title: 'Gaming Timer & Hydration',
    sections: [
      {
        heading: 'New',
        items: [
          'Gaming Timer: switch the timer to Gaming for 45, 60, 90 or 120 minute sessions. Gaming sessions also incubate your egg (or give +25 Gold when the incubator is empty).',
          'Drink reminder: get a gentle reminder to drink water every 30, 45, 60 or 90 minutes. It runs alongside the Pomodoro or Gaming Timer.',
          'Three new conditional fish. Check the Fishdex for their hints.',
          'Patch notes: this window shows what changed whenever PomoPond updates. Click the version in the top bar, or What’s New on the title screen, to read it again.',
          'Hosts can now click a guest’s avatar in the room bar to see what they are playing and Listen Along to their music.',
        ],
      },
      {
        heading: 'Improvements',
        items: [
          'Pick your session length on a new half-circle slider around the countdown.',
          'The playlist header (name, actions and the add-link box) now stays on top while you scroll through the tracks.',
        ],
      },
      {
        heading: 'Fixes',
        items: [
          'The spin dance is now a clean 3D turntable spin: fish no longer stretch or shear while they turn.',
          'Egg incubation no longer loses progress when a session finishes while the tab is closed or still loading. Finished sessions are recovered and credited automatically.',
        ],
      },
      {
        heading: 'Notes',
        items: [
          'Only one of Pomodoro or Gaming can run at a time, so their incubation never stacks.',
          'Gaming sessions do not count towards your focus statistics.',
        ],
      },
    ],
  },
  {
    version: '0.3.0-b',
    date: '2026-12-12',
    title: 'Visit Friends',
    sections: [
      {
        heading: 'New',
        items: [
          "Visit a friend's tank from the Friends list and hang out in a live co-op room.",
          'Duo Timer: one shared focus timer for everyone in the room, verified by the server.',
          "Listen along: play the host's YouTube music together. Coloured headsets show who is synced (blue) and who plays their own music (red).",
          'Fish dance more.',
        ],
      },
      {
        heading: 'Improvements',
        items: [
          'Bouncier bounce dance and a smoother, endless spin dance.',
          'Paste YouTube links straight into the search box.',
          'The Default OST always keeps looping, and PomoPond starts on the Default OST after a reload.',
          'Smooth fades between tracks are now always on.',
        ],
      },
    ],
  },
  {
    version: '0.3.0-a',
    date: '2026-12-12',
    title: 'Conditional Fish',
    sections: [
      {
        heading: 'New',
        items: [
          '15 conditional fish that only hatch while their condition is met: time of day, weekday, date, music tempo, silence and more.',
          'Shiny fish: a rare 1 in 512 colour variant.',
          'Auto-BPM fish dance: your fish bounce or spin to fast music.',
          'Use any discovered fish as your profile picture.',
        ],
      },
    ],
  },
  {
    version: '0.2.2',
    date: '2026-12-11',
    title: 'YouTube Fix',
    sections: [
      {
        heading: 'Fixes',
        items: [
          'The YouTube player now recovers when it fails to load: a slow or failed attempt is cleaned up and retried instead of leaving YouTube music stuck.',
        ],
      },
    ],
  },
  {
    version: '0.2.1',
    date: '2026-12-10',
    title: 'Search & Playlists',
    sections: [
      {
        heading: 'New',
        items: [
          'Search YouTube and YouTube Music right inside PomoPond.',
          'Custom playlists: create, rename, delete, add, remove and reorder tracks, saved to your account.',
          'Loop modes (off, playlist, one track), shuffle and media key support.',
        ],
      },
      {
        heading: 'Improvements',
        items: [
          'The game economy (eggs, hatching, merges, idle gold and focus rewards) is now verified by the server, keeping everyone’s progress fair.',
          'Your music settings sync to your account.',
          'Clearer messages when something goes wrong.',
        ],
      },
      {
        heading: 'Fixes',
        items: ['Several playlist and playback fixes.'],
      },
    ],
  },
  {
    version: '0.2.0',
    date: '2026-12-10',
    title: 'YouTube Music',
    sections: [
      {
        heading: 'New',
        items: [
          'Play music from YouTube and YouTube Music by pasting a link, or pick one of the curated focus playlists.',
          'A new music player bar to switch between the PomoPond OST and YouTube.',
        ],
      },
      {
        heading: 'Improvements',
        items: ['Updated fish descriptions in the Fishdex.'],
      },
    ],
  },
  {
    version: '0.1.1',
    date: '2026-12-10',
    title: 'Accounts & Friends',
    sections: [
      {
        heading: 'New',
        items: [
          'Accounts: sign in with email or Google, and your aquarium is saved to the cloud.',
          'Friends: send and accept friend requests.',
          'Profiles with avatars and focus statistics.',
          'A new title screen.',
          'The PomoPond original soundtrack, with smooth fade in and fade out, plus a secret track that sometimes plays instead.',
        ],
      },
      {
        heading: 'Improvements',
        items: [
          'Fishdex redesign and rewritten fish stories.',
          'Privacy policy and terms of service.',
        ],
      },
    ],
  },
  {
    version: '0.1.0',
    date: '2026-12-08',
    title: 'First Release',
    sections: [
      {
        heading: 'New',
        items: [
          'Pomodoro timer with 15, 25 and 50 minute focus sessions, 5 minute short and 15 minute long breaks. It keeps running in the background.',
          'Windows notifications when a session ends.',
          'Aquarium game: focus sessions incubate eggs, and eggs hatch into fish.',
          '5 egg tiers and 15 fish species across 5 rarities.',
          'Merge three fish into a stronger star rank, and collect them all in the Fishdex.',
          'Fish in your tank earn idle gold for up to 8 hours.',
        ],
      },
    ],
  },
];

/** Version of this build (from package.json, injected by Vite). */
export const APP_VERSION: string =
  typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : PATCH_NOTES[0].version;

/**
 * The patch notes a player hasn't seen yet, newest first.
 * - Same version as last time: nothing.
 * - Seen an older listed version: every version after it, up to this build.
 * - First visit or an unknown version: just this build's notes.
 * Notes for versions newer than this build (written ahead of a release) are never shown.
 */
export function getUnseenPatchNotes(
  lastSeenVersion: string | null,
  currentVersion: string = APP_VERSION,
  notes: PatchNote[] = PATCH_NOTES
): PatchNote[] {
  if (lastSeenVersion === currentVersion) return [];
  const currentIdx = notes.findIndex((n) => n.version === currentVersion);
  if (currentIdx === -1) return [];
  const released = notes.slice(currentIdx);
  const seenIdx = released.findIndex((n) => n.version === lastSeenVersion);
  if (seenIdx === -1) return released.slice(0, 1);
  return released.slice(0, seenIdx);
}

const LAST_SEEN_KEY = 'pomopond_last_seen_version';

export function loadLastSeenVersion(): string | null {
  try {
    return localStorage.getItem(LAST_SEEN_KEY);
  } catch {
    return null;
  }
}

export function saveLastSeenVersion(version: string): void {
  try {
    localStorage.setItem(LAST_SEEN_KEY, version);
  } catch {
    // Ignore
  }
}
