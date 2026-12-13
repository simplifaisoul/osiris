import { NextResponse } from 'next/server';
import { launchFeatures } from '@/lib/explore';

export const dynamic = 'force-dynamic';

/**
 * Upcoming and recent rocket launches from Launch Library 2 (The Space Devs).
 * Its keyless limit is small (15 requests an hour), so one answer is kept and shared.
 */

const BASE = 'https://ll.thespacedevs.com/2.3.0/launches';
const TTL_MS = 30 * 60_000;
let cached: { at: number; features: ReturnType<typeof launchFeatures> } | null = null;

async function json(path: string): Promise<unknown> {
  const res = await fetch(`${BASE}/${path}`, { signal: AbortSignal.timeout(20_000), cache: 'no-store' });
  if (!res.ok) throw new Error(`Launch Library ${res.status}`);
  return res.json();
}

export async function GET() {
  try {
    if (!cached || Date.now() - cached.at > TTL_MS) {
      const [next, past] = await Promise.all([json('upcoming/?limit=40'), json('previous/?limit=15')]);
      const features = [...launchFeatures(past, false), ...launchFeatures(next, true)];
      if (!features.length) throw new Error('No launches returned');
      cached = { at: Date.now(), features };
    }
  } catch (error) {
    console.warn('[explore] launches:', error);
    if (!cached) return NextResponse.json({ error: 'Launch data unavailable' }, { status: 502 });
  }
  return NextResponse.json({ type: 'FeatureCollection', features: cached.features }, {
    headers: { 'Cache-Control': 'public, s-maxage=1800, stale-while-revalidate=7200' },
  });
}
