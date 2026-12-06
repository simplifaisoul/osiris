import { cachedSource } from '@/lib/sourceCache';
import { currentOnly } from './queensland';
import type { CctvCamera } from './types';

/**
 * OSIRIS — Geneva's motorway cameras (République et canton de Genève).
 *
 * The canton publishes its traffic surveillance cameras as open data
 * ("Infomobilité - Caméras de surveillance du trafic", SITG, opendata.swiss
 * terms "open use"): nine cameras on the A1 and the canton's main roads, from
 * Vengeron to the Bardonnex customs post, each with the address of its
 * current 352×288 picture. Pictures that have stopped are left out (see
 * ./queensland).
 */

const UA = 'OSIRIS/5.0 (+https://osirisai.live)';
export const LAYER_URL = 'https://vector.sitg.ge.ch/arcgis/rest/services/INFOMOB_CAMERA/FeatureServer/0/query'
  + '?where=1%3D1&outFields=OBJECTID%2CNOM%2CIMAGE_ALLER&outSR=4326&f=json';
/** Pictures come every minute or so; an hour without one means the camera has stopped. */
export const STALE_MS = 60 * 60 * 1000;
const CHECK_BUDGET_MS = 6000;
/** The canton, padded; a point outside it is misplaced. */
const BOUNDS = { minLat: 46.12, maxLat: 46.38, minLng: 5.93, maxLng: 6.33 };

/** One feature of the layer (only the fields we read). */
export interface GenevaFeature {
  attributes?: { OBJECTID?: number; NOM?: string | null; IMAGE_ALLER?: string | null } | null;
  geometry?: { x?: number; y?: number } | null;
}

/** Map one camera, or null when its picture or position is unusable. Exported for tests. */
export function mapGenevaCamera(f: GenevaFeature): CctvCamera | null {
  const a = f?.attributes;
  const picture = a?.IMAGE_ALLER ?? '';
  const n = /^https:\/\/app2\.ge\.ch\/tercameras\/CAM_(\d{1,3})\.jpg$/.exec(picture)?.[1];
  const lng = f?.geometry?.x, lat = f?.geometry?.y;
  if (!n || typeof lat !== 'number' || typeof lng !== 'number') return null;
  if (lat < BOUNDS.minLat || lat > BOUNDS.maxLat || lng < BOUNDS.minLng || lng > BOUNDS.maxLng) return null;
  return {
    id: `geneve-cam-${n}`,
    lat: Math.round(lat * 1e6) / 1e6,
    lng: Math.round(lng * 1e6) / 1e6,
    name: a?.NOM?.replace(/\s+/g, ' ').trim() || `Caméra ${n}`,
    city: 'Genève',
    country: 'Switzerland',
    feed_url: picture,
    source: 'Canton de Genève',
  };
}

export const fetchGenevaCameras = cachedSource('geneva', async (): Promise<CctvCamera[]> => {
  const res = await fetch(LAYER_URL, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`Geneva cameras HTTP ${res.status}`);
  const data = await res.json();
  if (!Array.isArray(data?.features)) throw new Error('Geneva cameras: no features');
  const listed = (data.features as GenevaFeature[]).map(mapGenevaCamera).filter((c): c is CctvCamera => !!c);
  const cams = await currentOnly(listed, Date.now(), CHECK_BUDGET_MS, { staleMs: STALE_MS });
  console.log(`[OSIRIS] Geneva cameras: ${cams.length} current of ${listed.length}`);
  return cams;
});
