import { cachedSource } from '@/lib/sourceCache';
import { currentOnly } from './queensland';
import type { CctvCamera } from './types';

/**
 * OSIRIS — Beaufort County, South Carolina traffic cameras
 *
 * The list the county's camera page reads (apps.beaufortcountysc.gov/traffic-cameras),
 * keyless: about 78 cameras on US 278, US 21 and SC 170 around Beaufort,
 * Bluffton and Hilton Head, each with a point and a name. The stills are in
 * the county's public bucket, where its GIS layer points: 1280×720 or
 * 1920×1080, a new one every few seconds. SCDOT's cameras (./southcarolina)
 * are the state's, on the interstates.
 */

const UA = 'OSIRIS/5.0 (+https://osirisai.live)';
export const CAMERAS_URL = 'https://apps.beaufortcountysc.gov/traffic-cameras/js/getCamerasJSON.php';
const IMAGE_BASE = 'https://s3.us-east-1.wasabisys.com/itms/';

/** The county and its neighbours, padded; a row outside it is mis-geocoded. */
const BOUNDS = { minLat: 31.95, maxLat: 33.0, minLng: -81.4, maxLng: -80.3 };

/** One row of getCamerasJSON (only the fields we read). */
export interface BeaufortCameraRow {
  cameraID?: string | null;
  cameraDesc?: string | null;
  imageURL?: string | null;
  Lat?: string | number | null;
  Lon?: string | number | null;
  display?: string | number | null;
}

/** Map one row, or null when it is switched off or has no place or picture. Exported for tests. */
export function mapBeaufortCamera(r: BeaufortCameraRow): CctvCamera | null {
  const id = r?.cameraID?.trim();
  const file = r?.imageURL?.trim() ?? '';
  if (!id || !/^\d{1,4}$/.test(id) || !/^[\w-]+\.jpe?g$/i.test(file) || String(r.display) !== '1') return null;
  const lat = Number(r.Lat || NaN);
  const lng = Number(r.Lon || NaN);
  if (!(lat > BOUNDS.minLat && lat < BOUNDS.maxLat && lng > BOUNDS.minLng && lng < BOUNDS.maxLng)) return null;
  return {
    id: `beaufort-${id}`,
    lat,
    lng,
    name: r.cameraDesc?.replace(/\s+/g, ' ').trim() || `Beaufort County camera ${id}`,
    city: 'Beaufort County, South Carolina',
    country: 'US',
    feed_url: `${IMAGE_BASE}${file}`,
    source: 'Beaufort County, SC',
  };
}

export const fetchBeaufortCameras = cachedSource('beaufort', async (): Promise<CctvCamera[]> => {
  const res = await fetch(CAMERAS_URL, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(12000) });
  if (!res.ok) throw new Error(`Beaufort County cameras HTTP ${res.status}`);
  const data = await res.json();
  const rows: BeaufortCameraRow[] = Array.isArray(data?.cameras) ? data.cameras : [];
  if (!rows.length) throw new Error('Beaufort County cameras: no list');
  const seen = new Set<string>();
  const listed = rows
    .map(mapBeaufortCamera)
    .filter((c): c is CctvCamera => !!c && !seen.has(c.id) && !!seen.add(c.id));
  // A camera that has stopped keeps its last picture online; it is left out.
  const cams = await currentOnly(listed);
  console.log(`[OSIRIS] Beaufort County cameras: ${cams.length} current of ${listed.length}`);
  return cams;
});
