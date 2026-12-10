-- Ranking and reveal. Lives in a schema the API doesn't expose, so clients
-- can't call it directly; the results trigger and pg_cron do.
create schema if not exists internal;

-- The next leg a player still has to finish (legs + 1 when they're done).
create or replace function internal.next_leg(p_room_id uuid, p_user_id uuid)
returns int
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select min(l.position) from public.room_legs l
      where l.room_id = p_room_id
        and not exists (
          select 1 from public.results x
          where x.room_id = l.room_id and x.position = l.position
            and x.user_id = p_user_id and x.outcome is not null)),
    (select count(*)::int + 1 from public.room_legs where room_id = p_room_id)
  );
$$;

-- Reveal a leg if everyone is in or its shot clock has run out.
-- Returns true when this call revealed it.
create or replace function internal.try_reveal(p_room_id uuid, p_position int)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  leg      public.room_legs;
  r        public.rooms;
  n_players int;
  n_done   int;
  expired  boolean;
begin
  -- Serialise reveals per leg. Statements after the lock see every commit before it.
  select * into leg from public.room_legs
   where room_id = p_room_id and position = p_position for update;
  if not found or leg.revealed_at is not null then
    return false;
  end if;
  select * into r from public.rooms where id = p_room_id;
  if r.status = 'lobby' then
    return false;
  end if;

  select count(*) into n_players from public.players where room_id = p_room_id;
  select count(*) into n_done from public.results
   where room_id = p_room_id and position = p_position and outcome is not null;
  expired := r.cutoff_secs is not null and leg.first_submit_at is not null
             and clock_timestamp() >= leg.first_submit_at + make_interval(secs => r.cutoff_secs);

  if n_done < n_players and not expired then
    return false;
  end if;

  -- DNF everyone still out: opened but unsubmitted, or never opened.
  update public.results
     set outcome = 'dnf'
   where room_id = p_room_id and position = p_position and outcome is null;
  insert into public.results (room_id, position, user_id, opened_at, outcome)
  select p_room_id, p_position, p.user_id, clock_timestamp(), 'dnf'
    from public.players p
   where p.room_id = p_room_id
     and not exists (select 1 from public.results x
                      where x.room_id = p_room_id and x.position = p_position and x.user_id = p.user_id);

  -- Solved > failed > gave up > DNF. Within solved: the leg's metric, then
  -- Semantle hints, then time. Failed sort by time (score games never fail).
  -- Gave up and DNF tie within their group. rank() shares the higher place.
  with ranked as (
    select x.user_id,
           rank() over (order by
             case x.outcome when 'solved' then 0 when 'failed' then 1 when 'gave_up' then 2 else 3 end,
             case when x.outcome = 'solved' and leg.rank_by = 'score' then -x.score end,
             case when x.outcome = 'solved' and leg.rank_by = 'guesses' then x.guesses end,
             case when x.outcome = 'solved' and leg.rank_by = 'guesses' then coalesce(x.hints, 0) end,
             case when x.outcome = 'failed' and leg.rank_by = 'score' then -x.score end,
             case when x.outcome in ('solved', 'failed') then x.elapsed_ms end
           ) as place
      from public.results x
     where x.room_id = p_room_id and x.position = p_position
  )
  update public.results x
     set place = ranked.place,
         points = n_players - ranked.place + 1
    from ranked
   where x.room_id = p_room_id and x.position = p_position and x.user_id = ranked.user_id;

  update public.room_legs set revealed_at = clock_timestamp()
   where room_id = p_room_id and position = p_position;

  -- Anyone DNF'd moves past this leg.
  update public.players p
     set current_leg = internal.next_leg(p_room_id, p.user_id)
   where p.room_id = p_room_id;

  if not exists (select 1 from public.room_legs where room_id = p_room_id and revealed_at is null) then
    update public.rooms set status = 'finished', finished_at = clock_timestamp()
     where id = p_room_id and status <> 'finished';
  end if;
  return true;
end;
$$;

-- After every submission or give-up, see if the leg can be revealed.
create or replace function internal.results_after_write()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- DNFs and placings are written by try_reveal itself; skip them.
  if new.outcome in ('solved', 'failed', 'gave_up') and new.place is null then
    perform internal.try_reveal(new.room_id, new.position);
  end if;
  return null;
end;
$$;

create trigger results_try_reveal
  after insert or update of outcome on public.results
  for each row
  when (pg_trigger_depth() < 1)
  execute function internal.results_after_write();

-- pg_cron, every 5 s: reveal legs whose shot clock has expired.
create or replace function internal.reveal_due()
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  l record;
  n int := 0;
begin
  for l in
    select lg.room_id, lg.position
      from public.room_legs lg
      join public.rooms r on r.id = lg.room_id
     where lg.revealed_at is null
       and lg.first_submit_at is not null
       and r.cutoff_secs is not null
       and clock_timestamp() >= lg.first_submit_at + make_interval(secs => r.cutoff_secs)
  loop
    if internal.try_reveal(l.room_id, l.position) then
      n := n + 1;
    end if;
  end loop;
  return n;
end;
$$;
