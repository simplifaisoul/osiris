import { cachedSource } from '@/lib/sourceCache';
import type { CctvCamera } from './types';

/**
 * OSIRIS — Mackinac Bridge (Mackinac Bridge Authority, Michigan)
 *
 * The Authority's five bridge cameras post a picture a minute, one of them
 * 3840×2160 and the rest 1920×1080. It names the place each looks from, and
 * the camera is put where OpenStreetMap has that place.
 *
 * The pictures are 1 to 6 MB, and the viewer asks for a still every few
 * seconds, so a camera's feed_url is FRAME_ROUTE, which redirects to the
 * picture with the time it was posted in the link: until a new one is posted
 * the browser keeps the one it has. The Authority writes each picture over the
 * last one, and one fetched meanwhile is half noise, so a new picture's link
 * is given out only once it is SETTLE_MS old.
 */

const UA = 'OSIRIS/5.0 (+https://osirisai.live)';
const PICTURES = 'https://www.mackinacbridge.org/wp-content/camimages/MacBridge_image';
export const PAGE_URL = 'https://www.mackinacbridge.org/fares-traffic/bridge-cam/';
/** Where a camera's feed_url sends the browser: the picture, with its time. */
export const FRAME_ROUTE = '/api/cctv/mackinac';
/** The cameras post every minute; three hours without a picture means one has stopped. */
export const STALE_MS = 3 * 60 * 60_000;
/** How long one look at a picture's time is shared. */
export const LOOKUP_MS = 30_000;
/** How long a new picture may still be being written. */
export const SETTLE_MS = 10_000;

/** Camera number → picture (after PICTURES), latitude, longitude, name and city. */
export const CAMERAS: Readonly<Record<string, readonly [string, number, number, string, string]>> = {
  1: ['1_medium.jpg', 45.848344, -84.723123, 'Mackinac Bridge from the Administration Building', 'St. Ignace'],
  2: ['2_large.jpg', 45.846494, -84.721403, 'Mackinac Bridge from the St. Ignace dock', 'St. Ignace'],
  3: ['3_medium.jpg', 45.847712, -84.725706, 'Mackinac Bridge from Bridge View Park', 'St. Ignace'],
  4: ['4_medium.jpg', 45.786116, -84.728297, 'Mackinac Bridge from Mackinaw City', 'Mackinaw City'],
  5: ['5_large.jpg', 45.857359, -84.727817, 'I-75 at US-2', 'St. Ignace'],
};

/** When a picture was posted, or null when it is gone, undated or out of date. */
async function postedAt(url: string): Promise<number | null> {
  const res = await fetch(url, { method: 'HEAD', headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(8000) });
  const at = Date.parse(res.headers.get('last-modified') ?? '');
  return res.ok && Date.now() - at < STALE_MS ? at : null;
}

const lookups = new Map<string, { until: number; url: Promise<string | null> }>();

/** The link to a camera's current picture, or null when it has none. Requests within LOOKUP_MS share one look. */
export async function currentFrameUrl(id: string): Promise<string | null> {
  if (!Object.hasOwn(CAMERAS, id)) return null;
  const hit = lookups.get(id);
  if (hit && Date.now() < hit.until) return hit.url;
  const picture = PICTURES + CAMERAS[id][0];
  const url = postedAt(picture).then(async at => {
    if (!at) return null;
    if (Date.now() - at >= SETTLE_MS) return `${picture}?v=${at / 1000}`;
    // Still being written: the last picture's link, or one for this moment only, which the next look replaces.
    return (await hit?.url) ?? `${picture}?v=${at / 1000}-${Date.now()}`;
  }, () => null);
  lookups.set(id, { until: Date.now() + LOOKUP_MS, url });
  return url;
}

export const fetchMackinacCameras = cachedSource('mackinac', async (): Promise<CctvCamera[]> => {
  const ids = Object.keys(CAMERAS);
  const current = await Promise.all(ids.map(currentFrameUrl));
  const cams = ids.filter((_, i) => current[i]).map(id => {
    const [, lat, lng, name, city] = CAMERAS[id];
    return {
      id: `mackinac-${id}`, lat, lng, name, city, country: 'US',
      feed_url: `${FRAME_ROUTE}?id=${id}`, external_url: PAGE_URL, source: 'Mackinac Bridge Authority',
    };
  });
  console.log(`[OSIRIS] Mackinac Bridge: ${cams.length} current of ${ids.length}`);
  return cams;
});

/** For tests: forget every look at a picture. */
export const resetMackinacLookups = () => lookups.clear();
