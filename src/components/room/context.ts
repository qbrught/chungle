import type { Leg, Player, Result, Room } from '@/lib/types';

export interface PresenceState {
  user_id: string;
  username: string;
  leg: number;
  state: 'ready' | 'playing' | 'done';
}

export interface RoomCtx {
  room: Room;
  legs: Leg[];
  players: Player[];
  results: Result[];
  uid: string;
  me: Player;
  /** Server time in ms, using the measured clock offset. */
  serverNow: () => number;
  reload: () => Promise<void>;
  presence: Record<string, PresenceState>;
  firstFinisher: Record<number, string>;
  toast: (msg: string) => void;
  announce: (msg: { name: string; position: number; game: string; gaveUp?: boolean }) => void;
  viewReveal: (position: number | null) => void;
  markSeen: (positions: number[]) => void;
  /** Opens the game in a new tab inside the click, then starts the server timer. */
  openLeg: (position: number) => Promise<void>;
  popupBlocked: number | null;
  autoSubmitted: { position: number; detail: string } | null;
  setAutoSubmitted: (v: { position: number; detail: string } | null) => void;
}

export function myResult(ctx: Pick<RoomCtx, 'results' | 'uid'>, position: number): Result | undefined {
  return ctx.results.find((r) => r.position === position && r.user_id === ctx.uid);
}

export function playerColorIndex(players: Player[], userId: string): number {
  const sorted = [...players].sort((a, b) => a.joined_at.localeCompare(b.joined_at));
  return sorted.findIndex((p) => p.user_id === userId);
}
