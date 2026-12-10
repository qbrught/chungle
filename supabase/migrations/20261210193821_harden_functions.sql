-- Pin search_path on the plain helpers, and make the service-only RPC
-- uncallable from the browser roles (it also checks auth.role() itself).
alter function public.ny_today() set search_path = public;
alter function public.todays_puzzle_id(text) set search_path = public;
alter function public.game_metrics(text) set search_path = public;
alter function public.server_now() set search_path = public;
alter function public.clean_username(text) set search_path = public;

revoke execute on function public.record_submission(uuid, int, uuid, text, boolean, numeric, int, int) from public, anon, authenticated;
grant execute on function public.record_submission(uuid, int, uuid, text, boolean, numeric, int, int) to service_role;
