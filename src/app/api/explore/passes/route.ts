import { NextResponse } from 'next/server';
import { nextPasses } from '@/lib/passes';

export const dynamic = 'force-dynamic';

/** The next passes of a few well-known satellites over ?lat=&lng=. */

const SATELLITES = [
  { id: 25544, name: 'International Space Station' },
  { id: 48274, name: 'Tiangong (China)' },
  { id: 20580, name: 'Hubble Telescope' },
];

type Tle = { name: string; line1: string; line2: string };

const get = (url: string) => fetch(url, { signal: AbortSignal.timeout(12_000), cache: 'no-store' });

async function tle(id: number, name: string): Promise<Tle> {
  try {
    const res = await get(`https://celestrak.org/NORAD/elements/gp.php?CATNR=${id}&FORMAT=tle`);
    const lines = res.ok ? (await res.text()).split('\n').map(l => l.trim()) : [];
    const line1 = lines.find(l => l.startsWith('1 '));
    const line2 = lines.find(l => l.startsWith('2 '));
    if (line1 && line2) return { name, line1, line2 };
  } catch { /* try the second source */ }
  const res = await get(`https://db.satnogs.org/api/tle/?format=json&norad_cat_id=${id}`);
  if (!res.ok) throw new Error(`SatNOGS ${res.status}`);
  const [first] = (await res.json()) as { tle1?: string; tle2?: string }[];
  if (!first?.tle1 || !first.tle2) throw new Error(`No elements for ${id}`);
  return { name, line1: first.tle1, line2: first.tle2 };
}

/** Elements change slowly, so one answer serves for a few hours. */
let cached: { at: number; satellites: Tle[] } | null = null;

async function elements(): Promise<Tle[]> {
  if (cached && Date.now() - cached.at < 6 * 3_600_000) return cached.satellites;
  const results = await Promise.allSettled(SATELLITES.map(s => tle(s.id, s.name)));
  const satellites = results.flatMap(r => (r.status === 'fulfilled' ? [r.value] : []));
  if (satellites.length) cached = { at: Date.now(), satellites };
  return satellites.length ? satellites : cached?.satellites ?? [];
}

export async function GET(request: Request) {
  const query = new URL(request.url).searchParams;
  const lat = Number(query.get('lat') || NaN), lng = Number(query.get('lng') || NaN);
  if (!(Math.abs(lat) <= 90 && Math.abs(lng) <= 180)) {
    return NextResponse.json({ error: 'lat and lng are required' }, { status: 400 });
  }
  const satellites = await elements();
  if (!satellites.length) return NextResponse.json({ error: 'Orbit data unavailable' }, { status: 502 });
  const passes = satellites
    .flatMap(s => nextPasses(s.line1, s.line2, lat, lng).map(p => ({ ...p, name: s.name })))
    .sort((a, b) => a.start.getTime() - b.start.getTime())
    .slice(0, 12);
  return NextResponse.json({ passes }, { headers: { 'Cache-Control': 'public, s-maxage=300' } });
}
