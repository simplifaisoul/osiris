import { NextResponse } from 'next/server';
import sharp from 'sharp';
import { TILE, gridFromGfs, renderTileRGBA } from '@/lib/temperature-field';
import { decodeGrib2, gfsRuns, gfsUrl } from '@/lib/wind-field';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * OSIRIS — Temperature layer tiles: /api/temperature/tile?z=&x=&y=
 *
 * A coloured 256 px PNG of current 2 m air temperature. The data is one global
 * 1° NOAA GFS file from NOMADS (public, no key), the same source as the Wind
 * layer, fetched once and shared by every tile for TTL_MS.
 */

const TTL_MS = 60 * 60 * 1000;
const FETCH_TIMEOUT = 30_000;
const MAX_Z = 8;
const HOUR = 3600_000;

type Cached = { values: Float32Array; at: number };
let cached: Cached | null = null;
let inflight: Promise<Cached> | null = null;

/** The forecast for now from the newest GFS run that NOMADS has. */
async function build(): Promise<Cached> {
  const now = Date.now();
  for (const cycle of gfsRuns(now)) {
    // The 1° files come every three forecast hours.
    const fh = Math.round((now - cycle) / (3 * HOUR)) * 3;
    const url = gfsUrl(cycle, fh).replace(/var_UGRD.*$/, 'var_TMP=on&lev_2_m_above_ground=on');
    const res = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT), cache: 'no-store' });
    // Not posted yet: try the run before.
    if (res.status === 403 || res.status === 404) continue;
    if (!res.ok) throw new Error(`NOMADS ${res.status}`);
    const field = decodeGrib2(new Uint8Array(await res.arrayBuffer())).find(f => f.category === 0 && f.parameter === 0);
    if (!field) throw new Error('No temperature in the GFS file');
    return { values: gridFromGfs(field), at: now };
  }
  throw new Error('No GFS run available');
}

/** Fresh grid if we have one; else fetch (once, however many tiles ask); else the stale one. */
async function getGrid(): Promise<Cached> {
  if (cached && Date.now() - cached.at < TTL_MS) return cached;
  inflight ??= build()
    .then(g => (cached = g))
    .finally(() => { inflight = null; });
  try {
    return await inflight;
  } catch (e) {
    if (cached) return cached;
    throw e;
  }
}

function int(raw: string | null): number | null {
  return raw !== null && /^\d{1,3}$/.test(raw) ? Number(raw) : null;
}

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const z = int(q.get('z'));
  const x = int(q.get('x'));
  const y = int(q.get('y'));
  if (z === null || x === null || y === null || z > MAX_Z || x >= 2 ** z || y >= 2 ** z) {
    return NextResponse.json({ error: 'Bad tile' }, { status: 400 });
  }
  try {
    const { values, at } = await getGrid();
    const rgba = renderTileRGBA(values, z, x, y);
    const png = await sharp(Buffer.from(rgba.buffer, rgba.byteOffset, rgba.byteLength), {
      raw: { width: TILE, height: TILE, channels: 4 },
    }).png({ compressionLevel: 6 }).toBuffer();
    return new NextResponse(new Uint8Array(png), {
      headers: {
        'Content-Type': 'image/png',
        'Cache-Control': 'public, s-maxage=1800, stale-while-revalidate=3600',
        'X-Temperature-Updated': new Date(at).toISOString(),
      },
    });
  } catch (error) {
    console.error('[OSIRIS] temperature tile error:', error);
    return NextResponse.json({ error: 'Temperature data unavailable' }, { status: 503 });
  }
}
