import { cachedSource } from '@/lib/sourceCache';
import { currentOnly } from './queensland';
import type { CctvCamera } from './types';

/**
 * OSIRIS — City of Tallinn cameras (ristmikud.tallinn.ee)
 *
 * The city's crossing cameras, about 240, and the 20 at its park-and-ride
 * lots. The city's public GIS has both as layers of its transport map,
 * keyless, with each camera's name, point and number; the camera site keeps
 * the current picture at one address, `/last/cam<number>.jpg`, renewed every
 * second or two, mostly 1280×720.
 *
 * A camera the site cannot reach shows a card, "NB! Ühendus kaameraga puudub",
 * and one that has stopped keeps its last picture. Neither is renewed, so a
 * picture older than STALE_MS is left out. (The site writes the card over every
 * camera when it restarts, about every three hours, and replaces it within a
 * minute or two, so the card alone says nothing.)
 *
 * Transpordiamet's road cameras (./estonia) are the state's and stand outside
 * the city; none is in both.
 */

const UA = 'OSIRIS/5.0 (+https://osirisai.live)';
const LAYERS = 'https://gis.tallinn.ee/arcgis/rest/services/veebikaart/transport_ja_parkimine/MapServer';
/** Traffic cameras, and park-and-ride cameras. */
export const LAYER_URLS = [1, 3].map(n => `${LAYERS}/${n}/query?where=1%3D1&outFields=name,www&outSR=4326&f=json`);

/** The picture checks (see ./queensland) stop here. */
const CHECK_BUDGET_MS = 5000;
/** The pictures are renewed every second or two; half an hour without one means the camera has stopped. */
export const STALE_MS = 30 * 60 * 1000;

/** Tallinn, padded; a row outside it is mis-geocoded. */
const BOUNDS = { minLat: 59.3, maxLat: 59.6, minLng: 24.45, maxLng: 25.05 };

/** One feature of a layer (only the fields we read). */
export interface TallinnCameraFeature {
  attributes?: { name?: string | null; www?: string | null } | null;
  geometry?: { x?: number | null; y?: number | null } | null;
}

/** Map one feature, or null when it is not one of the site's cameras or has no place. Exported for tests. */
export function mapTallinnCamera(f: TallinnCameraFeature): CctvCamera | null {
  // `…/cams?cam=cam224&reload_all=500&monitor=true`: the camera's own page.
  const number = /^https:\/\/ristmikud\.tallinn\.ee\/\S*[?&]cam=cam(\d{1,4})(?:&|$)/.exec(f?.attributes?.www?.trim() ?? '')?.[1];
  if (!number) return null;
  const { x: lng, y: lat } = f.geometry ?? {};
  if (typeof lat !== 'number' || typeof lng !== 'number') return null;
  if (lat < BOUNDS.minLat || lat > BOUNDS.maxLat || lng < BOUNDS.minLng || lng > BOUNDS.maxLng) return null;
  return {
    id: `tallinn-${number}`,
    lat: Math.round(lat * 1e6) / 1e6,
    lng: Math.round(lng * 1e6) / 1e6,
    name: f.attributes?.name?.replace(/\s+/g, ' ').trim() || `Tallinn camera ${number}`,
    city: 'Tallinn',
    country: 'Estonia',
    feed_url: `https://ristmikud.tallinn.ee/last/cam${number}.jpg`,
    source: 'City of Tallinn',
  };
}

async function load(url: string): Promise<CctvCamera[]> {
  const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(12000) });
  if (!res.ok) throw new Error(`Tallinn cameras HTTP ${res.status}`);
  const data = await res.json();
  if (!Array.isArray(data?.features)) throw new Error('Tallinn cameras: no features');
  return (data.features as TallinnCameraFeature[]).map(mapTallinnCamera).filter((c): c is CctvCamera => !!c);
}

export const fetchTallinnCameras = cachedSource('tallinn', async (): Promise<CctvCamera[]> => {
  const seen = new Set<string>();
  const listed = (await Promise.all(LAYER_URLS.map(load))).flat().filter(c => !seen.has(c.id) && !!seen.add(c.id));
  const cams = await currentOnly(listed, Date.now(), CHECK_BUDGET_MS, { staleMs: STALE_MS });
  console.log(`[OSIRIS] Tallinn cameras: ${cams.length} current of ${listed.length}`);
  return cams;
});
