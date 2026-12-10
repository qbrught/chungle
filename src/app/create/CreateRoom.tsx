'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { GameIcon, Tag } from '@/components/ui';
import { GAMES, getGame, METRIC_LABEL, type GameDef, type GameSlug, type Metric } from '@/lib/games';
import { ensureSession, errorText, sb } from '@/lib/supabase';
import type { Leg, Player, Room } from '@/lib/types';

type Mode = 'time' | 'guesses' | 'custom';
type Clock = '2' | '3' | '5' | 'off';

const CLOCKS: [Clock, string][] = [
  ['2', '2 min'],
  ['3', '3 min'],
  ['5', '5 min'],
  ['off', 'Off'],
];

const flexGames = GAMES.filter((g) => g.metrics.length > 1);
const NAME_KEY = 'chungle:name';

export function CreateRoom() {
  const router = useRouter();
  const params = useSearchParams();
  const from = (params.get('from') || '').toUpperCase();

  const [sel, setSel] = useState<GameSlug[]>([]);
  const [metric, setMetric] = useState<Record<string, Metric>>(() =>
    Object.fromEntries(flexGames.map((g) => [g.slug, 'guesses'])),
  );
  const [customMode, setCustomMode] = useState(false);
  const [max, setMax] = useState(6);
  const [min, setMin] = useState(2);
  const [clock, setClock] = useState<Clock>('3');
  const [name, setName] = useState('');
  const [played, setPlayed] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    try {
      const n = localStorage.getItem(NAME_KEY);
      if (n) setName(n);
    } catch {}
  }, []);

  // Rematch: start from the last room's settings, with its games marked Played.
  useEffect(() => {
    if (!from) return;
    (async () => {
      try {
        const session = await ensureSession();
        const { data: room } = await sb().from('rooms').select('*').eq('code', from).maybeSingle<Room>();
        if (!room) return;
        if (room.rematch_code) {
          router.replace(`/r/${room.rematch_code}`);
          return;
        }
        const { data: legs } = await sb().from('room_legs').select('*').eq('room_id', room.id).order('position');
        const { data: me } = await sb()
          .from('players')
          .select('*')
          .eq('room_id', room.id)
          .eq('user_id', session.user.id)
          .maybeSingle<Player>();
        setMax(room.max_players);
        setMin(room.min_players);
        setClock(room.cutoff_secs ? (String(room.cutoff_secs / 60) as Clock) : 'off');
        if (me) setName(me.username);
        const m: Record<string, Metric> = {};
        for (const l of (legs ?? []) as Leg[]) if (l.rank_by !== 'score') m[l.game_slug] = l.rank_by;
        setMetric((cur) => {
          const next = { ...cur, ...m };
          const vals = Object.values(m);
          if (vals.length && vals.every((v) => v === vals[0])) {
            for (const g of flexGames) next[g.slug] = vals[0];
          }
          return next;
        });
        setPlayed(((legs ?? []) as Leg[]).map((l) => l.game_slug));
      } catch {
        // A fresh create page is still fine.
      }
    })();
  }, [from, router]);

  const flexSel = sel.filter((id) => getGame(id)!.metrics.length > 1);
  const used = flexSel.map((id) => metric[id]);
  const uniform = used.length && used.every((x) => x === used[0]) ? used[0] : null;
  const mode: Mode = customMode || (!uniform && used.length) ? 'custom' : ((uniform || defaultMetric(metric)) as Mode);

  function toggle(g: GameDef) {
    if (sel.includes(g.slug)) {
      setSel(sel.filter((x) => x !== g.slug));
      return;
    }
    if (mode !== 'custom' && g.metrics.length > 1) setMetric({ ...metric, [g.slug]: mode });
    setSel([...sel, g.slug]);
  }

  function move(from: number, to: number) {
    if (to < 0 || to >= sel.length || from === to) return;
    const n = sel.slice();
    const [x] = n.splice(from, 1);
    n.splice(to, 0, x);
    setSel(n);
  }

  function setAll(k: 'time' | 'guesses') {
    const n = { ...metric };
    for (const g of flexGames) n[g.slug] = k;
    setMetric(n);
    setCustomMode(false);
  }

  // Drag to reorder on pointer events (HTML5 drag and drop doesn't fire on
  // touch). With a mouse the whole row drags; on touch only the grip does.
  const listRef = useRef<HTMLDivElement>(null);
  const dragging = useRef<string | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);

  function onRowPointerDown(e: RPointerEvent<HTMLElement>, id: string, fromHandle: boolean) {
    if (e.button !== 0) return;
    if (!fromHandle && e.pointerType !== 'mouse') return;
    if ((e.target as HTMLElement).closest('button')) return;
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragging.current = id;
    setDragId(id);
  }
  function onRowPointerMove(e: RPointerEvent<HTMLElement>) {
    const id = dragging.current;
    if (!id || !listRef.current) return;
    const rows = Array.from(listRef.current.children) as HTMLElement[];
    let target = rows.findIndex((r) => {
      const b = r.getBoundingClientRect();
      return e.clientY < b.top + b.height / 2;
    });
    if (target === -1) target = rows.length - 1;
    const fromIdx = sel.indexOf(id as GameSlug);
    if (target !== fromIdx) move(fromIdx, target);
  }
  function onRowPointerUp() {
    dragging.current = null;
    setDragId(null);
  }

  const nameOk = name.trim().length >= 2 && name.trim().length <= 16;
  const ready = sel.length > 0 && nameOk && !busy;

  async function create() {
    if (!ready) return;
    setBusy(true);
    setError('');
    try {
      await ensureSession();
      const games = sel.map((slug) => {
        const g = getGame(slug)!;
        return { slug, rank_by: g.metrics.length > 1 ? metric[slug] : 'score' };
      });
      const { data: code, error: err } = await sb().rpc('create_room', {
        p_games: games,
        p_max: max,
        p_min: min,
        p_cutoff: clock === 'off' ? null : Number(clock) * 60,
        p_username: name.trim(),
      });
      if (err) throw err;
      try {
        localStorage.setItem(NAME_KEY, name.trim());
      } catch {}
      let dest = code as string;
      if (from) {
        const { data: stands } = await sb().rpc('link_rematch', { p_from_code: from, p_to_code: dest });
        if (stands && stands !== dest) dest = stands as string;
      }
      router.push(`/r/${dest}`);
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  }

  return (
    <div className="page" style={{ gap: 24 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <Link href={from ? `/r/${from}` : '/'} aria-label="Back" className="icon-btn">
          <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
            <path d="M11 3L5 9l6 6" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" />
          </svg>
        </Link>
        <h1 className="display" style={{ margin: 0, fontSize: 26 }}>
          {from ? 'New game, same group' : 'Build your map'}
        </h1>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <Tag>Pick games</Tag>
          <span className="muted" style={{ fontSize: 12 }}>
            Tap to add, tap again to remove
          </span>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
          {GAMES.map((g) => {
            const on = sel.includes(g.slug);
            const wasPlayed = played.includes(g.slug);
            return (
              <button
                key={g.slug}
                type="button"
                onClick={() => toggle(g)}
                aria-pressed={on}
                style={{
                  position: 'relative',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  height: 56,
                  padding: '0 10px',
                  borderRadius: 2,
                  background: on ? '#FFE0EC' : '#FFFFFF',
                  border: `1.5px solid ${on ? '#161616' : '#DEDACF'}`,
                }}
              >
                <GameIcon game={g} size={30} />
                <span
                  style={{
                    flex: 1,
                    minWidth: 0,
                    textAlign: 'left',
                    fontSize: 14,
                    fontWeight: 600,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {g.short}
                </span>
                {wasPlayed && !on && (
                  <span
                    style={{
                      height: 20,
                      padding: '0 6px',
                      borderRadius: 2,
                      background: '#EAE8E3',
                      fontSize: 11,
                      fontWeight: 600,
                      display: 'flex',
                      alignItems: 'center',
                    }}
                  >
                    Played
                  </span>
                )}
                {on && (
                  <span
                    className="mono pop"
                    style={{
                      position: 'absolute',
                      top: -7,
                      right: -7,
                      minWidth: 20,
                      height: 20,
                      borderRadius: 2,
                      background: '#161616',
                      color: '#FFFFFF',
                      fontSize: 11,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    {sel.indexOf(g.slug) + 1}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <Tag>Order</Tag>
          <span className="muted" style={{ fontSize: 12 }}>
            Drag the grip, or use the arrows
          </span>
        </div>
        {sel.length === 0 && (
          <div
            className="body-c"
            style={{ padding: 18, border: '1.5px dashed #161616', borderRadius: 2, textAlign: 'center', fontSize: 14 }}
          >
            Pick at least one game
          </div>
        )}
        <div ref={listRef} style={{ display: 'flex', flexDirection: 'column', borderTop: sel.length ? '1px solid #DEDACF' : 0 }}>
          {sel.map((id, i) => {
            const g = getGame(id)!;
            const fixed = g.metrics.length === 1;
            const m: Metric = fixed ? 'score' : metric[id];
            const isDrag = dragId === id;
            return (
              <div
                key={id}
                onPointerDown={(e) => onRowPointerDown(e, id, false)}
                onPointerMove={onRowPointerMove}
                onPointerUp={onRowPointerUp}
                onPointerCancel={onRowPointerUp}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  height: 58,
                  borderBottom: '1px solid #DEDACF',
                  background: isDrag ? '#FFE0EC' : '#F4F3F0',
                  boxShadow: isDrag ? 'inset 0 0 0 1.5px #161616' : undefined,
                  cursor: isDrag ? 'grabbing' : 'grab',
                  userSelect: 'none',
                  position: 'relative',
                  zIndex: isDrag ? 1 : 0,
                }}
              >
                <span
                  role="img"
                  aria-label="Drag to reorder"
                  onPointerDown={(e) => onRowPointerDown(e, id, true)}
                  onPointerMove={onRowPointerMove}
                  onPointerUp={onRowPointerUp}
                  onPointerCancel={onRowPointerUp}
                  style={{
                    width: 24,
                    height: 44,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'grab',
                    touchAction: 'none',
                  }}
                >
                  <svg width="10" height="16" viewBox="0 0 10 16" aria-hidden="true">
                    <g fill="#57534C">
                      <circle cx="2" cy="2" r="1.5" />
                      <circle cx="8" cy="2" r="1.5" />
                      <circle cx="2" cy="8" r="1.5" />
                      <circle cx="8" cy="8" r="1.5" />
                      <circle cx="2" cy="14" r="1.5" />
                      <circle cx="8" cy="14" r="1.5" />
                    </g>
                  </svg>
                </span>
                <span className="mono muted" style={{ fontSize: 12, width: 18 }}>
                  {String(i + 1).padStart(2, '0')}
                </span>
                <GameIcon game={g} size={28} />
                <span
                  style={{
                    flex: 1,
                    minWidth: 0,
                    fontSize: 14,
                    fontWeight: 500,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {g.short}
                </span>
                {fixed ? (
                  <span
                    className="body-c"
                    style={{
                      height: 32,
                      padding: '0 10px',
                      borderRadius: 2,
                      fontSize: 12,
                      background: '#EAE8E3',
                      display: 'flex',
                      alignItems: 'center',
                    }}
                  >
                    Score
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setMetric({ ...metric, [id]: m === 'time' ? 'guesses' : 'time' });
                      setCustomMode(false);
                    }}
                    aria-label={`Rank ${g.name} by ${METRIC_LABEL[m]}, change`}
                    style={{
                      height: 32,
                      padding: '0 10px',
                      borderRadius: 2,
                      fontSize: 12,
                      fontWeight: 600,
                      border: '1.5px solid #161616',
                      background: mode === 'custom' ? '#FFE0EC' : '#FFFFFF',
                      minWidth: 64,
                    }}
                  >
                    {METRIC_LABEL[m]}
                  </button>
                )}
                <div style={{ display: 'flex', flexDirection: 'column' }}>
                  <button
                    type="button"
                    onClick={() => move(i, i - 1)}
                    aria-label={`Move ${g.short} up`}
                    disabled={i === 0}
                    style={arrowStyle(i === 0)}
                  >
                    <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
                      <path d="M2 8l4-4 4 4" stroke="currentColor" strokeWidth="1.6" fill="none" />
                    </svg>
                  </button>
                  <button
                    type="button"
                    onClick={() => move(i, i + 1)}
                    aria-label={`Move ${g.short} down`}
                    disabled={i === sel.length - 1}
                    style={arrowStyle(i === sel.length - 1)}
                  >
                    <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
                      <path d="M2 4l4 4 4-4" stroke="currentColor" strokeWidth="1.6" fill="none" />
                    </svg>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <Tag>Rank by</Tag>
          <span className="muted" style={{ fontSize: 12 }}>
            {mode === 'custom' ? 'Set per game with its chip' : 'Applies to every game'}
          </span>
        </div>
        <div className="seg" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
          <button type="button" aria-pressed={mode === 'time'} onClick={() => setAll('time')}>
            Fastest
          </button>
          <button type="button" aria-pressed={mode === 'guesses'} onClick={() => setAll('guesses')}>
            Fewest guesses
          </button>
          <button type="button" aria-pressed={mode === 'custom'} onClick={() => setCustomMode(true)}>
            Custom
          </button>
        </div>
        <span className="muted" style={{ fontSize: 12 }}>
          Time breaks ties. Krillion and Perceptle always rank by score.
        </span>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <Tag>Settings</Tag>
        <Stepper
          label="Max players"
          value={max}
          dec={() => setMax(Math.max(min, max - 1))}
          inc={() => setMax(Math.min(10, max + 1))}
          decLabel="Fewer max players"
          incLabel="More max players"
        />
        <Stepper
          label="Players to start"
          value={min}
          dec={() => setMin(Math.max(2, min - 1))}
          inc={() => setMin(Math.min(max, min + 1))}
          decLabel="Fewer players to start"
          incLabel="More players to start"
        />
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <span style={{ fontSize: 15 }}>Shot clock</span>
          <div className="seg" style={{ gridTemplateColumns: 'repeat(4, minmax(0, 1fr))' }}>
            {CLOCKS.map(([k, l]) => (
              <button key={k} type="button" aria-pressed={clock === k} onClick={() => setClock(k)}>
                {l}
              </button>
            ))}
          </div>
          <span className="muted" style={{ fontSize: 12 }}>
            Starts when the first player finishes a game. Anyone left gets a DNF.
          </span>
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <label htmlFor="name" className="label">
          Your name
        </label>
        <input
          id="name"
          className="input"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={16}
          placeholder="2 to 16 characters"
          autoComplete="nickname"
          onKeyDown={(e) => {
            if (e.key === 'Enter') create();
          }}
        />
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <button type="button" className="btn-primary" disabled={!ready} onClick={create}>
          {busy ? 'Creating…' : 'Create room'}
        </button>
        {error && (
          <span role="alert" style={{ textAlign: 'center', fontSize: 13, fontWeight: 600 }}>
            {error}
          </span>
        )}
        <span className="muted" style={{ textAlign: 'center', fontSize: 12 }}>
          {sel.length && nameOk
            ? 'Makes a 4-letter code and a link to share'
            : sel.length
              ? 'Add your name to create the room'
              : 'Pick a game and add your name'}
        </span>
      </div>
    </div>
  );
}

function defaultMetric(metric: Record<string, Metric>): Metric {
  const vals = flexGames.map((g) => metric[g.slug]);
  return vals.every((v) => v === 'time') ? 'time' : 'guesses';
}

function arrowStyle(disabled: boolean) {
  return {
    width: 32,
    height: 22,
    border: 0,
    background: 'transparent',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    opacity: disabled ? 0.3 : 1,
  } as const;
}

function Stepper(props: {
  label: string;
  value: number;
  dec: () => void;
  inc: () => void;
  decLabel: string;
  incLabel: string;
}) {
  const btn = {
    width: 40,
    height: 40,
    borderRadius: 2,
    border: '1.5px solid #161616',
    background: '#FFFFFF',
    fontSize: 18,
  } as const;
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
      <span style={{ flex: 1, fontSize: 15 }}>{props.label}</span>
      <button type="button" onClick={props.dec} aria-label={props.decLabel} style={btn}>
        −
      </button>
      <span className="mono" style={{ width: 32, textAlign: 'center', fontSize: 16 }} aria-live="polite">
        {props.value}
      </span>
      <button type="button" onClick={props.inc} aria-label={props.incLabel} style={btn}>
        +
      </button>
    </div>
  );
}
