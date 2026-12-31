import { cachedSource } from '@/lib/sourceCache';
import type { CctvCamera } from './types';

/**
 * OSIRIS — Tweed Shire's flood cameras (New South Wales, Australia)
 *
 * Thirteen cameras at the low roads and bridges of the Tweed valley, from the
 * council's flood camera page, keyless, 1920×1080 and up, every fifteen
 * minutes. Places are the council's own. It states no terms of reuse.
 *
 * Every picture has its own address, which only the camera's page tells, so,
 * as with Wellington's cameras (see ./wellington), a camera's feed_url is
 * FRAME_ROUTE, which looks up its current picture and redirects to it.
 */

const UA = 'OSIRIS/5.0 (+https://osirisai.live)';
export const SITE = 'https://floodcam.tweed.nsw.gov.au';
const PAGE = 'https://www.tweed.nsw.gov.au/property-rates/floods-stormwater/flood-monitoring-cameras';
/** Where a camera's feed_url sends the browser: the current picture. */
export const FRAME_ROUTE = '/api/cctv/tweed';
/** Pictures come every fifteen minutes; three hours without one means the camera has stopped. */
export const STALE_MS = 3 * 60 * 60_000;
/** How long one look at a camera's page is shared. */
const LOOKUP_MS = 60_000;

/** Camera, as its page has it → latitude, longitude and name. */
export const CAMERAS: Readonly<Record<string, readonly [number, number, string]>> = {
  bilambil: [-28.227057, 153.465852, 'Bilambil Sports Club'],
  boatharbour: [-28.322146, 153.347479, 'Boatharbour Bridge'],
  byangumbridge: [-28.354229, 153.36102, 'Byangum Bridge'],
  clothierscreekroad: [-28.331727, 153.522004, 'Clothiers Creek Road'],
  crabbescreekroad: [-28.455497, 153.49254, 'Crabbes Creek Road'],
  fingalroad: [-28.209509, 153.564111, 'Fingal Road'],
  mtwarningroadbridge: [-28.383822, 153.336605, 'Mount Warning Road'],
  mbahbridge: [-28.327447, 153.39989, 'Murwillumbah Bridge'],
  piggabeenroad: [-28.188171, 153.490797, 'Piggabeen Road'],
  pottsvilleroad: [-28.435784, 153.494245, 'Pottsville Road'],
  terranoraroad: [-28.267628, 153.470611, 'Terranora Road'],
  oaksave: [-28.269023, 153.510166, 'Tweed Valley Way at Oaks Avenue'],
  wooyungroad: [-28.453879, 153.530784, 'Wooyung Road'],
};

/**
 * The current picture on a camera's page, and when it was taken, which its
 * name says in local time. Read as UTC+10; in summer, when the clocks are at
 * +11, a picture so gets an hour more. Null when the page has none. Exported for tests.
 */
export function readFrame(id: string, html: string): { url: string; at: number } | null {
  const img = /<img[^>]*id="LatestImageViewer1_imgLatest"[^>]*>/.exec(html)?.[0] ?? '';
  const src = /src="([^"]+)"/.exec(img)?.[1].replace(/&amp;/g, '&') ?? '';
  const t = /_(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)\d*_/.exec(src);
  if (!t || !src.startsWith(`/ImageProxy.ashx?container=${id}&`)) return null;
  return { url: SITE + src, at: Date.UTC(+t[1], +t[2] - 1, +t[3], +t[4] - 10, +t[5]) };
}

const lookups = new Map<string, { until: number; url: Promise<string | null> }>();

/** The link to a camera's current picture, or null when it has none. Throws when the council's site does not answer. */
export function currentFrameUrl(id: string): Promise<string | null> {
  if (!Object.hasOwn(CAMERAS, id)) return Promise.resolve(null);
  const known = lookups.get(id);
  if (known && Date.now() < known.until) return known.url;
  const url = fetch(`${SITE}/flood-cameras/${id}`, { headers: { 'User-Agent': UA, Accept: 'text/html' }, signal: AbortSignal.timeout(8000) })
    .then(async res => {
      if (!res.ok) throw new Error(`Tweed flood cameras HTTP ${res.status}`);
      const frame = readFrame(id, await res.text());
      return frame && Date.now() - frame.at < STALE_MS ? frame.url : null;
    });
  lookups.set(id, { until: Date.now() + LOOKUP_MS, url });
  return url;
}

export const fetchTweedCameras = cachedSource('tweed', async (): Promise<CctvCamera[]> => {
  const ids = Object.keys(CAMERAS);
  const checks = await Promise.allSettled(ids.map(currentFrameUrl));
  const failed = checks.find(c => c.status === 'rejected');
  if (failed && checks.every(c => c.status === 'rejected')) throw failed.reason;
  /* A page that fails on its own says nothing about the camera, which keeps its place. */
  const cams = ids.filter((_, i) => checks[i].status === 'rejected' || (checks[i] as PromiseFulfilledResult<string | null>).value).map(id => {
    const [lat, lng, name] = CAMERAS[id];
    return {
      id: `tweed-${id}`, lat, lng, name, city: 'Tweed Shire', country: 'Australia',
      feed_url: `${FRAME_ROUTE}?id=${id}`, external_url: PAGE, source: 'Tweed Shire Council flood camera',
    };
  });
  console.log(`[OSIRIS] Tweed flood cameras: ${cams.length} current of ${ids.length}`);
  return cams;
});

/** For tests: forget the last looks at the pages. */
export const resetTweedLookups = () => lookups.clear();
