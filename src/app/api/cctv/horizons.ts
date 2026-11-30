import { cachedSource } from '@/lib/sourceCache';
import { currentOnly } from './queensland';
import type { CctvCamera } from './types';

/**
 * OSIRIS — Horizons Regional Council cameras (Manawatū-Whanganui, New Zealand)
 *
 * The council's own webcams, from its public ArcGIS layer (keyless): about 35
 * at rivers, floodgates, drains and beaches from Taumaranui to Foxton. The
 * stills are on www.horizons.govt.nz, 1280×960 to 3840×2160, a new one every
 * few minutes. The layer also links NZTA's and GeoNet's cameras; only the
 * council's own pictures are taken.
 *
 * Decommissioned cameras stay in the layer unpublished, and one that has
 * stopped keeps its last picture, so the pictures' dates are checked.
 */

const UA = 'OSIRIS/5.0 (+https://osirisai.live)';
export const CAMERAS_URL = 'https://services1.arcgis.com/VuN78wcRdq1Oj69W/arcgis/rest/services/Webcams_Feed/FeatureServer/0/query'
  + '?where=Published%3D1&outFields=WebcamID,Name,Link&outSR=4326&f=json';
/** The only place a picture may come from. About half the links have three slashes after the scheme. */
const IMAGE = /^https:\/{2,3}www\.horizons\.govt\.nz\/media\/webcam\/([\w.-]+\.jpe?g)(?:\?|$)/i;

/** The region, padded; a row outside it is mis-geocoded. */
const BOUNDS = { minLat: -41.2, maxLat: -38.4, minLng: 174.6, maxLng: 177.0 };

/** One feature of the layer (only the fields we read). */
export interface HorizonsCameraFeature {
  attributes?: { WebcamID?: number | null; Name?: string | null; Link?: string | null } | null;
  geometry?: { x?: number | null; y?: number | null } | null;
}

/** Map one feature, or null when it is not one of the council's or has no place. Exported for tests. */
export function mapHorizonsCamera(f: HorizonsCameraFeature): CctvCamera | null {
  const file = IMAGE.exec(f?.attributes?.Link?.trim() ?? '')?.[1];
  if (!file) return null;
  const { x: lng, y: lat } = f.geometry ?? {};
  if (typeof lat !== 'number' || typeof lng !== 'number') return null;
  if (lat < BOUNDS.minLat || lat > BOUNDS.maxLat || lng < BOUNDS.minLng || lng > BOUNDS.maxLng) return null;
  return {
    // The picture's name is the stable id: two rows have none of their own, and two share one picture.
    id: `horizons-${file.replace(/(_latest_photo)?\.jpe?g$/i, '')}`,
    lat: Math.round(lat * 1e6) / 1e6,
    lng: Math.round(lng * 1e6) / 1e6,
    name: f.attributes?.Name?.replace(/\s+/g, ' ').replace(/ ?- ?/g, ' - ').trim() || 'Horizons camera',
    city: 'Manawatū-Whanganui',
    country: 'New Zealand',
    feed_url: `https://www.horizons.govt.nz/media/webcam/${file}`,
    source: 'Horizons Regional Council',
  };
}

export const fetchHorizonsCameras = cachedSource('horizons', async (): Promise<CctvCamera[]> => {
  const res = await fetch(CAMERAS_URL, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(12000) });
  if (!res.ok) throw new Error(`Horizons cameras HTTP ${res.status}`);
  const data = await res.json();
  if (!Array.isArray(data?.features)) throw new Error('Horizons cameras: no features');
  const seen = new Set<string>();
  const listed = (data.features as HorizonsCameraFeature[])
    .map(mapHorizonsCamera)
    .filter((c): c is CctvCamera => !!c && !seen.has(c.id) && !!seen.add(c.id));
  const cams = await currentOnly(listed);
  console.log(`[OSIRIS] Horizons cameras: ${cams.length} current of ${listed.length}`);
  return cams;
});
