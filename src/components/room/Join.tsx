'use client';

import { useEffect, useState } from 'react';
import { Hl, Tag } from '@/components/ui';
import { getGame } from '@/lib/games';
import { errorText, sb } from '@/lib/supabase';
import type { Preview } from '@/lib/types';
import { MapTiles, plural, TopBar } from './shared';

const NAME_KEY = 'chungle:name';

export function Join({ preview, onJoined }: { preview: Preview; onJoined: () => Promise<void> }) {
  const [name, setName] = useState('');
  const [ans, setAns] = useState<'no' | 'yes'>('no');
  const [played, setPlayed] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    try {
      const n = localStorage.getItem(NAME_KEY);
      if (n) setName(n);
    } catch {}
  }, []);

  const started = preview.status !== 'lobby';
  const full = preview.player_count >= preview.max_players;
  const nameOk = name.trim().length >= 2 && name.trim().length <= 16;

  async function join() {
    if (!nameOk || busy) return;
    setBusy(true);
    setError('');
    try {
      const { error: err } = await sb().rpc('join_room', {
        p_code: preview.code,
        p_username: name.trim(),
        p_played: ans === 'yes' ? played : [],
      });
      if (err) throw err;
      try {
        localStorage.setItem(NAME_KEY, name.trim());
      } catch {}
      await onJoined();
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  }

  const opt = (on: boolean) =>
    ({
      height: 44,
      borderRadius: 2,
      border: '1.5px solid #161616',
      fontSize: 14,
      fontWeight: 600,
      background: on ? '#FFE0EC' : '#FFFFFF',
    }) as const;

  return (
    <div className="page" style={{ gap: 22 }}>
      <TopBar code={preview.code} />
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <Tag>You&apos;re invited</Tag>
        <h1 className="display" style={{ margin: 0, fontSize: 36, lineHeight: 1.05 }}>
          Join <Hl>{preview.host_name}&apos;s</Hl> chungle
        </h1>
        <span className="body-c" style={{ fontSize: 14 }}>
          {plural(preview.legs.length, 'game')} · {preview.player_count} of {preview.max_players} players in ·{' '}
          {preview.cutoff_secs ? `shot clock ${preview.cutoff_secs / 60} min` : 'no shot clock'}
        </span>
      </div>
      <MapTiles legs={preview.legs} />

      {started || full ? (
        <div
          className="body-c"
          style={{ padding: 18, border: '1.5px dashed #161616', borderRadius: 2, textAlign: 'center', fontSize: 15 }}
        >
          {started ? 'This race has already started. Ask for a new room.' : 'This room is full.'}
        </div>
      ) : (
        <>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <label htmlFor="uname" className="label">
              Pick a username
            </label>
            <input
              id="uname"
              className="input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={16}
              placeholder="2 to 16 characters"
              autoComplete="nickname"
              onKeyDown={(e) => {
                if (e.key === 'Enter') join();
              }}
            />
            <span className="muted" style={{ fontSize: 12 }}>
              No signup. Close the tab and you keep your seat.
            </span>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <span style={{ fontSize: 15, fontWeight: 600 }}>Have you already played any of today&apos;s games?</span>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <button type="button" aria-pressed={ans === 'no'} style={opt(ans === 'no')} onClick={() => setAns('no')}>
                Not yet
              </button>
              <button type="button" aria-pressed={ans === 'yes'} style={opt(ans === 'yes')} onClick={() => setAns('yes')}>
                Yes, some
              </button>
            </div>
            {ans === 'yes' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <span className="body-c" style={{ fontSize: 13 }}>
                  Which ones? The group sees a flag and can swap that game out.
                </span>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  {preview.legs.map((l) => {
                    const on = played.includes(l.game_slug);
                    return (
                      <button
                        key={l.position}
                        type="button"
                        aria-pressed={on}
                        style={{ ...opt(on), flex: '1 1 30%', padding: '0 8px' }}
                        onClick={() =>
                          setPlayed(on ? played.filter((x) => x !== l.game_slug) : [...played, l.game_slug])
                        }
                      >
                        {getGame(l.game_slug)?.short}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 'auto' }}>
            <button className="btn-primary" disabled={!nameOk || busy} onClick={join}>
              {busy ? 'Joining…' : 'Join room'}
            </button>
            {error && (
              <span role="alert" style={{ textAlign: 'center', fontSize: 13, fontWeight: 600 }}>
                {error}
              </span>
            )}
          </div>
        </>
      )}
    </div>
  );
}
