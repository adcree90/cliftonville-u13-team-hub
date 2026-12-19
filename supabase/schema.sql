-- Cliftonville U13 Team Hub schema for Supabase
-- Run this whole file in Supabase SQL Editor.

create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  role text not null default 'viewer' check (role in ('admin','editor','viewer')),
  created_at timestamptz not null default now()
);

create table if not exists public.players (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  shirt_number int,
  position text,
  active boolean not null default true,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.matches (
  id uuid primary key default gen_random_uuid(),
  match_date date not null,
  kickoff_time time,
  competition_type text not null default 'league' check (competition_type in ('league','cup','trophy','friendly')),
  competition_name text,
  round text,
  home_team text not null,
  away_team text not null,
  home_score int,
  away_score int,
  venue text,
  status text not null default 'scheduled' check (status in ('scheduled','played','postponed','cancelled')),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.match_entries (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches(id) on delete cascade,
  player_id uuid not null references public.players(id) on delete cascade,
  role text not null default 'starter' check (role in ('starter','sub','unused_sub')),
  position_played text,
  minutes int,
  goals int not null default 0,
  assists int not null default 0,
  saves int,
  clean_sheet boolean not null default false,
  player_of_match boolean not null default false,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (match_id, player_id)
);

create table if not exists public.league_table (
  id uuid primary key default gen_random_uuid(),
  position int not null,
  team_name text not null,
  played int not null default 0,
  wins int not null default 0,
  draws int not null default 0,
  losses int not null default 0,
  goals_for int not null default 0,
  goals_against int not null default 0,
  points int not null default 0,
  form text,
  is_cliftonville boolean not null default false,
  updated_at timestamptz not null default now()
);

create or replace function public.current_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select role from public.profiles where id = auth.uid()), 'viewer');
$$;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, role)
  values (new.id, new.email, 'viewer')
  on conflict (id) do update set email = excluded.email;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

alter table public.profiles enable row level security;
alter table public.players enable row level security;
alter table public.matches enable row level security;
alter table public.match_entries enable row level security;
alter table public.league_table enable row level security;

-- Profiles: users can read their own profile; admins can read and update all.
drop policy if exists "profiles read own or admin" on public.profiles;
create policy "profiles read own or admin" on public.profiles
  for select to authenticated
  using (id = auth.uid() or public.current_role() = 'admin');

drop policy if exists "profiles admin update" on public.profiles;
create policy "profiles admin update" on public.profiles
  for update to authenticated
  using (public.current_role() = 'admin')
  with check (public.current_role() = 'admin');

-- Team data: any signed-in user can read. Editors and admins can write.
do $$
declare t text;
begin
  foreach t in array array['players','matches','match_entries','league_table']
  loop
    execute format('drop policy if exists "%s read authenticated" on public.%I', t, t);
    execute format('create policy "%s read authenticated" on public.%I for select to authenticated using (true)', t, t);
    execute format('drop policy if exists "%s write editors" on public.%I', t, t);
    execute format('create policy "%s write editors" on public.%I for all to authenticated using (public.current_role() in (''admin'',''editor'')) with check (public.current_role() in (''admin'',''editor''))', t, t);
  end loop;
end $$;

-- After Adam and Shawsy sign up once, run these with real emails:
-- update public.profiles set role = 'admin' where email = 'adam@example.com';
-- update public.profiles set role = 'editor' where email = 'shawsy@example.com';
