-- Membership helper. Security definer so the players policy doesn't recurse.
create or replace function public.is_member(p_room_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.players
    where room_id = p_room_id and user_id = auth.uid()
  );
$$;

create policy "members read rooms" on public.rooms
  for select to authenticated using (public.is_member(id));

create policy "members read legs" on public.room_legs
  for select to authenticated using (public.is_member(room_id));

create policy "members read players" on public.players
  for select to authenticated using (public.is_member(room_id));

-- The spoiler lock: your own rows always, everyone else's only once the
-- leg is revealed. Realtime applies this too, so sealed rows never stream.
create policy "own or revealed" on public.results
  for select to authenticated using (
    public.is_member(room_id) and (
      user_id = auth.uid()
      or exists (
        select 1 from public.room_legs l
        where l.room_id = results.room_id
          and l.position = results.position
          and l.revealed_at is not null
      )
    )
  );
