import { NextResponse } from 'next/server';
import { currentStorms, stormFeatures } from '@/lib/hazards';
import { stealthFetch } from '@/lib/stealthFetch';

export const dynamic = 'force-dynamic';

/** Current tropical cyclones worldwide: track, forecast cone and positions, from GDACS. */

async function json(url: string): Promise<unknown> {
  const res = await stealthFetch(url, { signal: AbortSignal.timeout(15_000) });
  if (res.status === 204) return null;
  if (!res.ok) throw new Error(`GDACS ${res.status}`);
  return res.json();
}

export async function GET() {
  const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  const now = Date.now();
  try {
    const search = await json('https://www.gdacs.org/gdacsapi/api/events/geteventlist/SEARCH?eventlist=TC&alertlevel=Green;Orange;Red'
      + `&fromdate=${day(now - 14 * 86_400_000)}&todate=${day(now + 86_400_000)}`);
    const storms = currentStorms(search).slice(0, 12);
    const shapes = await Promise.allSettled(storms.map(async s => stormFeatures(s, await json(s.geometryUrl))));
    const features = shapes.flatMap(r => (r.status === 'fulfilled' ? r.value : []));
    if (storms.length && !features.length) throw new Error('GDACS geometry unavailable');
    return NextResponse.json({ type: 'FeatureCollection', features, storms: storms.length }, {
      headers: { 'Cache-Control': 'public, s-maxage=600, stale-while-revalidate=1200' },
    });
  } catch (error) {
    console.warn('[hazards] cyclones:', error);
    return NextResponse.json({ error: 'Cyclone data unavailable' }, { status: 502 });
  }
}
