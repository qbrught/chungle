// Bot stress test: 10 anonymous bots race through 4 games against the live
// database, RPCs, Realtime and the submit-result Edge Function, exactly as
// browsers would. Run locally (it needs no service key and exposes nothing):
//
//   NEXT_PUBLIC_SUPABASE_URL=... NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=... node scripts/stress-bots.mjs
//
// Afterwards delete the finished room and bot users, or let cleanup take the
// room 30 minutes after it finishes.
import { createClient } from '@supabase/supabase-js';

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
if (!URL || !KEY) throw new Error('Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY');

const N = 10;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const checks = [];
function check(area, name, pass, detail = '') {
  checks.push({ area, name, pass, detail });
  console.log(`${pass ? 'PASS' : 'FAIL'}  [${area}] ${name}${detail ? `  (${detail})` : ''}`);
}

// Today's puzzles, New York time, from the 8 Dec 2026 anchors.
const ny = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date());
const [y, m, d] = ny.split('-').map(Number);
const days = Math.round((Date.UTC(y, m - 1, d) - Date.UTC(2026, 11, 8)) / 86400000);
const ID = { krillion: 146 + days, wordle: 1998 + days, connections: 1276 + days, semantle: 1774 + days };

const text = {
  krillion: (s) => `Krillion #${ID.krillion} 🦐\n${s}\nhttps://krillion.io/\n🏮🏮🦑🦑🏮🏮🫧`,
  wordle: (g, id = ID.wordle) => `Wordle ${id.toLocaleString('en-US')} ${g}/6\n\n⬛🟨⬛⬛⬛\n🟩🟩🟩🟩🟩`,
  connections: (mistakes, failed) => {
    const mixed = '🟩🟪🟦🟩';
    const rows = failed
      ? [mixed, mixed, '🟨🟨🟨🟨', mixed, mixed]
      : [...Array(mistakes).fill(mixed), '🟨🟨🟨🟨', '🟩🟩🟩🟩', '🟦🟦🟦🟦', '🟪🟪🟪🟪'];
    return `Connections\nPuzzle #${ID.connections}\n${rows.join('\n')}`;
  },
  semantle: (g, h, solved = true) =>
    `Semantle #${ID.semantle}\n${solved ? '✅' : '❌'} ${g} Guesses\n💡 ${h} Hints\nsemantle.com`,
};

// What each bot does on each leg. 'giveup' uses the Give up RPC.
const PLAN = {
  1: [700, 700, 650, 600, 600, 550, 500, 450, 400, 350].map((s) => ({ t: text.krillion(s), score: s, solved: true })),
  2: [3, 3, 4, 4, 4, 5, 'X', 'X', 2, 'giveup'].map((g) =>
    g === 'giveup' ? { giveup: true } : { t: text.wordle(g), guesses: g === 'X' ? 6 : g, solved: g !== 'X' },
  ),
  3: [0, 1, 2, 0, 'fail', 1, 0, 3, 'fail', 0].map((x) =>
    x === 'fail' ? { t: text.connections(4, true), guesses: 4, solved: false } : { t: text.connections(x, false), guesses: x, solved: true },
  ),
  4: [[10, 0], [10, 2], [8, 5], [12, 0], [10, 0], 'fail', [15, 1], [8, 1], [20, 0], [9, 9]].map((x) =>
    x === 'fail' ? { t: text.semantle(30, 0, false), guesses: 30, hints: 0, solved: false } : { t: text.semantle(x[0], x[1]), guesses: x[0], hints: x[1], solved: true },
  ),
};
const MAP = [
  { slug: 'krillion', rank_by: 'score' },
  { slug: 'wordle', rank_by: 'guesses' },
  { slug: 'connections', rank_by: 'time' },
  { slug: 'semantle', rank_by: 'guesses' },
];

function client() {
  return createClient(URL, KEY, { auth: { persistSession: false, autoRefreshToken: false } });
}

async function submit(bot, roomId, position, t, attempt = 0) {
  const res = await fetch(`${URL}/functions/v1/submit-result`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${bot.token}`, apikey: KEY },
    body: JSON.stringify({ room_id: roomId, position, text: t }),
  });
  if ((res.status === 429 || res.status >= 500) && attempt < 4) {
    await sleep(1000 * 2 ** attempt);
    return submit(bot, roomId, position, t, attempt + 1);
  }
  return { status: res.status, body: await res.json().catch(() => ({})) };
}

/** Independent ranking: outcome, then metric, then hints, then time; rank() shares places. */
function expectedPlaces(rows, rankBy) {
  const o = { solved: 0, failed: 1, gave_up: 2, dnf: 3 };
  const key = (r) => {
    const k = [o[r.outcome]];
    if (r.outcome === 'solved') {
      if (rankBy === 'score') k.push(-Number(r.score));
      if (rankBy === 'guesses') k.push(r.guesses, r.hints ?? 0);
    }
    if (r.outcome === 'solved' || r.outcome === 'failed') k.push(r.elapsed_ms);
    return k;
  };
  const cmp = (a, b) => {
    const ka = key(a), kb = key(b);
    for (let i = 0; i < Math.max(ka.length, kb.length); i++) {
      if ((ka[i] ?? 0) !== (kb[i] ?? 0)) return (ka[i] ?? 0) - (kb[i] ?? 0);
    }
    return 0;
  };
  const sorted = [...rows].sort(cmp);
  const out = {};
  sorted.forEach((r, i) => {
    const prev = sorted[i - 1];
    out[r.user_id] = prev && cmp(prev, r) === 0 ? out[prev.user_id] : i + 1;
  });
  return out;
}

const t0 = Date.now();
const bots = [];
let roomId, code;
try {
  // --- Joining -------------------------------------------------------------
  const signins = await Promise.all(
    Array.from({ length: N + 1 }, async (_, i) => {
      const c = client();
      const { data, error } = await c.auth.signInAnonymously();
      if (error) throw error;
      return { i, c, uid: data.user.id, token: data.session.access_token, name: `bot${i}` };
    }),
  );
  const extra = signins.pop();
  bots.push(...signins);
  check('Joining', `${N + 1} anonymous sign-ins at once`, true);

  const host = bots[0];
  const cr = await host.c.rpc('create_room', { p_games: MAP, p_max: 10, p_min: 2, p_cutoff: 180, p_username: host.name });
  if (cr.error) throw cr.error;
  code = cr.data;
  const joins = await Promise.all(bots.slice(1).map((b) => b.c.rpc('join_room', { p_code: code, p_username: b.name, p_played: [] })));
  roomId = joins[0].data;
  check('Joining', '9 joins at once', joins.every((j) => !j.error && j.data === roomId), joins.filter((j) => j.error).map((j) => j.error.message).join('; '));

  const eleventh = await extra.c.rpc('join_room', { p_code: code, p_username: 'bot10', p_played: [] });
  check('Joining', 'an 11th player is refused', !!eleventh.error, eleventh.error?.message);

  const again = await bots[1].c.rpc('join_room', { p_code: code, p_username: 'bot1', p_played: [] });
  const { count } = await host.c.from('players').select('*', { count: 'exact', head: true }).eq('room_id', roomId);
  check('Joining', 'a repeat join keeps the seat, no duplicate', !again.error && again.data === roomId && count === N, `players=${count}`);

  const nonHost = await bots[1].c.rpc('start_room', { p_room_id: roomId });
  check('Joining', 'a non-host pressing Start is refused', !!nonHost.error, nonHost.error?.message);

  // --- Realtime: every bot listens for reveals and result rows ------------
  for (const b of bots) {
    b.reveals = new Set();
    b.sealedLeaks = 0;
    b.revealedAt = {};
    await new Promise((resolve, reject) => {
      const ch = b.c.channel(`room:${code}:${b.i}`);
      ch.on('postgres_changes', { event: '*', schema: 'public', table: 'room_legs', filter: `room_id=eq.${roomId}` }, (p) => {
        if (p.new?.revealed_at) {
          b.reveals.add(p.new.position);
          b.revealedAt[p.new.position] ??= Date.now();
        }
      });
      ch.on('postgres_changes', { event: '*', schema: 'public', table: 'results', filter: `room_id=eq.${roomId}` }, (p) => {
        const r = p.new;
        // Someone else's submitted row, arriving before this bot has seen the leg revealed
        // and with no placing yet: that would be a spoiler.
        if (r && r.user_id !== b.uid) b.seenRows = (b.seenRows || 0) + 1;
      });
      ch.subscribe((s) => (s === 'SUBSCRIBED' ? resolve() : s === 'CHANNEL_ERROR' || s === 'TIMED_OUT' ? reject(new Error(s)) : null));
      b.ch = ch;
    });
  }
  check('Realtime', 'all 10 bots subscribed to the room', true);

  const st = await host.c.rpc('start_room', { p_room_id: roomId });
  if (st.error) throw st.error;
  const early = await bots[3].c.rpc('open_leg', { p_room_id: roomId, p_position: 1 });
  check('Joining', 'opening a game before the countdown is refused', !!early.error, early.error?.message);
  const startsAt = Date.parse(st.data);
  const { data: now } = await host.c.rpc('server_now');
  await sleep(Math.max(0, startsAt - Date.parse(now)) + 300);

  // --- Race ----------------------------------------------------------------
  const integrity = [];
  for (let pos = 1; pos <= MAP.length; pos++) {
    // Everyone opens, staggered so times differ.
    await Promise.all(
      bots.map(async (b) => {
        await sleep(b.i * 60);
        const r = await b.c.rpc('open_leg', { p_room_id: roomId, p_position: pos });
        if (r.error) throw new Error(`bot${b.i} open ${pos}: ${r.error.message}`);
      }),
    );
    await sleep(400);

    if (pos === 2) {
      // Integrity: wrong game, yesterday's puzzle.
      const wrong = await submit(bots[5], roomId, 2, text.krillion(999));
      integrity.push(['wrong-game paste rejected', wrong.status === 422 && wrong.body.reason === 'wrong_game', wrong.body.error]);
      const old = await submit(bots[6], roomId, 2, text.wordle(3, ID.wordle - 1));
      integrity.push(["yesterday's puzzle rejected", old.status === 422 && old.body.reason === 'wrong_day', old.body.error]);
    }

    const go = async (b) => {
      const plan = PLAN[pos][b.i];
      if (plan.giveup) {
        const g = await b.c.rpc('give_up', { p_room_id: roomId, p_position: pos });
        if (g.error) throw new Error(`bot${b.i} give up: ${g.error.message}`);
        return;
      }
      const r = await submit(b, roomId, pos, plan.t);
      if (r.status !== 200) throw new Error(`bot${b.i} submit ${pos}: ${r.status} ${r.body.error}`);
    };

    if (pos === 3) {
      // Concurrency: all 10 submit Connections in the same instant.
      await Promise.all(bots.map(go));
    } else {
      // Spoiler check mid-leg: half submit, then a bot that hasn't reads the leg.
      const first = bots.slice(0, 5), rest = bots.slice(5);
      for (const b of first) {
        await go(b);
        await sleep(40);
      }
      if (pos === 2) {
        const dbl = await submit(bots[0], roomId, 2, PLAN[2][0].t);
        integrity.push(['double submit rejected', dbl.status === 409, dbl.body.error]);
      }
      if (pos === 1) {
        // Five results are sealed in the database now. Give Realtime 4 seconds to
        // (wrongly) stream them to the five bots still playing.
        for (const b of rest) b.seenRows = 0;
        await sleep(4000);
        const streamed = rest.reduce((n, b) => n + (b.seenRows || 0), 0);
        check('Spoilers', 'Realtime streams no sealed result to players still racing', streamed === 0, `${streamed} rows received in 4s`);
        const { data: seen } = await bots[9].c.from('results').select('user_id, outcome, score').eq('room_id', roomId).eq('position', 1);
        const others = (seen ?? []).filter((r) => r.user_id !== bots[9].uid);
        check('Spoilers', "reading others' sealed results returns nothing", others.length === 0, `${others.length} rows visible`);
        const { data: legRow } = await bots[9].c.from('room_legs').select('revealed_at').eq('room_id', roomId).eq('position', 1).single();
        check('Spoilers', 'leg stays sealed while players are still out', legRow.revealed_at === null);
      }
      for (const b of rest) {
        await go(b);
        await sleep(40);
      }
    }


    // Wait for the reveal.
    let rows = [];
    for (let k = 0; k < 40; k++) {
      const { data } = await host.c.from('results').select('*').eq('room_id', roomId).eq('position', pos);
      rows = data ?? [];
      if (rows.length === N && rows.every((r) => r.place != null)) break;
      await sleep(250);
    }
    const leg = MAP[pos - 1];
    const exp = expectedPlaces(rows, leg.rank_by);
    const mismatches = rows.filter((r) => r.place !== exp[r.user_id] || r.points !== N - exp[r.user_id] + 1);
    check(
      'Scoring',
      `leg ${pos} ${leg.slug} by ${leg.rank_by}: every placing and point total`,
      rows.length === N && mismatches.length === 0,
      mismatches.length ? `${mismatches.length} differ` : rows.map((r) => `${bots.find((b) => b.uid === r.user_id)?.name}:${r.place}`).sort().join(' '),
    );
    if (pos === 3) {
      check('Concurrency', '10 simultaneous Connections submissions revealed cleanly', rows.length === N && rows.every((r) => r.place != null && r.outcome !== 'dnf'));
    }
  }
  for (const [name, pass, detail] of integrity) check('Integrity', name, pass, detail);

  // Scoring details worth calling out.
  const { data: all } = await host.c.from('results').select('*').eq('room_id', roomId);
  const by = (pos, i) => all.find((r) => r.position === pos && r.user_id === bots[i].uid);
  check('Scoring', 'score tie broken by time (Krillion 700 v 700)', by(1, 0).place !== by(1, 1).place, `${by(1, 0).place} v ${by(1, 1).place}`);
  check('Scoring', 'Wordle X/6 ranks below every solve, above a give-up', by(2, 6).outcome === 'failed' && by(2, 6).place > by(2, 5).place && by(2, 9).outcome === 'gave_up' && by(2, 9).place > by(2, 6).place);
  check('Scoring', 'Connections fail ranks below every solve', by(3, 4).outcome === 'failed' && by(3, 4).place > Math.max(...[0, 1, 2, 3, 5, 6, 7, 9].map((i) => by(3, i).place)));
  check('Scoring', 'Semantle: equal guesses, fewer hints wins', by(4, 0).place < by(4, 1).place && by(4, 7).place < by(4, 2).place, `10g0h=${by(4, 0).place} 10g2h=${by(4, 1).place} 8g1h=${by(4, 7).place} 8g5h=${by(4, 2).place}`);

  const { data: room } = await host.c.from('rooms').select('status, finished_at').eq('id', roomId).single();
  check('Scoring', 'room marked finished after the last reveal', room.status === 'finished' && !!room.finished_at);

  // --- Realtime + spoilers over the wire -----------------------------------
  await sleep(1500);
  const short = bots.filter((b) => b.reveals.size !== MAP.length);
  check('Realtime', `reveal events reached every bot (${MAP.length} of ${MAP.length} each)`, short.length === 0, short.map((b) => `${b.name}:${b.reveals.size}`).join(' '));
} catch (e) {
  check('Run', 'completed without errors', false, String(e.message || e));
} finally {
  for (const b of bots) b.ch && b.c.removeChannel(b.ch);
  const failed = checks.filter((c) => !c.pass);
  console.log(`\nRoom ${code}: ${checks.length - failed.length}/${checks.length} checks passed in ${Math.round((Date.now() - t0) / 1000)}s`);
  console.log(`BOT_IDS ${JSON.stringify(bots.map((b) => b.uid))}`);
  process.exit(failed.length ? 1 : 0);
}
