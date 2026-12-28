import { cachedSource } from '@/lib/sourceCache';
import { currentOnly } from './queensland';
import type { CctvCamera } from './types';

/**
 * OSIRIS — Cumbria, England (Cumberland Council's weather cameras)
 *
 * About 35 roadside weather stations with a camera, from the Lake District's
 * passes to the M6 at Shap: keyless stills, 640×480, renewed every ten to
 * twenty minutes. The council's page carries every station's name and position
 * for its own map; a station's picture is named after its number. No terms of
 * reuse are stated.
 *
 * Ayside has Torver's position on the page, 11 km away, so it is put on the
 * A590 at Ayside. Settle is North Yorkshire's, and in ./north-yorkshire.
 */

const UA = 'OSIRIS/5.0 (+https://osirisai.live)';
export const PAGE = 'https://www.cumberland.gov.uk/parking-roads-and-transport/streets-roads-and-pavements/weather-cameras';
const PICTURES = 'https://www.cumberland.gov.uk/sites/default/files/weather/vaisalacamera';
/** Cumbria and its edges, padded. */
const BOUNDS = { minLat: 53.95, maxLat: 55.25, minLng: -3.75, maxLng: -2.0 };
const SETTLE = '108';
const MOVED: Record<string, [number, number]> = { '8451': [54.246014, -2.930621] };

export interface CumbriaStation { id?: string; name?: string; lat?: number; lng?: number }

/** The stations in the page's map. Exported for tests. */
export function readStations(html: string): CumbriaStation[] {
  const json = /data-stations='([^']*)'/.exec(html)?.[1];
  const stations = json ? JSON.parse(json) : null;
  return Array.isArray(stations) ? stations : [];
}

/** Map one station, or null when it has no usable number, name or place. Exported for tests. */
export function mapStation(s: CumbriaStation): CctvCamera | null {
  const id = String(s.id ?? '');
  const name = s.name?.trim();
  const [lat, lng] = (Object.hasOwn(MOVED, id) ? MOVED[id] : [s.lat, s.lng]) as [unknown, unknown];
  if (!/^\d{1,6}$/.test(id) || id === SETTLE || !name || typeof lat !== 'number' || typeof lng !== 'number') return null;
  if (!(lat > BOUNDS.minLat && lat < BOUNDS.maxLat && lng > BOUNDS.minLng && lng < BOUNDS.maxLng)) return null;
  return {
    id: `cumbria-${id}`,
    lat: Math.round(lat * 1e6) / 1e6,
    lng: Math.round(lng * 1e6) / 1e6,
    name,
    city: 'Cumbria',
    country: 'United Kingdom',
    feed_url: `${PICTURES}${id}_0.jpg`,
    external_url: `${PAGE}?station=${id}`,
    source: 'Cumberland Council',
  };
}

export const fetchCumbriaCameras = cachedSource('cumbria', async (): Promise<CctvCamera[]> => {
  const res = await fetch(PAGE, { headers: { 'User-Agent': UA, Accept: 'text/html' }, signal: AbortSignal.timeout(6000) });
  if (!res.ok) throw new Error(`Cumbria cameras HTTP ${res.status}`);
  const listed = readStations(await res.text()).map(mapStation).filter((c): c is CctvCamera => !!c);
  if (!listed.length) throw new Error('Cumbria cameras: no stations on the page');
  const cams = await currentOnly(listed);
  console.log(`[OSIRIS] Cumbria cameras: ${cams.length} current of ${listed.length}`);
  return cams;
});
