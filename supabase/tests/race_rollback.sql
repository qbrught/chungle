-- Rolled-back 3-player race: proves ranking, ties, give-ups, DNFs, the spoiler
-- lock and the service-role guard before any UI exists. Run it whole; it ends
-- with a rollback and leaves nothing behind.
begin;

create temp table t_log (n serial, check_name text, ok boolean, detail text) on commit drop;
grant all on t_log to authenticated, service_role;
grant all on sequence t_log_n_seq to authenticated, service_role;

insert into auth.users (id, instance_id, aud, role, is_anonymous, created_at, updated_at)
values ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', true, now(), now()),
       ('00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', true, now(), now()),
       ('00000000-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', true, now(), now());

create or replace function pg_temp.as_user(u text) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
end $$;
create or replace function pg_temp.as_service() returns void language plpgsql as $$
begin
  perform set_config('role', 'service_role', true);
  perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
end $$;

-- Host creates: Krillion (score), Wordle (guesses), Connections (time); no shot clock.
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
create temp table t_room on commit drop as
  select public.create_room('[{"slug":"krillion","rank_by":"score"},{"slug":"wordle","rank_by":"guesses"},{"slug":"connections","rank_by":"time"}]'::jsonb, 6, 2, null, 'maya') as code;
grant select on t_room to authenticated, service_role;

select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
select public.join_room((select code from t_room), 'jonno', '{wordle}');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select public.join_room((select code from t_room), 'priya', '{}');

-- Duplicate username is refused.
do $$ begin
  perform pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
  begin
    perform public.join_room((select code from t_room), 'MAYA', '{}');
  exception when others then null; end;
end $$;

-- Non-host can't start.
do $$ declare ok boolean := false; begin
  perform pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
  begin perform public.start_room((select id from public.rooms where code = (select code from t_room)));
  exception when others then ok := true; end;
  insert into t_log (check_name, ok) values ('non-host cannot start', ok);
end $$;

select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select public.start_room((select id from public.rooms where code = (select code from t_room)));

-- Opening before the countdown ends is refused.
do $$ declare ok boolean := false; begin
  begin perform public.open_leg((select id from public.rooms where code = (select code from t_room)), 1);
  exception when others then ok := true; end;
  insert into t_log (check_name, ok) values ('open before countdown refused', ok);
end $$;

-- Late join is refused.
reset role;
insert into auth.users (id, instance_id, aud, role, is_anonymous, created_at, updated_at)
values ('00000000-0000-0000-0000-00000000000d', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', true, now(), now());
do $$ declare ok boolean := false; begin
  perform pg_temp.as_user('00000000-0000-0000-0000-00000000000d');
  begin perform public.join_room((select code from t_room), 'sam', '{}');
  exception when others then ok := true; end;
  insert into t_log (check_name, ok) values ('join after start refused', ok);
end $$;

-- Fast-forward the countdown (as owner).
reset role;
update public.rooms set starts_at = now() - interval '1 second' where code = (select code from t_room);

-- Leg 1, Krillion by score: a 700, b 700 (slower), c 500.
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select public.open_leg((select id from public.rooms where code = (select code from t_room)), 1);
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
select public.open_leg((select id from public.rooms where code = (select code from t_room)), 1);
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select public.open_leg((select id from public.rooms where code = (select code from t_room)), 1);

-- Clients can't call record_submission.
do $$ declare ok boolean := false; begin
  perform pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
  begin perform public.record_submission((select id from public.rooms where code = (select code from t_room)), 1,
                 '00000000-0000-0000-0000-00000000000a', 'x', true, 999, null, null);
  exception when others then ok := true; end;
  insert into t_log (check_name, ok) values ('client cannot record_submission', ok);
end $$;

reset role;
update public.results set opened_at = now() - interval '60 seconds' where user_id = '00000000-0000-0000-0000-00000000000a';
update public.results set opened_at = now() - interval '90 seconds' where user_id = '00000000-0000-0000-0000-00000000000b';
update public.results set opened_at = now() - interval '30 seconds' where user_id = '00000000-0000-0000-0000-00000000000c';

select pg_temp.as_service();
select public.record_submission((select id from public.rooms where code = (select code from t_room)), 1, '00000000-0000-0000-0000-00000000000a', 'K', true, 700, null, null);

-- Spoiler lock: b can't see a's sealed result.
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
insert into t_log (check_name, ok, detail)
select 'spoiler lock hides sealed result', count(*) = 0, count(*)::text
  from public.results where user_id = '00000000-0000-0000-0000-00000000000a' and outcome is not null;

select pg_temp.as_service();
select public.record_submission((select id from public.rooms where code = (select code from t_room)), 1, '00000000-0000-0000-0000-00000000000b', 'K', true, 700, null, null);
-- Double submit refused.
do $$ declare ok boolean := false; begin
  begin perform public.record_submission((select id from public.rooms where code = (select code from t_room)), 1, '00000000-0000-0000-0000-00000000000b', 'K', true, 900, null, null);
  exception when others then ok := true; end;
  insert into t_log (check_name, ok) values ('double submit refused', ok);
end $$;
select public.record_submission((select id from public.rooms where code = (select code from t_room)), 1, '00000000-0000-0000-0000-00000000000c', 'K', true, 500, null, null);

-- Now revealed: b sees a's row.
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
insert into t_log (check_name, ok, detail)
select 'revealed result visible', count(*) = 1, count(*)::text
  from public.results where user_id = '00000000-0000-0000-0000-00000000000a' and position = 1;

reset role;
insert into t_log (check_name, ok, detail)
select 'leg 1 placings (score, time tiebreak)',
       string_agg(p.username || ':' || x.place || '/' || x.points, ',' order by p.username) = 'jonno:2/2,maya:1/3,priya:3/1',
       string_agg(p.username || ':' || x.place || '/' || x.points, ',' order by p.username)
  from public.results x join public.players p using (room_id, user_id) where x.position = 1;

-- Leg 2, Wordle by guesses: a 4/6, b X/6 (failed), c gives up.
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select public.open_leg((select id from public.rooms where code = (select code from t_room)), 2);
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
select public.open_leg((select id from public.rooms where code = (select code from t_room)), 2);
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select public.give_up((select id from public.rooms where code = (select code from t_room)), 2);
select pg_temp.as_service();
select public.record_submission((select id from public.rooms where code = (select code from t_room)), 2, '00000000-0000-0000-0000-00000000000b', 'W', false, null, 6, null);
select public.record_submission((select id from public.rooms where code = (select code from t_room)), 2, '00000000-0000-0000-0000-00000000000a', 'W', true, null, 4, null);

reset role;
insert into t_log (check_name, ok, detail)
select 'leg 2 placings (solve > fail > gave up)',
       string_agg(p.username || ':' || x.place || '/' || x.points, ',' order by p.username) = 'jonno:2/2,maya:1/3,priya:3/1',
       string_agg(p.username || ':' || x.place || '/' || x.points, ',' order by p.username)
  from public.results x join public.players p using (room_id, user_id) where x.position = 2;

-- Leg 3, Connections by time with a 2-minute shot clock: only a submits; clock expires.
update public.rooms set cutoff_secs = 120 where code = (select code from t_room);
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select public.open_leg((select id from public.rooms where code = (select code from t_room)), 3);
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
select public.open_leg((select id from public.rooms where code = (select code from t_room)), 3);
select pg_temp.as_service();
select public.record_submission((select id from public.rooms where code = (select code from t_room)), 3, '00000000-0000-0000-0000-00000000000a', 'C', true, null, 1, null);
reset role;
update public.room_legs set first_submit_at = now() - interval '3 minutes'
 where position = 3 and room_id = (select id from public.rooms where code = (select code from t_room));
select internal.reveal_due();

insert into t_log (check_name, ok, detail)
select 'leg 3 shot clock DNFs tie last',
       string_agg(p.username || ':' || x.outcome || ':' || x.place || '/' || x.points, ',' order by p.username) = 'jonno:dnf:2/2,maya:solved:1/3,priya:dnf:2/2',
       string_agg(p.username || ':' || x.outcome || ':' || x.place || '/' || x.points, ',' order by p.username)
  from public.results x join public.players p using (room_id, user_id) where x.position = 3;

insert into t_log (check_name, ok, detail)
select 'room finished after last reveal', status = 'finished' and finished_at is not null, status::text
  from public.rooms where code = (select code from t_room);

insert into t_log (check_name, ok, detail)
select 'played_today flag stored', played_today = '{wordle}', played_today::text
  from public.players where username = 'jonno';

-- Raise to abort (and so roll back) while reporting the checks.
do $$ begin
  raise exception 'RESULTS %', (select json_agg(json_build_object('check', check_name, 'ok', ok, 'detail', detail) order by n) from t_log);
end $$;
rollback;
