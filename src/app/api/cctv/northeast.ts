import { cachedSource } from '@/lib/sourceCache';
import { currentOnly } from './queensland';
import type { CctvCamera } from './types';

/**
 * OSIRIS — North East England's traffic cameras (Tyne and Wear UTMC).
 *
 * North East Traffic Cameras is run by Tyne and Wear Urban Traffic
 * Management and Control, the partnership of the Tyne and Wear councils and
 * Nexus led by Newcastle City Council. It shows the junction cameras of
 * Newcastle, Gateshead, Sunderland, North and South Tyneside, Northumberland
 * and County Durham. Its terms let anyone re-use the information free of
 * charge, publishing included, if it is reproduced accurately and not used to
 * mislead.
 *
 * The site's camera list (one page with every camera) pairs each camera's
 * node with its picture, renewed every few minutes; the site's map page
 * carries each node's position and name. The terms name the weather-station
 * cameras run by Vaisala and the cameras on the Tyne Tunnel approaches (TT2)
 * as having data policies of their own, so those are left out.
 */

const UA = 'OSIRIS/5.0 (+https://osirisai.live)';
const SITE = 'https://www.netrafficcams.co.uk';
export const LIST_URL = `${SITE}/all-cameras?items_per_page=All`;
export const MAP_URL = `${SITE}/map`;
/** Pictures come every one to fifteen minutes; an hour without one means the camera has stopped. */
export const STALE_MS = 60 * 60 * 1000;
/** The picture checks (see ./queensland) stop here. */
const CHECK_BUDGET_MS = 10000;
/** Northumberland to County Durham, padded; a point outside it is misplaced. */
const BOUNDS = { minLat: 54.3, maxLat: 55.95, minLng: -2.9, maxLng: -1.0 };
/** Vaisala's weather-station cameras and the numbered weather cameras the terms list as Vaisala's. */
const OTHER_OWNERS = /^(VAISALACCTV|METCCTV\d)/;

/** node id → picture path, from the camera list page. Exported for tests. */
export function listPictures(html: string): Map<string, string> {
  const pictures = new Map<string, string>();
  const row = /<a href="\/node\/(\d{1,7})"><img[^>]*\ssrc="(\/sites\/default\/files\/images\/cameras\/([A-Za-z0-9_.-]{1,80}\.jpg))(?:\?[^"]*)?"/g;
  for (const m of html.matchAll(row)) {
    if (!OTHER_OWNERS.test(m[3])) pictures.set(m[1], m[2]);
  }
  return pictures;
}

/** One point of the map page's Leaflet settings. */
export interface NorthEastPoint {
  lat?: number | string;
  lon?: number | string;
  entity_id?: string | number;
  tooltip?: { value?: string } | null;
}

/** The points in the map page's Drupal settings. Exported for tests. */
export function mapPoints(html: string): NorthEastPoint[] {
  const json = /<script type="application\/json" data-drupal-selector="drupal-settings-json">([\s\S]*?)<\/script>/.exec(html)?.[1];
  if (!json) return [];
  const maps = JSON.parse(json)?.leaflet ?? {};
  return Object.values(maps).flatMap(m => (m as { features?: NorthEastPoint[] })?.features ?? []);
}

/** The cameras with both a picture and a place. Exported for tests. */
export function northEastCameras(pictures: Map<string, string>, points: NorthEastPoint[]): CctvCamera[] {
  const cams: CctvCamera[] = [];
  for (const p of points) {
    const id = String(p.entity_id ?? '');
    const picture = pictures.get(id);
    const lat = Number(p.lat), lng = Number(p.lon);
    if (!picture || !(lat > BOUNDS.minLat && lat < BOUNDS.maxLat && lng > BOUNDS.minLng && lng < BOUNDS.maxLng)) continue;
    const title = (p.tooltip?.value ?? '').replace(/\s+/g, ' ').trim();
    if (/tyne tunnel/i.test(title)) continue;
    /* "Gateshead - A1114 Clockmill Road / Team Street"; County Durham's carry no prefix. */
    const area = /^([A-Za-z&' -]{3,40}?) - (.+)$/.exec(title);
    cams.push({
      id: `netraffic-${id}`,
      lat: Math.round(lat * 1e6) / 1e6,
      lng: Math.round(lng * 1e6) / 1e6,
      name: area?.[2] ?? (title || `North East camera ${id}`),
      city: area?.[1] ?? (picture.includes('/dutmc_') ? 'Durham' : 'North East England'),
      country: 'United Kingdom',
      feed_url: `${SITE}${picture}`,
      source: 'Tyne and Wear UTMC',
    });
  }
  return cams;
}

async function page(url: string): Promise<string> {
  const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'text/html' }, signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`North East Traffic Cameras HTTP ${res.status}`);
  return res.text();
}

export const fetchNorthEastCameras = cachedSource('northeast', async (): Promise<CctvCamera[]> => {
  const [list, map] = await Promise.all([page(LIST_URL), page(MAP_URL)]);
  const listed = northEastCameras(listPictures(list), mapPoints(map));
  if (!listed.length) throw new Error('North East Traffic Cameras: no cameras');
  const cams = await currentOnly(listed, Date.now(), CHECK_BUDGET_MS, { staleMs: STALE_MS });
  console.log(`[OSIRIS] North East England cameras: ${cams.length} current of ${listed.length}`);
  return cams;
});
