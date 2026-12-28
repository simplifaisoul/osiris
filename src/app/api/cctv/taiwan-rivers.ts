import { cachedSource } from '@/lib/sourceCache';
import type { CctvCamera } from './types';
import { RIVER_CAMERAS } from './taiwan-rivers.generated';

/**
 * OSIRIS — Taiwan's river cameras (Water Resources Agency)
 *
 * The agency watches the rivers, bridges, dams and sea walls from its water
 * stations and shows them on fhy.wra.gov.tw, its disaster information site —
 * keyless, a new picture every minute or so. The cameras are its open data set
 * 36687 on data.gov.tw (Open Government Data License, version 1.0), with those
 * its river branch offices add. RIVER_CAMERAS has the ones that are 1280×720
 * or sharper, one to a station, as a station's cameras share its position. The
 * site's sluice-gate and dredging-yard cameras are left out: they show a gate
 * or a yard at close range.
 *
 * Each new picture gets a new file name that only the station's own list
 * tells, so, as with Chile's cameras (see ./chile), a camera's feed_url is
 * FRAME_ROUTE, which looks up its current picture and redirects to it.
 */

const UA = 'OSIRIS/5.0 (+https://osirisai.live)';
/** One station's cameras and their newest pictures, less `<group>/<station>`. */
export const PICTURES_URL = 'https://fhyv.wra.gov.tw/FhyWeb/v1/Api/CCTV/WRA/Cameras/';
export const PAGE_URL = 'https://fhy.wra.gov.tw/fhyv2/monitor/cctv';
/** Where a camera's feed_url sends the browser: the current picture. */
export const FRAME_ROUTE = '/api/cctv/taiwan-rivers';

const REFRESH_MS = 2 * 60 * 60_000;
/** Pictures come every few minutes; three hours without one means the camera has stopped. */
export const STALE_MS = 3 * 60 * 60_000;
/** How long one look at a station is shared, and how soon a failed one is tried again. */
export const LOOKUP_MS = 60_000;
const RETRY_MS = 30_000;
const STATIONS_AT_ONCE = 12;

export interface RiverFrame {
  url: string;
  at: number;
}

/** Each camera's newest picture in a station's list, and when it was taken, which its file name says. Exported for tests. */
export function newestFrames(stations: { cameras?: { images?: string[] | null }[] | null }[]): Map<string, RiverFrame> {
  const frames = new Map<string, RiverFrame>();
  for (const url of stations.flatMap(s => s.cameras ?? []).flatMap(c => c.images ?? [])) {
    const m = /^https:\/\/fmg\.wra\.gov\.tw\/singlefmg\/new\/(\d+)\/(\d{10})\.jpg$/.exec(url);
    if (!m) continue;
    const at = Number(m[2]) * 1000;
    if (at > (frames.get(m[1])?.at ?? 0)) frames.set(m[1], { url, at });
  }
  return frames;
}

async function newestAt(station: string): Promise<Map<string, RiverFrame>> {
  const res = await fetch(PICTURES_URL + station, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(6000) });
  if (!res.ok) throw new Error(`Taiwan river cameras HTTP ${res.status}`);
  return newestFrames(await res.json());
}

const lookups = new Map<string, { until: number; frames: Promise<Map<string, RiverFrame> | null> }>();

/**
 * The newest pictures at a station. Requests within LOOKUP_MS of each other
 * share one look. The agency leaves about one request in a hundred hanging,
 * whichever station it is for, so a look that fails is tried once more; when
 * that fails too, the last one stands until the next. Null when no look has
 * ever worked, which says nothing about the cameras.
 */
function lookUp(station: string): Promise<Map<string, RiverFrame> | null> {
  const hit = lookups.get(station);
  if (hit && Date.now() < hit.until) return hit.frames;
  const entry = {
    until: Date.now() + LOOKUP_MS,
    frames: newestAt(station).catch(() => newestAt(station)).catch(() => {
      entry.until = Date.now() + RETRY_MS;
      return hit?.frames ?? null;
    }),
  };
  lookups.set(station, entry);
  return entry.frames;
}

const isCurrent = (frame: RiverFrame | undefined): frame is RiverFrame => !!frame && Date.now() - frame.at < STALE_MS;

/** The link to a camera's current picture, or null when it has none. */
export async function currentFrameUrl(id: string): Promise<string | null> {
  if (!Object.hasOwn(RIVER_CAMERAS, id)) return null;
  const frame = (await lookUp(RIVER_CAMERAS[id][0]))?.get(id);
  return isCurrent(frame) ? frame.url : null;
}

/** Whether one of these cameras stands here, give or take 15 metres. */
export function atRiverStation(lat: number, lng: number): boolean {
  return Object.values(RIVER_CAMERAS).some(([, y, x]) => Math.hypot(lat - y, (lng - x) * Math.cos((y * Math.PI) / 180)) * 111_320 < 15);
}

export const fetchTaiwanRiverCameras = cachedSource('taiwan-rivers', async (): Promise<CctvCamera[]> => {
  const all = Object.entries(RIVER_CAMERAS);
  const current = new Set<string>();
  const queue = [...all];
  await Promise.all(Array.from({ length: STATIONS_AT_ONCE }, async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      const [id, [station]] = next;
      const frames = await lookUp(station);
      if (!frames || isCurrent(frames.get(id))) current.add(id);
    }
  }));
  console.log(`[OSIRIS] Taiwan river cameras — WRA: ${current.size} current stations of ${all.length}`);
  return all.filter(([id]) => current.has(id)).map(([id, [, lat, lng, name, city]]) => ({
    id: `tw-river-${id}`, lat, lng, name, city, country: 'Taiwan',
    feed_url: `${FRAME_ROUTE}?id=${id}`, external_url: PAGE_URL, source: 'Taiwan Water Resources Agency',
  }));
}, REFRESH_MS);

/** For tests: forget every look at a station. */
export const resetRiverLookups = () => lookups.clear();
