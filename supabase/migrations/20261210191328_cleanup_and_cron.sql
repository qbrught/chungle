-- Rooms delete themselves 30 minutes after they finish, or 30 minutes after
-- their last activity (create, start, join, open or submit) if they never do.
create or replace function internal.cleanup_rooms()
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  n int;
begin
  delete from public.rooms r
   where (r.finished_at is not null and r.finished_at < now() - interval '30 minutes')
      or (r.finished_at is null and greatest(
            r.created_at,
            r.starts_at,
            (select max(p.joined_at) from public.players p where p.room_id = r.id),
            (select max(greatest(x.opened_at, x.submitted_at)) from public.results x where x.room_id = r.id)
          ) < now() - interval '30 minutes');
  get diagnostics n = row_count;
  return n;
end;
$$;

create extension if not exists pg_cron;

select cron.schedule('chungle-reveal-due', '5 seconds', $$select internal.reveal_due()$$);
select cron.schedule('chungle-cleanup-rooms', '* * * * *', $$select internal.cleanup_rooms()$$);
