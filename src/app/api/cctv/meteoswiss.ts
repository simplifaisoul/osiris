import { cachedSource } from '@/lib/sourceCache';
import type { CctvCamera } from './types';

/**
 * OSIRIS — MeteoSwiss's weather cameras (Switzerland)
 *
 * The Federal Office of Meteorology and Climatology watches the weather along
 * Switzerland's flight paths and over its mountain passes with about 35
 * cameras, each of which takes a 360° panorama every ten minutes. LIST_URL is
 * the network as MeteoSwiss publishes it in Switzerland's open government data
 * (free to use, with MeteoSwiss credited): every station's position in the
 * Swiss LV95 grid, and a thumbnail that names the station's camera on
 * Roundshot, the platform that hosts the pictures. PICTURES + camera +
 * '/half' is the newest panorama, 6737×1024.
 *
 * Roundshot answers that address with a redirect to the picture's own file,
 * which is named for the time it was taken. OSIRIS reads the time from the
 * redirect without following it — the file host asks crawlers to stay away —
 * and leaves out a camera whose newest panorama is older than STALE_MS.
 * Visitors' browsers follow the redirect as they load the picture.
 */

const UA = 'OSIRIS/5.0 (+https://osirisai.live)';
export const LIST_URL = 'https://data.geo.admin.ch/ch.meteoschweiz.messnetz-webcams/ch.meteoschweiz.messnetz-webcams_en.json';
export const PICTURES = 'https://backend.roundshot.com/cams/';
const STATION_PAGE = 'https://www.meteoswiss.admin.ch/services-and-publications/applications/measurement-values-and-measuring-networks.html#param=messnetz-webcams&station=';

/** A panorama comes every ten minutes; an hour without one means the camera has stopped. */
export const STALE_MS = 60 * 60 * 1000;
const CHECKS_AT_ONCE = 12;
const CHECK_BUDGET_MS = 6000;

/** Switzerland. */
const BOUNDS = { minLat: 45.75, maxLat: 47.9, minLng: 5.9, maxLng: 10.6 };

export interface MeteoSwissFeature {
  id?: unknown;
  geometry?: { coordinates?: unknown[] };
  properties?: { station_name?: unknown; description?: unknown };
}

/** Swiss LV95 grid coordinates to latitude and longitude, by swisstopo's approximate formulas (good to about a metre). */
export function lv95ToWgs84(east: number, north: number): [number, number] {
  const y = (east - 2_600_000) / 1e6;
  const x = (north - 1_200_000) / 1e6;
  const lng = 2.6779094 + 4.728982 * y + 0.791484 * y * x + 0.1306 * y * x * x - 0.0436 * y ** 3;
  const lat = 16.9023892 + 3.238272 * x - 0.270978 * y * y - 0.002528 * x * x - 0.0447 * y * y * x - 0.014 * x ** 3;
  return [(lat * 100) / 36, (lng * 100) / 36];
}

const round = (n: number) => Math.round(n * 1e5) / 1e5;

/** Map one station, or null when it has no camera or no place in Switzerland. Exported for tests. */
export function mapMeteoSwissCamera(f: MeteoSwissFeature): CctvCamera | null {
  const station = typeof f?.id === 'string' ? f.id : '';
  if (!/^[A-Z0-9]{2,5}$/.test(station)) return null;
  const description = typeof f.properties?.description === 'string' ? f.properties.description : '';
  const camera = /roundshot\.com\/cams\/([0-9a-f]{32})\//.exec(description)?.[1];
  const [east, north] = f.geometry?.coordinates ?? [];
  if (!camera || typeof east !== 'number' || typeof north !== 'number') return null;
  const [lat, lng] = lv95ToWgs84(east, north);
  if (lat < BOUNDS.minLat || lat > BOUNDS.maxLat || lng < BOUNDS.minLng || lng > BOUNDS.maxLng) return null;
  const name = typeof f.properties?.station_name === 'string' ? f.properties.station_name.trim() : '';
  return {
    id: `meteoswiss-${station.toLowerCase()}`,
    lat: round(lat),
    lng: round(lng),
    name: `${name || station} panorama`,
    city: name || station,
    country: 'Switzerland',
    feed_url: `${PICTURES}${camera}/half`,
    external_url: `${STATION_PAGE}${station}`,
    source: 'MeteoSwiss',
  };
}

/** When the picture a Roundshot redirect points at was taken, or null when the address does not say. Exported for tests. */
export function takenAt(location: string): number | null {
  const m = /\/(\d{4})-(\d{2})-(\d{2})\/(\d{2})-(\d{2})-(\d{2})\//.exec(location);
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]) : null;
}

/**
 * Whether a camera's newest panorama is current. A camera Roundshot no longer
 * knows is not; a check that fails on our side, or a redirect that does not
 * carry a time, says nothing about the camera, so it keeps its place.
 */
async function isCurrent(cam: CctvCamera, now: number): Promise<boolean> {
  try {
    const res = await fetch(cam.feed_url!, { method: 'HEAD', redirect: 'manual', headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(3000) });
    if (res.status === 404 || res.status === 410) return false;
    const at = takenAt(res.headers.get('location') ?? '');
    return at === null || now - at < STALE_MS;
  } catch {
    return true;
  }
}

/** The cameras whose newest panorama is current, checked CHECKS_AT_ONCE at a time for at most CHECK_BUDGET_MS. */
async function currentOnly(cams: CctvCamera[], now: number): Promise<CctvCamera[]> {
  const keep = cams.map(() => true);
  const deadline = Date.now() + CHECK_BUDGET_MS;
  let next = 0;
  const worker = async () => {
    while (next < cams.length && Date.now() < deadline) {
      const i = next++;
      keep[i] = await isCurrent(cams[i], now);
    }
  };
  await Promise.all(Array.from({ length: Math.min(CHECKS_AT_ONCE, cams.length) }, worker));
  return cams.filter((_, i) => keep[i]);
}

export const fetchMeteoSwissCameras = cachedSource('meteoswiss', async (): Promise<CctvCamera[]> => {
  const res = await fetch(LIST_URL, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`MeteoSwiss cameras HTTP ${res.status}`);
  const data = await res.json();
  if (!Array.isArray(data?.features)) throw new Error('MeteoSwiss cameras: no features');
  const listed = (data.features as MeteoSwissFeature[]).map(mapMeteoSwissCamera).filter((c): c is CctvCamera => !!c);
  const cams = await currentOnly(listed, Date.now());
  console.log(`[OSIRIS] MeteoSwiss weather cameras: ${cams.length} current of ${listed.length}`);
  return cams;
});
