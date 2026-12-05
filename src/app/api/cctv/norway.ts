import { cachedSource } from '@/lib/sourceCache';
import type { CctvCamera } from './types';

/**
 * OSIRIS — Norway's road cameras (Statens vegvesen, the Norwegian Public Roads
 * Administration).
 *
 * About 920 cameras on mountain passes, ferry quays and the busier roads,
 * published under the Norwegian Licence for Open Government Data (NLOD). The
 * administration's open map server answers the camera list as GeoJSON without
 * a key (WFS layer datex_3_1:CctvSimple_v2); each row carries the camera's
 * place, what it looks towards, its road and the address of its current
 * picture on kamera.atlas.vegvesen.no (800×600, renewed about every minute).
 *
 * Most sites carry one camera, some two to four facing different ways, all at
 * one spot; the map shows one per site, as it does for Alaska's. A camera the
 * list marks as out of order (`videoOrImagesUnavailableDueToCameraFault`, about
 * 30 at a time) is left out.
 */

const UA = 'OSIRIS/5.0 (+https://osirisai.live)';
export const LIST_URL =
  'https://ogckart-sn1.atlas.vegvesen.no/wfs?service=wfs&version=2.0.0&request=GetFeature' +
  '&typeNames=datex_3_1:CctvSimple_v2&outputFormat=application/json&srsName=EPSG:4326';

/** Mainland Norway, padded; a row outside it is misplaced. */
const BOUNDS = { minLat: 57.8, maxLat: 71.4, minLng: 4.4, maxLng: 31.3 };
const PICTURE = /^https:\/\/kamera\.atlas\.vegvesen\.no\/api\/images\/[\w-]{1,40}$/;

/** One feature of the layer (only the fields we read). */
export interface NorwayCameraFeature {
  geometry?: { coordinates?: number[] | null } | null;
  properties?: {
    CAMERA_ID?: string | null;
    DESCRIPTION?: string | null;
    ORIENTATION_DESCRIPTION?: string | null;
    STATUS_STILL_IMAGE_AVAILABILITY?: string | null;
    STILL_IMAGE_URL?: string | null;
    ROAD_NUMBER?: string | null;
  } | null;
}

const clean = (s: string | null | undefined) => s?.replace(/\s+/g, ' ').trim() ?? '';

/** "E6", "R15", "F17" → "E6", "Rv 15", "Fv 17": how Norwegian road signs and maps write them. */
export function roadLabel(road: string | null | undefined): string {
  const r = clean(road);
  const m = /^([RF])(\d+)$/.exec(r);
  return m ? `${m[1] === 'R' ? 'Rv' : 'Fv'} ${m[2]}` : r;
}

/** Map one feature, or null when it is out of order or has no place or picture. Exported for tests. */
export function mapNorwayCamera(f: NorwayCameraFeature): CctvCamera | null {
  const p = f?.properties;
  const id = clean(p?.CAMERA_ID);
  const picture = clean(p?.STILL_IMAGE_URL);
  if (!/^[\w-]{1,40}$/.test(id) || !PICTURE.test(picture)) return null;
  if (p?.STATUS_STILL_IMAGE_AVAILABILITY !== 'videoOrImagesAvailable') return null;
  const [lng, lat] = f.geometry?.coordinates ?? [];
  if (typeof lat !== 'number' || typeof lng !== 'number') return null;
  if (lat < BOUNDS.minLat || lat > BOUNDS.maxLat || lng < BOUNDS.minLng || lng > BOUNDS.maxLng) return null;
  const place = clean(p?.DESCRIPTION);
  const towards = clean(p?.ORIENTATION_DESCRIPTION);
  return {
    id: `no-svv-${id}`,
    lat: Math.round(lat * 1e6) / 1e6,
    lng: Math.round(lng * 1e6) / 1e6,
    name: (place && towards && towards !== place ? `${place}, towards ${towards}` : place || towards) || `Road camera ${id}`,
    city: roadLabel(p?.ROAD_NUMBER) || 'Norway',
    country: 'Norway',
    feed_url: picture,
    source: 'Statens vegvesen',
  };
}

/** One camera per spot: the first, by camera id, of those standing at the same point. Exported for tests. */
export function onePerSite(cams: CctvCamera[]): CctvCamera[] {
  const bySpot = new Map<string, CctvCamera>();
  for (const cam of [...cams].sort((a, b) => a.id.localeCompare(b.id))) {
    const spot = `${cam.lat},${cam.lng}`;
    if (!bySpot.has(spot)) bySpot.set(spot, cam);
  }
  return [...bySpot.values()];
}

export const fetchNorwayCameras = cachedSource('norway', async (): Promise<CctvCamera[]> => {
  const res = await fetch(LIST_URL, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`Statens vegvesen cameras HTTP ${res.status}`);
  const data = await res.json();
  if (!Array.isArray(data?.features)) throw new Error('Statens vegvesen cameras: no features');
  const listed = (data.features as NorwayCameraFeature[]).map(mapNorwayCamera).filter((c): c is CctvCamera => !!c);
  const cams = onePerSite(listed);
  console.log(`[OSIRIS] Norway cameras — Statens vegvesen: ${cams.length} sites from ${listed.length} working cameras`);
  return cams;
});
