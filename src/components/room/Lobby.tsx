'use client';

import { useEffect, useState } from 'react';
import { Avatar, avatarColors, Tag } from '@/components/ui';
import { getGame } from '@/lib/games';
import { autoPasteOn, canAutoPaste, setAutoPaste } from '@/lib/platform';
import { errorText, sb } from '@/lib/supabase';
import type { RoomCtx } from './context';
import { MapTiles, TopBar } from './shared';

export function Lobby({ ctx }: { ctx: RoomCtx }) {
  const { room, legs, players, uid } = ctx;
  const isHost = room.host_id === uid;
  const host = players.find((p) => p.user_id === room.host_id);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [origin, setOrigin] = useState('');

  useEffect(() => setOrigin(window.location.host), []);

  const link = origin ? `${window.location.protocol}//${origin}/r/${room.code}` : '';
  const enough = players.length >= room.min_players;

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      ctx.toast(link);
    }
  }

  async function startRace() {
    setBusy(true);
    setError('');
    const { error: err } = await sb().rpc('start_room', { p_room_id: room.id });
    if (err) setError(errorText(err));
    await ctx.reload();
    setBusy(false);
  }

  return (
    <div className="page" style={{ gap: 18 }}>
      <TopBar
        code={room.code}
        right={
          <button
            onClick={copy}
            className="mono"
            style={{
              height: 36,
              padding: '0 12px',
              borderRadius: 2,
              border: '1.5px solid #161616',
              background: '#FFC6DD',
              fontSize: 13,
              letterSpacing: '0.1em',
            }}
          >
            {copied ? 'Copied' : `${room.code} · Copy link`}
          </button>
        }
      />
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        <Tag>
          Lobby · {origin ? `${origin}/r/` : ''}
          {room.code}
        </Tag>
        <h1 className="display" style={{ margin: 0, fontSize: 32 }}>
          {isHost ? 'Ready when you are' : 'Waiting for host'}
        </h1>
      </div>
      <button
        onClick={copy}
        className="card"
        aria-label={`Room code ${room.code}. Copy invite link`}
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 6,
          padding: '16px 14px 14px',
          boxShadow: '3px 3px 0 #FFC6DD',
          cursor: 'pointer',
          font: 'inherit',
          color: 'inherit',
        }}
      >
        <span className="tag" style={{ alignSelf: 'center' }}>Room code</span>
        <span
          className="mono"
          style={{ fontSize: 52, fontWeight: 500, lineHeight: 1.1, letterSpacing: '0.18em', paddingLeft: '0.18em' }}
        >
          {room.code}
        </span>
        <span className="mono muted" style={{ fontSize: 12 }}>
          {copied ? 'Link copied' : 'Tap to copy the invite link'}
        </span>
      </button>
      <MapTiles legs={legs} />

      <div className="card" style={{ display: 'flex', flexDirection: 'column', padding: '4px 14px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 0' }}>
          <Tag>Players</Tag>
          <span className="mono muted" style={{ fontSize: 12 }}>
            {players.length} of {room.max_players} · {room.min_players} to start
          </span>
        </div>
        {players.map((p, i) => {
          const c = avatarColors(i, p.user_id === room.host_id);
          const online = !!ctx.presence[p.user_id];
          return (
            <div
              key={p.user_id}
              className="rise"
              style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 54, borderTop: '1px solid #DEDACF', flexWrap: 'wrap' }}
            >
              <Avatar name={p.username} bg={c.bg} fg={c.fg} style={{ opacity: online || p.user_id === uid ? 1 : 0.55 }} />
              <span style={{ flex: 1, fontSize: 15, fontWeight: 600 }}>
                {p.username}{' '}
                <span className="muted" style={{ fontWeight: 400 }}>
                  {p.user_id === room.host_id ? 'host' : ''}
                  {p.user_id === uid ? (p.user_id === room.host_id ? ' · you' : 'you') : ''}
                </span>
              </span>
              {p.played_today.length > 0 && (
                <span
                  style={{
                    height: 24,
                    padding: '0 8px',
                    borderRadius: 2,
                    background: '#FFC6DD',
                    fontSize: 11,
                    fontWeight: 600,
                    display: 'flex',
                    alignItems: 'center',
                  }}
                >
                  Played {p.played_today.map((s) => getGame(s)?.short).join(', ')} today
                </span>
              )}
            </div>
          );
        })}
      </div>

      <AutoPasteCard />

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 'auto' }}>
        {isHost ? (
          <button className="btn-primary" disabled={!enough || busy} onClick={startRace}>
            {enough
              ? busy
                ? 'Starting…'
                : 'Start the race'
              : `Waiting for ${room.min_players - players.length} more`}
          </button>
        ) : (
          <div
            className="body-c"
            style={{
              height: 54,
              borderRadius: 2,
              border: '1.5px dashed #161616',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 15,
            }}
          >
            Waiting for {host?.username ?? 'the host'} to start
          </div>
        )}
        {error && (
          <span role="alert" style={{ textAlign: 'center', fontSize: 13, fontWeight: 600 }}>
            {error}
          </span>
        )}
      </div>
    </div>
  );
}

/** Ask for clipboard permission here, before the countdown, not mid-race. Hidden on iOS. */
export function AutoPasteCard({ compact = false }: { compact?: boolean }) {
  const [supported, setSupported] = useState(false);
  const [on, setOn] = useState(false);
  useEffect(() => {
    setSupported(canAutoPaste());
    setOn(autoPasteOn());
  }, []);
  if (!supported) return null;

  async function allow() {
    try {
      await navigator.clipboard.readText();
      setAutoPaste(true);
      setOn(true);
    } catch {
      setAutoPaste(false);
      setOn(false);
    }
  }

  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        padding: compact ? '12px 14px' : '12px 14px',
        borderRadius: 2,
        border: '1.5px solid #161616',
        background: on ? '#FFE0EC' : '#FFFFFF',
      }}
    >
      <svg width="20" height="20" viewBox="0 0 18 18" aria-hidden="true">
        <rect x="4" y="3" width="10" height="13" rx="1.5" stroke="#161616" strokeWidth="1.5" fill="none" />
        <path d="M7 3V2h4v1M6.5 9.5l2 2 3-3.5" stroke="#161616" strokeWidth="1.5" fill="none" />
      </svg>
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 2 }}>
        <span style={{ fontSize: 14, fontWeight: 600 }}>{on ? 'Auto-paste is on' : 'Allow auto-paste'}</span>
        <span className="body-c" style={{ fontSize: 12 }}>
          {on ? 'Switch back after Share and we submit for you' : 'One tap now, so nothing pops up mid-race'}
        </span>
      </div>
      {!on && (
        <button
          onClick={allow}
          style={{
            height: 40,
            padding: '0 14px',
            borderRadius: 2,
            border: 0,
            background: '#161616',
            color: '#FFFFFF',
            fontSize: 13,
            fontWeight: 600,
          }}
        >
          {compact ? 'Turn on' : 'Allow'}
        </button>
      )}
    </div>
  );
}
