'use client';

import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { Avatar, avatarColors, Brand, GameIcon, Tag } from '@/components/ui';
import { fmtMs, getGame, metricHeadline, type GameDef } from '@/lib/games';
import { autoPasteOn, canAutoPaste } from '@/lib/platform';
import { errorText, sb, submitResult } from '@/lib/supabase';
import type { Leg } from '@/lib/types';
import { myResult, type RoomCtx } from './context';
import { AutoPasteCard } from './Lobby';
import styles from './race.module.css';

export function useTick(ms: number, on = true) {
  const [, set] = useState(0);
  useEffect(() => {
    if (!on) return;
    const t = setInterval(() => set((x) => x + 1), ms);
    return () => clearInterval(t);
  }, [ms, on]);
}

type Body =
  | { kind: 'countdown' }
  | { kind: 'open'; leg: Leg }
  | { kind: 'playing'; leg: Leg }
  | { kind: 'done'; leg: Leg; next: Leg | null };

export function Race({ ctx }: { ctx: RoomCtx }) {
  const { room, legs, me } = ctx;
  const n = legs.length;
  const startsAt = room.starts_at ? Date.parse(room.starts_at) : 0;
  const counting = ctx.serverNow() < startsAt;
  useTick(100, counting);

  const cur = me.current_leg;
  const curLeg = legs.find((l) => l.position === cur) ?? null;
  const curRes = curLeg ? myResult(ctx, cur) : undefined;
  const prevLeg = legs.find((l) => l.position === cur - 1) ?? null;

  let body: Body;
  if (counting) body = { kind: 'countdown' };
  else if (curLeg && curRes && !curRes.outcome) body = { kind: 'playing', leg: curLeg };
  else if (prevLeg && !curRes && myResult(ctx, prevLeg.position)?.outcome && !prevLeg.revealed_at)
    body = { kind: 'done', leg: prevLeg, next: curLeg };
  else if (curLeg) body = { kind: 'open', leg: curLeg };
  else body = { kind: 'done', leg: legs[n - 1], next: null };

  const headLeg = body.kind === 'countdown' ? legs[0] : body.leg;
  const headGame = getGame(headLeg.game_slug);

  return (
    <div className="page wide" style={{ gap: 14, paddingTop: 16 }}>
      <RaceHeader ctx={ctx} activePos={body.kind === 'done' && body.next ? body.next.position : headLeg.position} />
      <div className={styles.layout}>
        <aside className={styles.aside}>
          <div className="desk-only">
            <AutoPasteCard compact />
          </div>
          <Rail ctx={ctx} />
        </aside>
        <main className={styles.main}>
          <ShotClock ctx={ctx} leg={headLeg} />
          <LegHeader leg={headLeg} game={headGame} n={n} />
          {body.kind === 'countdown' && <Countdown ctx={ctx} startsAt={startsAt} />}
          {body.kind === 'open' && <OpenLeg ctx={ctx} leg={body.leg} game={headGame!} />}
          {body.kind === 'playing' && <Playing ctx={ctx} leg={body.leg} game={headGame!} />}
          {body.kind === 'done' && <Done ctx={ctx} leg={body.leg} next={body.next} />}
        </main>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Header: desktop pills, phone icon strip on its own row.

function RaceHeader({ ctx, activePos }: { ctx: RoomCtx; activePos: number }) {
  const { legs, room, me } = ctx;
  const stripRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = stripRef.current?.querySelector('[data-current="true"]') as HTMLElement | null;
    el?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [activePos]);

  return (
    <>
      {/* Desktop */}
      <nav className={`desk-only ${styles.deskNav}`} aria-label="Map">
        <Brand />
        <div className={styles.pills}>
          {legs.map((l) => {
            const g = getGame(l.game_slug);
            const k = l.position < me.current_leg ? 'done' : l.position === activePos ? 'now' : 'next';
            const style = pillStyle(k);
            const inner = (
              <>
                <GameIcon game={g} size={30} />
                <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start' }}>
                  <span style={{ fontSize: 13, fontWeight: 600 }}>{g?.short}</span>
                  <span style={{ fontSize: 11, opacity: 0.85, textDecoration: l.revealed_at ? 'underline' : undefined }}>
                    {l.revealed_at ? 'results' : l.rank_by}
                  </span>
                </span>
              </>
            );
            return l.revealed_at ? (
              <button key={l.position} style={{ ...style, border: style.border ?? 0 }} onClick={() => ctx.viewReveal(l.position)} aria-label={`${g?.short} results`}>
                {inner}
              </button>
            ) : (
              <div key={l.position} style={style}>
                {inner}
              </div>
            );
          })}
        </div>
        <span className="mono muted" style={{ fontSize: 13 }}>
          {room.code}
        </span>
      </nav>

      {/* Phone */}
      <div className="phone-only" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <Brand />
          <span className="mono" style={{ fontSize: 13, letterSpacing: '0.15em' }}>
            {room.code}
          </span>
        </div>
        <nav
          ref={stripRef}
          aria-label="Map"
          className="card"
          style={{ display: 'flex', alignItems: 'center', gap: 6, padding: 6, overflowX: 'auto', scrollbarWidth: 'none' }}
        >
          {legs.map((l) => {
            const g = getGame(l.game_slug);
            const current = l.position === activePos;
            const done = l.position < me.current_leg;
            const wrap: CSSProperties = {
              position: 'relative',
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              height: 38,
              padding: current ? '0 12px 0 4px' : '0 4px',
              borderRadius: 2,
              flexShrink: 0,
              background: current ? '#FFE0EC' : 'transparent',
              boxShadow: current ? 'inset 0 0 0 1.5px #161616' : undefined,
              border: 0,
            };
            const inner = (
              <>
                <GameIcon game={g} size={30} />
                {current && <span style={{ fontSize: 13, fontWeight: 600, whiteSpace: 'nowrap' }}>{g?.short}</span>}
                {done && (
                  <span
                    style={{
                      position: 'absolute',
                      right: -3,
                      top: -3,
                      width: 14,
                      height: 14,
                      borderRadius: 7,
                      background: '#161616',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <svg width="8" height="8" viewBox="0 0 8 8" role="img" aria-label="Done">
                      <path d="M1.5 4.2l1.6 1.6L6.5 2.4" stroke="#FFFFFF" strokeWidth="1.4" fill="none" />
                    </svg>
                  </span>
                )}
              </>
            );
            return l.revealed_at ? (
              <button
                key={l.position}
                data-current={current}
                style={wrap}
                onClick={() => ctx.viewReveal(l.position)}
                aria-label={`${g?.short} results`}
              >
                {inner}
              </button>
            ) : (
              <div key={l.position} data-current={current} style={wrap} aria-label={g?.short}>
                {inner}
              </div>
            );
          })}
        </nav>
      </div>
    </>
  );
}

function pillStyle(k: 'done' | 'now' | 'next'): CSSProperties {
  const base: CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    gap: 10,
    height: 50,
    padding: '0 14px 0 8px',
    borderRadius: 2,
    fontFamily: 'inherit',
  };
  if (k === 'done') return { ...base, color: '#161616', background: '#FFE0EC' };
  if (k === 'now') return { ...base, background: '#161616', color: '#FFFFFF', boxShadow: '3px 3px 0 #FFC6DD' };
  return { ...base, color: '#57534C', border: '1.5px solid #161616', background: 'transparent' };
}

// ---------------------------------------------------------------------------
// Rail: every player's position on the map. Positions only, never results.

function Rail({ ctx }: { ctx: RoomCtx }) {
  const { players, legs, room, uid, presence } = ctx;
  const n = legs.length;
  const rows = players.map((p, i) => {
    const c = avatarColors(i, p.user_id === room.host_id);
    const pr = presence[p.user_id];
    const g = getGame(legs.find((l) => l.position === p.current_leg)?.game_slug ?? '');
    const finished = p.current_leg > n;
    const state = finished ? 'done' : pr ? (pr.leg === p.current_leg ? pr.state : 'ready') : 'away';
    const status = finished ? 'Finished' : `${g?.short} · ${state === 'playing' ? 'playing' : state === 'ready' ? 'ready' : 'away'}`;
    return { p, c, status, me: p.user_id === uid };
  });
  const seg = (k: 'done' | 'now' | 'next'): CSSProperties => ({
    flex: 1,
    height: 7,
    borderRadius: 1,
    background: k === 'done' ? '#161616' : k === 'now' ? '#FFC6DD' : '#DEDACF',
    boxShadow: k === 'now' ? 'inset 0 0 0 1px #161616' : undefined,
  });

  return (
    <>
      <div className="phone-only card" style={{ display: 'flex', flexDirection: 'column', gap: 2, padding: '6px 12px' }}>
        {rows.map(({ p, c, status }) => (
          <div key={p.user_id} style={{ display: 'flex', alignItems: 'center', gap: 10, height: 26 }}>
            <Avatar name={p.username} bg={c.bg} fg={c.fg} size={20} />
            <span
              style={{ width: 64, fontSize: 13, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
            >
              {p.username}
            </span>
            <div style={{ display: 'flex', gap: 3, flex: 1 }}>
              {legs.map((l) => (
                <span
                  key={l.position}
                  style={seg(l.position < p.current_leg ? 'done' : l.position === p.current_leg ? 'now' : 'next')}
                />
              ))}
            </div>
            <span className="body-c" style={{ width: 118, textAlign: 'right', whiteSpace: 'nowrap', fontSize: 11.5, overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {status}
            </span>
          </div>
        ))}
      </div>
      <div className="desk-only card" style={{ display: 'flex', flexDirection: 'column', padding: '8px 20px' }}>
        <div className="muted" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 0', fontSize: 12 }}>
          <Tag>Live</Tag>
          <span>Positions only</span>
        </div>
        {rows.map(({ p, c, status, me }) => (
          <div key={p.user_id} style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '14px 0', borderTop: '1px solid #DEDACF' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <Avatar
                name={p.username}
                bg={c.bg}
                fg={c.fg}
                size={28}
                style={me ? { boxShadow: '3px 3px 0 #FFC6DD' } : undefined}
              />
              <span style={{ flex: 1, fontSize: 15, fontWeight: 600 }}>
                {p.username}
                {me ? ' (you)' : ''}
              </span>
              <span className="body-c" style={{ fontSize: 13 }}>
                {status}
              </span>
            </div>
            <div style={{ display: 'flex', gap: 3 }}>
              {legs.map((l) => (
                <span
                  key={l.position}
                  style={seg(l.position < p.current_leg ? 'done' : l.position === p.current_leg ? 'now' : 'next')}
                />
              ))}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

// ---------------------------------------------------------------------------

function ShotClock({ ctx, leg }: { ctx: RoomCtx; leg: Leg }) {
  const cutoff = ctx.room.cutoff_secs;
  const active = !!(cutoff && leg.first_submit_at && !leg.revealed_at);
  useTick(250, active);
  if (!active) return null;
  const left = Date.parse(leg.first_submit_at!) + cutoff! * 1000 - ctx.serverNow();
  const g = getGame(leg.game_slug);
  const who = ctx.firstFinisher[leg.position] ?? 'Someone';
  const s = Math.max(0, Math.ceil(left / 1000));
  return (
    <div
      role="status"
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        padding: '8px 12px',
        borderRadius: 2,
        background: '#FFE0EC',
        border: '1.5px solid #161616',
      }}
    >
      <svg width="16" height="16" viewBox="0 0 18 18" aria-hidden="true">
        <circle cx="9" cy="10" r="6.5" stroke="#161616" strokeWidth="1.6" fill="none" />
        <path d="M9 6.5V10l2 1.5M7 2h4" stroke="#161616" strokeWidth="1.6" fill="none" strokeLinecap="round" />
      </svg>
      <span style={{ flex: 1, fontSize: 13 }}>
        {who} finished {g?.short}. Shot clock on
      </span>
      <span className="mono" style={{ fontWeight: 500, fontSize: 14 }}>
        {Math.floor(s / 60)}:{String(s % 60).padStart(2, '0')}
      </span>
    </div>
  );
}

function LegHeader({ leg, game, n }: { leg: Leg; game: GameDef | undefined; n: number }) {
  const note =
    leg.rank_by === 'score'
      ? 'Highest score wins. Time breaks ties.'
      : leg.rank_by === 'guesses'
        ? `Time breaks ties.${game?.failNote && game.failNote !== 'Never' && game.failNote !== 'Give up only' ? ` ${game.failNote} ranks below every solve.` : ''}${game?.slug === 'semantle' ? ' Fewer hints break ties first.' : ''}`
        : `Fastest wins.${game?.failNote && game.failNote !== 'Never' && game.failNote !== 'Give up only' ? ` ${game.failNote} ranks below every solve.` : ''}`;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <Tag>
        Leg {leg.position} of {n}
      </Tag>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <GameIcon game={game} size={36} />
        <h1 className={`display ${styles.legTitle}`}>{game?.short}</h1>
        <span
          style={{
            height: 26,
            padding: '0 8px',
            borderRadius: 2,
            background: '#FFC6DD',
            fontSize: 12,
            fontWeight: 600,
            display: 'flex',
            alignItems: 'center',
          }}
        >
          {metricHeadline(leg.rank_by, game)}
        </span>
      </div>
      <span className="body-c" style={{ fontSize: 13 }}>
        {note}
      </span>
    </div>
  );
}

function Countdown({ ctx, startsAt }: { ctx: RoomCtx; startsAt: number }) {
  const left = startsAt - ctx.serverNow();
  const label = left > 3000 ? 'Ready' : String(Math.max(1, Math.ceil(left / 1000)));
  return (
    <div className={styles.stage} style={{ alignItems: 'center', justifyContent: 'center', gap: 6 }}>
      <span key={label} className="display pop" style={{ fontSize: label === 'Ready' ? 96 : 120, lineHeight: 1 }} aria-live="assertive">
        {label}
      </span>
      <span className="body-c" style={{ fontSize: 14 }}>
        Everyone starts on the same beat
      </span>
    </div>
  );
}

// ---------------------------------------------------------------------------

function OpenLeg({ ctx, leg, game }: { ctx: RoomCtx; leg: Leg; game: GameDef }) {
  const [busy, setBusy] = useState(false);
  return (
    <div className={styles.stage} style={{ justifyContent: 'center', gap: 12 }}>
      <button
        onClick={async () => {
          setBusy(true);
          await ctx.openLeg(leg.position);
          setBusy(false);
        }}
        disabled={busy}
        className={styles.bigOpen}
      >
        <span className="display" style={{ fontSize: 30 }}>
          Open {game.short} ↗
        </span>
        <span style={{ fontSize: 13 }}>Your timer starts on tap</span>
      </button>
      <p className="body-c" style={{ margin: 0, textAlign: 'center', fontSize: 13, lineHeight: 1.5 }}>
        Finish, hit Share in {game.short}, then switch back to this tab.
      </p>
      <GiveUp ctx={ctx} leg={leg} game={game} />
    </div>
  );
}

function Playing({ ctx, leg, game }: { ctx: RoomCtx; leg: Leg; game: GameDef }) {
  const res = myResult(ctx, leg.position)!;
  const opened = Date.parse(res.opened_at);
  const [mode, setMode] = useState<'away' | 'paste'>(() =>
    typeof document !== 'undefined' && document.visibilityState === 'visible' && Date.now() - opened > 4000 ? 'paste' : 'away',
  );
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const busyRef = useRef(false);
  useTick(47);

  const elapsed = ctx.serverNow() - opened;
  const parsed = text ? game.parse(text, leg.puzzle_id) : null;

  const submit = useCallback(
    async (t: string, auto: boolean) => {
      if (busyRef.current) return;
      busyRef.current = true;
      setBusy(true);
      setError('');
      try {
        const r = await submitResult(ctx.room.id, leg.position, t);
        ctx.setAutoSubmitted(auto ? { position: leg.position, detail: r.detail } : null);
        ctx.announce({ name: ctx.me.username, position: leg.position, game: game.short });
        await ctx.reload();
      } catch (e) {
        setError(errorText(e));
        setMode('paste');
        if (auto) setText(t);
      } finally {
        busyRef.current = false;
        setBusy(false);
      }
    },
    [ctx, leg.position, game.short],
  );

  // Auto-return: when the player switches back, read the clipboard once and
  // submit straight away if it holds today's result for this game. Anything
  // else does nothing visible except show the paste box.
  useEffect(() => {
    const onReturn = async () => {
      if (document.visibilityState !== 'visible') return;
      if (canAutoPaste() && autoPasteOn() && !busyRef.current) {
        try {
          const clip = await navigator.clipboard.readText();
          const p = game.parse(clip, leg.puzzle_id);
          if (p.ok) {
            await submit(clip, true);
            return;
          }
        } catch {
          // Permission denied or empty: fall through to the paste box.
        }
      }
      setMode('paste');
    };
    document.addEventListener('visibilitychange', onReturn);
    window.addEventListener('focus', onReturn);
    return () => {
      document.removeEventListener('visibilitychange', onReturn);
      window.removeEventListener('focus', onReturn);
    };
  }, [game, leg.puzzle_id, submit]);

  async function pasteButton() {
    setError('');
    try {
      const clip = await navigator.clipboard.readText();
      if (clip) setText(clip);
      else setError('Your clipboard is empty. Hit Share in the game first.');
    } catch {
      setError('Paste with your keyboard or long-press the box.');
      document.getElementById('paste')?.focus();
    }
  }

  return (
    <div className={styles.stage} style={{ gap: 12 }}>
      {ctx.popupBlocked === leg.position && (
        <a href={game.url} target="_blank" rel="noopener noreferrer" className="btn-pink">
          Your browser blocked the tab. Open {game.short} ↗
        </a>
      )}
      {mode === 'away' ? (
        <div className={styles.awayCard}>
          <span className="mono" style={{ fontSize: 46 }}>
            {fmtMs(elapsed)}
          </span>
          <span className="body-c" style={{ fontSize: 14 }}>
            {game.short} is open in another tab. Share, then switch back.
          </span>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
            <button className="btn-ghost" onClick={() => setMode('paste')}>
              Paste it myself
            </button>
            <a href={game.url} target="_blank" rel="noopener noreferrer" className="btn-ghost" style={{ textDecoration: 'none' }}>
              Reopen {game.short} ↗
            </a>
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <label htmlFor="paste" style={{ fontSize: 13, fontWeight: 600 }}>
              Paste your {game.short} result
            </label>
            <span className="mono" style={{ fontSize: 18 }}>
              {fmtMs(elapsed)}
            </span>
          </div>
          <button className="btn-primary" onClick={pasteButton} style={{ height: 52 }}>
            Paste result
          </button>
          <PasteBox value={text} onPaste={setText} onClear={() => setText('')} />
          <span
            aria-live="polite"
            style={{
              fontSize: 13,
              fontWeight: 600,
              color: text ? '#161616' : '#57534C',
              ...(text ? { padding: '6px 10px', background: parsed?.ok ? '#FFE0EC' : '#EAE8E3', borderRadius: 2 } : {}),
            }}
          >
            {!text ? 'Waiting for a paste' : parsed?.ok ? `Read: ${parsed.detail}` : parsed?.message}
          </span>
          {text && (
            <button className="btn-pink" disabled={!parsed?.ok || busy} onClick={() => submit(text, false)} style={{ opacity: parsed?.ok ? 1 : 0.5 }}>
              {busy ? 'Submitting…' : 'Submit and stop my clock'}
            </button>
          )}
          <a href={game.url} target="_blank" rel="noopener noreferrer" className="btn-text" style={{ textAlign: 'center' }}>
            Reopen {game.short} ↗
          </a>
        </div>
      )}
      {error && (
        <span role="alert" style={{ fontSize: 13, fontWeight: 600 }}>
          {error}
        </span>
      )}
      <GiveUp ctx={ctx} leg={leg} game={game} />
    </div>
  );
}

/** A box that takes a paste and nothing else, on every device. */
function PasteBox({ value, onPaste, onClear }: { value: string; onPaste: (t: string) => void; onClear: () => void }) {
  return (
    <div style={{ position: 'relative' }}>
      <textarea
        id="paste"
        className="paste"
        value={value}
        inputMode="none"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        placeholder="Paste only. Typing is turned off."
        style={{ height: 96 }}
        onChange={() => {}}
        onPaste={(e) => {
          e.preventDefault();
          onPaste(e.clipboardData.getData('text'));
        }}
        onBeforeInput={(e) => {
          const ie = e.nativeEvent as InputEvent;
          if (ie.inputType !== 'insertFromPaste') e.preventDefault();
        }}
        onKeyDown={(e) => {
          const mod = e.metaKey || e.ctrlKey;
          const k = e.key.toLowerCase();
          if (mod && (k === 'v' || k === 'a' || k === 'c')) return;
          if (['Tab', 'Shift', 'Control', 'Meta', 'Alt', 'CapsLock'].includes(e.key)) return;
          e.preventDefault();
        }}
        onDrop={(e) => e.preventDefault()}
        onDragOver={(e) => e.preventDefault()}
      />
      {value && (
        <button
          onClick={onClear}
          style={{
            position: 'absolute',
            right: 6,
            top: 6,
            height: 28,
            padding: '0 10px',
            borderRadius: 2,
            border: '1.5px solid #161616',
            background: '#FFFFFF',
            fontSize: 12,
            fontWeight: 600,
          }}
        >
          Clear
        </button>
      )}
    </div>
  );
}

function GiveUp({ ctx, leg, game }: { ctx: RoomCtx; leg: Leg; game: GameDef }) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  async function confirm() {
    setBusy(true);
    const { error } = await sb().rpc('give_up', { p_room_id: ctx.room.id, p_position: leg.position });
    if (error) ctx.toast(error.message);
    else ctx.announce({ name: ctx.me.username, position: leg.position, game: game.short, gaveUp: true });
    ctx.setAutoSubmitted(null);
    await ctx.reload();
    setBusy(false);
    setAsking(false);
  }
  return (
    <>
      <button className="btn-text" onClick={() => setAsking(true)}>
        Give up on {game.short}
      </button>
      {asking && (
        <div className={styles.scrim} onClick={() => !busy && setAsking(false)}>
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="gu"
            className={styles.dialog}
            onClick={(e) => e.stopPropagation()}
          >
            <span id="gu" className="display" style={{ fontSize: 26 }}>
              Give up on {game.short}?
            </span>
            <span className="body-c" style={{ fontSize: 14, lineHeight: 1.5 }}>
              You&apos;ll rank below anyone who finishes or fails, and it can&apos;t be undone. You move straight to the
              next game.
            </span>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <button className="btn-ghost" onClick={() => setAsking(false)} disabled={busy} autoFocus>
                Keep playing
              </button>
              <button
                onClick={confirm}
                disabled={busy}
                style={{ height: 48, borderRadius: 2, border: 0, background: '#161616', color: '#FFFFFF', fontSize: 15, fontWeight: 600 }}
              >
                {busy ? 'Giving up…' : 'Give up'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

// ---------------------------------------------------------------------------

function Done({ ctx, leg, next }: { ctx: RoomCtx; leg: Leg; next: Leg | null }) {
  const res = myResult(ctx, leg.position);
  const game = getGame(leg.game_slug)!;
  const nextGame = next ? getGame(next.game_slug) : null;
  const [busy, setBusy] = useState(false);
  const auto = ctx.autoSubmitted?.position === leg.position ? ctx.autoSubmitted : null;
  const gaveUp = res?.outcome === 'gave_up';
  const waiting = ctx.players.filter((p) => p.current_leg <= leg.position).length;

  const line = gaveUp
    ? 'Ranks below every finish or fail'
    : res
      ? `${res.outcome === 'failed' ? 'Failed' : resultLine(game, res)} · ${fmtMs(res.elapsed_ms)}`
      : '';

  async function undo() {
    setBusy(true);
    const { error } = await sb().rpc('retract_submission', { p_room_id: ctx.room.id, p_position: leg.position });
    if (error) ctx.toast(error.message);
    ctx.setAutoSubmitted(null);
    await ctx.reload();
    setBusy(false);
  }

  return (
    <div className={styles.stage} style={{ gap: 10 }}>
      {auto && (
        <div className="card" style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px' }}>
          <span style={{ flex: 1, fontSize: 13 }}>Found {auto.detail} on your clipboard and submitted it.</span>
          <button
            onClick={undo}
            disabled={busy}
            style={{ height: 32, padding: '0 12px', borderRadius: 2, border: '1.5px solid #161616', background: '#FFFFFF', fontSize: 13, fontWeight: 600 }}
          >
            Undo
          </button>
        </div>
      )}
      <div
        className="dots"
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 6,
          padding: '18px 14px',
          borderRadius: 2,
          border: '1.5px solid #161616',
          boxShadow: '3px 3px 0 #161616',
          textAlign: 'center',
        }}
      >
        <span className="display" style={{ fontSize: 28 }}>
          {gaveUp ? 'You gave up' : 'Locked in'}
        </span>
        <span className="mono" style={{ fontSize: 14 }}>
          {line}
        </span>
        <span style={{ fontSize: 13 }}>
          Placings stay sealed until everyone finishes {game.short}
          {ctx.room.cutoff_secs ? ' or the shot clock runs out' : ''}.
          {waiting > 0 ? ` ${waiting} still playing.` : ''}
        </span>
      </div>
      {next && nextGame ? (
        <button
          className="btn-primary"
          style={{ marginTop: 'auto' }}
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            ctx.setAutoSubmitted(null);
            await ctx.openLeg(next.position);
            setBusy(false);
          }}
        >
          Next: {nextGame.short} ↗
        </button>
      ) : (
        <div
          className="body-c"
          style={{ marginTop: 'auto', height: 54, border: '1.5px dashed #161616', borderRadius: 2, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 15 }}
        >
          You&apos;re through. Waiting for the others.
        </div>
      )}
    </div>
  );
}

function resultLine(game: GameDef, r: { score: number | null; guesses: number | null; hints: number | null }) {
  switch (game.slug) {
    case 'krillion':
    case 'perceptle':
      return `${Number(r.score)} pts`;
    case 'wordle':
    case 'flagle':
      return `${r.guesses}/6`;
    case 'minecraftle':
      return `${r.guesses}/10`;
    case 'connections':
      return `${r.guesses} mistake${r.guesses === 1 ? '' : 's'}`;
    case 'poople':
      return `${r.guesses} steps`;
    case 'semantle':
      return `${r.guesses} guesses, ${r.hints ?? 0} hints`;
  }
}
