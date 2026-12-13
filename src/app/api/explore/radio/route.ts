import { NextResponse } from 'next/server';
import { radioFeatures } from '@/lib/explore';

export const dynamic = 'force-dynamic';

/** Popular geolocated internet radio stations from the Radio Browser directory. */

const MIRRORS = ['de1', 'de2', 'nl1'];
const QUERY = 'has_geo_info=true&hidebroken=true&is_https=true&order=clickcount&reverse=true&limit=4000';

export async function GET() {
  for (const mirror of MIRRORS) {
    try {
      const res = await fetch(`https://${mirror}.api.radio-browser.info/json/stations/search?${QUERY}`, {
        headers: { 'User-Agent': 'AegisMartin/1.0' },
        signal: AbortSignal.timeout(15_000),
        cache: 'no-store',
      });
      if (!res.ok) throw new Error(`Radio Browser ${res.status}`);
      const features = radioFeatures(await res.json());
      if (!features.length) throw new Error('No stations returned');
      return NextResponse.json({ type: 'FeatureCollection', features }, {
        headers: { 'Cache-Control': 'public, s-maxage=21600, stale-while-revalidate=86400' },
      });
    } catch (error) {
      console.warn(`[explore] radio (${mirror}):`, error);
    }
  }
  return NextResponse.json({ error: 'Radio directory unavailable' }, { status: 502 });
}
