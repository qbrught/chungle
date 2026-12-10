'use client';

import { sb } from './supabase';

/**
 * Offset between this device's clock and the database's:
 * offset = server_now − (sent + received) / 2, averaged over 3 pings.
 * Server time ≈ Date.now() + offset.
 */
export async function measureOffset(pings = 3): Promise<number> {
  const samples: number[] = [];
  for (let i = 0; i < pings; i++) {
    const sent = Date.now();
    const { data, error } = await sb().rpc('server_now');
    const received = Date.now();
    if (error || !data) continue;
    samples.push(Date.parse(data as string) - (sent + received) / 2);
  }
  if (!samples.length) return 0;
  return samples.reduce((a, b) => a + b, 0) / samples.length;
}
