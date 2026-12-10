-- ============================================================================
-- PomoPond v1.2.1 — Supabase Schema, RLS, Storage & Server-Authoritative RPCs
--
-- Run this entire script in the Supabase SQL Editor. It is idempotent and safe
-- to re-run, and it upgrades an existing v1.1 / v1.2 database in place:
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
  sub_rarity text not null check (sub_rarity in ('standard', 'variant', 'rare-in-tier')),
  base_gold_per_hour numeric not null check (base_gold_per_hour >= 0),
  constraint fish_species_unique_slot unique (rarity, sub_rarity)
);

insert into public.fish_species (id, rarity, sub_rarity, base_gold_per_hour) values
  ('guppy',             'common',    'standard',     10),
  ('neon-tetra',        'common',    'variant',      15),
  ('albino-corydoras',  'common',    'rare-in-tier', 22),
  ('clownfish',         'uncommon',  'standard',     45),
  ('blue-tang',         'uncommon',  'variant',      65),
  ('mandarin-dragonet', 'uncommon',  'rare-in-tier', 90),
  ('seahorse',          'rare',      'standard',     180),
  ('lionfish',          'rare',      'variant',      250),
  ('leafy-seadragon',   'rare',      'rare-in-tier', 340),
  ('manta-ray',         'epic',      'standard',     700),
  ('moon-jellyfish',    'epic',      'variant',      950),
  ('giant-oarfish',     'epic',      'rare-in-tier', 1300),
  ('coelacanth',        'legendary', 'standard',     3000),
  ('ghost-leviathan',   'legendary', 'variant',      4200),
  ('celestial-koi',     'legendary', 'rare-in-tier', 6000)
on conflict (id) do update
  set rarity = excluded.rarity,
      sub_rarity = excluded.sub_rarity,
      base_gold_per_hour = excluded.base_gold_per_hour;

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

drop policy if exists "Users can insert own game save" on public.game_saves;
drop policy if exists "Users can update own game save" on public.game_saves;
drop policy if exists "Users can delete own game save" on public.game_saves;

revoke insert, update, delete on public.game_saves from anon, authenticated;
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
create or replace function public.start_focus_session(p_minutes integer)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_save public.game_saves;
begin
  if p_minutes is null or p_minutes not in (15, 25, 50) then
    raise exception 'Invalid focus duration' using errcode = 'P0001';
  end if;

  v_save := pomopond_internal.lock_save();
  v_save.active_focus := jsonb_build_object(
    'startedAt', to_jsonb(now()),
    'minutes', p_minutes
  );
  v_save := pomopond_internal.write_save(v_save);

  return jsonb_build_object('started_at', v_save.active_focus -> 'startedAt', 'minutes', p_minutes);
end;
$$;

-- Credits a finished focus session. Requires a matching start_focus_session call
-- at least (minutes - 1) minutes earlier. Returns ok=false (no exception) for the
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
begin
  v_save := pomopond_internal.lock_save();

  if v_save.active_focus is null then
    return jsonb_build_object('ok', false, 'reason', 'no_active_session');
  end if;

  v_minutes := (v_save.active_focus ->> 'minutes')::integer;
  v_started := (v_save.active_focus ->> 'startedAt')::timestamptz;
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

  v_save.active_focus := null;

  if v_save.incubator is not null
     and coalesce((v_save.incubator ->> 'minutesRemaining')::integer, 0) > 0 then
    v_egg_tier := v_save.incubator ->> 'eggTier';
    v_remaining := greatest(0, (v_save.incubator ->> 'minutesRemaining')::integer - v_minutes);
    v_save.incubator := jsonb_set(v_save.incubator, '{minutesRemaining}', to_jsonb(v_remaining));
    v_egg_ready := v_remaining <= 0;
  else
    v_gold_bonus := 25;
    v_save.gold := v_save.gold + v_gold_bonus;
  end if;

  v_save := pomopond_internal.write_save(v_save);

  update public.profiles
  set total_focus_minutes = total_focus_minutes + v_minutes,
      total_sessions_completed = total_sessions_completed + 1
  where id = v_save.user_id
  returning * into v_profile;

  return jsonb_build_object(
    'ok', true,
    'save', to_jsonb(v_save),
    'profile', to_jsonb(v_profile),
    'credited_minutes', v_minutes,
    'gold_bonus', v_gold_bonus,
    'egg_ready', v_egg_ready,
    'egg_tier', v_egg_tier,
    'minutes_remaining', v_remaining
  );
end;
$$;

-- Server-side 2-step gacha: rarity from the egg table, then sub-rarity 70/25/5.
create or replace function public.hatch_egg()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_save public.game_saves;
  v_egg public.egg_tiers;
  v_roll numeric;
  v_rarity text;
  v_sub text;
  v_species_id text;
  v_active integer;
  v_placed boolean;
  v_fish jsonb;
  v_dex jsonb;
  v_is_new boolean;
begin
  v_save := pomopond_internal.lock_save();

  if v_save.incubator is null then
    raise exception 'No egg in the incubator' using errcode = 'P0001';
  end if;
  if coalesce((v_save.incubator ->> 'minutesRemaining')::integer, 0) > 0 then
    raise exception 'Egg is not ready to hatch yet' using errcode = 'P0001';
  end if;

  select * into v_egg from public.egg_tiers where tier = v_save.incubator ->> 'eggTier';
  if not found then
    raise exception 'Unknown egg tier' using errcode = 'P0001';
  end if;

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

  v_roll := random() * 100;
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
  if v_species_id is null then
    raise exception 'Fish catalog is incomplete' using errcode = 'P0001';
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
    'inTank', v_placed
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
      'totalHatched', coalesce((v_dex ->> 'totalHatched')::integer, 0) + 1
    )
  );
  v_save.incubator := null;
  v_save := pomopond_internal.write_save(v_save);

  return jsonb_build_object(
    'save', to_jsonb(v_save),
    'fish', v_fish,
    'is_new_discovery', v_is_new,
    'placed_in_tank', v_placed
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
begin
  if p_stars is null or p_stars not in (1, 2) then
    raise exception 'Only 1-star and 2-star fish can be merged' using errcode = 'P0001';
  end if;

  v_save := pomopond_internal.lock_save();

  -- Consume fish outside the tank first, then oldest first
  select array_agg(s.id) into v_consume
  from (
    select f ->> 'id' as id
    from jsonb_array_elements(coalesce(v_save.owned_fish, '[]'::jsonb)) with ordinality as t(f, ord)
    where f ->> 'speciesId' = p_species_id
      and coalesce((f ->> 'stars')::integer, 1) = p_stars
    order by coalesce((f ->> 'inTank')::boolean, false) asc, ord asc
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
    'inTank', pomopond_internal.active_count(v_remaining) < v_save.tank_capacity
  );

  v_dex := coalesce(v_save.fishdex -> p_species_id, '{}'::jsonb);
  v_save.owned_fish := v_remaining || jsonb_build_array(v_fish);
  v_save.fishdex := jsonb_set(
    coalesce(v_save.fishdex, '{}'::jsonb),
    array[p_species_id],
    jsonb_build_object(
      'discovered', true,
      'maxStars', greatest(coalesce((v_dex ->> 'maxStars')::integer, 1), v_next_stars),
      'totalHatched', greatest(coalesce((v_dex ->> 'totalHatched')::integer, 0), 1)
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
-- 11. FUNCTION PRIVILEGES
-- ----------------------------------------------------------------------------
revoke all on function public.handle_new_user() from public, anon, authenticated;

revoke all on function public.get_server_time() from public;
revoke all on function public.ensure_user_rows() from public, anon;
revoke all on function public.collect_offline_gold(numeric) from public, anon;
revoke all on function public.buy_egg(text) from public, anon;
revoke all on function public.start_focus_session(integer) from public, anon;
revoke all on function public.complete_focus_session() from public, anon;
revoke all on function public.hatch_egg() from public, anon;
revoke all on function public.toggle_fish_in_tank(text) from public, anon;
revoke all on function public.merge_fish(text, integer) from public, anon;
revoke all on function public.release_fish(text) from public, anon;

grant execute on function public.get_server_time() to anon, authenticated;
grant execute on function public.ensure_user_rows() to authenticated;
grant execute on function public.collect_offline_gold(numeric) to authenticated;
grant execute on function public.buy_egg(text) to authenticated;
grant execute on function public.start_focus_session(integer) to authenticated;
grant execute on function public.complete_focus_session() to authenticated;
grant execute on function public.hatch_egg() to authenticated;
grant execute on function public.toggle_fish_in_tank(text) to authenticated;
grant execute on function public.merge_fish(text, integer) to authenticated;
grant execute on function public.release_fish(text) to authenticated;
