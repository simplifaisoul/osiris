import { NextResponse } from 'next/server';
import { OSIRIS_UA } from '@/lib/httpJson';
import { readSsnPage, SSN_PAGE, type SsnQuake } from '@/lib/ssn-quakes';

export const dynamic = 'force-dynamic';

/**
 * OSIRIS — Mexico's earthquakes from its Servicio Sismológico Nacional (UNAM),
 * which the USGS feed mostly leaves out: the last day, M2.5 and up.
 * Read here rather than in the browser: SSN serves plain HTTP only, and this
 * way it sees one request every few minutes instead of one per visitor.
 */

const TTL_MS = 3 * 60 * 1000;
const MAX_CHARS = 2_000_000;
const DAY = 86_400_000;

let cached: { quakes: SsnQuake[]; expiresAt: number } | null = null;
let pending: Promise<void> | null = null;

async function refresh() {
  try {
    const res = await fetch(SSN_PAGE, {
      signal: AbortSignal.timeout(10_000),
      cache: 'no-store',
      headers: { 'User-Agent': OSIRIS_UA },
    });
    if (!res.ok) throw new Error(`SSN ${res.status}`);
    const html = await res.text();
    if (html.length > MAX_CHARS) throw new Error('SSN page too large');
    if (!html.includes('epiData')) throw new Error('SSN page has no earthquake lists');
    cached = { quakes: readSsnPage(html), expiresAt: Date.now() + TTL_MS };
  } catch (e) {
    console.warn('[OSIRIS] ssn:', e instanceof Error ? e.message : e);
    // Keep the last list, and give SSN a full interval before asking again.
    cached = { quakes: cached?.quakes ?? [], expiresAt: Date.now() + TTL_MS };
  }
}

export async function GET() {
  if (!cached || Date.now() > cached.expiresAt) {
    // Requests that arrive while SSN is being read wait for that one read.
    pending ??= refresh().finally(() => { pending = null; });
    await pending;
  }
  const since = Date.now() - DAY;
  const earthquakes = (cached?.quakes ?? []).filter(q => q.time >= since);
  return NextResponse.json({ earthquakes }, { headers: { 'Cache-Control': 'public, max-age=120' } });
}
