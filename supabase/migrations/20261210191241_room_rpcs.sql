-- Lobby RPCs: create, preview, join, start, and the clock-sync ping.

create or replace function public.server_now()
returns timestamptz
language sql
volatile
as $$ select clock_timestamp(); $$;

create or replace function public.clean_username(p_username text)
returns text
language plpgsql
immutable
as $$
declare
  u text := btrim(regexp_replace(coalesce(p_username, ''), '\s+', ' ', 'g'));
begin
  if char_length(u) < 2 or char_length(u) > 16 then
    raise exception 'Usernames are 2 to 16 characters' using errcode = 'P0001';
  end if;
  return u;
end;
$$;

-- p_games: [{"slug": "wordle", "rank_by": "guesses"}, ...] in map order.
create or replace function public.create_room(
  p_games jsonb,
  p_max int,
  p_min int,
  p_cutoff int,
  p_username text
)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  uid      uuid := auth.uid();
  v_room   uuid;
  v_code   text;
  v_name   text := public.clean_username(p_username);
  g        jsonb;
  i        int := 0;
  v_slug   text;
  v_rank   public.rank_by;
  alphabet text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
begin
  if uid is null then
    raise exception 'Sign in first' using errcode = 'P0001';
  end if;
  if p_games is null or jsonb_typeof(p_games) <> 'array'
     or jsonb_array_length(p_games) < 1 or jsonb_array_length(p_games) > 8 then
    raise exception 'Pick between 1 and 8 games' using errcode = 'P0001';
  end if;
  if p_max is null or p_max < 2 or p_max > 10 or p_min is null or p_min < 2 or p_min > p_max then
    raise exception 'Players must be between 2 and 10' using errcode = 'P0001';
  end if;
  if p_cutoff is not null and p_cutoff not in (120, 180, 300) then
    raise exception 'Shot clock must be 2, 3 or 5 minutes, or off' using errcode = 'P0001';
  end if;

  loop
    v_code := '';
    for k in 1..4 loop
      v_code := v_code || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
    end loop;
    exit when not exists (select 1 from public.rooms where code = v_code);
  end loop;

  insert into public.rooms (code, host_id, max_players, min_players, cutoff_secs)
  values (v_code, uid, p_max, p_min, p_cutoff)
  returning id into v_room;

  for g in select * from jsonb_array_elements(p_games) loop
    i := i + 1;
    v_slug := g->>'slug';
    if public.game_metrics(v_slug) is null then
      raise exception 'Unknown game %', v_slug using errcode = 'P0001';
    end if;
    if exists (select 1 from public.room_legs where room_id = v_room and game_slug = v_slug) then
      raise exception 'Each game can only appear once' using errcode = 'P0001';
    end if;
    v_rank := coalesce((g->>'rank_by')::public.rank_by, (public.game_metrics(v_slug))[1]);
    if not (v_rank = any (public.game_metrics(v_slug))) then
      v_rank := (public.game_metrics(v_slug))[1];
    end if;
    insert into public.room_legs (room_id, position, game_slug, rank_by, puzzle_id)
    values (v_room, i, v_slug, v_rank, public.todays_puzzle_id(v_slug));
  end loop;

  insert into public.players (room_id, user_id, username)
  values (v_room, uid, v_name);

  return v_code;
end;
$$;

-- What the join screen can see before the visitor is a member.
create or replace function public.room_preview(p_code text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'id', r.id,
    'code', r.code,
    'status', r.status,
    'max_players', r.max_players,
    'min_players', r.min_players,
    'cutoff_secs', r.cutoff_secs,
    'host_name', (select p.username from public.players p where p.room_id = r.id and p.user_id = r.host_id),
    'player_count', (select count(*) from public.players p where p.room_id = r.id),
    'is_member', exists (select 1 from public.players p where p.room_id = r.id and p.user_id = auth.uid()),
    'legs', coalesce((
      select jsonb_agg(jsonb_build_object('position', l.position, 'game_slug', l.game_slug, 'rank_by', l.rank_by) order by l.position)
      from public.room_legs l where l.room_id = r.id
    ), '[]'::jsonb)
  )
  from public.rooms r
  where r.code = upper(btrim(p_code));
$$;

create or replace function public.join_room(p_code text, p_username text, p_played text[] default '{}')
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  uid    uuid := auth.uid();
  r      public.rooms;
  v_name text;
  n      int;
begin
  if uid is null then
    raise exception 'Sign in first' using errcode = 'P0001';
  end if;
  -- Lock the room so concurrent joins can't overfill it.
  select * into r from public.rooms where code = upper(btrim(p_code)) for update;
  if not found then
    raise exception 'No room with that code' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.players where room_id = r.id and user_id = uid) then
    return r.id;  -- already in: rejoin keeps the seat
  end if;
  if r.status <> 'lobby' then
    raise exception 'This race has already started' using errcode = 'P0001';
  end if;
  select count(*) into n from public.players where room_id = r.id;
  if n >= r.max_players then
    raise exception 'This room is full' using errcode = 'P0001';
  end if;
  v_name := public.clean_username(p_username);
  if exists (select 1 from public.players where room_id = r.id and lower(username) = lower(v_name)) then
    raise exception 'That username is taken in this room' using errcode = 'P0001';
  end if;
  insert into public.players (room_id, user_id, username, played_today)
  values (
    r.id, uid, v_name,
    coalesce((
      select array_agg(distinct s) from unnest(coalesce(p_played, '{}')) s
      where s in (select game_slug from public.room_legs where room_id = r.id)
    ), '{}')
  );
  return r.id;
end;
$$;

create or replace function public.start_room(p_room_id uuid)
returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.rooms;
  n int;
begin
  select * into r from public.rooms where id = p_room_id for update;
  if not found or r.host_id is distinct from auth.uid() then
    raise exception 'Only the host can start the race' using errcode = 'P0001';
  end if;
  if r.status <> 'lobby' then
    raise exception 'The race has already started' using errcode = 'P0001';
  end if;
  select count(*) into n from public.players where room_id = r.id;
  if n < r.min_players then
    raise exception 'Waiting for % players', r.min_players using errcode = 'P0001';
  end if;
  update public.rooms
     set status = 'racing', starts_at = clock_timestamp() + interval '5 seconds'
   where id = r.id
  returning starts_at into r.starts_at;
  return r.starts_at;
end;
$$;

-- Rematch: the first player to build a new room links it to the old one.
create or replace function public.link_rematch(p_from_code text, p_to_code text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  old_room public.rooms;
  new_room public.rooms;
begin
  select * into old_room from public.rooms where code = upper(btrim(p_from_code)) for update;
  select * into new_room from public.rooms where code = upper(btrim(p_to_code));
  if old_room.id is null or new_room.id is null then
    raise exception 'Room not found' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.players where room_id = old_room.id and user_id = auth.uid())
     or new_room.host_id is distinct from auth.uid() then
    raise exception 'Not allowed' using errcode = 'P0001';
  end if;
  if old_room.rematch_code is null then
    update public.rooms set rematch_code = new_room.code where id = old_room.id;
    return new_room.code;
  end if;
  return old_room.rematch_code;
end;
$$;
