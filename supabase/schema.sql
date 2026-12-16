-- ============================================================================
-- PomoPond Beta 0.3.0-B — Supabase Schema, RLS, Storage & Server-Authoritative RPCs
--
-- Run this entire script in the Supabase SQL Editor. It is idempotent and safe
-- to re-run, and it upgrades an existing v1.1 / v1.2 / v1.2.1 / 0.3.0-A / 0.3.0-B database
-- in place:
--   * Gaming Timer update: start_gaming_session (45 / 60 / 90 / 120 min) shares the single
--     active session slot with focus sessions, so their rewards never stack; three gaming
--     conditional fish (Joystick Tetra, Raid Manta, Final Boss Leviathan; catalog now 33).
--   * 0.3.1 (merged with 0.3.1-b): starting a focus or gaming session first credits a previous
--     session that already finished but was never completed (closed tab / reload), via
--     pomopond_internal.credit_finished_session.
--   * Beta 0.3.0-B: accepted friends can read (never write) each other's game_saves to
--     visit their tank; private Realtime rooms "tank:<host user id>" restricted to the
--     host and their accepted friends; Duo Timer sessions verified server-side; the
--     friend hatch conditions (Buddy Loach, Harmony Ray, Covenant Dragon) now use
--     server-side room presence and Duo records. The hatch time zone moves out of
--     game_saves into a private table so friends cannot read it.
--   * Beta 0.3.0-A: 15 conditional fish (catalog now 30 species), server-side
--     hatch conditions, 1/512 cosmetic Shiny fish, Shiny-preserving merges and
--     validated "fish:<species>[:shiny]" profile avatars.
--   * music_preferences moves from public.profiles (readable by every signed-in
--     user) into the owner-only public.user_settings table (data is copied).
--   * public.game_saves becomes read-only for clients. Every economy mutation
--     (egg purchase, hatch, merge, release, tank toggle, idle gold, focus
--     rewards) now goes through SECURITY DEFINER RPCs that validate the request
--     against the server-side catalog below.
--   * Profile focus statistics can only be changed by the server.
--
-- IMPORTANT: the catalog tables (fish_species / egg_tiers) must stay in sync
-- with src/data/species.ts and src/data/eggs.ts. `npm test` checks this.
-- ============================================================================

create schema if not exists pomopond_internal;
revoke all on schema pomopond_internal from public;

-- ----------------------------------------------------------------------------
-- 1. PROFILES (public social card: name, avatar, focus stats)
-- ----------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default 'Angler',
  avatar_url text,
  total_focus_minutes integer not null default 0,
  total_sessions_completed integer not null default 0,
  created_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- 2. USER SETTINGS (private: music preferences & custom playlists)
-- ----------------------------------------------------------------------------
create table if not exists public.user_settings (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  music_preferences jsonb not null default '{"preferredProvider":"default","masterVolume":45,"fadeDurationMs":1500,"smoothFadeEnabled":true,"loopMode":"playlist","isShuffled":false,"savedYoutubePlaylists":[],"customPlaylists":[]}'::jsonb,
  updated_at timestamptz not null default now(),
  constraint user_settings_music_preferences_size
    check (octet_length(music_preferences::text) <= 524288)
);

-- Upgrade path: copy v1.1/v1.2 profiles.music_preferences, then drop the column
-- so other users can no longer read someone's saved playlists.
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'profiles'
      and column_name = 'music_preferences'
  ) then
    execute $copy$
      insert into public.user_settings (user_id, music_preferences)
      select p.id, p.music_preferences
      from public.profiles p
      where p.music_preferences is not null
      on conflict (user_id) do nothing
    $copy$;
    execute 'alter table public.profiles drop column music_preferences';
  end if;
end;
$$;

-- ----------------------------------------------------------------------------
-- 3. GAME SAVES (owner-readable, server-writable only)
-- ----------------------------------------------------------------------------
create table if not exists public.game_saves (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  gold numeric not null default 100,
  last_collected_at timestamptz not null default now(),
  tank_capacity integer not null default 10,
  incubator jsonb,
  owned_fish jsonb not null default '[{"id":"starter-guppy","speciesId":"guppy","stars":1,"inTank":true}]'::jsonb,
  fishdex jsonb not null default '{"guppy":{"discovered":true,"maxStars":1,"totalHatched":1}}'::jsonb,
  active_focus jsonb,
  updated_at timestamptz not null default now()
);

alter table public.game_saves add column if not exists active_focus jsonb;

-- The player's IANA time zone for time-based hatch conditions. It may change at most once
-- per 24 hours, so a modified client cannot pick a zone per hatch. 0.3.0-B keeps it in the
-- private schema: friends can read game_saves now, and a time zone is personal data.
create table if not exists pomopond_internal.player_clock (
  user_id uuid primary key references public.game_saves(user_id) on delete cascade,
  time_zone text not null,
  time_zone_set_at timestamptz not null default now()
);
revoke all on pomopond_internal.player_clock from public, anon, authenticated;

-- Upgrade path from 0.3.0-A (time zone columns on game_saves): copy, then drop the columns.
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'game_saves' and column_name = 'time_zone'
  ) then
    execute $copy$
      insert into pomopond_internal.player_clock (user_id, time_zone, time_zone_set_at)
      select gs.user_id, gs.time_zone, coalesce(gs.time_zone_set_at, now())
      from public.game_saves gs
      where gs.time_zone is not null
      on conflict (user_id) do nothing
    $copy$;
    execute 'alter table public.game_saves drop column time_zone';
  end if;
  execute 'alter table public.game_saves drop column if exists time_zone_set_at';
end;
$$;

-- 0.3.0-B: Duo Timer sessions. Every participant registers the shared session id when the
-- Duo Timer starts; complete_focus_session marks it finished for a Duo verified with a friend.
create table if not exists pomopond_internal.duo_focus (
  session_id uuid not null,
  user_id uuid not null references public.game_saves(user_id) on delete cascade,
  room_host_id uuid not null,
  minutes integer not null,
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  primary key (session_id, user_id)
);
create index if not exists idx_duo_focus_started on pomopond_internal.duo_focus(started_at);
revoke all on pomopond_internal.duo_focus from public, anon, authenticated;

-- 0.3.0-B: server-side room presence heartbeat (sent by clients that share a live tank room).
-- Realtime Presence itself is not visible to SQL, so the friend hatch conditions use this.
create table if not exists pomopond_internal.room_presence (
  user_id uuid primary key references public.game_saves(user_id) on delete cascade,
  room_host_id uuid not null,
  music_status text not null default 'none'
    check (music_status in ('none', 'host_sync', 'own_music')),
  last_seen timestamptz not null default now()
);
create index if not exists idx_room_presence_room on pomopond_internal.room_presence(room_host_id);
revoke all on pomopond_internal.room_presence from public, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 4. FRIENDSHIPS
-- ----------------------------------------------------------------------------
create table if not exists public.friendships (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references public.profiles(id) on delete cascade,
  addressee_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined')),
  created_at timestamptz not null default now(),
  constraint friendships_no_self check (requester_id <> addressee_id),
  constraint friendships_unique_pair unique (requester_id, addressee_id)
);

create index if not exists idx_friendships_requester on public.friendships(requester_id);
create index if not exists idx_friendships_addressee on public.friendships(addressee_id);

-- ----------------------------------------------------------------------------
-- 5. SERVER-SIDE GAME CATALOG (mirror of src/data/species.ts & src/data/eggs.ts)
-- ----------------------------------------------------------------------------
create table if not exists public.fish_species (
  id text primary key,
  rarity text not null check (rarity in ('common', 'uncommon', 'rare', 'epic', 'legendary')),
  sub_rarity text not null,
  base_gold_per_hour numeric not null check (base_gold_per_hour >= 0),
  condition_id text
);

-- 0.3.0-A upgrade: conditional species share a tier with the three base slots
alter table public.fish_species add column if not exists condition_id text;
alter table public.fish_species drop constraint if exists fish_species_unique_slot;
alter table public.fish_species drop constraint if exists fish_species_sub_rarity_check;
alter table public.fish_species add constraint fish_species_sub_rarity_check
  check (sub_rarity in ('standard', 'variant', 'rare-in-tier', 'conditional'));
alter table public.fish_species drop constraint if exists fish_species_condition_check;
alter table public.fish_species add constraint fish_species_condition_check
  check ((sub_rarity = 'conditional') = (condition_id is not null));
create unique index if not exists fish_species_base_slot
  on public.fish_species (rarity, sub_rarity)
  where sub_rarity <> 'conditional';

insert into public.fish_species (id, rarity, sub_rarity, base_gold_per_hour, condition_id) values
  ('guppy',             'common',    'standard',     10,   null),
  ('neon-tetra',        'common',    'variant',      15,   null),
  ('albino-corydoras',  'common',    'rare-in-tier', 22,   null),
  ('clownfish',         'uncommon',  'standard',     45,   null),
  ('blue-tang',         'uncommon',  'variant',      65,   null),
  ('mandarin-dragonet', 'uncommon',  'rare-in-tier', 90,   null),
  ('seahorse',          'rare',      'standard',     180,  null),
  ('lionfish',          'rare',      'variant',      250,  null),
  ('leafy-seadragon',   'rare',      'rare-in-tier', 340,  null),
  ('manta-ray',         'epic',      'standard',     700,  null),
  ('moon-jellyfish',    'epic',      'variant',      950,  null),
  ('giant-oarfish',     'epic',      'rare-in-tier', 1300, null),
  ('coelacanth',        'legendary', 'standard',     3000, null),
  ('ghost-leviathan',   'legendary', 'variant',      4200, null),
  ('celestial-koi',     'legendary', 'rare-in-tier', 6000, null),
  ('dawn-minnow',          'common',    'conditional', 16,   'dawn'),
  ('weekend-betta',        'common',    'conditional', 18,   'weekend'),
  ('rhythm-rasbora',       'common',    'conditional', 20,   'bounce-tempo'),
  ('midnight-lanternfish', 'uncommon',  'conditional', 60,   'midnight'),
  ('buddy-loach',          'uncommon',  'conditional', 70,   'friend-in-tank'),
  ('first-tide-shrimp',    'uncommon',  'conditional', 80,   'calendar-turn'),
  ('sunbeam-angelfish',    'rare',      'conditional', 220,  'midday'),
  ('turbo-triggerfish',    'rare',      'conditional', 270,  'spin-tempo'),
  ('silent-monkfish',      'rare',      'conditional', 310,  'silence'),
  ('joystick-tetra',       'rare',      'conditional', 290,  'game-on'),
  ('abyssal-nautilus',     'epic',      'conditional', 850,  'long-dive'),
  ('harmony-ray',          'epic',      'conditional', 1000, 'friend-sync'),
  ('solstice-jelly',       'epic',      'conditional', 1180, 'mirror-date'),
  ('raid-manta',           'epic',      'conditional', 1100, 'weekend-raid'),
  ('eclipse-koi',          'legendary', 'conditional', 3800, 'twilight'),
  ('hyperdrive-leviathan', 'legendary', 'conditional', 4600, 'hyperdrive'),
  ('covenant-dragon',      'legendary', 'conditional', 5400, 'duo-vigil'),
  ('final-boss-leviathan', 'legendary', 'conditional', 5000, 'final-boss')
on conflict (id) do update
  set rarity = excluded.rarity,
      sub_rarity = excluded.sub_rarity,
      base_gold_per_hour = excluded.base_gold_per_hour,
      condition_id = excluded.condition_id;

create table if not exists public.egg_tiers (
  tier text primary key check (tier in ('common', 'uncommon', 'rare', 'epic', 'legendary')),
  cost numeric not null check (cost >= 0),
  incubation_minutes integer not null check (incubation_minutes > 0),
  p_common numeric not null,
  p_uncommon numeric not null,
  p_rare numeric not null,
  p_epic numeric not null,
  p_legendary numeric not null
);

insert into public.egg_tiers (tier, cost, incubation_minutes, p_common, p_uncommon, p_rare, p_epic, p_legendary) values
  ('common',    100,   25,  90.0,  8.0,  1.5,  0.4,  0.1),
  ('uncommon',  600,   50,  35.0, 50.0, 12.0,  2.5,  0.5),
  ('rare',      3000,  100, 15.0, 30.0, 45.0,  8.5,  1.5),
  ('epic',      15000, 150,  5.0, 15.0, 30.0, 42.0,  8.0),
  ('legendary', 75000, 250,  2.5,  7.5, 15.0, 25.0, 50.0)
on conflict (tier) do update
  set cost = excluded.cost,
      incubation_minutes = excluded.incubation_minutes,
      p_common = excluded.p_common,
      p_uncommon = excluded.p_uncommon,
      p_rare = excluded.p_rare,
      p_epic = excluded.p_epic,
      p_legendary = excluded.p_legendary;

-- ----------------------------------------------------------------------------
-- 6. SIGNUP TRIGGER: profile + starter save + settings
-- ----------------------------------------------------------------------------
create or replace function pomopond_internal.create_user_rows(
  p_user_id uuid,
  p_email text,
  p_meta jsonb
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text;
  v_avatar text;
begin
  v_name := left(coalesce(
    nullif(trim(p_meta ->> 'full_name'), ''),
    nullif(trim(p_meta ->> 'name'), ''),
    nullif(split_part(coalesce(p_email, ''), '@', 1), ''),
    'Angler'
  ), 40);
  v_avatar := coalesce(
    nullif(trim(p_meta ->> 'avatar_url'), ''),
    nullif(trim(p_meta ->> 'picture'), '')
  );

  insert into public.profiles (id, display_name, avatar_url)
  values (p_user_id, v_name, v_avatar)
  on conflict (id) do nothing;

  insert into public.game_saves (user_id)
  values (p_user_id)
  on conflict (user_id) do nothing;

  insert into public.user_settings (user_id)
  values (p_user_id)
  on conflict (user_id) do nothing;
end;
$$;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform pomopond_internal.create_user_rows(
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data, '{}'::jsonb)
  );
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Backfill rows for any existing account that is missing one
insert into public.user_settings (user_id)
select p.id from public.profiles p
on conflict (user_id) do nothing;

-- ----------------------------------------------------------------------------
-- 7. STORAGE BUCKET FOR AVATARS
-- ----------------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('avatars', 'avatars', true)
on conflict (id) do update set public = true;

drop policy if exists "Avatar images are publicly readable" on storage.objects;
create policy "Avatar images are publicly readable"
  on storage.objects for select
  using (bucket_id = 'avatars');

drop policy if exists "Users can upload their own avatar" on storage.objects;
create policy "Users can upload their own avatar"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'avatars'
    and auth.uid()::text = (storage.foldername(name))[1]
  );

drop policy if exists "Users can update their own avatar" on storage.objects;
create policy "Users can update their own avatar"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'avatars'
    and auth.uid()::text = (storage.foldername(name))[1]
  )
  with check (
    bucket_id = 'avatars'
    and auth.uid()::text = (storage.foldername(name))[1]
  );

drop policy if exists "Users can delete their own avatar" on storage.objects;
create policy "Users can delete their own avatar"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'avatars'
    and auth.uid()::text = (storage.foldername(name))[1]
  );

-- ----------------------------------------------------------------------------
-- 8. ROW LEVEL SECURITY & COLUMN PRIVILEGES
-- ----------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.user_settings enable row level security;
alter table public.game_saves enable row level security;
alter table public.friendships enable row level security;
alter table public.fish_species enable row level security;
alter table public.egg_tiers enable row level security;

-- Profiles: readable by signed-in users; owners may only edit name & avatar
drop policy if exists "Profiles readable by authenticated users" on public.profiles;
create policy "Profiles readable by authenticated users"
  on public.profiles for select
  to authenticated
  using (true);

drop policy if exists "Users can insert own profile" on public.profiles;

drop policy if exists "Users can update own profile" on public.profiles;
create policy "Users can update own profile"
  on public.profiles for update
  to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

revoke insert, update, delete on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (display_name, avatar_url) on public.profiles to authenticated;

-- User settings: strictly private to the owner
drop policy if exists "Users can read own settings" on public.user_settings;
create policy "Users can read own settings"
  on public.user_settings for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can insert own settings" on public.user_settings;
create policy "Users can insert own settings"
  on public.user_settings for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users can update own settings" on public.user_settings;
create policy "Users can update own settings"
  on public.user_settings for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

revoke all on public.user_settings from anon;
grant select, insert, update on public.user_settings to authenticated;

-- Game saves: owner can read; all writes go through the RPCs below
drop policy if exists "Users can read own game save" on public.game_saves;
create policy "Users can read own game save"
  on public.game_saves for select
  to authenticated
  using (auth.uid() = user_id);

-- 0.3.0-B: accepted friends may READ a save (to visit that tank). Pending, declined or
-- removed friendships give no access. Policies are OR-ed with the owner policy above.
drop policy if exists "Friends can view game saves" on public.game_saves;
create policy "Friends can view game saves"
  on public.game_saves for select
  to authenticated
  using (
    exists (
      select 1
      from public.friendships f
      where f.status = 'accepted'
        and (
          (f.requester_id = auth.uid() and f.addressee_id = game_saves.user_id)
          or (f.addressee_id = auth.uid() and f.requester_id = game_saves.user_id)
        )
    )
  );

drop policy if exists "Users can insert own game save" on public.game_saves;
drop policy if exists "Users can update own game save" on public.game_saves;
drop policy if exists "Users can delete own game save" on public.game_saves;

-- Writes: there is no INSERT / UPDATE / DELETE policy and no privilege for clients at all,
-- so nobody (not even the owner, auth.uid() = user_id) can write a save directly. Every
-- change goes through the SECURITY DEFINER RPCs below, which only ever touch the caller's
-- own row. This is stricter than an "auth.uid() = user_id" write policy.
revoke insert, update, delete on public.game_saves from anon, authenticated;
revoke select on public.game_saves from anon;
grant select on public.game_saves to authenticated;

-- Friendships
drop policy if exists "Users can view their own friendships" on public.friendships;
create policy "Users can view their own friendships"
  on public.friendships for select
  to authenticated
  using (auth.uid() = requester_id or auth.uid() = addressee_id);

drop policy if exists "Users can send friend requests" on public.friendships;
create policy "Users can send friend requests"
  on public.friendships for insert
  to authenticated
  with check (
    auth.uid() = requester_id
    and requester_id <> addressee_id
    and status = 'pending'
  );

drop policy if exists "Addressee can respond to friend requests" on public.friendships;
create policy "Addressee can respond to friend requests"
  on public.friendships for update
  to authenticated
  using (auth.uid() = addressee_id)
  with check (auth.uid() = addressee_id);

drop policy if exists "Either party can remove a friendship" on public.friendships;
create policy "Either party can remove a friendship"
  on public.friendships for delete
  to authenticated
  using (auth.uid() = requester_id or auth.uid() = addressee_id);

-- The addressee may only change the status (never re-point the row at someone else)
revoke update on public.friendships from anon, authenticated;
grant update (status) on public.friendships to authenticated;

-- Catalog: readable reference data, never client-writable
drop policy if exists "Fish species readable" on public.fish_species;
create policy "Fish species readable"
  on public.fish_species for select
  using (true);

drop policy if exists "Egg tiers readable" on public.egg_tiers;
create policy "Egg tiers readable"
  on public.egg_tiers for select
  using (true);

revoke insert, update, delete on public.fish_species from anon, authenticated;
revoke insert, update, delete on public.egg_tiers from anon, authenticated;
grant select on public.fish_species to anon, authenticated;
grant select on public.egg_tiers to anon, authenticated;

-- ----------------------------------------------------------------------------
-- 9. INTERNAL ECONOMY HELPERS (not exposed through the API)
-- ----------------------------------------------------------------------------
create or replace function pomopond_internal.star_multiplier(p_stars integer)
returns numeric
language sql
immutable
as $$
  select case p_stars when 3 then 6.5 when 2 then 2.5 else 1.0 end;
$$;

create or replace function pomopond_internal.fish_rate(p_species_id text, p_stars integer)
returns numeric
language sql
stable
set search_path = public
as $$
  select coalesce(
    (select fs.base_gold_per_hour from public.fish_species fs where fs.id = p_species_id),
    0
  ) * pomopond_internal.star_multiplier(p_stars);
$$;

create or replace function pomopond_internal.tank_rate(p_owned jsonb)
returns numeric
language sql
stable
set search_path = public
as $$
  select coalesce(sum(
    pomopond_internal.fish_rate(f ->> 'speciesId', coalesce((f ->> 'stars')::integer, 1))
  ), 0)
  from jsonb_array_elements(coalesce(p_owned, '[]'::jsonb)) as f
  where coalesce((f ->> 'inTank')::boolean, false);
$$;

create or replace function pomopond_internal.active_count(p_owned jsonb)
returns integer
language sql
immutable
as $$
  select count(*)::integer
  from jsonb_array_elements(coalesce(p_owned, '[]'::jsonb)) as f
  where coalesce((f ->> 'inTank')::boolean, false);
$$;

-- Locks and returns the caller's save row, creating account rows if missing.
create or replace function pomopond_internal.lock_save()
returns public.game_saves
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_save public.game_saves;
  v_email text;
  v_meta jsonb;
begin
  if v_uid is null then
    raise exception 'Not authenticated' using errcode = '28000';
  end if;

  select * into v_save from public.game_saves where user_id = v_uid for update;
  if found then
    return v_save;
  end if;

  select u.email, coalesce(u.raw_user_meta_data, '{}'::jsonb)
    into v_email, v_meta
  from auth.users u where u.id = v_uid;

  perform pomopond_internal.create_user_rows(v_uid, v_email, coalesce(v_meta, '{}'::jsonb));

  select * into v_save from public.game_saves where user_id = v_uid for update;
  return v_save;
end;
$$;

-- Adds idle gold earned since last_collected_at (8-hour cap) at the current tank rate.
create or replace function pomopond_internal.bank_gold(p_save public.game_saves)
returns public.game_saves
language plpgsql
stable
set search_path = public
as $$
declare
  v_now timestamptz := now();
  v_elapsed numeric;
begin
  v_elapsed := least(greatest(extract(epoch from (v_now - p_save.last_collected_at)), 0), 28800);
  p_save.gold := p_save.gold + (pomopond_internal.tank_rate(p_save.owned_fish) / 3600.0) * v_elapsed;
  p_save.last_collected_at := v_now;
  return p_save;
end;
$$;

create or replace function pomopond_internal.write_save(p_save public.game_saves)
returns public.game_saves
language plpgsql
security definer
set search_path = public
as $$
declare
  v_saved public.game_saves;
begin
  update public.game_saves gs
  set gold = p_save.gold,
      last_collected_at = p_save.last_collected_at,
      tank_capacity = p_save.tank_capacity,
      incubator = p_save.incubator,
      owned_fish = p_save.owned_fish,
      fishdex = p_save.fishdex,
      active_focus = p_save.active_focus,
      updated_at = now()
  where gs.user_id = p_save.user_id
  returning gs.* into v_saved;
  return v_saved;
end;
$$;

-- True when a and b are accepted friends (either direction).
create or replace function pomopond_internal.are_friends(p_a uuid, p_b uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select p_a is not null and p_b is not null and p_a <> p_b and exists (
    select 1
    from public.friendships f
    where f.status = 'accepted'
      and (
        (f.requester_id = p_a and f.addressee_id = p_b)
        or (f.requester_id = p_b and f.addressee_id = p_a)
      )
  );
$$;

-- True when the caller may be in the tank room of p_host: their own room, or an accepted
-- friend's room.
create or replace function pomopond_internal.can_enter_room(p_host uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select auth.uid() is not null
     and p_host is not null
     and (p_host = auth.uid() or pomopond_internal.are_friends(auth.uid(), p_host));
$$;

-- Parses '<uuid>' text without raising (NULL when malformed).
create or replace function pomopond_internal.try_uuid(p_text text)
returns uuid
language sql
immutable
as $$
  select case
    when p_text ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then p_text::uuid
    else null
  end;
$$;

-- Accounts allowed to use the dev-only "force Shiny" switch. Lives in the private schema,
-- so it can only be edited from the SQL Editor:
--   insert into pomopond_internal.dev_testers (user_id) values ('<your auth user id>');
-- Everyone else always rolls the production 1/512 Shiny rate.
create table if not exists pomopond_internal.dev_testers (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
revoke all on pomopond_internal.dev_testers from public, anon, authenticated;

-- The 18 hatch conditions (mirror of isConditionMet in src/utils/gacha.ts).
-- p_local is the hatch moment in the player's own time zone. p_session_minutes is the focus
-- session that finished the egg (0 if a gaming session did), p_gaming_minutes the gaming
-- session that finished it (0 if a focus session did).
-- Gaming Timer update: p_gaming_minutes added, so the 8-argument version is dropped first (an overload with
-- a defaulted 9th argument would make every 8-argument call ambiguous).
drop function if exists pomopond_internal.hatch_condition_met(
  text, timestamp, integer, text, boolean, boolean, boolean, boolean
);

create or replace function pomopond_internal.hatch_condition_met(
  p_condition text,
  p_local timestamp,
  p_session_minutes integer,
  p_dance text,
  p_silent boolean,
  p_friend boolean,
  p_synced boolean,
  p_duo boolean,
  p_gaming_minutes integer default 0
)
returns boolean
language plpgsql
immutable
set search_path = public
as $$
declare
  v_hour integer := extract(hour from p_local)::integer;
  v_dow integer := extract(dow from p_local)::integer; -- 0 = Sunday
  v_day integer := extract(day from p_local)::integer;
  v_month integer := extract(month from p_local)::integer;
  v_last_day boolean := extract(month from (p_local::date + 1)) <> extract(month from p_local);
  v_dance text := case when coalesce(p_silent, false) then 'normal' else coalesce(p_dance, 'normal') end;
  v_long boolean := coalesce(p_session_minutes, 0) >= 50;
  v_night boolean := v_hour >= 20 or v_hour < 4;
  v_weekend boolean := v_dow in (0, 6);
  v_midnight boolean := v_hour >= 22 or v_hour < 4;
  v_gaming integer := coalesce(p_gaming_minutes, 0);
begin
  return case p_condition
    when 'dawn'           then v_hour >= 5 and v_hour < 8
    when 'weekend'        then v_weekend
    when 'bounce-tempo'   then v_dance = 'bounce'
    when 'midnight'       then v_midnight
    when 'friend-in-tank' then coalesce(p_friend, false)
    when 'calendar-turn'  then v_day in (1, 15) or v_last_day
    when 'midday'         then v_hour >= 12 and v_hour < 14
    when 'spin-tempo'     then v_dance = 'spin'
    when 'silence'        then coalesce(p_silent, false)
    when 'long-dive'      then v_long
    when 'friend-sync'    then coalesce(p_friend, false) and coalesce(p_synced, false)
    when 'mirror-date'    then v_month = v_day or v_day in (11, 22)
    when 'twilight'       then (v_hour >= 17 and v_hour < 19) or (v_long and v_night)
    when 'hyperdrive'     then v_long and v_dance = 'spin'
    when 'duo-vigil'      then coalesce(p_friend, false) and coalesce(p_duo, false)
    when 'game-on'        then v_gaming >= 45
    when 'weekend-raid'   then v_gaming >= 90 and v_weekend
    when 'final-boss'     then v_gaming >= 120 and v_weekend and v_midnight
    else false
  end;
end;
$$;

-- Credits the caller's previous session if it already ran its full length but was never
-- completed (e.g. the tab was closed when the timer ended), so starting a new session can
-- never silently lose it. Handles focus (15 / 25 / 50) and gaming (45 / 60 / 90 / 120)
-- sessions exactly like complete_focus_session: incubation or +25 Gold, the finishing
-- session recorded for the hatch conditions, focus statistics for focus sessions only.
-- A credited session is consumed (active_focus becomes null); otherwise the save is
-- returned unchanged.
create or replace function pomopond_internal.credit_finished_session(p_save public.game_saves)
returns public.game_saves
language plpgsql
set search_path = public
as $$
declare
  v_save public.game_saves := p_save;
  v_minutes integer;
  v_started timestamptz;
  v_gaming boolean;
  v_remaining integer;
begin
  if v_save.active_focus is null then
    return v_save;
  end if;
  v_minutes := coalesce((v_save.active_focus ->> 'minutes')::integer, 0);
  v_started := (v_save.active_focus ->> 'startedAt')::timestamptz;
  v_gaming := coalesce(v_save.active_focus ->> 'kind', 'focus') = 'gaming';
  if v_started is null
     or (v_gaming and v_minutes not in (45, 60, 90, 120))
     or (not v_gaming and v_minutes not in (15, 25, 50))
     or extract(epoch from (now() - v_started)) < v_minutes * 60 - 60 then
    return v_save;
  end if;

  if v_save.incubator is not null
     and coalesce((v_save.incubator ->> 'minutesRemaining')::numeric, 0) > 0 then
    v_remaining := greatest(
      0,
      floor((v_save.incubator ->> 'minutesRemaining')::numeric)::integer - v_minutes
    );
    v_save.incubator := jsonb_set(v_save.incubator, '{minutesRemaining}', to_jsonb(v_remaining));
    if v_remaining <= 0 then
      v_save.incubator := jsonb_set(v_save.incubator, '{finishedBySessionMinutes}',
        to_jsonb(case when v_gaming then 0 else v_minutes end));
      v_save.incubator := jsonb_set(v_save.incubator, '{finishedByGamingMinutes}',
        to_jsonb(case when v_gaming then v_minutes else 0 end));
      -- A late-credited session is never counted as a verified Duo
      v_save.incubator := jsonb_set(v_save.incubator, '{finishedByDuo}', to_jsonb(false));
    end if;
  else
    v_save.gold := v_save.gold + 25;
  end if;

  if not v_gaming then
    update public.profiles
    set total_focus_minutes = total_focus_minutes + v_minutes,
        total_sessions_completed = total_sessions_completed + 1
    where id = v_save.user_id;
  end if;

  v_save.active_focus := null;
  return v_save;
end;
$$;

revoke all on all functions in schema pomopond_internal from public;

-- ----------------------------------------------------------------------------
-- 10. PUBLIC RPCs
-- ----------------------------------------------------------------------------
drop function if exists public.record_focus_completion(integer);

create or replace function public.get_server_time()
returns timestamptz
language sql
stable
security definer
set search_path = public
as $$
  select now();
$$;

-- Ensures profile / save / settings rows exist for the caller (first login).
create or replace function public.ensure_user_rows()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform pomopond_internal.lock_save();
end;
$$;

-- Idle gold: the hourly rate is computed on the server from the fish in the tank.
-- `hourly_rate` is accepted only for backwards compatibility and is ignored.
create or replace function public.collect_offline_gold(hourly_rate numeric default null)
returns table (
  gold numeric,
  earned_gold numeric,
  last_collected_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_save public.game_saves;
  v_before numeric;
begin
  v_save := pomopond_internal.lock_save();
  v_before := v_save.gold;
  v_save := pomopond_internal.bank_gold(v_save);
  v_save := pomopond_internal.write_save(v_save);

  gold := v_save.gold;
  earned_gold := v_save.gold - v_before;
  last_collected_at := v_save.last_collected_at;
  return next;
end;
$$;

create or replace function public.buy_egg(p_tier text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_save public.game_saves;
  v_egg public.egg_tiers;
begin
  v_save := pomopond_internal.lock_save();

  select * into v_egg from public.egg_tiers where tier = p_tier;
  if not found then
    raise exception 'Unknown egg tier' using errcode = 'P0001';
  end if;
  if v_save.incubator is not null then
    raise exception 'Incubator is already occupied' using errcode = 'P0001';
  end if;
  if v_save.gold < v_egg.cost then
    raise exception 'Not enough gold' using errcode = 'P0001';
  end if;

  v_save.gold := v_save.gold - v_egg.cost;
  v_save.incubator := jsonb_build_object(
    'eggTier', v_egg.tier,
    'minutesRemaining', v_egg.incubation_minutes,
    'totalMinutes', v_egg.incubation_minutes
  );
  v_save := pomopond_internal.write_save(v_save);

  return jsonb_build_object('save', to_jsonb(v_save));
end;
$$;

-- Records the server-side start of a focus session so completion can be verified.
-- 0.3.0-B: p_duo = { sessionId, roomHostId } registers this start as part of a Duo Timer
-- session in that tank room (the caller's own room or an accepted friend's).
drop function if exists public.start_focus_session(integer);

create or replace function public.start_focus_session(p_minutes integer, p_duo jsonb default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_save public.game_saves;
  v_session uuid;
  v_host uuid;
  v_duo_registered boolean := false;
  v_had_session boolean;
  v_auto_credited boolean := false;
begin
  if p_minutes is null or p_minutes not in (15, 25, 50) then
    raise exception 'Invalid focus duration' using errcode = 'P0001';
  end if;

  if p_duo is not null and jsonb_typeof(p_duo) = 'object' then
    v_session := pomopond_internal.try_uuid(p_duo ->> 'sessionId');
    v_host := pomopond_internal.try_uuid(p_duo ->> 'roomHostId');
    if v_session is null or v_host is null then
      raise exception 'Invalid Duo session' using errcode = 'P0001';
    end if;
    if not pomopond_internal.can_enter_room(v_host) then
      raise exception 'Not allowed in this tank room' using errcode = '42501';
    end if;
  end if;

  v_save := pomopond_internal.lock_save();

  -- Idempotent Duo re-registration (page reload / second tab mid-Duo): the caller is already
  -- running exactly this Duo session, so keep its original start instead of restarting it
  if v_session is not null
     and coalesce((v_save.active_focus ->> 'duo')::boolean, false)
     and (v_save.active_focus ->> 'minutes')::integer = p_minutes
     and exists (
       select 1 from pomopond_internal.duo_focus d
       where d.session_id = v_session
         and d.user_id = v_save.user_id
         and d.room_host_id = v_host
         and d.minutes = p_minutes
         and d.completed_at is null
         and d.started_at = (v_save.active_focus ->> 'startedAt')::timestamptz
     ) then
    return jsonb_build_object(
      'started_at', v_save.active_focus -> 'startedAt',
      'minutes', p_minutes,
      'duo', true,
      'resumed', true
    );
  end if;

  -- Never silently lose an already-finished previous session (e.g. the tab was closed when
  -- the previous Pomodoro or gaming session finished): credit it first
  v_had_session := v_save.active_focus is not null;
  v_save := pomopond_internal.credit_finished_session(v_save);
  v_auto_credited := v_had_session and v_save.active_focus is null;

  -- Friends can read game_saves, so the Duo session id is never stored there: completion
  -- finds the caller's duo_focus row by its start time instead.
  v_save.active_focus := jsonb_build_object(
    'startedAt', to_jsonb(now()),
    'minutes', p_minutes
  );
  if v_session is not null then
    delete from pomopond_internal.duo_focus where started_at < now() - interval '2 days';
    -- Single use: a Duo session the caller already finished cannot be registered again
    -- (that start simply counts as a solo session)
    if exists (
      select 1 from pomopond_internal.duo_focus
      where session_id = v_session and user_id = v_save.user_id and completed_at is not null
    ) then
      v_duo_registered := false;
    else
      insert into pomopond_internal.duo_focus (session_id, user_id, room_host_id, minutes, started_at)
      values (v_session, v_save.user_id, v_host, p_minutes, now())
      on conflict (session_id, user_id) do update
        set room_host_id = excluded.room_host_id,
            minutes = excluded.minutes,
            started_at = excluded.started_at;
      v_save.active_focus := v_save.active_focus || jsonb_build_object('duo', true);
      v_duo_registered := true;
    end if;
  end if;
  v_save := pomopond_internal.write_save(v_save);

  return jsonb_build_object(
    'started_at', v_save.active_focus -> 'startedAt',
    'minutes', p_minutes,
    'duo', v_duo_registered,
    'auto_credited_previous', v_auto_credited,
    'save', case when v_auto_credited then to_jsonb(v_save) else null end
  );
end;
$$;

-- Gaming Timer. Registers the server-side start of a gaming session (45 / 60 / 90 /
-- 120 min). It uses the same single active_focus slot as focus sessions, so a gaming and a
-- focus session can never run (or be credited) at the same time; starting one replaces the
-- other. complete_focus_session credits it like a focus session (incubation / +25 Gold) and
-- records it for the gaming hatch conditions, but not in the focus statistics.
create or replace function public.start_gaming_session(p_minutes integer)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_save public.game_saves;
  v_had_session boolean;
  v_auto_credited boolean;
begin
  if p_minutes is null or p_minutes not in (45, 60, 90, 120) then
    raise exception 'Invalid gaming duration' using errcode = 'P0001';
  end if;

  v_save := pomopond_internal.lock_save();
  -- Credit a previous session that already finished but was never completed
  v_had_session := v_save.active_focus is not null;
  v_save := pomopond_internal.credit_finished_session(v_save);
  v_auto_credited := v_had_session and v_save.active_focus is null;

  v_save.active_focus := jsonb_build_object(
    'startedAt', to_jsonb(now()),
    'minutes', p_minutes,
    'kind', 'gaming'
  );
  v_save := pomopond_internal.write_save(v_save);

  return jsonb_build_object(
    'started_at', v_save.active_focus -> 'startedAt',
    'minutes', p_minutes,
    'kind', 'gaming',
    'auto_credited_previous', v_auto_credited,
    'save', case when v_auto_credited then to_jsonb(v_save) else null end
  );
end;
$$;

-- Credits a finished focus or gaming session. Requires a matching start_focus_session /
-- start_gaming_session call at least (minutes - 1) minutes earlier. Returns ok=false (no exception) for the
-- recoverable cases so the client can show a friendly message or retry.
create or replace function public.complete_focus_session()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_save public.game_saves;
  v_profile public.profiles;
  v_minutes integer;
  v_started timestamptz;
  v_elapsed numeric;
  v_required numeric;
  v_gold_bonus numeric := 0;
  v_egg_ready boolean := false;
  v_egg_tier text := null;
  v_remaining integer;
  v_duo pomopond_internal.duo_focus;
  v_duo_verified boolean := false;
  v_gaming boolean;
begin
  v_save := pomopond_internal.lock_save();

  if v_save.active_focus is null then
    return jsonb_build_object('ok', false, 'reason', 'no_active_session');
  end if;

  v_minutes := (v_save.active_focus ->> 'minutes')::integer;
  v_started := (v_save.active_focus ->> 'startedAt')::timestamptz;
  v_gaming := coalesce(v_save.active_focus ->> 'kind', 'focus') = 'gaming';
  v_elapsed := extract(epoch from (now() - v_started));
  -- 60s tolerance absorbs network latency between the client timer and the RPCs
  v_required := v_minutes * 60 - 60;

  if v_elapsed < v_required then
    return jsonb_build_object(
      'ok', false,
      'reason', 'too_early',
      'retry_after_seconds', ceil(v_required - v_elapsed)
    );
  end if;

  -- Duo Timer: verified when an accepted friend registered the same session, in the same
  -- room, with the same length, started within 2 minutes of the caller, and either already
  -- completed it or is still running exactly that session. Each registration counts once.
  if coalesce((v_save.active_focus ->> 'duo')::boolean, false) then
    select * into v_duo
    from pomopond_internal.duo_focus
    where user_id = v_save.user_id
      and completed_at is null
      and started_at = v_started
    limit 1;

    if found then
      update pomopond_internal.duo_focus
      set completed_at = now()
      where session_id = v_duo.session_id and user_id = v_save.user_id;

      v_duo_verified := exists (
        select 1
        from pomopond_internal.duo_focus d
        left join public.game_saves partner on partner.user_id = d.user_id
        where d.session_id = v_duo.session_id
          and d.room_host_id = v_duo.room_host_id
          and d.user_id <> v_save.user_id
          and d.minutes = v_minutes
          and abs(extract(epoch from (d.started_at - v_duo.started_at))) <= 120
          and pomopond_internal.are_friends(v_save.user_id, d.user_id)
          and (
            d.completed_at is not null
            or (partner.active_focus ->> 'startedAt')::timestamptz = d.started_at
          )
      );
    end if;
  end if;

  v_save.active_focus := null;

  if v_save.incubator is not null
     and coalesce((v_save.incubator ->> 'minutesRemaining')::numeric, 0) > 0 then
    v_egg_tier := v_save.incubator ->> 'eggTier';
    v_remaining := greatest(
      0,
      floor((v_save.incubator ->> 'minutesRemaining')::numeric)::integer - v_minutes
    );
    v_save.incubator := jsonb_set(v_save.incubator, '{minutesRemaining}', to_jsonb(v_remaining));
    v_egg_ready := v_remaining <= 0;
    if v_egg_ready then
      -- Hatch conditions (e.g. Abyssal Nautilus, Covenant Dragon, Joystick Tetra) look at the
      -- session that finished the egg. Focus and gaming sessions are recorded separately, so
      -- a long gaming session never counts as a long focus dive (and vice versa).
      v_save.incubator := jsonb_set(v_save.incubator, '{finishedBySessionMinutes}',
        to_jsonb(case when v_gaming then 0 else v_minutes end));
      v_save.incubator := jsonb_set(v_save.incubator, '{finishedByGamingMinutes}',
        to_jsonb(case when v_gaming then v_minutes else 0 end));
      v_save.incubator := jsonb_set(v_save.incubator, '{finishedByDuo}', to_jsonb(v_duo_verified));
    end if;
  else
    v_gold_bonus := 25;
    v_save.gold := v_save.gold + v_gold_bonus;
  end if;

  v_save := pomopond_internal.write_save(v_save);

  -- Focus statistics count focus sessions only
  if v_gaming then
    select * into v_profile from public.profiles where id = v_save.user_id;
  else
    update public.profiles
    set total_focus_minutes = total_focus_minutes + v_minutes,
        total_sessions_completed = total_sessions_completed + 1
    where id = v_save.user_id
    returning * into v_profile;
  end if;

  return jsonb_build_object(
    'ok', true,
    'save', to_jsonb(v_save),
    'profile', to_jsonb(v_profile),
    'credited_minutes', v_minutes,
    'gold_bonus', v_gold_bonus,
    'egg_ready', v_egg_ready,
    'egg_tier', v_egg_tier,
    'minutes_remaining', v_remaining,
    'duo_verified', v_duo_verified,
    'kind', case when v_gaming then 'gaming' else 'focus' end
  );
end;
$$;

-- 0.3.0-B: heartbeat for clients that share a live tank room with someone else. The friend
-- hatch conditions read it (a row older than 90 seconds no longer counts).
-- p_music_status: 'none' | 'host_sync' (playing the room's music) | 'own_music'.
create or replace function public.room_heartbeat(p_room_host uuid, p_music_status text default 'none')
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_status text := case
    when p_music_status in ('none', 'host_sync', 'own_music') then p_music_status
    else 'none'
  end;
begin
  if v_uid is null then
    raise exception 'Not authenticated' using errcode = '28000';
  end if;
  if not pomopond_internal.can_enter_room(p_room_host) then
    raise exception 'Not allowed in this tank room' using errcode = '42501';
  end if;
  -- Make sure the caller's save exists (room_presence references it)
  perform pomopond_internal.lock_save();

  insert into pomopond_internal.room_presence (user_id, room_host_id, music_status, last_seen)
  values (v_uid, p_room_host, v_status, now())
  on conflict (user_id) do update
    set room_host_id = excluded.room_host_id,
        music_status = excluded.music_status,
        last_seen = excluded.last_seen;

  return jsonb_build_object('ok', true, 'room_host_id', p_room_host, 'music_status', v_status);
end;
$$;

create or replace function public.room_leave()
returns void
language sql
security definer
set search_path = public
as $$
  delete from pomopond_internal.room_presence where user_id = auth.uid();
$$;

-- 0.3.0-B: Realtime authorization for the private "tank:<host user id>" rooms. Used by the
-- RLS policies on realtime.messages below: only the host and the host's accepted friends
-- may join, track presence in, or broadcast to a tank room.
create or replace function public.can_join_tank_room(p_topic text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    p_topic like 'tank:%'
      and pomopond_internal.can_enter_room(pomopond_internal.try_uuid(substr(p_topic, 6))),
    false
  );
$$;

do $$
begin
  if to_regclass('realtime.messages') is not null then
    execute 'drop policy if exists "PomoPond tank rooms: receive" on realtime.messages';
    execute $p$
      create policy "PomoPond tank rooms: receive"
        on realtime.messages for select
        to authenticated
        using (
          realtime.messages.extension in ('broadcast', 'presence')
          and public.can_join_tank_room(realtime.topic())
        )
    $p$;
    execute 'drop policy if exists "PomoPond tank rooms: send" on realtime.messages';
    execute $p$
      create policy "PomoPond tank rooms: send"
        on realtime.messages for insert
        to authenticated
        with check (
          realtime.messages.extension in ('broadcast', 'presence')
          and public.can_join_tank_room(realtime.topic())
        )
    $p$;
  else
    raise notice 'realtime.messages not found: tank room policies skipped (enable Realtime first).';
  end if;
end;
$$;

-- Server-side gacha (Beta 0.3.0-A):
--   1. rarity from the egg table;
--   2. species inside that tier: the three base slots weigh 70 / 25 / 5 and every
--      conditional species whose condition is met right now adds a weight of 30;
--   3. an independent, purely cosmetic Shiny roll at 1/512.
-- p_context (all optional) = { timeZone, danceMode, isAudioMutedOrPaused,
--   hasFriendInTank, isSyncedWithFriend, completedDuoSession, forceShiny }.
-- The server uses its own clock and its own record of the session that finished the
-- egg; from the client it only takes the time zone (pinned, changeable once per 24h)
-- and the audio state. The three friend flags sent by the client are IGNORED: since
-- 0.3.0-B the server derives them from room_presence heartbeats (both friends must be in
-- the same live tank room) and from the verified Duo record on the incubator.
drop function if exists public.hatch_egg();

create or replace function public.hatch_egg(p_context jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_save public.game_saves;
  v_egg public.egg_tiers;
  v_ctx jsonb;
  v_tz text;
  v_local timestamp;
  v_dance text;
  v_silent boolean;
  v_friend boolean;
  v_synced boolean;
  v_duo boolean;
  v_session_minutes integer;
  v_gaming_minutes integer;
  v_eligible text[];
  v_eligible_count integer;
  v_roll numeric;
  v_rarity text;
  v_sub text;
  v_species_id text;
  v_shiny boolean;
  v_active integer;
  v_placed boolean;
  v_fish jsonb;
  v_dex jsonb;
  v_is_new boolean;
  v_clock pomopond_internal.player_clock;
  v_room uuid;
  v_my_music text;
  v_friend_synced boolean;
begin
  v_save := pomopond_internal.lock_save();

  if v_save.incubator is null then
    raise exception 'No egg in the incubator' using errcode = 'P0001';
  end if;
  if coalesce((v_save.incubator ->> 'minutesRemaining')::numeric, 0) > 0 then
    raise exception 'Egg is not ready to hatch yet' using errcode = 'P0001';
  end if;

  select * into v_egg from public.egg_tiers where tier = v_save.incubator ->> 'eggTier';
  if not found then
    raise exception 'Unknown egg tier' using errcode = 'P0001';
  end if;

  -- Hatch context ---------------------------------------------------------------
  v_ctx := case when jsonb_typeof(p_context) = 'object' then p_context else '{}'::jsonb end;

  v_tz := v_ctx ->> 'timeZone';
  if v_tz is null or length(v_tz) > 64
     or not exists (select 1 from pg_timezone_names where name = v_tz) then
    v_tz := null;
  end if;
  -- Use the stored zone; accept a different one only if the stored zone is 24h+ old
  select * into v_clock from pomopond_internal.player_clock pc where pc.user_id = v_save.user_id;
  if v_clock.time_zone is not null
     and (v_tz is null
          or (v_tz <> v_clock.time_zone and v_clock.time_zone_set_at > now() - interval '24 hours')) then
    v_tz := v_clock.time_zone;
  elsif v_tz is not null and v_tz is distinct from v_clock.time_zone then
    insert into pomopond_internal.player_clock (user_id, time_zone, time_zone_set_at)
    values (v_save.user_id, v_tz, now())
    on conflict (user_id) do update
      set time_zone = excluded.time_zone, time_zone_set_at = excluded.time_zone_set_at;
  end if;
  v_tz := coalesce(v_tz, 'UTC');
  v_local := now() at time zone v_tz;

  v_silent := (v_ctx -> 'isAudioMutedOrPaused') = 'true'::jsonb;
  v_dance := v_ctx ->> 'danceMode';
  if v_silent or v_dance is null or v_dance not in ('bounce', 'spin') then
    v_dance := 'normal';
  end if;

  -- Friend conditions (0.3.0-B), all derived server-side:
  --   hasFriendInTank    = the caller and an accepted friend both sent a room heartbeat for
  --                        the same tank room within the last 90 seconds;
  --   isSyncedWithFriend = both of them report 'host_sync' (listening to the room's music);
  --   completedDuoSession = the session that finished this egg was a verified Duo session.
  select rp.room_host_id, rp.music_status into v_room, v_my_music
  from pomopond_internal.room_presence rp
  where rp.user_id = v_save.user_id
    and rp.last_seen > now() - interval '90 seconds';

  v_friend := false;
  v_synced := false;
  if v_room is not null then
    select count(*) > 0, coalesce(bool_or(rp.music_status = 'host_sync'), false)
      into v_friend, v_friend_synced
    from pomopond_internal.room_presence rp
    where rp.room_host_id = v_room
      and rp.user_id <> v_save.user_id
      and rp.last_seen > now() - interval '90 seconds'
      and pomopond_internal.are_friends(v_save.user_id, rp.user_id);
    v_synced := v_friend and v_my_music = 'host_sync' and v_friend_synced;
  end if;
  v_duo := coalesce((v_save.incubator ->> 'finishedByDuo')::boolean, false);

  v_session_minutes := coalesce((v_save.incubator ->> 'finishedBySessionMinutes')::integer, 0);
  v_gaming_minutes := coalesce((v_save.incubator ->> 'finishedByGamingMinutes')::integer, 0);

  -- 1. Rarity -------------------------------------------------------------------
  v_roll := random() * (v_egg.p_common + v_egg.p_uncommon + v_egg.p_rare + v_egg.p_epic + v_egg.p_legendary);
  if v_roll < v_egg.p_common then
    v_rarity := 'common';
  elsif v_roll < v_egg.p_common + v_egg.p_uncommon then
    v_rarity := 'uncommon';
  elsif v_roll < v_egg.p_common + v_egg.p_uncommon + v_egg.p_rare then
    v_rarity := 'rare';
  elsif v_roll < v_egg.p_common + v_egg.p_uncommon + v_egg.p_rare + v_egg.p_epic then
    v_rarity := 'epic';
  else
    v_rarity := 'legendary';
  end if;

  -- 2. Species: base slots 70/25/5 + 30 per eligible conditional species --------
  select coalesce(array_agg(fs.id order by fs.id), '{}'::text[]) into v_eligible
  from public.fish_species fs
  where fs.rarity = v_rarity
    and fs.sub_rarity = 'conditional'
    and pomopond_internal.hatch_condition_met(
      fs.condition_id, v_local, v_session_minutes, v_dance, v_silent, v_friend, v_synced, v_duo,
      v_gaming_minutes
    );
  v_eligible_count := coalesce(array_length(v_eligible, 1), 0);

  v_roll := random() * (100 + 30 * v_eligible_count);
  if v_roll >= 100 then
    v_species_id := v_eligible[1 + least(v_eligible_count - 1, floor((v_roll - 100) / 30)::integer)];
  else
    if v_roll < 70 then
      v_sub := 'standard';
    elsif v_roll < 95 then
      v_sub := 'variant';
    else
      v_sub := 'rare-in-tier';
    end if;
    select fs.id into v_species_id
    from public.fish_species fs
    where fs.rarity = v_rarity and fs.sub_rarity = v_sub;
  end if;
  if v_species_id is null then
    raise exception 'Fish catalog is incomplete' using errcode = 'P0001';
  end if;

  -- 3. Shiny (cosmetic only: same Gold/hr) ---------------------------------------
  v_shiny := random() < (1.0 / 512);
  if not v_shiny
     and (v_ctx -> 'forceShiny') = 'true'::jsonb
     and exists (select 1 from pomopond_internal.dev_testers dt where dt.user_id = v_save.user_id) then
    v_shiny := true;
  end if;

  v_active := pomopond_internal.active_count(v_save.owned_fish);
  v_placed := v_active < v_save.tank_capacity;

  -- Bank idle gold at the old rate before the tank rate changes
  if v_placed then
    v_save := pomopond_internal.bank_gold(v_save);
  end if;

  v_fish := jsonb_build_object(
    'id', gen_random_uuid()::text,
    'speciesId', v_species_id,
    'stars', 1,
    'inTank', v_placed,
    'isShiny', v_shiny
  );

  v_dex := coalesce(v_save.fishdex -> v_species_id, '{}'::jsonb);
  v_is_new := not coalesce((v_dex ->> 'discovered')::boolean, false);

  v_save.owned_fish := coalesce(v_save.owned_fish, '[]'::jsonb) || jsonb_build_array(v_fish);
  v_save.fishdex := jsonb_set(
    coalesce(v_save.fishdex, '{}'::jsonb),
    array[v_species_id],
    jsonb_build_object(
      'discovered', true,
      'maxStars', greatest(coalesce((v_dex ->> 'maxStars')::integer, 1), 1),
      'totalHatched', coalesce((v_dex ->> 'totalHatched')::integer, 0) + 1,
      'hasShiny', coalesce((v_dex ->> 'hasShiny')::boolean, false) or v_shiny
    )
  );
  v_save.incubator := null;
  v_save := pomopond_internal.write_save(v_save);

  return jsonb_build_object(
    'save', to_jsonb(v_save),
    'fish', v_fish,
    'is_new_discovery', v_is_new,
    'placed_in_tank', v_placed,
    'is_shiny', v_shiny
  );
end;
$$;

create or replace function public.toggle_fish_in_tank(p_fish_id text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_save public.game_saves;
  v_target jsonb;
  v_in_tank boolean;
begin
  v_save := pomopond_internal.lock_save();

  select f into v_target
  from jsonb_array_elements(coalesce(v_save.owned_fish, '[]'::jsonb)) as f
  where f ->> 'id' = p_fish_id
  limit 1;
  if v_target is null then
    raise exception 'Fish not found' using errcode = 'P0001';
  end if;

  v_in_tank := coalesce((v_target ->> 'inTank')::boolean, false);
  if not v_in_tank
     and pomopond_internal.active_count(v_save.owned_fish) >= v_save.tank_capacity then
    raise exception 'Tank is full' using errcode = 'P0001';
  end if;

  v_save := pomopond_internal.bank_gold(v_save);
  v_save.owned_fish := (
    select coalesce(jsonb_agg(
      case when f ->> 'id' = p_fish_id
        then jsonb_set(f, '{inTank}', to_jsonb(not v_in_tank))
        else f
      end
      order by ord
    ), '[]'::jsonb)
    from jsonb_array_elements(v_save.owned_fish) with ordinality as t(f, ord)
  );
  v_save := pomopond_internal.write_save(v_save);

  return jsonb_build_object('save', to_jsonb(v_save));
end;
$$;

-- Merges three fish of the same species and star rank into one fish of the next rank.
create or replace function public.merge_fish(p_species_id text, p_stars integer)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_save public.game_saves;
  v_consume text[];
  v_remaining jsonb;
  v_next_stars integer;
  v_fish jsonb;
  v_dex jsonb;
  v_shiny boolean;
begin
  if p_stars is null or p_stars not in (1, 2) then
    raise exception 'Only 1-star and 2-star fish can be merged' using errcode = 'P0001';
  end if;

  v_save := pomopond_internal.lock_save();

  -- Shiny fish are merged first (the result inherits Shiny), then fish outside the
  -- tank, then oldest first.
  select array_agg(s.id), coalesce(bool_or(s.shiny), false) into v_consume, v_shiny
  from (
    select f ->> 'id' as id, coalesce((f ->> 'isShiny')::boolean, false) as shiny
    from jsonb_array_elements(coalesce(v_save.owned_fish, '[]'::jsonb)) with ordinality as t(f, ord)
    where f ->> 'speciesId' = p_species_id
      and coalesce((f ->> 'stars')::integer, 1) = p_stars
    order by coalesce((f ->> 'isShiny')::boolean, false) desc,
             coalesce((f ->> 'inTank')::boolean, false) asc,
             ord asc
    limit 3
  ) s;

  if coalesce(array_length(v_consume, 1), 0) < 3 then
    raise exception 'You need three matching fish to merge' using errcode = 'P0001';
  end if;

  v_save := pomopond_internal.bank_gold(v_save);

  select coalesce(jsonb_agg(f order by ord), '[]'::jsonb) into v_remaining
  from jsonb_array_elements(v_save.owned_fish) with ordinality as t(f, ord)
  where not ((f ->> 'id') = any (v_consume));

  v_next_stars := p_stars + 1;
  v_fish := jsonb_build_object(
    'id', gen_random_uuid()::text,
    'speciesId', p_species_id,
    'stars', v_next_stars,
    'inTank', pomopond_internal.active_count(v_remaining) < v_save.tank_capacity,
    'isShiny', v_shiny
  );

  v_dex := coalesce(v_save.fishdex -> p_species_id, '{}'::jsonb);
  v_save.owned_fish := v_remaining || jsonb_build_array(v_fish);
  v_save.fishdex := jsonb_set(
    coalesce(v_save.fishdex, '{}'::jsonb),
    array[p_species_id],
    jsonb_build_object(
      'discovered', true,
      'maxStars', greatest(coalesce((v_dex ->> 'maxStars')::integer, 1), v_next_stars),
      'totalHatched', greatest(coalesce((v_dex ->> 'totalHatched')::integer, 0), 1),
      'hasShiny', coalesce((v_dex ->> 'hasShiny')::boolean, false) or v_shiny
    )
  );
  v_save := pomopond_internal.write_save(v_save);

  return jsonb_build_object('save', to_jsonb(v_save), 'fish', v_fish);
end;
$$;

create or replace function public.release_fish(p_fish_id text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_save public.game_saves;
  v_target jsonb;
  v_refund numeric;
begin
  v_save := pomopond_internal.lock_save();

  select f into v_target
  from jsonb_array_elements(coalesce(v_save.owned_fish, '[]'::jsonb)) as f
  where f ->> 'id' = p_fish_id
  limit 1;
  if v_target is null then
    raise exception 'Fish not found' using errcode = 'P0001';
  end if;

  v_refund := greatest(1, round(
    pomopond_internal.fish_rate(v_target ->> 'speciesId', coalesce((v_target ->> 'stars')::integer, 1)) * 0.25
  ));

  if coalesce((v_target ->> 'inTank')::boolean, false) then
    v_save := pomopond_internal.bank_gold(v_save);
  end if;

  v_save.owned_fish := (
    select coalesce(jsonb_agg(f order by ord), '[]'::jsonb)
    from jsonb_array_elements(v_save.owned_fish) with ordinality as t(f, ord)
    where f ->> 'id' <> p_fish_id
  );
  v_save.gold := v_save.gold + v_refund;
  v_save := pomopond_internal.write_save(v_save);

  return jsonb_build_object('save', to_jsonb(v_save), 'refund', v_refund);
end;
$$;

-- ----------------------------------------------------------------------------
-- 10b. FISH AVATARS: "fish:<species>" / "fish:<species>:shiny" must be unlocked
-- ----------------------------------------------------------------------------
create or replace function public.validate_profile_avatar()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_species text;
  v_shiny boolean;
  v_dex jsonb;
begin
  if new.avatar_url is null or new.avatar_url not like 'fish:%' then
    return new;
  end if;
  if tg_op = 'UPDATE' and new.avatar_url is not distinct from old.avatar_url then
    return new;
  end if;

  if new.avatar_url !~ '^fish:[a-z0-9-]{1,40}(:shiny)?$' then
    raise exception 'Invalid fish avatar' using errcode = 'P0001';
  end if;
  v_species := split_part(new.avatar_url, ':', 2);
  v_shiny := split_part(new.avatar_url, ':', 3) = 'shiny';

  if not exists (select 1 from public.fish_species fs where fs.id = v_species) then
    raise exception 'Invalid fish avatar' using errcode = 'P0001';
  end if;

  select gs.fishdex -> v_species into v_dex from public.game_saves gs where gs.user_id = new.id;
  if not coalesce((v_dex ->> 'discovered')::boolean, false) then
    raise exception 'Fish avatar is locked' using errcode = 'P0001';
  end if;
  if v_shiny and not coalesce((v_dex ->> 'hasShiny')::boolean, false) then
    raise exception 'Fish avatar is locked' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

drop trigger if exists validate_profile_avatar on public.profiles;
create trigger validate_profile_avatar
  before insert or update of avatar_url on public.profiles
  for each row execute function public.validate_profile_avatar();

-- ----------------------------------------------------------------------------
-- 11. FUNCTION PRIVILEGES
-- ----------------------------------------------------------------------------
revoke all on function public.validate_profile_avatar() from public, anon, authenticated;
revoke all on function public.handle_new_user() from public, anon, authenticated;

revoke all on function public.get_server_time() from public;
revoke all on function public.ensure_user_rows() from public, anon;
revoke all on function public.collect_offline_gold(numeric) from public, anon;
revoke all on function public.buy_egg(text) from public, anon;
revoke all on function public.start_focus_session(integer, jsonb) from public, anon;
revoke all on function public.start_gaming_session(integer) from public, anon;
revoke all on function public.complete_focus_session() from public, anon;
revoke all on function public.hatch_egg(jsonb) from public, anon;
revoke all on function public.toggle_fish_in_tank(text) from public, anon;
revoke all on function public.merge_fish(text, integer) from public, anon;
revoke all on function public.release_fish(text) from public, anon;
revoke all on function public.room_heartbeat(uuid, text) from public, anon;
revoke all on function public.room_leave() from public, anon;
revoke all on function public.can_join_tank_room(text) from public, anon;

grant execute on function public.get_server_time() to anon, authenticated;
grant execute on function public.ensure_user_rows() to authenticated;
grant execute on function public.collect_offline_gold(numeric) to authenticated;
grant execute on function public.buy_egg(text) to authenticated;
grant execute on function public.start_focus_session(integer, jsonb) to authenticated;
grant execute on function public.start_gaming_session(integer) to authenticated;
grant execute on function public.complete_focus_session() to authenticated;
grant execute on function public.hatch_egg(jsonb) to authenticated;
grant execute on function public.toggle_fish_in_tank(text) to authenticated;
grant execute on function public.merge_fish(text, integer) to authenticated;
grant execute on function public.release_fish(text) to authenticated;
grant execute on function public.room_heartbeat(uuid, text) to authenticated;
grant execute on function public.room_leave() to authenticated;
-- Needed by the realtime.messages policies, which run as the connecting user
grant execute on function public.can_join_tank_room(text) to authenticated;
