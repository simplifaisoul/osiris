import { cachedSource } from '@/lib/sourceCache';
import type { CctvCamera } from './types';

/**
 * OSIRIS — Japan's national park and wildlife cameras (Ministry of the
 * Environment, Biodiversity Center of Japan)
 *
 * The Internet Nature Institute, sizenken.biodic.go.jp, watches volcanoes,
 * lakes, coasts and wintering birds from Hokkaido to Yakushima with about
 * forty working cameras, most of them 1280×720 or sharper. Each posts a
 * picture an hour, some less often, between 5:00 and 20:00. LIST_URL carries
 * every camera with its position as JSON, in English, and says which have
 * stopped or ended. The site's terms allow reuse with credit under Japan's
 * Public Data License 1.0.
 *
 * Each new picture gets a new file name that only the camera's own page tells,
 * so, as with Chile's cameras (see ./chile), a camera's feed_url is
 * FRAME_ROUTE, which looks up its current picture and redirects to it. A
 * camera whose newest picture is older than STALE_MS is left out until it
 * posts again, which for most of them is every night.
 */

const UA = 'OSIRIS/5.0 (+https://osirisai.live)';
const SITE = 'https://www.sizenken.biodic.go.jp/';
export const LIST_URL = `${SITE}index_en.php`;
/** A camera's own page, less its number. */
export const PAGE_URL = `${SITE}view_new_en.php?no=`;
/** Where a camera's feed_url sends the browser: the current picture. */
export const FRAME_ROUTE = '/api/cctv/japan-parks';

/** The cameras post hourly; three hours without a picture means it is night or the camera has stopped. */
export const STALE_MS = 3 * 60 * 60_000;
/** How long one look at a camera's page is shared, and how soon a failed one is tried again. */
export const LOOKUP_MS = 5 * 60_000;
const RETRY_MS = 30_000;
const PAGES_AT_ONCE = 8;

/**
 * Not shown: the three cameras the ministry does not own, whose pictures its
 * terms do not cover (Lake Mashu, Asahidake and Jodogahama), and Lake
 * Akkeshi's, which is only 640×480.
 */
const LEFT_OUT = new Set([107, 108, 116, 87]);

/** Japan, Okinawa included; a row outside it is mis-geocoded. */
const BOUNDS = { minLat: 24, maxLat: 46, minLng: 122, maxLng: 146 };

/** One camera as LIST_URL has it (only the fields we read). */
interface ListedCamera {
  camera_no?: number;
  camera_name?: string;
  /** 1 while the camera is out of order. */
  stop?: number;
  /** 1 once the camera has been retired and only its old pictures remain. */
  operated?: number;
  lat?: string;
  lon?: string;
}

export interface ParkCamera {
  number: number;
  name: string;
  area: string;
  lat: number;
  lng: number;
}

/** Full-width brackets as ordinary ones, notes in square brackets dropped, spaces collapsed. */
const tidy = (s: string) => s.normalize('NFKC').replace(/\[[^\]]*\]/g, '').replace(/\s*\(\s*/g, ' (').replace(/\s+/g, ' ').trim();

const json = (html: string, id: string) =>
  JSON.parse(new RegExp(`id="${id}">([^<]+)<`).exec(html)?.[1] ?? 'null');

/** The working cameras of LIST_URL. Exported for tests. */
export function listedCameras(html: string): ParkCamera[] {
  const areas = new Map<string, string>(
    ((json(html, 'area_list') ?? []) as { area_no: number; area_name: string }[]).map(a => [String(a.area_no), a.area_name]),
  );
  const cams: ParkCamera[] = [];
  for (const [area, rows] of Object.entries((json(html, 'camera_list') ?? {}) as Record<string, ListedCamera[]>)) {
    for (const row of rows) {
      const lat = Number(row.lat);
      const lng = Number(row.lon);
      if (!row.camera_no || !row.camera_name || row.stop || row.operated || LEFT_OUT.has(row.camera_no)) continue;
      if (!(lat > BOUNDS.minLat && lat < BOUNDS.maxLat && lng > BOUNDS.minLng && lng < BOUNDS.maxLng)) continue;
      cams.push({ number: row.camera_no, name: tidy(row.camera_name), area: areas.get(area) ?? 'Japan', lat, lng });
    }
  }
  return cams;
}

export interface ParkFrame {
  url: string;
  at: number;
}

/** The picture on a camera's own page, and when it was taken, which its file name says in Japan's time. Exported for tests. */
export function newestFrame(html: string): ParkFrame | null {
  const m = /\.\/(camera_img\/\d+_c\/image\/\d{4}\/\d\d\/\d\d\/NCS(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)\d*\.jpg)/.exec(html);
  if (!m) return null;
  const [year, month, day, hour, minute] = m.slice(2).map(Number);
  return { url: SITE + m[1], at: Date.UTC(year, month - 1, day, hour - 9, minute) };
}

async function page(url: string): Promise<string> {
  const res = await fetch(url, {
    headers: { 'User-Agent': UA, Accept: 'text/html' },
    signal: AbortSignal.timeout(10000),
    redirect: 'error',
  });
  if (!res.ok) throw new Error(`Internet Nature Institute HTTP ${res.status}`);
  return res.text();
}

const lookups = new Map<string, { until: number; frame: Promise<ParkFrame | null> }>();

/**
 * A camera's newest picture. Requests within LOOKUP_MS of each other share one
 * look at its page; when a look fails, the last picture found stands until the
 * next try, RETRY_MS later.
 */
function lookUp(number: string): Promise<ParkFrame | null> {
  const hit = lookups.get(number);
  if (hit && Date.now() < hit.until) return hit.frame;
  const entry = {
    until: Date.now() + LOOKUP_MS,
    frame: page(PAGE_URL + number).then(newestFrame).catch(() => {
      entry.until = Date.now() + RETRY_MS;
      return hit?.frame ?? null;
    }),
  };
  lookups.set(number, entry);
  return entry.frame;
}

const isCurrent = (frame: ParkFrame | null): frame is ParkFrame => !!frame && Date.now() - frame.at < STALE_MS;

/** The link to a camera's current picture, or null when it has none. */
export async function currentFrameUrl(id: string): Promise<string | null> {
  if (!/^[1-9]\d{0,2}$/.test(id) || LEFT_OUT.has(Number(id))) return null;
  const frame = await lookUp(id);
  return isCurrent(frame) ? frame.url : null;
}

export const fetchJapanParkCameras = cachedSource('japan-parks', async (): Promise<CctvCamera[]> => {
  const listed = listedCameras(await page(LIST_URL));
  if (!listed.length) throw new Error('Internet Nature Institute: no cameras');

  const current = new Set<ParkCamera>();
  const queue = [...listed];
  await Promise.all(Array.from({ length: PAGES_AT_ONCE }, async () => {
    for (let cam = queue.shift(); cam; cam = queue.shift()) if (isCurrent(await lookUp(String(cam.number)))) current.add(cam);
  }));

  console.log(`[OSIRIS] Japan park cameras — Ministry of the Environment: ${current.size} current of ${listed.length}`);
  return listed.filter(cam => current.has(cam)).map(cam => ({
    id: `jp-park-${cam.number}`,
    lat: cam.lat,
    lng: cam.lng,
    name: cam.name,
    city: cam.area,
    country: 'Japan',
    feed_url: `${FRAME_ROUTE}?id=${cam.number}`,
    external_url: PAGE_URL + cam.number,
    source: 'Ministry of the Environment, Japan',
  }));
});

/** For tests: forget every look at a camera's page. */
export const resetJapanParkLookups = () => lookups.clear();
