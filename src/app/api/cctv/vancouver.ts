import { cachedSource } from '@/lib/sourceCache';
import { currentOnly } from './queensland';
import type { CctvCamera } from './types';
import { VANCOUVER_PICTURES } from './vancouver.generated';

/**
 * OSIRIS — Vancouver, British Columbia (City of Vancouver traffic cameras)
 *
 * The city's 221 camera sites, from its open data set "Web cams" — keyless,
 * most of them 800×464, a new picture every few minutes. Contains information
 * licensed under the Open Government Licence – Vancouver.
 *
 * The data set gives each site's place and its page on trafficcams.vancouver.ca,
 * which has a camera for each way the junction faces. They share one spot, so
 * the site shows the first of them, whose picture VANCOUVER_PICTURES has, and
 * its external_url leads to them all. A camera with nothing to show posts a
 * card of CARD_BYTES in its place.
 */

const UA = 'OSIRIS/5.0 (+https://osirisai.live)';
export const LIST_URL = 'https://opendata.vancouver.ca/api/explore/v2.1/catalog/datasets/web-cam-url-links/exports/json';
const SITE = 'https://trafficcams.vancouver.ca/';
/** The size of the card a camera with no picture shows. */
export const CARD_BYTES = 24621;
/** Pictures come every few minutes; three hours without one means the camera has stopped. */
export const STALE_MS = 3 * 60 * 60_000;

export interface VancouverRow {
  mapid?: string;
  name?: string;
  url?: string;
  geo_point_2d?: { lat?: number; lon?: number } | null;
}

/** Map one site, or null when it has no place or no picture we know. Exported for tests. */
export function mapVancouverSite(row: VancouverRow): CctvCamera | null {
  const id = row.mapid ?? '';
  const { lat, lon } = row.geo_point_2d ?? {};
  if (!Object.hasOwn(VANCOUVER_PICTURES, id) || typeof lat !== 'number' || typeof lon !== 'number') return null;
  return {
    id: `vancouver-${id.toLowerCase()}`,
    lat: Math.round(lat * 1e6) / 1e6,
    lng: Math.round(lon * 1e6) / 1e6,
    name: row.name?.trim() || 'Vancouver traffic camera',
    city: 'Vancouver',
    country: 'Canada',
    feed_url: `${SITE}cameraimages/${VANCOUVER_PICTURES[id]}`,
    external_url: row.url?.startsWith(SITE) ? row.url : SITE,
    source: 'City of Vancouver',
  };
}

export const fetchVancouverCameras = cachedSource('vancouver', async (): Promise<CctvCamera[]> => {
  const res = await fetch(LIST_URL, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error(`Vancouver cameras HTTP ${res.status}`);
  const rows = await res.json();
  if (!Array.isArray(rows)) throw new Error('Vancouver cameras: no list');
  const listed = (rows as VancouverRow[]).map(mapVancouverSite).filter((c): c is CctvCamera => !!c);
  const cams = await currentOnly(listed, Date.now(), undefined, { staleMs: STALE_MS, cards: new Set([CARD_BYTES]) });
  console.log(`[OSIRIS] Vancouver cameras: ${cams.length} current sites of ${listed.length}`);
  return cams;
});
