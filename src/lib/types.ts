import type { Metric } from './games';

export type RoomStatus = 'lobby' | 'racing' | 'finished';

export interface Room {
  id: string;
  code: string;
  host_id: string;
  status: RoomStatus;
  max_players: number;
  min_players: number;
  cutoff_secs: number | null;
  starts_at: string | null;
  finished_at: string | null;
  rematch_code: string | null;
  created_at: string;
}

export interface Leg {
  room_id: string;
  position: number;
  game_slug: string;
  rank_by: Metric;
  puzzle_id: string;
  first_submit_at: string | null;
  revealed_at: string | null;
}

export interface Player {
  room_id: string;
  user_id: string;
  username: string;
  current_leg: number;
  played_today: string[];
  joined_at: string;
}

export interface Result {
  room_id: string;
  position: number;
  user_id: string;
  opened_at: string;
  submitted_at: string | null;
  elapsed_ms: number | null;
  solved: boolean | null;
  score: number | null;
  guesses: number | null;
  hints: number | null;
  outcome: 'solved' | 'failed' | 'gave_up' | 'dnf' | null;
  place: number | null;
  points: number | null;
}

export interface Preview {
  id: string;
  code: string;
  status: RoomStatus;
  max_players: number;
  min_players: number;
  cutoff_secs: number | null;
  host_name: string;
  player_count: number;
  is_member: boolean;
  legs: { position: number; game_slug: string; rank_by: Metric }[];
}
