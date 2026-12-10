import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GAMES, GAME_BY_SLUG, todaysPuzzleId, clean, resultValue, fmtMs } from '../src/lib/games';

// Real share texts captured on 8 Dec 2026 (Flagle on 9 Dec).
const S = {
  wordleFail: `Wordle 1,998 X/6

⬛⬛⬛⬛⬛
⬛⬛⬛⬛⬛
⬛⬛⬛⬛⬛
⬛⬛⬛⬛⬛
⬛⬛⬛⬛⬛
⬛⬛⬛⬛⬛`,
  wordleSolve: `Wordle 1,998 3/6

⬛🟨⬛⬛⬛
🟩⬛🟩🟨⬛
🟩🟩🟩🟩🟩`,
  connectionsFail: `Connections
Puzzle #1276
🟩🟩🟪🟩
🟨🟩🟪🟩
🟩🟪🟦🟩
🟩🟪🟨🟩`,
  connectionsSolve: `Connections
Puzzle #1276
🟨🟨🟨🟨
🟩🟦🟩🟩
🟩🟩🟩🟩
🟦🟦🟦🟦
🟪🟪🟪🟪`,
  minecraftleSolve: `Minecraftle 2026-12-08 4/10
⬜⬜⬜
⬜⬜⬜
⬜⬜⬜

⬜⬜⬜
⬜⬜⬜
⬜⬜⬜

⬜⬜⬜
⬜⬜⬜
⬜⬜⬜

🟩🟩🟩
🟩🟩🟩
🟩🟩🟩`,
  poople: `Poople #481 6/5
⬜⬜⬜⬜
⬜⬜🟫⬜
⬜🟫🟫⬜
⬜🟫🟫⬜
⬜🟫🟫⬜
⬜🟫🟫🟫
🟫🟫🟫🟫

https://poople.io/`,
  semantleSolve: `Semantle #1774
✅ 2 Guesses
🥈 0/1000
💡 0 Hints
semantle.com`,
  semantleFail: `Semantle #1774
❌ 1 Guess
💡 0 Hints
semantle.com`,
  perceptle: `Perceptle #144 - D (54)
🔢 27  🎯 97  📐 99  🥁 49  ✂️ 0
https://perceptle.com`,
  krillion: `Krillion #146 🦐
470
https://krillion.io/
🏮🏮🦑🦑🏮🏮🫧`,
  flagleSolve: `#Flagle #1752 (09.12.2026) 3/6
🟩🟩🟩
🟥🟩🟥

https://www.flagle.io/?utm_source=share&utm_medium=clipboard`,
  flagleFail: `#Flagle #1752 (09.12.2026) X/6
🟥🟥🟥
🟥🟥🟥

https://www.flagle.io/?utm_source=share&utm_medium=clipboard`,
};

function minecraftleFail(): string {
  const grid = '⬜⬜⬜\n⬜🟩⬜\n⬜⬜⬜';
  return 'Minecraftle 2026-12-08 10/10\n' + Array(10).fill(grid).join('\n\n');
}

const DEC8 = new Date('2026-12-08T17:00:00Z');
const DEC9 = new Date('2026-12-09T17:00:00Z');

describe('todaysPuzzleId', () => {
  it('matches the doc anchors on 8 Dec 2026', () => {
    expect(todaysPuzzleId('wordle', DEC8)).toBe('1998');
    expect(todaysPuzzleId('connections', DEC8)).toBe('1276');
    expect(todaysPuzzleId('poople', DEC8)).toBe('481');
    expect(todaysPuzzleId('semantle', DEC8)).toBe('1774');
    expect(todaysPuzzleId('perceptle', DEC8)).toBe('144');
    expect(todaysPuzzleId('krillion', DEC8)).toBe('146');
    expect(todaysPuzzleId('flagle', DEC8)).toBe('1751');
    expect(todaysPuzzleId('minecraftle', DEC8)).toBe('2026-12-08');
  });
  it('counts up a day and matches live NYT numbers on 10 Dec 2026', () => {
    const d = new Date('2026-12-10T15:00:00Z');
    expect(todaysPuzzleId('wordle', d)).toBe('2000');
    expect(todaysPuzzleId('connections', d)).toBe('1278');
  });
  it('rolls over at midnight New York time, not UTC', () => {
    // 03:00 UTC on 9 Dec is still 22:00 on 8 Dec in New York.
    expect(todaysPuzzleId('wordle', new Date('2026-12-09T03:00:00Z'))).toBe('1998');
    expect(todaysPuzzleId('wordle', new Date('2026-12-09T05:30:00Z'))).toBe('1999');
  });
});

describe('clean', () => {
  it('strips invisible characters and CRLF', () => {
    expect(clean('﻿Wordle​ 1,998 3/6\r\n')).toBe('Wordle 1,998 3/6');
  });
});

describe('parsers on 8 Dec 2026', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(DEC8);
  });
  afterEach(() => vi.useRealTimers());

  const g = GAME_BY_SLUG;

  describe('wordle', () => {
    it('reads a solve', () => {
      const r = g.wordle.parse(S.wordleSolve);
      expect(r).toMatchObject({ ok: true, puzzleId: '1998', solved: true, guesses: 3 });
    });
    it('reads a fail', () => {
      expect(g.wordle.parse(S.wordleFail)).toMatchObject({ ok: true, solved: false });
    });
    it('rejects the wrong day', () => {
      expect(g.wordle.parse(S.wordleSolve.replace('1,998', '1,997'))).toMatchObject({ ok: false, reason: 'wrong_day' });
    });
    it('rejects another game', () => {
      expect(g.wordle.parse(S.krillion)).toMatchObject({ ok: false, reason: 'wrong_game' });
    });
    it('survives invisible characters from phones', () => {
      expect(g.wordle.parse('​' + S.wordleSolve.replace(' ', ' '))).toMatchObject({ ok: true, guesses: 3 });
    });
  });

  describe('connections', () => {
    it('reads a solve with one mistake', () => {
      expect(g.connections.parse(S.connectionsSolve)).toMatchObject({ ok: true, puzzleId: '1276', solved: true, guesses: 1 });
    });
    it('reads a fail (4 mistakes)', () => {
      expect(g.connections.parse(S.connectionsFail)).toMatchObject({ ok: true, solved: false, guesses: 4 });
    });
    it('rejects the wrong day', () => {
      expect(g.connections.parse(S.connectionsFail.replace('1276', '1275'))).toMatchObject({ ok: false, reason: 'wrong_day' });
    });
    it('rejects another game', () => {
      expect(g.connections.parse(S.wordleSolve)).toMatchObject({ ok: false, reason: 'wrong_game' });
    });
  });

  describe('minecraftle', () => {
    it('reads a solve', () => {
      expect(g.minecraftle.parse(S.minecraftleSolve)).toMatchObject({ ok: true, puzzleId: '2026-12-08', solved: true, guesses: 4 });
    });
    it('reads a fail (10/10, last grid not green)', () => {
      expect(g.minecraftle.parse(minecraftleFail())).toMatchObject({ ok: true, solved: false, guesses: 10 });
    });
    it('rejects the wrong day', () => {
      expect(g.minecraftle.parse(S.minecraftleSolve.replace('2026-12-08', '2026-12-07'))).toMatchObject({ ok: false, reason: 'wrong_day' });
    });
    it('rejects another game', () => {
      expect(g.minecraftle.parse(S.poople)).toMatchObject({ ok: false, reason: 'wrong_game' });
    });
  });

  describe('poople', () => {
    it('reads steps taken (always solved: no fail state)', () => {
      expect(g.poople.parse(S.poople)).toMatchObject({ ok: true, puzzleId: '481', solved: true, guesses: 6 });
    });
    it('rejects the wrong day', () => {
      expect(g.poople.parse(S.poople.replace('#481', '#480'))).toMatchObject({ ok: false, reason: 'wrong_day' });
    });
    it('rejects another game', () => {
      expect(g.poople.parse(S.semantleSolve)).toMatchObject({ ok: false, reason: 'wrong_game' });
    });
  });

  describe('semantle', () => {
    it('reads a solve with hints', () => {
      expect(g.semantle.parse(S.semantleSolve)).toMatchObject({ ok: true, puzzleId: '1774', solved: true, guesses: 2, hints: 0 });
      expect(g.semantle.parse(S.semantleSolve.replace('💡 0 Hints', '💡 3 Hints'))).toMatchObject({ ok: true, hints: 3 });
    });
    it('reads a fail', () => {
      expect(g.semantle.parse(S.semantleFail)).toMatchObject({ ok: true, solved: false, guesses: 1 });
    });
    it('rejects the wrong day', () => {
      expect(g.semantle.parse(S.semantleSolve.replace('#1774', '#1773'))).toMatchObject({ ok: false, reason: 'wrong_day' });
    });
    it('rejects another game', () => {
      expect(g.semantle.parse(S.connectionsSolve)).toMatchObject({ ok: false, reason: 'wrong_game' });
    });
  });

  describe('perceptle', () => {
    it('reads the score out of 100 (never fails)', () => {
      expect(g.perceptle.parse(S.perceptle)).toMatchObject({ ok: true, puzzleId: '144', solved: true, score: 54 });
    });
    it('rejects the wrong day', () => {
      expect(g.perceptle.parse(S.perceptle.replace('#144', '#143'))).toMatchObject({ ok: false, reason: 'wrong_day' });
    });
    it('rejects another game', () => {
      expect(g.perceptle.parse(S.flagleSolve)).toMatchObject({ ok: false, reason: 'wrong_game' });
    });
  });

  describe('krillion', () => {
    it('reads the score on line 2 (never fails)', () => {
      expect(g.krillion.parse(S.krillion)).toMatchObject({ ok: true, puzzleId: '146', solved: true, score: 470 });
    });
    it('rejects the wrong day', () => {
      expect(g.krillion.parse(S.krillion.replace('#146', '#145'))).toMatchObject({ ok: false, reason: 'wrong_day' });
    });
    it('rejects another game', () => {
      expect(g.krillion.parse(S.perceptle)).toMatchObject({ ok: false, reason: 'wrong_game' });
    });
  });

  describe('flagle (captured on 9 Dec)', () => {
    beforeEach(() => vi.setSystemTime(DEC9));
    it('reads a solve', () => {
      expect(g.flagle.parse(S.flagleSolve)).toMatchObject({ ok: true, puzzleId: '1752', solved: true, guesses: 3 });
    });
    it('reads a fail', () => {
      expect(g.flagle.parse(S.flagleFail)).toMatchObject({ ok: true, solved: false });
    });
    it('rejects the wrong day', () => {
      expect(g.flagle.parse(S.flagleSolve.replace('#1752', '#1751'))).toMatchObject({ ok: false, reason: 'wrong_day' });
    });
    it('rejects another game', () => {
      expect(g.flagle.parse(S.wordleSolve)).toMatchObject({ ok: false, reason: 'wrong_game' });
    });
  });

  it('checks against a fixed leg puzzle when one is given', () => {
    expect(g.wordle.parse(S.wordleSolve, '1998')).toMatchObject({ ok: true });
    expect(g.wordle.parse(S.wordleSolve, '1999')).toMatchObject({ ok: false, reason: 'wrong_day' });
  });

  it('every parser rejects every other game', () => {
    const samples: Record<string, string> = {
      wordle: S.wordleSolve,
      connections: S.connectionsSolve,
      minecraftle: S.minecraftleSolve,
      poople: S.poople,
      semantle: S.semantleSolve,
      perceptle: S.perceptle,
      krillion: S.krillion,
      flagle: S.flagleSolve,
    };
    for (const game of GAMES) {
      for (const [slug, text] of Object.entries(samples)) {
        if (slug === game.slug) continue;
        const r = game.parse(text);
        expect(r.ok, `${game.slug} should reject ${slug}`).toBe(false);
        if (!r.ok) expect(r.reason).toBe('wrong_game');
      }
    }
  });

  it('rejects unreadable text', () => {
    expect(g.wordle.parse('hello')).toMatchObject({ ok: false, reason: 'unreadable' });
    expect(g.wordle.parse('')).toMatchObject({ ok: false, reason: 'unreadable' });
  });
});

describe('display helpers', () => {
  it('formats results and times', () => {
    expect(resultValue('wordle', { outcome: 'solved', score: null, guesses: 3 })).toBe('3/6');
    expect(resultValue('wordle', { outcome: 'failed', score: null, guesses: 6 })).toBe('X/6');
    expect(resultValue('krillion', { outcome: 'solved', score: 742, guesses: null })).toBe('742');
    expect(resultValue('wordle', { outcome: 'dnf', score: null, guesses: null })).toBe('DNF');
    expect(fmtMs(171774)).toBe('2:51.774');
  });
});
