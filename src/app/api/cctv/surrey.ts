import { cachedSource } from '@/lib/sourceCache';
import { currentOnly } from './queensland';
import type { CctvCamera } from './types';

/**
 * OSIRIS — Surrey, British Columbia (City of Surrey traffic cameras)
 *
 * The city's own intersection cameras, about 620 of them, from its open data
 * layer "Traffic Cameras" — 800×450 stills, a new one every minute or so.
 * Contains information licensed under the Open Government Licence – City of
 * Surrey. The layer also links to DriveBC's cameras, which are another layer's
 * (see ./canada), and lists a few cameras twice.
 *
 * A camera with nothing to show posts a card of CARD_BYTES in its place.
 */

const UA = 'OSIRIS/5.0 (+https://osirisai.live)';
export const LIST_URL = 'https://services5.arcgis.com/YRpe0VKTJytZSSIB/arcgis/rest/services/Traffic%20Cameras/FeatureServer/0/query'
  + '?where=1%3D1&outFields=LOCATION,IMAGE&outSR=4326&resultRecordCount=2000&f=json';
/** The size of the "This image is currently not available" card. */
export const CARD_BYTES = 27427;
/** Pictures come every minute; three hours without one means the camera has stopped. */
export const STALE_MS = 3 * 60 * 60_000;
/** Six hundred pictures take longer to check than most layers' few dozen. */
const CHECK_BUDGET_MS = 10_000;

/** A camera's picture on the city's server; the name between `enc_` and `.jpg` is the camera's own. */
const PICTURE = /^https:\/\/stcameleonprod\.blob\.core\.windows\.net\/prodcameleon-blob\/\w+\/enc_([\w .-]+)\.jpg$/;

export interface SurreyRow {
  attributes?: { LOCATION?: string | null; IMAGE?: string | null };
  geometry?: { x?: number; y?: number };
}

/** The city's own cameras in the layer, each once. Exported for tests. */
export function surreyCameras(rows: SurreyRow[]): CctvCamera[] {
  const cams = new Map<string, CctvCamera>();
  for (const { attributes: a, geometry: g } of rows) {
    const image = a?.IMAGE?.trim() ?? '';
    const camera = PICTURE.exec(image)?.[1].replace(/\s+/g, '');
    if (!camera || cams.has(camera) || typeof g?.x !== 'number' || typeof g.y !== 'number') continue;
    cams.set(camera, {
      id: `surrey-${camera}`,
      lat: Math.round(g.y * 1e6) / 1e6,
      lng: Math.round(g.x * 1e6) / 1e6,
      name: a?.LOCATION?.replace(/\s+/g, ' ').trim() || 'Surrey traffic camera',
      city: 'Surrey',
      country: 'Canada',
      feed_url: encodeURI(image),
      source: 'City of Surrey',
    });
  }
  return [...cams.values()];
}

export const fetchSurreyCameras = cachedSource('surrey', async (): Promise<CctvCamera[]> => {
  const res = await fetch(LIST_URL, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error(`Surrey cameras HTTP ${res.status}`);
  const data = await res.json();
  if (!Array.isArray(data?.features)) throw new Error('Surrey cameras: no features');
  const listed = surreyCameras(data.features);
  const cams = await currentOnly(listed, Date.now(), CHECK_BUDGET_MS, { staleMs: STALE_MS, cards: new Set([CARD_BYTES]) });
  console.log(`[OSIRIS] Surrey cameras: ${cams.length} current of ${listed.length}`);
  return cams;
});
