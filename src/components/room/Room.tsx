'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Brand } from '@/components/ui';
import { measureOffset } from '@/lib/clock';
import { getGame } from '@/lib/games';
import { ensureSession, errorText, sb } from '@/lib/supabase';
import type { Leg, Player, Preview, Result, Room as RoomRow } from '@/lib/types';
import { myResult, type PresenceState, type RoomCtx } from './context';
import { Join } from './Join';
import { Lobby } from './Lobby';
import { Race } from './Race';
import { Reveal } from './Reveal';
import { Results } from './Results';

interface Data {
  room: RoomRow;
  legs: Leg[];
  players: Player[];
  results: Result[];
}

type Phase = 'loading' | 'join' | 'room' | 'missing' | 'error';

const seenKey = (roomId: string) => `chungle:seen:${roomId}`;

function readSeen(roomId: string): number[] {
  try {
    return JSON.parse(localStorage.getItem(seenKey(roomId)) || '[]');
  } catch {
    return [];
  }
}

export function Room({ code }: { code: string }) {
  const [phase, setPhase] = useState<Phase>('loading');
  const [error, setError] = useState('');
  const [preview, setPreview] = useState<Preview | null>(null);
  const [data, setData] = useState<Data | null>(null);
  const [uid, setUid] = useState('');
  const [offset, setOffset] = useState(0);
  const [presence, setPresence] = useState<Record<string, PresenceState>>({});
  const [firstFinisher, setFirstFinisher] = useState<Record<number, string>>({});
  const [toasts, setToasts] = useState<{ id: number; msg: string }[]>([]);
  const [viewing, setViewing] = useState<number | null>(null);
  const [seen, setSeen] = useState<number[]>([]);
  const [popupBlocked, setPopupBlocked] = useState<number | null>(null);
  const [autoSubmitted, setAutoSubmitted] = useState<{ position: number; detail: string } | null>(null);
  const channelRef = useRef<ReturnType<ReturnType<typeof sb>['channel']> | null>(null);
  const roomIdRef = useRef<string | null>(null);

  const toast = useCallback((msg: string) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t.slice(-2), { id, msg }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4000);
  }, []);

  // Never render from a Realtime payload: reload through RLS instead, so a
  // late pre-reveal event can't show stale or sealed data.
  const load = useCallback(async () => {
    const roomId = roomIdRef.current;
    if (!roomId) return;
    const client = sb();
    const [r, l, p, x] = await Promise.all([
      client.from('rooms').select('*').eq('id', roomId).maybeSingle<RoomRow>(),
      client.from('room_legs').select('*').eq('room_id', roomId).order('position'),
      client.from('players').select('*').eq('room_id', roomId).order('joined_at'),
      client.from('results').select('*').eq('room_id', roomId),
    ]);
    if (!r.data) {
      setPhase('missing');
      return;
    }
    setData({
      room: r.data,
      legs: (l.data ?? []) as Leg[],
      players: (p.data ?? []) as Player[],
      results: (x.data ?? []) as Result[],
    });
  }, []);

  const start = useCallback(async () => {
    try {
      const session = await ensureSession();
      setUid(session.user.id);
      const { data: pv, error: err } = await sb().rpc('room_preview', { p_code: code });
      if (err) throw err;
      if (!pv) {
        setPhase('missing');
        return;
      }
      const prev = pv as Preview;
      setPreview(prev);
      if (!prev.is_member) {
        setPhase('join');
        return;
      }
      roomIdRef.current = prev.id;
      setSeen(readSeen(prev.id));
      await load();
      setPhase('room');
      measureOffset().then(setOffset);
    } catch (e) {
      setError(errorText(e));
      setPhase('error');
    }
  }, [code, load]);

  useEffect(() => {
    start();
  }, [start]);

  // Realtime: one channel per room. Postgres Changes trigger a reload,
  // Presence drives the rail, Broadcast carries "finished" toasts.
  const me = data?.players.find((p) => p.user_id === uid);
  const roomId = data?.room.id;
  useEffect(() => {
    if (phase !== 'room' || !roomId || !uid) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const soon = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => load(), 120);
    };
    const channel = sb().channel(`room:${code}`, { config: { presence: { key: uid } } });
    for (const table of ['rooms', 'room_legs', 'players', 'results']) {
      channel.on(
        'postgres_changes',
        { event: '*', schema: 'public', table, filter: table === 'rooms' ? `id=eq.${roomId}` : `room_id=eq.${roomId}` },
        soon,
      );
    }
    channel.on('presence', { event: 'sync' }, () => {
      const st = channel.presenceState<PresenceState>();
      const next: Record<string, PresenceState> = {};
      for (const [key, metas] of Object.entries(st)) if (metas[0]) next[key] = metas[0];
      setPresence(next);
    });
    channel.on('broadcast', { event: 'finished' }, ({ payload }) => {
      const p = payload as { name: string; position: number; game: string; gaveUp?: boolean };
      setFirstFinisher((f) => (f[p.position] ? f : { ...f, [p.position]: p.name }));
      toast(p.gaveUp ? `${p.name} gave up on ${p.game}` : `${p.name} finished ${p.game}`);
    });
    channel.subscribe(async (status) => {
      if (status === 'SUBSCRIBED') soon();
    });
    channelRef.current = channel;
    // A 15-second poll backs up Realtime for missed events and sleeping tabs.
    const poll = setInterval(load, 15000);
    const wake = () => {
      if (document.visibilityState === 'visible') load();
    };
    document.addEventListener('visibilitychange', wake);
    return () => {
      clearInterval(poll);
      document.removeEventListener('visibilitychange', wake);
      if (timer) clearTimeout(timer);
      sb().removeChannel(channel);
      channelRef.current = null;
    };
  }, [phase, roomId, uid, code, load, toast]);

  // Keep our Presence entry current.
  const n = data?.legs.length ?? 0;
  const cur = me?.current_leg ?? 1;
  const opened = data ? myResult({ results: data.results, uid }, cur) : undefined;
  const presState: PresenceState['state'] = cur > n ? 'done' : opened && !opened.outcome ? 'playing' : 'ready';
  useEffect(() => {
    const ch = channelRef.current;
    if (!ch || !me) return;
    const payload: PresenceState = { user_id: uid, username: me.username, leg: cur, state: presState };
    const t = setTimeout(() => {
      ch.track(payload).catch(() => {});
    }, 300);
    return () => clearTimeout(t);
  }, [me, uid, cur, presState, phase]);

  const serverNow = useCallback(() => Date.now() + offset, [offset]);

  const markSeen = useCallback(
    (positions: number[]) => {
      const id = roomIdRef.current;
      if (!id) return;
      setSeen((s) => {
        const next = Array.from(new Set([...s, ...positions]));
        try {
          localStorage.setItem(seenKey(id), JSON.stringify(next));
        } catch {}
        return next;
      });
    },
    [],
  );

  const openLeg = useCallback(
    async (position: number) => {
      if (!data) return;
      const leg = data.legs.find((l) => l.position === position);
      const game = leg && getGame(leg.game_slug);
      if (!leg || !game) return;
      // window.open must run inside the click, before any await, or it's blocked.
      const w = window.open(game.url, '_blank');
      if (w) {
        try {
          w.opener = null;
        } catch {}
        setPopupBlocked(null);
      } else {
        setPopupBlocked(position);
      }
      const { error: err } = await sb().rpc('open_leg', { p_room_id: data.room.id, p_position: position });
      if (err) toast(err.message);
      await load();
    },
    [data, load, toast],
  );

  const announce = useCallback(
    (msg: { name: string; position: number; game: string; gaveUp?: boolean }) => {
      setFirstFinisher((f) => (f[msg.position] ? f : { ...f, [msg.position]: msg.name }));
      channelRef.current?.send({ type: 'broadcast', event: 'finished', payload: msg }).catch(() => {});
    },
    [],
  );

  const ctx: RoomCtx | null = useMemo(() => {
    if (!data || !me) return null;
    return {
      ...data,
      uid,
      me,
      serverNow,
      reload: load,
      presence,
      firstFinisher,
      toast,
      announce,
      viewReveal: setViewing,
      markSeen,
      openLeg,
      popupBlocked,
      autoSubmitted,
      setAutoSubmitted,
    };
  }, [data, me, uid, serverNow, load, presence, firstFinisher, toast, announce, markSeen, openLeg, popupBlocked, autoSubmitted]);

  let view: React.ReactNode;
  if (phase === 'loading') {
    view = <Centered>Loading room {code}…</Centered>;
  } else if (phase === 'missing') {
    view = (
      <Centered>
        <span className="display" style={{ fontSize: 30 }}>
          No room {code}
        </span>
        <span className="body-c" style={{ fontSize: 14 }}>
          Check the code. Rooms delete themselves 30 minutes after they finish.
        </span>
        <Link href="/" className="btn-primary" style={{ maxWidth: 320 }}>
          Back to Chungle
        </Link>
      </Centered>
    );
  } else if (phase === 'error') {
    view = (
      <Centered>
        <span className="display" style={{ fontSize: 30 }}>
          Couldn&apos;t load the room
        </span>
        <span className="body-c" style={{ fontSize: 14 }}>
          {error}
        </span>
        <button className="btn-primary" style={{ maxWidth: 320 }} onClick={() => location.reload()}>
          Try again
        </button>
      </Centered>
    );
  } else if (phase === 'join' && preview) {
    view = (
      <Join
        preview={preview}
        onJoined={async () => {
          roomIdRef.current = preview.id;
          setSeen(readSeen(preview.id));
          await load();
          setPhase('room');
          measureOffset().then(setOffset);
        }}
      />
    );
  } else if (ctx) {
    const { room, legs } = ctx;
    const midLeg = cur <= n && !!opened && !opened.outcome;
    const pending = legs.find((l) => l.revealed_at && !seen.includes(l.position));
    if (room.status === 'lobby') {
      view = <Lobby ctx={ctx} />;
    } else if (viewing != null) {
      view = <Reveal ctx={ctx} position={viewing} fromHeader />;
    } else if (pending && !midLeg) {
      view = <Reveal ctx={ctx} position={pending.position} fromHeader={false} />;
    } else if (room.status === 'finished') {
      view = <Results ctx={ctx} />;
    } else {
      view = <Race ctx={ctx} />;
    }
  } else {
    view = <Centered>Loading…</Centered>;
  }

  return (
    <>
      {view}
      <div className="toasts" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className="toast rise">
            {t.msg}
          </div>
        ))}
      </div>
    </>
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  return (
    <div className="page">
      <Brand />
      <div
        style={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 14,
          textAlign: 'center',
        }}
      >
        {children}
      </div>
    </div>
  );
}
