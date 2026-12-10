'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

export function CodeForm() {
  const router = useRouter();
  const [code, setCode] = useState('');
  const clean = code.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
  return (
    <form
      style={{ display: 'flex', gap: 10, margin: 0 }}
      onSubmit={(e) => {
        e.preventDefault();
        if (clean.length === 4) router.push(`/r/${clean}`);
      }}
    >
      <label htmlFor="code" className="sr-only">
        Room code
      </label>
      <input
        id="code"
        className="input mono"
        placeholder="Room code"
        value={clean}
        onChange={(e) => setCode(e.target.value)}
        maxLength={4}
        autoCapitalize="characters"
        autoComplete="off"
        spellCheck={false}
        style={{ flex: 1, minWidth: 0, fontSize: 17, letterSpacing: '0.3em', textTransform: 'uppercase' }}
      />
      <button type="submit" className="btn-pink" disabled={clean.length !== 4} style={{ width: 92, height: 52 }}>
        Join
      </button>
    </form>
  );
}

export function TodayTag() {
  const [label] = useState(() => {
    if (typeof window === 'undefined') return "today's drop";
    const d = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric' })
      .format(new Date())
      .toLowerCase();
    return `today's drop · ${d}`;
  });
  return (
    <span className="tag" style={{ transform: 'rotate(-2deg)', textTransform: 'none' }} suppressHydrationWarning>
      {label}
    </span>
  );
}
