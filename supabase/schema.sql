-- ============================================================================
-- PomoPond v1.1 — Complete Supabase Schema, RLS Policies, Storage & RPCs
-- Run this entire script in the Supabase SQL Editor.
-- ============================================================================

-- 1. PROFILES TABLE
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default 'Angler',
  avatar_url text,
  total_focus_minutes integer not null default 0,
  total_sessions_completed integer not null default 0,
  music_preferences jsonb not null default '{"preferredProvider":"default","masterVolume":45,"fadeDurationMs":1500,"smoothFadeEnabled":true,"savedYoutubePlaylists":[]}'::jsonb,
  created_at timestamptz not null default now()
);

-- Idempotent migration for existing v1.1 databases
alter table public.profiles
  add column if not exists music_preferences jsonb not null default '{"preferredProvider":"default","masterVolume":45,"fadeDurationMs":1500,"smoothFadeEnabled":true,"savedYoutubePlaylists":[]}'::jsonb;

-- 2. GAME SAVES TABLE
create table if not exists public.game_saves (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  gold numeric not null default 100,
  last_collected_at timestamptz not null default now(),
  tank_capacity integer not null default 10,
  incubator jsonb,
  owned_fish jsonb not null default '[{"id":"starter-guppy","speciesId":"guppy","stars":1,"inTank":true}]'::jsonb,
  fishdex jsonb not null default '{"guppy":{"discovered":true,"maxStars":1,"totalHatched":1}}'::jsonb,
  updated_at timestamptz not null default now()
);

-- 3. FRIENDSHIPS TABLE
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

-- 4. SIGNUP TRIGGER: auto-create profile + starter game_saves row
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text;
  v_avatar text;
begin
  v_name := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'name'), ''),
    nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
    'Angler'
  );
  v_avatar := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'avatar_url'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'picture'), '')
  );

  insert into public.profiles (id, display_name, avatar_url)
  values (new.id, v_name, v_avatar)
  on conflict (id) do nothing;

  insert into public.game_saves (user_id)
  values (new.id)
  on conflict (user_id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 5. STORAGE BUCKET FOR AVATARS
insert into storage.buckets (id, name, public)
values ('avatars', 'avatars', true)
on conflict (id) do update set public = true;

-- Storage RLS policies for avatars bucket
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

-- 6. ROW LEVEL SECURITY (RLS)
alter table public.profiles enable row level security;
alter table public.game_saves enable row level security;
alter table public.friendships enable row level security;

-- Profiles RLS
drop policy if exists "Profiles readable by authenticated users" on public.profiles;
create policy "Profiles readable by authenticated users"
  on public.profiles for select
  to authenticated
  using (true);

drop policy if exists "Users can insert own profile" on public.profiles;
create policy "Users can insert own profile"
  on public.profiles for insert
  to authenticated
  with check (auth.uid() = id);

drop policy if exists "Users can update own profile" on public.profiles;
create policy "Users can update own profile"
  on public.profiles for update
  to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- Game Saves RLS (strictly private to owner)
drop policy if exists "Users can read own game save" on public.game_saves;
create policy "Users can read own game save"
  on public.game_saves for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can insert own game save" on public.game_saves;
create policy "Users can insert own game save"
  on public.game_saves for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users can update own game save" on public.game_saves;
create policy "Users can update own game save"
  on public.game_saves for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete own game save" on public.game_saves;
create policy "Users can delete own game save"
  on public.game_saves for delete
  to authenticated
  using (auth.uid() = user_id);

-- Friendships RLS
drop policy if exists "Users can view their own friendships" on public.friendships;
create policy "Users can view their own friendships"
  on public.friendships for select
  to authenticated
  using (auth.uid() = requester_id or auth.uid() = addressee_id);

drop policy if exists "Users can send friend requests" on public.friendships;
create policy "Users can send friend requests"
  on public.friendships for insert
  to authenticated
  with check (auth.uid() = requester_id and requester_id <> addressee_id);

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

-- 7. SERVER-SIDE TIME & OFFLINE GOLD RPCs
create or replace function public.get_server_time()
returns timestamptz
language sql
stable
security definer
set search_path = public
as $$
  select now();
$$;

grant execute on function public.get_server_time() to anon, authenticated;

create or replace function public.collect_offline_gold(hourly_rate numeric)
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
  v_uid uuid := auth.uid();
  v_now timestamptz := now();
  v_last timestamptz;
  v_current_gold numeric;
  v_rate numeric := greatest(coalesce(hourly_rate, 0), 0);
  v_elapsed numeric;
  v_earned numeric;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  select gs.gold, gs.last_collected_at
    into v_current_gold, v_last
  from public.game_saves gs
  where gs.user_id = v_uid
  for update;

  if not found then
    insert into public.game_saves (user_id)
    values (v_uid)
    returning game_saves.gold, game_saves.last_collected_at
    into v_current_gold, v_last;
  end if;

  -- Strict 8-hour (28,800 seconds) server-side offline cap
  v_elapsed := least(greatest(extract(epoch from (v_now - v_last)), 0), 28800);
  v_earned := (v_rate / 3600.0) * v_elapsed;

  update public.game_saves gs
  set gold = gs.gold + v_earned,
      last_collected_at = v_now,
      updated_at = v_now
  where gs.user_id = v_uid
  returning gs.gold, v_earned, gs.last_collected_at
  into gold, earned_gold, last_collected_at;

  return next;
end;
$$;

grant execute on function public.collect_offline_gold(numeric) to authenticated;

-- Atomic focus session stats increment RPC
create or replace function public.record_focus_completion(session_minutes integer)
returns public.profiles
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_mins integer := greatest(coalesce(session_minutes, 0), 0);
  v_profile public.profiles;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  update public.profiles
  set total_focus_minutes = total_focus_minutes + v_mins,
      total_sessions_completed = total_sessions_completed + 1
  where id = v_uid
  returning * into v_profile;

  return v_profile;
end;
$$;

grant execute on function public.record_focus_completion(integer) to authenticated;
