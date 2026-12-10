// Game registry and share-text parsers.
//
// This file has no imports on purpose: it runs in the browser (instant
// preview) and is copied byte for byte into the submit-result Edge Function,
// which is the source of truth. After any change, run `npm run sync:games`.

export type Metric = 'time' | 'guesses' | 'score';

export type GameSlug =
  | 'wordle'
  | 'connections'
  | 'minecraftle'
  | 'poople'
  | 'semantle'
  | 'perceptle'
  | 'krillion'
  | 'flagle';

export type ParseResult =
  | { ok: true; puzzleId: string; solved: boolean; score?: number; guesses?: number; hints?: number; detail: string }
  | { ok: false; reason: 'wrong_game' | 'wrong_day' | 'unreadable'; message: string };

export interface GameDef {
  slug: GameSlug;
  name: string;
  short: string;
  url: string;
  host: string;
  icon: string | null; // path under /games, null = use emoji
  emoji: string;
  color: string;
  metrics: Metric[];
  guessNoun: string; // guesses, mistakes, steps
  failNote: string; // shown on the leg screen and landing page
  rankNote: string; // landing page: how it can rank
  detect(text: string): boolean;
  parse(text: string, expectedPuzzleId?: string): ParseResult;
}

// ---------------------------------------------------------------------------
// Today's puzzle. Numbers are anchored to 8 Dec 2026 and count up one a day;
// days roll over at midnight New York time. Keep in step with
// public.todays_puzzle_id in supabase/migrations.

const ANCHOR_UTC = Date.UTC(2026, 11, 8);
const ANCHORS: Record<Exclude<GameSlug, 'minecraftle'>, number> = {
  wordle: 1998,
  connections: 1276,
  poople: 481,
  semantle: 1774,
  perceptle: 144,
  krillion: 146,
  flagle: 1751,
};

export function nyDate(now: Date = new Date()): string {
  // en-CA formats as YYYY-MM-DD.
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/New_York',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

export function todaysPuzzleId(slug: GameSlug, now: Date = new Date()): string {
  const d = nyDate(now);
  if (slug === 'minecraftle') return d;
  const [y, m, day] = d.split('-').map(Number);
  const days = Math.round((Date.UTC(y, m - 1, day) - ANCHOR_UTC) / 86400000);
  return String(ANCHORS[slug] + days);
}

// ---------------------------------------------------------------------------
// Helpers

/** Strip invisible characters and normalise line endings and spaces. */
export function clean(text: string): string {
  return (text || '')
    .replace(/[​-‍⁠﻿­]/g, '')
    .replace(/\r\n?/g, '\n')
    .replace(/[   \t]/g, ' ')
    .split('\n')
    .map((l) => l.trim())
    .join('\n')
    .trim();
}

function digits(s: string): string {
  return s.replace(/[^\d]/g, '');
}

function fmtNum(id: string): string {
  return /^\d{4,}$/.test(id) ? Number(id).toLocaleString('en-US') : id;
}

function wrongDay(g: { name: string }, got: string, want: string): ParseResult {
  return {
    ok: false,
    reason: 'wrong_day',
    message: `That's ${g.name} #${fmtNum(got)}. Today's is #${fmtNum(want)}.`,
  };
}

function unreadable(name: string): ParseResult {
  return { ok: false, reason: 'unreadable', message: `Couldn't read that as a ${name} result. Paste the text from its Share button.` };
}

const GREEN = '🟩';

// ---------------------------------------------------------------------------
// Parsers. Each receives cleaned text and today's puzzle id.

function parseWordle(t: string, want: string): ParseResult {
  const m = t.match(/Wordle\s+([\d][\d,.\s]*?)\s+([1-6X])\/6\*?/i);
  if (!m) return unreadable('Wordle');
  const id = digits(m[1]);
  if (id !== want) return wrongDay({ name: 'Wordle' }, id, want);
  const solved = m[2].toUpperCase() !== 'X';
  const guesses = solved ? Number(m[2]) : 6;
  return {
    ok: true,
    puzzleId: id,
    solved,
    guesses,
    detail: `Wordle ${fmtNum(id)} · ${solved ? `solved in ${guesses}/6` : 'X/6'}`,
  };
}

function parseConnections(t: string, want: string): ParseResult {
  const m = t.match(/Connections\s*\n?\s*Puzzle\s*#\s*([\d,.]+)/i);
  if (!m) return unreadable('Connections');
  const id = digits(m[1]);
  if (id !== want) return wrongDay({ name: 'Connections' }, id, want);
  const rows = t
    .split('\n')
    .map((l) => l.replace(/\s/g, ''))
    .filter((l) => /^(?:🟨|🟩|🟦|🟪){4}$/u.test(l))
    .map((l) => Array.from(l));
  if (rows.length === 0) return unreadable('Connections');
  const groups = rows.filter((r) => r.every((c) => c === r[0])).length;
  const mistakes = rows.length - groups;
  const solved = groups === 4;
  return {
    ok: true,
    puzzleId: id,
    solved,
    guesses: Math.min(mistakes, 4),
    detail: `Connections #${fmtNum(id)} · ${solved ? `solved with ${mistakes} mistake${mistakes === 1 ? '' : 's'}` : 'out of mistakes'}`,
  };
}

function parseMinecraftle(t: string, want: string): ParseResult {
  const m = t.match(/Minecraftle\s+(\d{4}-\d{2}-\d{2})\s+(\d{1,2}|X)\/10/i);
  if (!m) return unreadable('Minecraftle');
  const id = m[1];
  if (id !== want) {
    return { ok: false, reason: 'wrong_day', message: `That's Minecraftle for ${id}. Today's is ${want}.` };
  }
  const rows = t
    .split('\n')
    .map((l) => l.replace(/\s/g, ''))
    .filter((l) => /^(?:🟩|⬜|🟨|⬛|🟥|🟧|🟦|🟪|🟫){3}$/u.test(l));
  const last = rows.slice(-3);
  const lastGreen = last.length === 3 && last.every((r) => r === GREEN.repeat(3));
  const n = m[2].toUpperCase() === 'X' ? 10 : Number(m[2]);
  const solved = m[2].toUpperCase() !== 'X' && lastGreen;
  return {
    ok: true,
    puzzleId: id,
    solved,
    guesses: n,
    detail: `Minecraftle ${id} · ${solved ? `crafted in ${n}/10` : 'not crafted'}`,
  };
}

function parsePoople(t: string, want: string): ParseResult {
  const m = t.match(/Poople\s*#\s*([\d,.]+)\s+(\d+)\/(\d+)/i);
  if (!m) return unreadable('Poople');
  const id = digits(m[1]);
  if (id !== want) return wrongDay({ name: 'Poople' }, id, want);
  const steps = Number(m[2]);
  return {
    ok: true,
    puzzleId: id,
    solved: true,
    guesses: steps,
    detail: `Poople #${fmtNum(id)} · ${steps}/${m[3]} steps`,
  };
}

function parseSemantle(t: string, want: string): ParseResult {
  const m = t.match(/Semantle\s*#\s*([\d,.]+)/i);
  if (!m) return unreadable('Semantle');
  const id = digits(m[1]);
  if (id !== want) return wrongDay({ name: 'Semantle' }, id, want);
  const g = t.match(/(✅|❌)️?\s*([\d,]+)\s*Guess(?:es)?/iu);
  if (!g) return unreadable('Semantle');
  const solved = g[1] === '✅';
  const guesses = Number(digits(g[2]));
  const h = t.match(/💡\s*(\d+)\s*Hints?/iu);
  const hints = h ? Number(h[1]) : 0;
  return {
    ok: true,
    puzzleId: id,
    solved,
    guesses,
    hints,
    detail: `Semantle #${fmtNum(id)} · ${solved ? `solved in ${guesses} guess${guesses === 1 ? '' : 'es'}` : 'gave up'}, ${hints} hint${hints === 1 ? '' : 's'}`,
  };
}

function parsePerceptle(t: string, want: string): ParseResult {
  const m = t.match(/Perceptle\s*#\s*([\d,.]+)\s*[-–—]\s*[A-F][+-]?\s*\((\d{1,3})\)/i);
  if (!m) return unreadable('Perceptle');
  const id = digits(m[1]);
  if (id !== want) return wrongDay({ name: 'Perceptle' }, id, want);
  const score = Number(m[2]);
  if (score > 100) return unreadable('Perceptle');
  return { ok: true, puzzleId: id, solved: true, score, detail: `Perceptle #${fmtNum(id)} · ${score}/100` };
}

function parseKrillion(t: string, want: string): ParseResult {
  const m = t.match(/Krillion\s*#\s*([\d,.]+)[^\n]*\n+\s*([\d,]+)\s*(?:\n|$)/iu);
  if (!m) return unreadable('Krillion');
  const id = digits(m[1]);
  if (id !== want) return wrongDay({ name: 'Krillion' }, id, want);
  const score = Number(digits(m[2]));
  return { ok: true, puzzleId: id, solved: true, score, detail: `Krillion #${fmtNum(id)} · ${score} points` };
}

function parseFlagle(t: string, want: string): ParseResult {
  // The date in Flagle's text is the player's local date, so only the number is checked.
  const m = t.match(/#?Flagle\s*#\s*([\d,.]+)(?:\s*\([^)]*\))?\s+([1-6X])\/6/i);
  if (!m) return unreadable('Flagle');
  const id = digits(m[1]);
  if (id !== want) return wrongDay({ name: 'Flagle' }, id, want);
  const solved = m[2].toUpperCase() !== 'X';
  const guesses = solved ? Number(m[2]) : 6;
  return {
    ok: true,
    puzzleId: id,
    solved,
    guesses,
    detail: `Flagle #${fmtNum(id)} · ${solved ? `solved in ${guesses}/6` : 'X/6'}`,
  };
}

// ---------------------------------------------------------------------------
// Registry, in the order the create screen shows them.

type Base = Omit<GameDef, 'parse'> & { run: (t: string, want: string) => ParseResult };

const BASE: Base[] = [
  {
    slug: 'wordle',
    name: 'Wordle',
    short: 'Wordle',
    url: 'https://www.nytimes.com/games/wordle',
    host: 'nytimes.com/games/wordle',
    icon: '/games/wordle.svg',
    emoji: '🟩',
    color: '#CFE3B5',
    metrics: ['time', 'guesses'],
    guessNoun: 'guesses',
    failNote: 'X/6',
    rankNote: 'time or guesses',
    detect: (t) => /\bWordle\s+[\d][\d,.]*\s+[1-6X]\/6/i.test(t),
    run: parseWordle,
  },
  {
    slug: 'connections',
    name: 'NYT Connections',
    short: 'Connections',
    url: 'https://www.nytimes.com/games/connections',
    host: 'nytimes.com/games/connections',
    icon: '/games/connections.svg',
    emoji: '🟪',
    color: '#D9C8F0',
    metrics: ['time', 'guesses'],
    guessNoun: 'mistakes',
    failNote: '4 mistakes',
    rankNote: 'time or mistakes',
    detect: (t) => /Connections\s*\n?\s*Puzzle\s*#/i.test(t),
    run: parseConnections,
  },
  {
    slug: 'minecraftle',
    name: 'Minecraftle',
    short: 'Minecraftle',
    url: 'https://minecraftle.zachmanson.com',
    host: 'minecraftle.zachmanson.com',
    icon: '/games/minecraftle.png',
    emoji: '⛏️',
    color: '#B9E0D2',
    metrics: ['time', 'guesses'],
    guessNoun: 'guesses',
    failNote: '10 guesses, no craft',
    rankNote: 'time or guesses',
    detect: (t) => /Minecraftle\s+\d{4}-\d{2}-\d{2}/i.test(t),
    run: parseMinecraftle,
  },
  {
    slug: 'poople',
    name: 'Poople',
    short: 'Poople',
    url: 'https://poople.io',
    host: 'poople.io',
    icon: '/games/poople.png',
    emoji: '💩',
    color: '#E8CBA8',
    metrics: ['time', 'guesses'],
    guessNoun: 'steps',
    failNote: 'Give up only',
    rankNote: 'time or steps',
    detect: (t) => /Poople\s*#\s*\d/i.test(t),
    run: parsePoople,
  },
  {
    slug: 'semantle',
    name: 'Semantle',
    short: 'Semantle',
    url: 'https://semantle.com',
    host: 'semantle.com',
    icon: '/games/semantle.png',
    emoji: '🔤',
    color: '#BFD3F2',
    metrics: ['time', 'guesses'],
    guessNoun: 'guesses',
    failNote: 'Gave up',
    rankNote: 'time or guesses',
    detect: (t) => /Semantle\s*#\s*\d/i.test(t),
    run: parseSemantle,
  },
  {
    slug: 'perceptle',
    name: 'Perceptle',
    short: 'Perceptle',
    url: 'https://perceptle.com',
    host: 'perceptle.com',
    icon: null,
    emoji: '👁️',
    color: '#FFC6DD',
    metrics: ['score'],
    guessNoun: 'points',
    failNote: 'Never',
    rankNote: 'score out of 100',
    detect: (t) => /Perceptle\s*#\s*\d/i.test(t),
    run: parsePerceptle,
  },
  {
    slug: 'krillion',
    name: 'Krillion',
    short: 'Krillion',
    url: 'https://krillion.io',
    host: 'krillion.io',
    icon: '/games/krillion.png',
    emoji: '🦐',
    color: '#F2E3A0',
    metrics: ['score'],
    guessNoun: 'points',
    failNote: 'Never',
    rankNote: 'score',
    detect: (t) => /Krillion\s*#\s*\d/i.test(t),
    run: parseKrillion,
  },
  {
    slug: 'flagle',
    name: 'Flagle',
    short: 'Flagle',
    url: 'https://www.flagle.io',
    host: 'flagle.io',
    icon: '/games/flagle.svg',
    emoji: '🚩',
    color: '#F6CDB8',
    metrics: ['time', 'guesses'],
    guessNoun: 'guesses',
    failNote: 'X/6',
    rankNote: 'time or guesses',
    detect: (t) => /#?Flagle\s*#\s*\d/i.test(t),
    run: parseFlagle,
  },
];

export const GAMES: GameDef[] = BASE.map((b) => {
  const { run, ...rest } = b;
  const def: GameDef = {
    ...rest,
    parse(text: string, expectedPuzzleId?: string): ParseResult {
      const t = clean(text);
      if (!t) return { ok: false, reason: 'unreadable', message: 'Nothing pasted yet.' };
      if (!b.detect(t)) {
        const other = BASE.find((o) => o.slug !== b.slug && o.detect(t));
        if (other) {
          return {
            ok: false,
            reason: 'wrong_game',
            message: `That's a ${other.short} result. This game is ${b.short}.`,
          };
        }
        return unreadable(b.short);
      }
      return run(t, expectedPuzzleId ?? todaysPuzzleId(b.slug));
    },
  };
  return def;
});

export const GAME_BY_SLUG: Record<GameSlug, GameDef> = Object.fromEntries(GAMES.map((g) => [g.slug, g])) as Record<
  GameSlug,
  GameDef
>;

export function getGame(slug: string): GameDef | undefined {
  return (GAME_BY_SLUG as Record<string, GameDef>)[slug];
}

export const METRIC_LABEL: Record<Metric, string> = { time: 'Time', guesses: 'Guesses', score: 'Score' };

/** "Fewest guesses", "Fastest", "Highest score" for leg headers. */
export function metricHeadline(m: Metric, g?: GameDef): string {
  if (m === 'time') return 'Fastest';
  if (m === 'score') return 'Highest score';
  if (g && g.guessNoun === 'mistakes') return 'Fewest mistakes';
  if (g && g.guessNoun === 'steps') return 'Fewest steps';
  return 'Fewest guesses';
}

/** Short value for a stored result: "3/6", "742", "2 mistakes", "X/6". */
export function resultValue(
  slug: string,
  r: { outcome: string | null; score: number | null; guesses: number | null; hints?: number | null },
): string {
  if (r.outcome === 'dnf') return 'DNF';
  if (r.outcome === 'gave_up') return 'Gave up';
  const g = getGame(slug);
  if (!g) return '';
  const solved = r.outcome === 'solved';
  switch (g.slug) {
    case 'wordle':
    case 'flagle':
      return solved ? `${r.guesses}/6` : 'X/6';
    case 'connections':
      return solved ? `${r.guesses} miss${r.guesses === 1 ? '' : 'es'}` : '4 misses';
    case 'minecraftle':
      return solved ? `${r.guesses}/10` : 'X/10';
    case 'poople':
      return `${r.guesses} steps`;
    case 'semantle':
      return solved ? `${r.guesses}g ${r.hints ?? 0}h` : 'Failed';
    case 'perceptle':
    case 'krillion':
      return String(Number(r.score ?? 0));
  }
}

/** m:ss.mmm */
export function fmtMs(ms: number | null | undefined): string {
  if (ms == null || !isFinite(ms) || ms < 0) ms = 0;
  const m = Math.floor(ms / 60000);
  const s = Math.floor(ms / 1000) % 60;
  const x = Math.floor(ms % 1000);
  return `${m}:${String(s).padStart(2, '0')}.${String(x).padStart(3, '0')}`;
}
