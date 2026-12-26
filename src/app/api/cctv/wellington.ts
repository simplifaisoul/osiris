import { cachedSource } from '@/lib/sourceCache';
import type { CctvCamera } from './types';

/**
 * OSIRIS — Wellington Harbour entrance (Greater Wellington Regional Council)
 *
 * Three of the harbour cameras at the council's Beacon Hill Signal Station
 * post a 2048×1536 picture every five to ten minutes. The council's site is
 * CC BY 4.0. OpenStreetMap maps the station's cameras with the way each faces,
 * and each is placed at the one that faces as its picture does.
 *
 * Each new picture gets a new file name that only the council's page tells,
 * so, as with Japan's park cameras (see ./japan-parks), a camera's feed_url is
 * FRAME_ROUTE, which looks up its current picture and redirects to it.
 */

const UA = 'OSIRIS/5.0 (+https://osirisai.live)';
export const PAGE_URL = 'https://www.gw.govt.nz/environment/harbours-and-coasts/wellington-heads-webcams-and-harbour-radio/';
/** Where a camera's feed_url sends the browser: the current picture. */
export const FRAME_ROUTE = '/api/cctv/wellington';
/** Pictures come every five to ten minutes; three hours without one means the cameras have stopped. */
export const STALE_MS = 3 * 60 * 60_000;
/** How long one look at the page is shared, and how soon a failed one is tried again. */
export const LOOKUP_MS = 2 * 60_000;
const RETRY_MS = 30_000;

/** Camera, as its file name has it → latitude, longitude and view. */
export const CAMERAS: Readonly<Record<string, readonly [number, number, string]>> = {
  c2: [-41.329796, 174.829031, 'Beacon Hill, looking northeast'],
  c3: [-41.3299, 174.828927, 'Beacon Hill, looking east'],
  c4: [-41.329931, 174.828855, 'Beacon Hill, looking southeast'],
};

export interface HarbourFrame {
  url: string;
  at: number;
}

/** Each camera's picture on the council's page, and when it was taken, which its file name says. Exported for tests. */
export function newestFrames(html: string): Map<string, HarbourFrame> {
  const frames = new Map<string, HarbourFrame>();
  for (const [url, id, stamp] of html.matchAll(/https:\/\/www\.gw\.govt\.nz\/assets\/_webcam-captures-\d+\/\d+\/snap_(c\d)-(\d{10})\.jpg/g)) {
    frames.set(id, { url, at: Number(stamp) * 1000 });
  }
  return frames;
}

let lookup: { until: number; frames: Promise<Map<string, HarbourFrame>> } | null = null;

/** The page's pictures. Requests within LOOKUP_MS share one look; when a look fails, the last one stands until the next. */
function lookUp(): Promise<Map<string, HarbourFrame>> {
  if (lookup && Date.now() < lookup.until) return lookup.frames;
  const last = lookup?.frames;
  const entry = {
    until: Date.now() + LOOKUP_MS,
    frames: fetch(PAGE_URL, { headers: { 'User-Agent': UA, Accept: 'text/html' }, signal: AbortSignal.timeout(10000) })
      .then(res => {
        if (!res.ok) throw new Error(`Greater Wellington HTTP ${res.status}`);
        return res.text();
      })
      .then(newestFrames)
      .catch(() => {
        entry.until = Date.now() + RETRY_MS;
        return last ?? new Map<string, HarbourFrame>();
      }),
  };
  lookup = entry;
  return entry.frames;
}

/** The link to a camera's current picture, or null when it has none. */
export async function currentFrameUrl(id: string): Promise<string | null> {
  if (!Object.hasOwn(CAMERAS, id)) return null;
  const frame = (await lookUp()).get(id);
  return frame && Date.now() - frame.at < STALE_MS ? frame.url : null;
}

export const fetchWellingtonCameras = cachedSource('wellington', async (): Promise<CctvCamera[]> => {
  const ids = Object.keys(CAMERAS);
  const current = await Promise.all(ids.map(currentFrameUrl));
  const cams = ids.filter((_, i) => current[i]).map(id => {
    const [lat, lng, name] = CAMERAS[id];
    return {
      id: `wellington-${id}`, lat, lng, name, city: 'Wellington', country: 'New Zealand',
      feed_url: `${FRAME_ROUTE}?id=${id}`, external_url: PAGE_URL, source: 'Greater Wellington Regional Council',
    };
  });
  console.log(`[OSIRIS] Wellington Harbour: ${cams.length} current of ${ids.length}`);
  return cams;
});

/** For tests: forget the last look at the page. */
export const resetWellingtonLookup = () => { lookup = null; };
