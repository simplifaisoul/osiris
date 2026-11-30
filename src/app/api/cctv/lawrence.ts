import { cachedSource } from '@/lib/sourceCache';
import { currentOnly } from './queensland';
import type { CctvCamera } from './types';

/**
 * OSIRIS — City of Lawrence, Kansas traffic cameras
 *
 * The city's public ArcGIS layer, keyless: about 75 cameras at its signalled
 * crossings, each with a point and a still on assets.lawrenceks.gov (800×450
 * or more, a new one every few minutes). The layer gives a camera no name, but
 * its picture's file is named for the crossing: `GEN_6th & Congressional.jpeg`.
 * KDOT's cameras (./cars-graphql) are on the highways around the city.
 *
 * About ten have stopped and keep their last picture, so the pictures' dates
 * are checked.
 */

const UA = 'OSIRIS/5.0 (+https://osirisai.live)';
export const CAMERAS_URL = 'https://services.arcgis.com/8O9UlSTnqjKptoda/arcgis/rest/services/Traffic_Cameras/FeatureServer/4/query'
  + '?where=1%3D1&outFields=FacilityID,Hyperlink&outSR=4326&f=json';
/** The only place a picture may come from. */
const IMAGE = /^https:\/\/assets\.lawrenceks\.gov\/gis\/traffic\/([^/?#]+)\.jpe?g$/i;

/** The city, padded; a row outside it is mis-geocoded. */
const BOUNDS = { minLat: 38.85, maxLat: 39.1, minLng: -95.45, maxLng: -95.1 };

/** One feature of the layer (only the fields we read). */
export interface LawrenceCameraFeature {
  attributes?: { FacilityID?: string | null; Hyperlink?: string | null } | null;
  geometry?: { x?: number | null; y?: number | null } | null;
}

/** Map one feature, or null when it has no picture or place. Exported for tests. */
export function mapLawrenceCamera(f: LawrenceCameraFeature): CctvCamera | null {
  const image = f?.attributes?.Hyperlink?.trim().replace(/ /g, '%20') ?? '';
  const file = IMAGE.exec(image)?.[1];
  const id = f?.attributes?.FacilityID?.trim();
  if (!file || !id || !/^[\w-]+$/.test(id)) return null;
  const { x: lng, y: lat } = f.geometry ?? {};
  if (typeof lat !== 'number' || typeof lng !== 'number') return null;
  if (lat < BOUNDS.minLat || lat > BOUNDS.maxLat || lng < BOUNDS.minLng || lng > BOUNDS.maxLng) return null;
  return {
    id: `lawrence-${id}`,
    lat: Math.round(lat * 1e6) / 1e6,
    lng: Math.round(lng * 1e6) / 1e6,
    name: file.replace(/%20/g, ' ').replace(/%26/g, '&').replace(/^GEN_/, '').replace(/_/g, ' ').trim() || `Lawrence camera ${id}`,
    city: 'Lawrence, Kansas',
    country: 'US',
    feed_url: image,
    source: 'City of Lawrence, KS',
  };
}

export const fetchLawrenceCameras = cachedSource('lawrence', async (): Promise<CctvCamera[]> => {
  const res = await fetch(CAMERAS_URL, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(12000) });
  if (!res.ok) throw new Error(`Lawrence cameras HTTP ${res.status}`);
  const data = await res.json();
  if (!Array.isArray(data?.features)) throw new Error('Lawrence cameras: no features');
  const seen = new Set<string>();
  const listed = (data.features as LawrenceCameraFeature[])
    .map(mapLawrenceCamera)
    .filter((c): c is CctvCamera => !!c && !seen.has(c.id) && !!seen.add(c.id));
  const cams = await currentOnly(listed);
  console.log(`[OSIRIS] Lawrence cameras: ${cams.length} current of ${listed.length}`);
  return cams;
});
