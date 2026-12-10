# Chungle

Race your friends through the same set of daily web games. The host picks a map
of games (Wordle, Connections, Minecraftle, Poople, Semantle, Perceptle,
Krillion, Flagle), everyone plays them in order in another tab, and pastes each
game's share text back into Chungle. Results stay sealed until everyone has
finished that game, then the placings and standings are revealed leg by leg.

Live: https://chungle.vercel.app

## How it works

- **Next.js App Router** front end (`src/`), deployed on Vercel.
- **Supabase** for everything that matters:
  - Anonymous sign-in, so players only type a name.
  - Row level security. Other players' results are hidden until the leg is revealed.
  - Security-definer RPCs for creating, joining, starting, opening a leg, giving up and undoing.
  - The `submit-result` Edge Function parses pasted text with the same parser the
    browser uses. It rejects the wrong game or the wrong day's puzzle, then records the
    result through a service-role-only RPC. Browsers cannot write results directly.
  - A trigger reveals a leg once every player is done. A `pg_cron` job every 5 seconds
    enforces the shot clock: players still out are marked DNF.
  - Realtime: one `room:{code}` channel for row changes, presence and "finished" toasts.
    Clients always re-read through RLS rather than trusting the payload.
  - A cron job removes rooms 30 minutes after they finish, or after they have sat idle.
- Puzzle numbers come from the New York date, so everyone gets the same "today".

## Local setup

```bash
npm install
cp .env.example .env.local   # fill in the publishable key
npm run dev                  # http://localhost:3000
```

Anonymous sign-ins must be on in Supabase (Authentication → Sign In / Providers).

### Environment variables

| Name | Where | What |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Vercel + `.env.local` | `https://<project-ref>.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Vercel + `.env.local` | The project's publishable (anon) key |

The Edge Function uses `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`, which
Supabase provides automatically. No secrets live in this repo.

## Deploying

The front end deploys on every push to `main` (the Vercel project is linked to
this repo).

Database migrations live in `supabase/migrations/`. Apply them with the Supabase
CLI:

```bash
supabase link --project-ref <project-ref>
supabase db push
```

The migrations enable `pg_cron` and schedule two jobs, `chungle-reveal-due` and
`chungle-cleanup-rooms`.

The Edge Function. Always sync the parser first. It must run with JWT
verification off, because it checks the caller's token itself (this is already set in
`supabase/config.toml`):

```bash
npm run sync:games
supabase functions deploy submit-result --no-verify-jwt
```

## Tests

```bash
npm test        # parser unit tests (vitest)
npm run lint    # type check
```

- `supabase/tests/race_rollback.sql` plays a 3-player race inside a transaction and
  rolls it back. Run it in the SQL editor. It finishes by raising an exception that
  holds the JSON check log, so nothing is kept.
- `node scripts/e2e-race.mjs <base-url> [screenshot-dir]` drives two browsers through a
  full race in the real UI (Playwright).
- `node scripts/stress-bots.mjs` signs in 10 anonymous bots and races them through
  4 games against the live database, Edge Function and Realtime. It checks joining,
  scoring against an independent ranking, concurrency, paste integrity, spoilers and
  reveal delivery. It needs the two public env vars and nothing secret. Afterwards,
  delete its room and bot users, or let cleanup remove the room.

## Adding a game

1. Add an entry to `BASE` in `src/lib/games.ts`. It needs the slug, name, URL, colour,
   metrics, a puzzle-number anchor (`todaysPuzzleId`), and a `parse` function. The
   parse function turns share text into `{ solved, score | guesses, hints?, puzzleId }`,
   or returns a `wrong_game` / `wrong_day` / `unreadable` error.
2. Add the logo to `public/games/`.
3. Add the slug's metrics and puzzle anchor to `public.game_metrics` and
   `public.todays_puzzle_id` in a new migration.
4. Add real share texts to `tests/games.test.ts` and run `npm test`.
5. Run `npm run sync:games` and redeploy `submit-result`.
