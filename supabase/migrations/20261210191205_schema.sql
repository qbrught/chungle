-- Core tables for rooms, the map of games, players and results.
-- Clients never write to these directly: every write goes through an RPC
-- or the submit-result Edge Function, and RLS controls every read.

create type public.room_status as enum ('lobby', 'racing', 'finished');  -- countdown = racing with starts_at in the future
create type public.rank_by as enum ('time', 'guesses', 'score');

create table public.rooms (
  id            uuid primary key default gen_random_uuid(),
  code          text unique not null,
  host_id       uuid not null references auth.users on delete cascade,
  status        public.room_status not null default 'lobby',
  max_players   int not null check (max_players between 2 and 10),
  min_players   int not null check (min_players >= 2 and min_players <= max_players),
  cutoff_secs   int check (cutoff_secs is null or cutoff_secs > 0),
  starts_at     timestamptz,
  finished_at   timestamptz,
  rematch_code  text,
  created_at    timestamptz not null default now()
);

create table public.room_legs (
  room_id         uuid not null references public.rooms on delete cascade,
  position        int not null check (position >= 1),
  game_slug       text not null,
  rank_by         public.rank_by not null,
  puzzle_id       text not null,
  first_submit_at timestamptz,
  revealed_at     timestamptz,
  primary key (room_id, position)
);

create table public.players (
  room_id       uuid not null references public.rooms on delete cascade,
  user_id       uuid not null references auth.users on delete cascade,
  username      text not null check (char_length(username) between 2 and 16),
  current_leg   int not null default 1,
  played_today  text[] not null default '{}',
  joined_at     timestamptz not null default now(),
  primary key (room_id, user_id)
);
create unique index players_room_username on public.players (room_id, lower(username));
create index players_user on public.players (user_id);

create table public.results (
  room_id       uuid not null,
  position      int not null,
  user_id       uuid not null,
  opened_at     timestamptz not null,
  submitted_at  timestamptz,
  elapsed_ms    int generated always as
                  ((round(extract(epoch from (submitted_at - opened_at)) * 1000))::int) stored,
  raw_text      text,
  solved        boolean,
  score         numeric,
  guesses       int,
  hints         int,
  outcome       text check (outcome in ('solved', 'failed', 'gave_up', 'dnf')),
  place         int,
  points        int,
  primary key (room_id, position, user_id),
  foreign key (room_id, position) references public.room_legs on delete cascade,
  foreign key (room_id, user_id) references public.players on delete cascade
);

alter table public.rooms enable row level security;
alter table public.room_legs enable row level security;
alter table public.players enable row level security;
alter table public.results enable row level security;
