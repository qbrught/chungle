'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Avatar, avatarColors, GameIcon, Hl, ordinal, Tag } from '@/components/ui';
import { fmtMs, getGame, METRIC_LABEL, resultValue } from '@/lib/games';
import { errorText, sb } from '@/lib/supabase';
import type { RoomCtx } from './context';
import { plural, TopBar } from './shared';
import { standings, type Standing } from './standings';

const PODIUM_HEIGHT: Record<number, number> = { 1: 124, 2: 92, 3: 76 };

export function Results({ ctx }: { ctx: RoomCtx }) {
  const router = useRouter();
  const { room, legs, players, results, uid, me } = ctx;
  const table = standings(players, results);
  const [copied, setCopied] = useState(false);
  const [host, setHost] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => setHost(window.location.host), []);

  const colorOf = (userId: string) => {
    const i = players.findIndex((p) => p.user_id === userId);
    return avatarColors(i, userId === room.host_id);
  };

  const winners = table.filter((s) => s.place === 1);
  const second = table.find((s) => s.place > 1);
  const headline =
    winners.length > 1 ? (
      <>
        <Hl>{winners.map((w) => w.player.username).join(' & ')}</Hl> share it
      </>
    ) : (
      <>
        <Hl>{winners[0]?.player.username}</Hl> wins it
      </>
    );
  const sub = winners[0]
    ? `${plural(winners[0].points, 'point')}${second ? `, ${plural(winners[0].points - second.points, 'point')} clear of ${ordinal(second.place)}` : ''}`
    : '';

  // Podium: top three by order, laid out 2nd, 1st, 3rd. Height follows place,
  // so players tied for a place stand level.
  const top = table.slice(0, 3);
  const podium = [top[1], top[0], top[2]].filter(Boolean) as Standing[];

  const breaks = table.filter((s) => s.tieBreak);

  const mine = table.find((s) => s.player.user_id === uid);
  const nameW = Math.max(...legs.map((l) => getGame(l.game_slug)?.short.length ?? 0)) + 2;
  const card = [
    `CHUNGLE · ${room.code}`,
    `${me.username} · ${ordinal(mine?.place ?? 0)} of ${players.length} · ${mine?.points ?? 0} pts`,
    ...legs.map((l) => {
      const r = results.find((x) => x.position === l.position && x.user_id === uid);
      const g = getGame(l.game_slug);
      const val = !r ? '' : l.rank_by === 'time' && (r.outcome === 'solved' || r.outcome === 'failed') ? fmtMs(r.elapsed_ms) : resultValue(l.game_slug, r);
      return `${(g?.short ?? '').padEnd(nameW)}${(r?.place ? ordinal(r.place) : '').padEnd(5)}${val}`;
    }),
    `${host || 'chungle'}/r/${room.code}`,
  ].join('\n');

  async function copy() {
    try {
      await navigator.clipboard.writeText(card);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      ctx.toast('Copy failed. Select the card and copy it by hand.');
    }
  }

  async function rematch() {
    if (!room.rematch_code) {
      router.push(`/create?from=${room.code}`);
      return;
    }
    setBusy(true);
    const played = Array.from(new Set([...me.played_today, ...legs.map((l) => l.game_slug)]));
    const { error } = await sb().rpc('join_room', { p_code: room.rematch_code, p_username: me.username, p_played: played });
    if (error) ctx.toast(errorText(error));
    router.push(`/r/${room.rematch_code}`);
  }

  const cols = `64px repeat(${legs.length}, minmax(64px, 1fr)) 32px`;

  return (
    <div className="page" style={{ gap: 20, paddingTop: 16, maxWidth: 760 }}>
      <TopBar code={room.code} />
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, textAlign: 'center' }}>
        <Tag style={{ alignSelf: 'center' }}>{plural(legs.length, 'game')} · final</Tag>
        <h1 className="display" style={{ margin: 0, fontSize: 44, lineHeight: 1 }}>
          {headline}
        </h1>
        <span className="body-c" style={{ fontSize: 14 }}>
          {sub}
        </span>
      </div>

      <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'center', gap: 8 }}>
        {podium.map((s) => {
          const c = colorOf(s.player.user_id);
          const first = s.place === 1;
          const h = PODIUM_HEIGHT[s.place] ?? 64;
          return (
            <div
              key={s.player.user_id}
              className="rise"
              style={{ width: first ? 104 : 96, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}
            >
              <Avatar name={s.player.username} bg={c.bg} fg={c.fg} size={first ? 48 : 42} />
              <span style={{ fontSize: 14, fontWeight: 600, maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {s.player.username}
              </span>
              <div
                className={first ? 'dots' : undefined}
                style={{
                  width: '100%',
                  height: h,
                  borderRadius: '2px 2px 0 0',
                  border: '1.5px solid #161616',
                  background: first ? undefined : '#EAE8E3',
                  boxShadow: first ? '3px 3px 0 #161616' : undefined,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 2,
                }}
              >
                <span className="display" style={{ fontSize: first ? 28 : 22 }}>
                  {ordinal(s.place)}
                </span>
                <span className="mono" style={{ fontSize: 11.5 }}>
                  {s.points} pts
                </span>
                <span className="mono muted" style={{ fontSize: 10.5 }}>
                  {plural(s.wins, 'game')} won
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {breaks.map((s) => (
        <div
          key={s.player.user_id}
          style={{ display: 'flex', alignItems: 'flex-start', gap: 10, padding: '10px 12px', borderRadius: 2, background: '#FFE0EC', border: '1.5px solid #161616' }}
        >
          <span className="mono" style={{ fontSize: 11, fontWeight: 500, paddingTop: 1 }}>
            TIE-BREAK
          </span>
          <span style={{ flex: 1, fontSize: 13, lineHeight: 1.45 }}>
            {tieText(s, table)}
          </span>
        </div>
      ))}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <Tag>Every game, everyone</Tag>
        <div className="card" style={{ overflowX: 'auto' }}>
          <div style={{ minWidth: 'fit-content' }}>
            <div style={{ display: 'grid', gridTemplateColumns: cols, gap: 6, alignItems: 'end', padding: '8px 10px', background: '#EAE8E3' }}>
              <span style={{ fontSize: 11, fontWeight: 600, color: '#57534C' }}>Player</span>
              {legs.map((l) => (
                <div key={l.position} style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                  <GameIcon game={getGame(l.game_slug)} size={22} />
                  <span style={{ fontSize: 10.5, fontWeight: 600, color: '#57534C' }}>{METRIC_LABEL[l.rank_by]}</span>
                </div>
              ))}
              <span style={{ fontSize: 11, fontWeight: 600, color: '#57534C', textAlign: 'right' }}>Pts</span>
            </div>
            {table.map((s) => (
              <div
                key={s.player.user_id}
                style={{
                  display: 'grid',
                  gridTemplateColumns: cols,
                  gap: 6,
                  alignItems: 'center',
                  padding: '9px 10px',
                  borderTop: '1px solid #DEDACF',
                  background: s.player.user_id === uid ? '#FFE0EC' : '#FFFFFF',
                }}
              >
                <span style={{ fontSize: 13, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {s.player.username}
                </span>
                {legs.map((l) => {
                  const r = results.find((x) => x.position === l.position && x.user_id === s.player.user_id);
                  const timed = r && (r.outcome === 'solved' || r.outcome === 'failed');
                  const val = !r
                    ? '–'
                    : l.rank_by === 'time' && timed
                      ? fmtMs(r.elapsed_ms)
                      : resultValue(l.game_slug, r);
                  return (
                    <div key={l.position} style={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                      <span className="mono" style={{ fontSize: 12, fontWeight: 500, whiteSpace: 'nowrap' }}>
                        {val}
                      </span>
                      <span className="muted" style={{ fontSize: 10.5, whiteSpace: 'nowrap' }}>
                        {r?.place ? `${ordinal(r.place)} +${r.points}` : ''}
                        {l.rank_by !== 'time' && timed ? ` · ${fmtMs(r!.elapsed_ms)}` : ''}
                      </span>
                    </div>
                  );
                })}
                <span className="mono" style={{ fontSize: 14, fontWeight: 500, textAlign: 'right' }}>
                  {s.points}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <Tag>Your result card</Tag>
        <pre
          className="mono card"
          style={{ margin: 0, padding: '12px 14px', boxShadow: '3px 3px 0 #FFC6DD', fontSize: 12.5, lineHeight: 1.6, whiteSpace: 'pre', overflowX: 'auto' }}
        >
          {card}
        </pre>
        <button className="btn-primary" onClick={copy}>
          {copied ? 'Copied' : 'Copy my result'}
        </button>
        {room.rematch_code && (
          <div
            className="rise"
            style={{ padding: '10px 12px', borderRadius: 2, background: '#FFE0EC', border: '1.5px solid #161616', fontSize: 14, fontWeight: 600, textAlign: 'center' }}
          >
            A new game is waiting in room {room.rematch_code}
          </div>
        )}
        <button className="btn-pink" onClick={rematch} disabled={busy}>
          {room.rematch_code ? 'Join the new game' : 'New game with this group'}
        </button>
        <span className="muted" style={{ textAlign: 'center', fontSize: 12 }}>
          This room deletes itself 30 minutes after the race ends.
        </span>
      </div>
    </div>
  );
}

function tieText(s: Standing, table: Standing[]): string {
  const other = table.find((t) => t.player.user_id === s.tieBreak!.against.user_id)!;
  const pair = `${other.player.username} and ${s.player.username} both scored ${s.points}.`;
  if (s.tieBreak!.by === 'wins') {
    return `${pair} ${other.player.username} takes ${ordinal(other.place)} on games won (${other.wins} to ${s.wins}).`;
  }
  return `${pair} Level on games won too, so ${other.player.username} takes ${ordinal(other.place)} on total time (${fmtMs(other.timeMs)} to ${fmtMs(s.timeMs)}).`;
}
