'use client';

import { Avatar, avatarColors, GameIcon, ordinal, Tag } from '@/components/ui';
import { fmtMs, getGame, METRIC_LABEL, resultValue } from '@/lib/games';
import type { RoomCtx } from './context';
import { TopBar } from './shared';
import { standings } from './standings';

export function Reveal({ ctx, position, fromHeader }: { ctx: RoomCtx; position: number; fromHeader: boolean }) {
  const { legs, players, results, room, uid, me } = ctx;
  const leg = legs.find((l) => l.position === position)!;
  const game = getGame(leg.game_slug);
  const n = legs.length;
  const rows = results
    .filter((r) => r.position === position && r.place != null)
    .sort((a, b) => (a.place ?? 99) - (b.place ?? 99));
  const revealed = legs.filter((l) => l.revealed_at).map((l) => l.position);
  const table = standings(players, results, revealed);
  const maxPts = Math.max(1, players.length * revealed.length);
  const colorOf = (userId: string) => {
    const i = players.findIndex((p) => p.user_id === userId);
    return avatarColors(i, userId === room.host_id);
  };

  const nextLeg = legs.find((l) => l.position === me.current_leg);
  const nextGame = nextLeg ? getGame(nextLeg.game_slug) : null;
  const finished = room.status === 'finished';

  const close = () => {
    ctx.markSeen(finished ? legs.map((l) => l.position) : [position]);
    ctx.viewReveal(null);
  };

  const how =
    leg.rank_by === 'score'
      ? 'Ranked by score, higher wins. Time breaks ties.'
      : leg.rank_by === 'guesses'
        ? `Ranked by ${game?.guessNoun ?? 'guesses'}, fewer wins. Time breaks ties.`
        : 'Ranked by time, fastest wins.';

  return (
    <div className="page" style={{ gap: 18, paddingTop: 16, maxWidth: 720 }}>
      <TopBar code={room.code} />
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <Tag>
          Leg {position} of {n} · revealed
        </Tag>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <GameIcon game={game} size={36} />
          <h1 className="display" style={{ margin: 0, fontSize: 38, lineHeight: 1 }}>
            {game?.short} placings
          </h1>
        </div>
        <span className="body-c" style={{ fontSize: 13 }}>
          {how}
        </span>
      </div>

      <div className="card" style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        <div style={{ ...grid, padding: '8px 12px', background: '#EAE8E3', fontSize: 11, fontWeight: 600, color: '#57534C' }}>
          <span>#</span>
          <span>Player</span>
          <span style={{ textAlign: 'right' }}>{leg.rank_by === 'time' ? 'Result' : METRIC_LABEL[leg.rank_by]}</span>
          <span style={{ textAlign: 'right' }}>Time</span>
          <span style={{ textAlign: 'right' }}>Pts</span>
        </div>
        {rows.map((r, i) => {
          const p = players.find((x) => x.user_id === r.user_id);
          const c = colorOf(r.user_id);
          const timed = r.outcome === 'solved' || r.outcome === 'failed';
          return (
            <div
              key={r.user_id}
              className="rise"
              style={{
                ...grid,
                animationDelay: `${i * 0.15}s`,
                height: 52,
                padding: '0 12px',
                borderTop: '1px solid #DEDACF',
                background: r.user_id === uid ? '#FFE0EC' : '#FFFFFF',
              }}
            >
              <span className="display" style={{ fontSize: 20 }}>
                {ordinal(r.place!)}
              </span>
              <span style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, fontWeight: 600, minWidth: 0 }}>
                <Avatar name={p?.username ?? '?'} bg={c.bg} fg={c.fg} size={26} />
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p?.username}</span>
              </span>
              <span className="mono" style={{ textAlign: 'right', fontSize: 13, fontWeight: 500, whiteSpace: 'nowrap' }}>
                {resultValue(leg.game_slug, r)}
              </span>
              <span className="mono muted" style={{ textAlign: 'right', fontSize: 12 }}>
                {timed ? fmtMs(r.elapsed_ms) : '–'}
              </span>
              <span className="mono" style={{ textAlign: 'right', fontSize: 14, fontWeight: 500 }}>
                +{r.points}
              </span>
            </div>
          );
        })}
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <Tag>
          Standings after {revealed.length} of {n}
        </Tag>
        {table.map((s) => (
          <div key={s.player.user_id} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ width: 64, fontSize: 13, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {s.player.username}
            </span>
            <div style={{ flex: 1, height: 12, background: '#DEDACF', borderRadius: 1 }}>
              <div
                className="grow"
                style={{
                  width: `${Math.max(2, (s.points / maxPts) * 100)}%`,
                  height: '100%',
                  borderRadius: 1,
                  background: s.player.user_id === uid ? '#FFC6DD' : '#8E8A80',
                  boxShadow: s.player.user_id === uid ? 'inset 0 0 0 1.5px #161616' : 'none',
                }}
              />
            </div>
            <span className="mono" style={{ width: 48, textAlign: 'right', fontSize: 13 }}>
              {s.points} pts
            </span>
          </div>
        ))}
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 'auto' }}>
        {finished ? (
          <button className="btn-primary" onClick={close}>
            See final results
          </button>
        ) : !fromHeader && nextLeg && nextGame && !results.some((r) => r.position === nextLeg.position && r.user_id === uid) ? (
          <>
            <button
              className="btn-primary"
              onClick={async () => {
                ctx.markSeen([position]);
                await ctx.openLeg(nextLeg.position);
              }}
            >
              Next: {nextGame.short} ↗
            </button>
            <button className="btn-ghost" onClick={close}>
              Back to the race
            </button>
          </>
        ) : (
          <button className="btn-primary" onClick={close}>
            Back to the race
          </button>
        )}
      </div>
    </div>
  );
}

const grid = {
  display: 'grid',
  gridTemplateColumns: '38px minmax(0, 1fr) 68px 70px 32px',
  gap: 8,
  alignItems: 'center',
} as const;
