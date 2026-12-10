-- Race RPCs: open a leg, record a submission (service role only), give up,
-- and undo an auto-pasted submission.

create or replace function public.open_leg(p_room_id uuid, p_position int)
returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  r   public.rooms;
  p   public.players;
  leg public.room_legs;
  v_opened timestamptz;
begin
  select * into r from public.rooms where id = p_room_id;
  select * into p from public.players where room_id = p_room_id and user_id = uid;
  if r.id is null or p.user_id is null then
    raise exception 'You are not in this room' using errcode = 'P0001';
  end if;
  if r.status <> 'racing' or r.starts_at is null or clock_timestamp() < r.starts_at then
    raise exception 'The race has not started yet' using errcode = 'P0001';
  end if;
  select * into leg from public.room_legs where room_id = p_room_id and position = p_position;
  if leg.room_id is null then
    raise exception 'No such game in this map' using errcode = 'P0001';
  end if;
  if leg.revealed_at is not null then
    raise exception 'That game has already been revealed' using errcode = 'P0001';
  end if;
  if p.current_leg <> p_position then
    raise exception 'Finish your current game first' using errcode = 'P0001';
  end if;
  -- Idempotent: a double press keeps the first time.
  insert into public.results (room_id, position, user_id, opened_at)
  values (p_room_id, p_position, uid, clock_timestamp())
  on conflict (room_id, position, user_id) do nothing;
  select opened_at into v_opened from public.results
   where room_id = p_room_id and position = p_position and user_id = uid;
  return v_opened;
end;
$$;

-- Only the submit-result Edge Function may call this, with the service role.
create or replace function public.record_submission(
  p_room_id uuid,
  p_position int,
  p_user_id uuid,
  p_raw text,
  p_solved boolean,
  p_score numeric,
  p_guesses int,
  p_hints int
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  x   public.results;
  leg public.room_legs;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Results can only be submitted through submit-result' using errcode = '42501';
  end if;
  select * into leg from public.room_legs where room_id = p_room_id and position = p_position for update;
  if leg.room_id is null or leg.revealed_at is not null then
    raise exception 'That game is closed' using errcode = 'P0001';
  end if;
  select * into x from public.results
   where room_id = p_room_id and position = p_position and user_id = p_user_id for update;
  if x.user_id is null then
    raise exception 'Open the game before submitting' using errcode = 'P0001';
  end if;
  if x.outcome is not null then
    raise exception 'You already submitted this game' using errcode = 'P0001';
  end if;

  update public.room_legs set first_submit_at = coalesce(first_submit_at, clock_timestamp())
   where room_id = p_room_id and position = p_position;

  update public.results
     set submitted_at = clock_timestamp(),
         raw_text = left(p_raw, 2000),
         solved = p_solved,
         score = p_score,
         guesses = p_guesses,
         hints = p_hints,
         outcome = case when p_solved then 'solved' else 'failed' end
   where room_id = p_room_id and position = p_position and user_id = p_user_id
  returning * into x;

  update public.players set current_leg = internal.next_leg(p_room_id, p_user_id)
   where room_id = p_room_id and user_id = p_user_id;

  return jsonb_build_object('elapsed_ms', x.elapsed_ms, 'outcome', x.outcome, 'submitted_at', x.submitted_at);
end;
$$;

create or replace function public.give_up(p_room_id uuid, p_position int)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  r   public.rooms;
  p   public.players;
  leg public.room_legs;
  x   public.results;
begin
  select * into r from public.rooms where id = p_room_id;
  select * into p from public.players where room_id = p_room_id and user_id = uid;
  if r.id is null or p.user_id is null then
    raise exception 'You are not in this room' using errcode = 'P0001';
  end if;
  if r.status <> 'racing' or clock_timestamp() < r.starts_at then
    raise exception 'The race has not started yet' using errcode = 'P0001';
  end if;
  select * into leg from public.room_legs where room_id = p_room_id and position = p_position for update;
  if leg.room_id is null or leg.revealed_at is not null then
    raise exception 'That game is closed' using errcode = 'P0001';
  end if;
  if p.current_leg <> p_position then
    raise exception 'Finish your current game first' using errcode = 'P0001';
  end if;
  update public.room_legs set first_submit_at = coalesce(first_submit_at, clock_timestamp())
   where room_id = p_room_id and position = p_position;
  select * into x from public.results
   where room_id = p_room_id and position = p_position and user_id = uid for update;
  if x.user_id is null then
    insert into public.results (room_id, position, user_id, opened_at, submitted_at, outcome)
    values (p_room_id, p_position, uid, clock_timestamp(), clock_timestamp(), 'gave_up');
  elsif x.outcome is null then
    update public.results set submitted_at = clock_timestamp(), outcome = 'gave_up'
     where room_id = p_room_id and position = p_position and user_id = uid;
  else
    raise exception 'You already finished this game' using errcode = 'P0001';
  end if;
  update public.players set current_leg = internal.next_leg(p_room_id, uid)
   where room_id = p_room_id and user_id = uid;
end;
$$;

-- Undo for auto-paste. Allowed until the leg is revealed and before the
-- next game is opened; the timer keeps its original opened_at.
create or replace function public.retract_submission(p_room_id uuid, p_position int)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  leg public.room_legs;
  x   public.results;
begin
  select * into leg from public.room_legs where room_id = p_room_id and position = p_position for update;
  if leg.room_id is null or leg.revealed_at is not null then
    raise exception 'Too late: that game has been revealed' using errcode = 'P0001';
  end if;
  select * into x from public.results
   where room_id = p_room_id and position = p_position and user_id = uid for update;
  if x.user_id is null or x.outcome not in ('solved', 'failed') then
    raise exception 'Nothing to undo' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.results
              where room_id = p_room_id and position > p_position and user_id = uid and outcome is distinct from 'dnf') then
    raise exception 'You have already moved on' using errcode = 'P0001';
  end if;
  update public.results
     set submitted_at = null, raw_text = null, solved = null, score = null,
         guesses = null, hints = null, outcome = null
   where room_id = p_room_id and position = p_position and user_id = uid;
  update public.players set current_leg = p_position
   where room_id = p_room_id and user_id = uid;
end;
$$;
