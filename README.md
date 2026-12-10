# PomoPond

A calm Pomodoro focus timer paired with an ambient deep-water aquarium. Focus sessions
incubate eggs, eggs hatch into fish, and fish in your tank earn idle gold you can spend on
rarer eggs.

Live: https://briransus.github.io/PomoPond/

## Features

- **Pomodoro timer** — 15 / 25 / 50 min focus presets, 5 min short and 15 min long breaks,
  accurate in background tabs (Web Worker + absolute end time), Windows notifications.
- **Aquarium game** — 5 egg tiers, 15 species (5 rarities × 3 sub-rarities), 3-star merge
  system, Fishdex with lore, 8-hour idle gold.
- **Server-authoritative economy** — gacha, purchases, merges, releases, idle gold and focus
  rewards are validated by PostgreSQL RPCs; clients cannot write their save directly.
- **Cloud accounts** — Supabase email/password + Google sign-in, avatars, friends.
- **Music** — original soundtrack, YouTube / YT Music search, multiple custom playlists
  (create, rename, delete, add, remove, reorder), 3-mode loop (off / playlist / one), shuffle,
  smooth crossfades and hardware media keys (Media Session API).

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
| `npm test` | Run unit tests (queue/loop/shuffle, playlist ops, YouTube helpers, catalog ↔ SQL sync) |
| `npm run build` | Type-check and build for production |
| `npm run preview` | Preview the production build |

Pushing to `master` runs the tests, builds, and deploys to GitHub Pages
(`.github/workflows/deploy.yml`).

## Project structure

```
src/
  App.tsx                 app shell: auth, game state, economy actions
  audio/                  MusicEngine, providers (OST, YouTube), playback queue,
                          playlist ops, YouTube Data API client, Media Session
  components/             UI (aquarium canvas, timer, shop, Fishdex, friends, ...)
  components/music/       music player bar, search, playlist library, link panel
  data/                   fish species & egg catalog (mirrors the SQL catalog)
  hooks/                  background Pomodoro timer, music preferences sync
  utils/cloudSave.ts      Supabase data layer & economy RPC wrappers
supabase/schema.sql       tables, RLS, catalog, RPCs
```

The fish/egg catalog exists in both `src/data/*.ts` (for display) and `supabase/schema.sql`
(the source of truth for odds, prices and gold rates). `npm test` fails if they drift apart.
