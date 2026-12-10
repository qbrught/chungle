import type { Player, Result } from '@/lib/types';

export interface Standing {
  player: Player;
  points: number;
  wins: number;
  timeMs: number;
  place: number;
  /** Set when this place was decided by a tie-break against the row above. */
  tieBreak?: { against: Player; by: 'wins' | 'time' };
}

/** Total points, then leg wins, then total time across solved legs. */
export function standings(players: Player[], results: Result[], upTo?: number[]): Standing[] {
  const rows = players.map((p) => {
    const mine = results.filter((r) => r.user_id === p.user_id && r.points != null && (!upTo || upTo.includes(r.position)));
    return {
      player: p,
      points: mine.reduce((a, r) => a + (r.points ?? 0), 0),
      wins: mine.filter((r) => r.place === 1).length,
      timeMs: mine.filter((r) => r.outcome === 'solved').reduce((a, r) => a + (r.elapsed_ms ?? 0), 0),
      place: 0,
    } as Standing;
  });
  rows.sort((a, b) => b.points - a.points || b.wins - a.wins || a.timeMs - b.timeMs);
  rows.forEach((r, i) => {
    const prev = rows[i - 1];
    if (prev && prev.points === r.points && prev.wins === r.wins && prev.timeMs === r.timeMs) {
      r.place = prev.place;
    } else {
      r.place = i + 1;
      if (prev && prev.points === r.points) {
        r.tieBreak = { against: prev.player, by: prev.wins !== r.wins ? 'wins' : 'time' };
      }
    }
  });
  return rows;
}
