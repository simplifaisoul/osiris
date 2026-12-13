import { NextResponse, type NextRequest } from 'next/server';
import { parseBbox } from '@/lib/hazards';

export const dynamic = 'force-dynamic';

/** One map tile of NOAA nowCOAST lightning strike density (15-minute, Americas and Pacific). */

const WMS = 'https://nowcoast.noaa.gov/geoserver/observations/lightning_detection/ows';

export async function GET(request: NextRequest) {
  const bbox = parseBbox(request.nextUrl.searchParams.get('bbox'));
  if (!bbox) return NextResponse.json({ error: 'Bad tile' }, { status: 400 });
  const query = new URLSearchParams({
    service: 'WMS', version: '1.1.1', request: 'GetMap', layers: 'ldn_lightning_strike_density',
    styles: 'lightning_density', srs: 'EPSG:3857', bbox, width: '256', height: '256',
    format: 'image/png', transparent: 'true',
  });
  try {
    const res = await fetch(`${WMS}?${query}`, { signal: AbortSignal.timeout(15_000), cache: 'no-store' });
    // WMS reports errors as XML with status 200.
    if (!res.ok || !res.headers.get('content-type')?.startsWith('image/png')) throw new Error(`nowCOAST ${res.status}`);
    return new NextResponse(await res.arrayBuffer(), {
      headers: { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=300, s-maxage=600' },
    });
  } catch (error) {
    console.warn('[hazards] lightning:', error);
    return NextResponse.json({ error: 'Lightning data unavailable' }, { status: 502 });
  }
}
