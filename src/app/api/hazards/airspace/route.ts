import { NextResponse } from 'next/server';
import { airspaceFeatures, type Feature } from '@/lib/hazards';

export const dynamic = 'force-dynamic';

/** US prohibited and restricted airspace from the FAA's public feature service. Informational only. */

const URL_BASE = 'https://services6.arcgis.com/ssFJjBXIUyZDrSYZ/arcgis/rest/services/Special_Use_Airspace/FeatureServer/0/query';
const MAX_PAGES = 5;

export async function GET() {
  try {
    const features: Feature[] = [];
    let offset = 0;
    for (let page = 0; page < MAX_PAGES; page++) {
      const query = new URLSearchParams({
        where: "TYPE_CODE IN ('P','R')",
        outFields: 'NAME,TYPE_CODE,UPPER_VAL,UPPER_UOM,UPPER_CODE,LOWER_VAL,LOWER_UOM,LOWER_CODE,TIMESOFUSE',
        maxAllowableOffset: '0.001',
        outSR: '4326',
        f: 'geojson',
        resultOffset: String(offset),
      });
      const res = await fetch(`${URL_BASE}?${query}`, { signal: AbortSignal.timeout(20_000), cache: 'no-store' });
      if (!res.ok) throw new Error(`FAA ${res.status}`);
      const body = await res.json();
      features.push(...airspaceFeatures(body));
      const more = body?.exceededTransferLimit === true || body?.properties?.exceededTransferLimit === true;
      if (!more || !body.features?.length) break;
      offset += body.features.length;
    }
    if (!features.length) throw new Error('No airspace returned');
    return NextResponse.json({ type: 'FeatureCollection', features }, {
      headers: { 'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400' },
    });
  } catch (error) {
    console.warn('[hazards] airspace:', error);
    return NextResponse.json({ error: 'Airspace data unavailable' }, { status: 502 });
  }
}
