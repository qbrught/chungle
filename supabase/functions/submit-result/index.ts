// submit-result: the only way a result enters the database.
//
// Verifies the caller's token itself (deploy with verify_jwt off: publishable
// keys aren't JWTs), runs the authoritative parser from games.ts, rejects
// wrong-game or wrong-day text, then calls record_submission with the service
// role. Postgres stamps submitted_at; the client never sends a time.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { getGame } from './games.ts';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
}

const url = Deno.env.get('SUPABASE_URL')!;
const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json(405, { error: 'POST only' });

  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!token) return json(401, { error: 'Sign in first' });
  const { data: auth, error: authErr } = await admin.auth.getUser(token);
  if (authErr || !auth?.user) return json(401, { error: 'Your session has expired. Reload the page.' });
  const uid = auth.user.id;

  let body: { room_id?: string; position?: number; text?: string };
  try {
    body = await req.json();
  } catch {
    return json(400, { error: 'Bad request' });
  }
  const roomId = String(body.room_id ?? '');
  const position = Number(body.position);
  const text = String(body.text ?? '').slice(0, 4000);
  if (!roomId || !Number.isInteger(position) || position < 1) return json(400, { error: 'Bad request' });

  const { data: leg } = await admin
    .from('room_legs')
    .select('game_slug, puzzle_id, revealed_at')
    .eq('room_id', roomId)
    .eq('position', position)
    .maybeSingle();
  if (!leg) return json(404, { error: 'No such game in this room' });
  if (leg.revealed_at) return json(409, { error: 'That game has already been revealed' });

  const { data: row } = await admin
    .from('results')
    .select('outcome')
    .eq('room_id', roomId)
    .eq('position', position)
    .eq('user_id', uid)
    .maybeSingle();
  if (!row) return json(409, { error: 'Open the game before submitting' });
  if (row.outcome) return json(409, { error: 'You already submitted this game' });

  const game = getGame(leg.game_slug);
  if (!game) return json(500, { error: 'Unknown game' });
  const parsed = game.parse(text, leg.puzzle_id);
  if (!parsed.ok) return json(422, { error: parsed.message, reason: parsed.reason });

  const { data, error } = await admin.rpc('record_submission', {
    p_room_id: roomId,
    p_position: position,
    p_user_id: uid,
    p_raw: text,
    p_solved: parsed.solved,
    p_score: parsed.score ?? null,
    p_guesses: parsed.guesses ?? null,
    p_hints: parsed.hints ?? null,
  });
  if (error) return json(409, { error: error.message });

  return json(200, { ok: true, detail: parsed.detail, ...data });
});
