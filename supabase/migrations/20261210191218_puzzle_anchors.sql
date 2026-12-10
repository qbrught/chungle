-- Today's puzzle for each game. Numbers are anchored to 8 Dec 2026 and
-- count up one a day; days roll over at midnight New York time.
-- Keep in step with todaysPuzzleId in src/lib/games.ts.
create or replace function public.ny_today()
returns date
language sql
stable
as $$
  select (now() at time zone 'America/New_York')::date;
$$;

create or replace function public.todays_puzzle_id(p_slug text)
returns text
language plpgsql
stable
as $$
declare
  d    date := public.ny_today();
  days int  := d - date '2026-12-08';
begin
  return case p_slug
    when 'wordle'      then (1998 + days)::text
    when 'connections' then (1276 + days)::text
    when 'poople'      then (481 + days)::text
    when 'semantle'    then (1774 + days)::text
    when 'perceptle'   then (144 + days)::text
    when 'krillion'    then (146 + days)::text
    when 'flagle'      then (1751 + days)::text
    when 'minecraftle' then to_char(d, 'YYYY-MM-DD')
  end;
end;
$$;

-- Which metrics each game can be ranked by.
create or replace function public.game_metrics(p_slug text)
returns public.rank_by[]
language sql
immutable
as $$
  select case
    when p_slug in ('krillion', 'perceptle') then array['score']::public.rank_by[]
    when p_slug in ('wordle', 'connections', 'minecraftle', 'poople', 'semantle', 'flagle')
      then array['time', 'guesses']::public.rank_by[]
  end;
$$;
