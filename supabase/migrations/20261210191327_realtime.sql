-- Stream every table to Realtime. RLS still applies to each event, so
-- sealed results never reach other players.
alter publication supabase_realtime add table public.rooms, public.room_legs, public.players, public.results;
alter table public.results replica identity full;
alter table public.players replica identity full;
