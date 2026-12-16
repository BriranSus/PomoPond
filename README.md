# PomoPond

A calm Pomodoro focus timer paired with an ambient deep-water aquarium. Focus sessions
incubate eggs, eggs hatch into fish, and fish in your tank earn idle gold you can spend on
rarer eggs.

Live: https://briransus.github.io/PomoPond/

## Features

- **Pomodoro timer** — 15 / 25 / 50 min focus presets, 5 min short and 15 min long breaks,
  accurate in background tabs (Web Worker + absolute end time), Windows notifications.
- **Gaming Timer** — 45 / 60 / 90 / 120 min gaming sessions that also incubate eggs. Only one
  of Pomodoro / Gaming runs at a time (they share one server-side session slot), so their
  incubation never stacks. Gaming sessions don't count in the focus statistics.
- **Drink reminder** — a repeating reminder every 30 / 45 / 60 / 90 min that runs alongside
  either timer (toast, chime and Windows notification); it never affects eggs or rewards.
- **Aquarium game** — 5 egg tiers, 33 species (per rarity: 3 base sub-rarities + 3
  conditional species, plus a gaming fish in Rare / Epic / Legendary), 3-star merge system,
  Fishdex with lore, 8-hour idle gold.
- **Conditional fish** (Beta 0.3.0-A) — 18 species only join the hatch pool while a condition
  is met (time of day, weekday, calendar date, the focus or gaming session that finished the
  egg, music tempo or silence). Locked ones show a cryptic hint in the Fishdex. The gaming
  fish: Joystick Tetra (Rare, a 45+ min gaming session), Raid Manta (Epic, 90+ min on a
  weekend) and Final Boss Leviathan (Legendary, 120 min on a weekend around midnight).
- **Shiny fish** — independent 1/512 cosmetic roll on every hatch (same Gold/hr), alternate
  palette with an iridescent shimmer, Normal/Shiny toggle in the Fishdex; merges keep Shiny.
- **Fish avatars** — every discovered species (and its Shiny) can be used as a profile picture
  next to custom uploads.
- **Auto-BPM fish dance** — while music plays, the track title sets a tempo tier: fish
  bounce to upbeat tracks and spin to very fast ones (including ADOFAI tracks and the OST's
  secret Lorelei track). Keywords are recognised in English, Japanese, Chinese, Korean,
  Russian, Spanish/Portuguese, French/German and Indonesian.
- **Server-authoritative economy** — gacha, purchases, merges, releases, idle gold and focus
  rewards are validated by PostgreSQL RPCs; clients cannot write their save directly.
- **Cloud accounts** — Supabase email/password + Google sign-in, avatars, friends.
- **Visit friends' tanks** (Beta 0.3.0-B) — open any accepted friend's aquarium from the
  Friends list. If they are offline you get a read-only view; if they are in their tank you
  join a live co-op room (Supabase Realtime Presence & Broadcast on a private channel that
  only the host and their accepted friends can join).
- **Duo Timer** — in a live room the host switches between Single Timer (everyone on their
  own) and Duo Timer (one shared 15 / 25 / 50 min focus timer that anyone can start, pause or
  reset). Everyone who focused the full session gets the normal reward; the server verifies
  the Duo with both players' records.
- **Room music & coloured headsets** — Host Only or Joint Playlist (anyone adds YouTube videos
  and can skip). Visitors can *Listen Along* with the host. Avatars wear a blue headset while
  listening to the room's YouTube music and a red one for their own YouTube music.
- **Friend fish** — Buddy Loach, Harmony Ray and Covenant Dragon hatch only with a friend in
  your live room (and listening together / after a verified Duo); the server checks this.
- **Music** — original soundtrack, YouTube / YT Music search (or paste a video / playlist
  link in the search box), multiple custom playlists (create, rename, delete, add, remove,
  reorder), 3-mode loop (off / playlist / one), shuffle, automatic smooth fades between
  tracks and sources, and hardware media keys (Media Session API).

## Tech stack

React 19 · TypeScript · Vite 6 · Tailwind CSS 4 · Supabase (Auth, Postgres, Storage) ·
Vitest · GitHub Pages.

## Getting started

```bash
npm install
cp .env.example .env   # then fill in the values
npm run dev
```

| Variable | Required | Purpose |
| --- | --- | --- |
| `VITE_SUPABASE_URL` | yes | Supabase project URL |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | yes | Supabase publishable (anon) key — never the secret key |
| `VITE_YOUTUBE_API_KEY` | optional | YouTube Data API v3 key for in-app search & playlist import |

### Database

Run [`supabase/schema.sql`](supabase/schema.sql) in the Supabase SQL Editor. The script is
idempotent and upgrades older databases in place (it moves `music_preferences` into the
private `user_settings` table and locks `game_saves` to RPC-only writes).

Tank rooms use **private Realtime channels**. `schema.sql` adds the RLS policies on
`realtime.messages` (only the host and accepted friends may join `tank:<host id>`); if your
project has never used Realtime, open *Database → Publications / Realtime* once so the
`realtime` schema exists, then run the script again. Friends can **read** each other's
`game_saves` to visit a tank; nobody can write it except through the server RPCs.

Dev testing of Shiny fish: in `npm run dev` a **DEV** panel can request a Shiny on the next
hatch. The server only honours it for accounts you add yourself in the SQL Editor:

```sql
insert into pomopond_internal.dev_testers (user_id) values ('<your auth user id>');
```

> **Deploy order:** run the latest `schema.sql` **before** deploying a new frontend build.
> The app needs the RPCs defined there.

### YouTube Data API key

1. In Google Cloud Console, enable **YouTube Data API v3** and create an API key.
2. Restrict the key to **HTTP referrers** (your Pages domain and `http://localhost:5173/*`)
   and to the YouTube Data API v3 only. It ships in the browser bundle.
3. Add it to `.env` locally and as the `VITE_YOUTUBE_API_KEY` repository secret for CI.

Each search costs 100 quota units (the default daily quota is 10,000). PomoPond only searches
when the user presses Enter or clicks Search, caches results for the session, and pauses
search for an hour after a `quotaExceeded` response. Pasting a YouTube link always works,
even without a key.

## Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the dev server |
| `npm test` | Run unit tests (queue/loop/shuffle, playlist ops, YouTube helpers, hatch conditions, BPM estimator, tank room protocol & Duo Timer, catalog ↔ SQL sync) |
| `npm run build` | Type-check and build for production |
| `npm run preview` | Preview the production build |

Pushing to `master` runs the tests, builds, and deploys to GitHub Pages
(`.github/workflows/deploy.yml`).

## Releasing a new version (patch notes)

Players see a "What's new" window once after each update (and can reopen it from the version
label next to the logo). To ship a version:

1. Bump `"version"` in `package.json` (e.g. `0.3.1` → `0.3.2`).
2. Add an entry for that exact version at the top of `PATCH_NOTES` in `src/data/patchNotes.ts`
   (sections such as New / Improvements / Fixes / Notes).

`npm test` fails if the newest patch note doesn't match `package.json`, so a version can't be
deployed without its notes.

## Project structure

```
src/
  App.tsx                 app shell: auth, game state, economy actions
  audio/                  MusicEngine, providers (OST, YouTube), playback queue,
                          playlist ops, YouTube Data API client, Media Session
  components/             UI (aquarium canvas, timer, shop, Fishdex, friends, ...)
  components/music/       music player bar, search, playlist library, link panel
  data/                   fish species & egg catalog (mirrors the SQL catalog)
  hooks/                  background Pomodoro timer, music preferences sync, tank room
  room/                   tank rooms: Realtime client (presence, broadcast, listen along,
                          heartbeat) and the pure protocol / Duo Timer state machine
  components/room/        friend tank banner, room participants bar, headset avatars
  utils/cloudSave.ts      Supabase data layer & economy RPC wrappers
  utils/gacha.ts          HatchContext + the 15 hatch conditions (mirrors the SQL rules)
  utils/bpmEstimator.ts   track title → dance tier (normal / bounce / spin)
  utils/fishArt.ts        canvas sprites for every species + Shiny palettes
supabase/schema.sql       tables, RLS, catalog, RPCs
```

The fish/egg catalog exists in both `src/data/*.ts` (for display) and `supabase/schema.sql`
(the source of truth for odds, prices and gold rates). `npm test` fails if they drift apart.
