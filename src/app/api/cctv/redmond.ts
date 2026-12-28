import { cachedSource } from '@/lib/sourceCache';
import { currentOnly } from './queensland';
import type { CctvCamera } from './types';

/**
 * OSIRIS — Redmond, Washington (City of Redmond traffic cameras)
 *
 * The city's own 70 intersection cameras, from the map service its traffic
 * page loads, keyless. About fifty of them are 1920×1080 or 3840×2160, with a
 * new picture every minute or so. The neighbouring state, county and
 * Kirkland cameras are other layers' (see ./king-county).
 */

const UA = 'OSIRIS/5.0 (+https://osirisai.live)';
export const LIST_URL = 'https://gis.redmond.gov/arcgis/rest/services/Traffic/Cameras/MapServer/0/query'
  + '?where=1%3D1&outFields=TCID,Description,ImagePath,d_CameraStatus,d_Published&outSR=4326&f=json';
export const PAGE_URL = 'https://gis.redmond.gov/traffic/';
/** Pictures come every minute; three hours without one means the camera has stopped. */
export const STALE_MS = 3 * 60 * 60_000;

export interface RedmondRow {
  attributes?: { TCID?: number; Description?: string; ImagePath?: string; d_CameraStatus?: string; d_Published?: string };
  geometry?: { x?: number; y?: number };
}

/** Map one row of the service, or null when it is switched off or has no picture. Exported for tests. */
export function mapRedmondCamera({ attributes: a, geometry: g }: RedmondRow): CctvCamera | null {
  if (!a?.TCID || a.d_CameraStatus !== 'Enabled' || a.d_Published !== 'Yes') return null;
  if (!/^https:\/\/gis\.redmond\.gov\/traffic\/tcimages\/\d+\.jpg$/.test(a.ImagePath ?? '')) return null;
  if (typeof g?.x !== 'number' || typeof g.y !== 'number') return null;
  return {
    id: `redmond-${a.TCID}`,
    lat: Math.round(g.y * 1e6) / 1e6,
    lng: Math.round(g.x * 1e6) / 1e6,
    name: a.Description?.trim() || `Redmond camera ${a.TCID}`,
    city: 'Redmond',
    country: 'US',
    feed_url: a.ImagePath,
    external_url: PAGE_URL,
    source: 'City of Redmond',
  };
}

export const fetchRedmondCameras = cachedSource('redmond', async (): Promise<CctvCamera[]> => {
  const res = await fetch(LIST_URL, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error(`Redmond cameras HTTP ${res.status}`);
  const data = await res.json();
  if (!Array.isArray(data?.features)) throw new Error('Redmond cameras: no features');
  const listed = (data.features as RedmondRow[]).map(mapRedmondCamera).filter((c): c is CctvCamera => !!c);
  const cams = await currentOnly(listed, Date.now(), undefined, { staleMs: STALE_MS });
  console.log(`[OSIRIS] Redmond cameras: ${cams.length} current of ${listed.length}`);
  return cams;
});
