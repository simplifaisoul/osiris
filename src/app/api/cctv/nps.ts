import { cachedSource } from '@/lib/sourceCache';
import type { CctvCamera } from './types';

/**
 * OSIRIS — the National Park Service's air quality webcams (United States)
 *
 * The NPS Air Resources Division keeps webcams in about twenty parks to show
 * how far one can see through the haze, most of them posting a 3840×2160
 * picture every fifteen minutes. LIST_URL lists the parks with the time of
 * each one's latest picture, and PICTURES + park + 'large.jpg' is the picture.
 *
 * The NPS names each webcam's viewpoint but gives no coordinates, so WEBCAMS
 * places them: at the park's air monitoring station where the webcam stands
 * at it (positions from AirNow's list of monitoring sites), otherwise at the
 * named viewpoint as mapped by USGS or OpenStreetMap. Where the NPS names
 * only what the webcam looks at, its own map of the webcam's location
 * settled the spot. Joshua Tree's and Lake Crescent's webcams are left out
 * because those maps do not place them closely enough, and Denali's and
 * Mount Rainier's because their pictures are not HD. A picture older than
 * STALE_MS is left out.
 */

const UA = 'OSIRIS/5.0 (+https://osirisai.live)';
const BASE = 'https://www.nps.gov/featurecontent/ard/webcams/';
export const LIST_URL = `${BASE}json/NPSsitelist.txt`;
export const PICTURES = `${BASE}images/`;
const PAGE = 'https://www.nps.gov/subjects/air/webcams.htm?site=';

/** Pictures come every fifteen minutes; three hours without one means the webcam has stopped. */
export const STALE_MS = 3 * 60 * 60 * 1000;

/** Park code → latitude, longitude and the webcam's view. */
export const WEBCAMS: Readonly<Record<string, readonly [number, number, string]>> = {
  acad: [44.377048, -68.260902, 'McFarland Hill, looking northeast'],
  bibe: [29.32785, -103.20601, 'Panther Junction, looking north'],
  brda: [37.47244, -112.24022, 'Yovimpa Point, looking east'],
  dino: [40.4372, -109.3047, 'West Entrance, looking southwest'],
  grca: [36.06596, -112.1168, 'Yavapai Point, looking northwest'],
  grte: [43.67083, -110.5994, 'Teton Science School, looking west'],
  grsm: [35.63346, -83.94158, 'Look Rock, looking east'],
  grpk: [35.58447, -83.06187, 'Purchase Knob, looking northeast'],
  grcd: [35.5628, -83.4981, 'Kuwohi, looking east'],
  havo: [19.4308, -155.2578, 'Halemaʻumaʻu Crater from the Kīlauea Visitor Center, looking southwest'],
  maca: [37.18702, -86.10128, 'Green River valley from the visitor center, looking north-northwest'],
  wash: [38.88822, -77.0695, 'Netherlands Carillon, looking east'],
  noca: [48.6663, -121.26677, 'Newhalem visitor center, looking northwest'],
  pore: [37.99653, -123.02041, 'Point Reyes Beach from the lighthouse visitor center, looking north-northeast'],
  seki: [36.5672, -118.7772, 'Edge of Giant Forest, looking southwest'],
  shen: [38.62249, -78.32321, 'Pinnacles, Skyline Drive, looking northwest'],
  thro: [46.89545, -103.38158, 'Painted Canyon, looking north-northwest'],
  yose: [37.7133, -119.7061, 'Turtleback Dome, looking southwest'],
};

/** Hours behind UTC of the time zones the list writes its times in. */
const ZONES: Record<string, number> = {
  EST: 5, EDT: 4, CST: 6, CDT: 5, MST: 7, MDT: 6, PST: 8, PDT: 7, AKST: 9, AKDT: 8, HST: 10,
};

/** "12/23/2026 07:45 PM MST" as a time, or null when it is not one. Exported for tests. */
export function parseImageDate(s: unknown): number | null {
  const m = typeof s === 'string' ? /(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2}):(\d{2})\s*([AP]M)\s+([A-Z]{3,4})/.exec(s) : null;
  if (!m || !(m[7] in ZONES)) return null;
  const hour = (+m[4] % 12) + (m[6] === 'PM' ? 12 : 0);
  return Date.UTC(+m[3], +m[1] - 1, +m[2], hour + ZONES[m[7]], +m[5]);
}

export interface NpsPark { abbr?: unknown; name?: unknown; imagedate?: unknown }

/** Map one park of the list, or null when OSIRIS has no place for its webcam or its picture is old. Exported for tests. */
export function mapNpsCamera(p: NpsPark, now: number): CctvCamera | null {
  const abbr = typeof p?.abbr === 'string' ? p.abbr.toLowerCase() : '';
  const place = Object.hasOwn(WEBCAMS, abbr) ? WEBCAMS[abbr] : undefined;
  if (!place) return null;
  const at = parseImageDate(p.imagedate);
  if (at === null || now - at > STALE_MS) return null;
  const park = typeof p.name === 'string' ? p.name.split(',')[0].trim() : '';
  const [lat, lng, view] = place;
  return {
    id: `nps-${abbr}`,
    lat,
    lng,
    name: view,
    city: park || 'National Park Service',
    country: 'US',
    feed_url: `${PICTURES}${abbr}large.jpg`,
    external_url: `${PAGE}${abbr}`,
    source: 'National Park Service',
  };
}

export const fetchNpsCameras = cachedSource('nps', async (): Promise<CctvCamera[]> => {
  const res = await fetch(LIST_URL, { headers: { 'User-Agent': UA, Accept: 'application/json, text/plain' }, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`NPS air quality webcams HTTP ${res.status}`);
  // The list starts with a byte order mark, which JSON.parse refuses.
  const data = JSON.parse((await res.text()).replace(/^\uFEFF/, ''));
  if (!Array.isArray(data?.parks)) throw new Error('NPS air quality webcams: no parks');
  const now = Date.now();
  const cams = (data.parks as NpsPark[]).map(p => mapNpsCamera(p, now)).filter((c): c is CctvCamera => !!c);
  console.log(`[OSIRIS] NPS air quality webcams: ${cams.length} current of ${data.parks.length} parks`);
  return cams;
});
