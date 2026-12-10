'use client';

import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;

let client: SupabaseClient | null = null;

export function sb(): SupabaseClient {
  if (!client) {
    client = createClient(url, key, {
      auth: { persistSession: true, autoRefreshToken: true, storageKey: 'chungle-auth' },
      realtime: { params: { eventsPerSecond: 20 } },
    });
  }
  return client;
}

let pending: Promise<Session> | null = null;

/** Signs in anonymously on first visit; the same user keeps their seat across reloads. */
export function ensureSession(): Promise<Session> {
  if (!pending) {
    pending = (async () => {
      const { data } = await sb().auth.getSession();
      if (data.session) return data.session;
      const res = await sb().auth.signInAnonymously();
      if (res.error || !res.data.session) {
        pending = null;
        throw new Error(
          res.error?.message?.includes('disabled')
            ? 'Sign-in is switched off on the server right now. Try again in a minute.'
            : res.error?.message || 'Could not sign in',
        );
      }
      return res.data.session;
    })();
  }
  return pending;
}

export function errorText(e: unknown): string {
  if (!e) return 'Something went wrong';
  if (typeof e === 'string') return e;
  if (e instanceof Error) return e.message;
  const m = (e as { message?: string }).message;
  return m || 'Something went wrong';
}

export async function submitResult(roomId: string, position: number, text: string) {
  const session = await ensureSession();
  const res = await fetch(`${url}/functions/v1/submit-result`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${session.access_token}`,
      apikey: key,
    },
    body: JSON.stringify({ room_id: roomId, position, text }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || 'Could not submit');
  return body as { ok: true; detail: string; elapsed_ms: number; outcome: string };
}
