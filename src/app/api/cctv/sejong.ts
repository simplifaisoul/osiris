import { cachedSource } from '@/lib/sourceCache';
import { playingOnly } from './playing';
import type { CctvCamera } from './types';

/**
 * OSIRIS — Sejong traffic cameras (Sejong City smart city platform,
 * smart.sejong.go.kr)
 *
 * The list the city's own map and app ("세종엔") read, keyless: about 48
 * cameras at the city's junctions and BRT roads, each with a point. The API
 * takes the app's request verb in a header (sjn-request-verb: find), which is
 * sent as the app sends it. The list names each camera's player page, and that
 * page names the camera's broadcast number (lbSeq); the stream is
 * /weblive/live/<lbSeq>/index.m3u8 on the same host, CORS-open. Most are
 * 1920×1080, a few 1280×720 and the rest older 720×480 or 352×240 cameras.
 *
 * So each refresh reads ~48 small player pages, PAGES_AT_ONCE at a time. A
 * number once found is remembered, so a page that fails to answer does not
 * take its camera off the map. Every playlist is then read (see ./playing)
 * and the cameras that answer are kept, every REFRESH_MS.
 */

const UA = 'OSIRIS/5.0 (+https://osirisai.live)';
const HOST = 'https://smart.sejong.go.kr';
export const LIST_URL = `${HOST}/sjn/map/com/cctv`;
const REFRESH_MS = 2 * 60 * 60_000;
const PAGES_AT_ONCE = 4;
/** A camera's player page, and the id it is known by. */
const PLAYER_PAGE = /^https:\/\/smart\.sejong\.go\.kr\/vod\/a\/([A-Z]{2,5}\d{3,8})$/;

/** Sejong, padded; a row outside it is mis-geocoded. */
const BOUNDS = { minLat: 36.4, maxLat: 36.75, minLng: 127.15, maxLng: 127.45 };

/** One row of the camera list (only the fields we read). */
export interface SejongCameraRow {
  cctvNm?: string | null;
  cctvPctrUrl?: string | null;
  cctvLoctLttd?: string | number | null;
  cctvLoctLgtd?: string | number | null;
}

/** A camera waiting for its stream: the player page to read. */
interface Listed {
  cam: CctvCamera;
  page: string;
}

/** Broadcast numbers found so far, by camera id. */
const knownSeq = new Map<string, string>();

/** The stream of a broadcast number. Exported for tests. */
export const streamOf = (seq: string) => `${HOST}/weblive/live/${seq}/index.m3u8`;

/** Map one row to a camera still without its stream, or null. Exported for tests. */
export function mapSejongCamera(r: SejongCameraRow): Listed | null {
  const page = r?.cctvPctrUrl?.trim() ?? '';
  const id = PLAYER_PAGE.exec(page)?.[1];
  const lat = Number(r?.cctvLoctLttd ?? NaN);
  const lng = Number(r?.cctvLoctLgtd ?? NaN);
  if (!id || !(lat > BOUNDS.minLat && lat < BOUNDS.maxLat && lng > BOUNDS.minLng && lng < BOUNDS.maxLng)) return null;
  return {
    page,
    cam: {
      id: `sejong-${id.toLowerCase()}`,
      lat: Math.round(lat * 1e6) / 1e6,
      lng: Math.round(lng * 1e6) / 1e6,
      name: r.cctvNm?.replace(/\s+/g, ' ').trim() || `Sejong camera ${id}`,
      city: 'Sejong',
      country: 'South Korea',
      stream_type: 'hls',
      source: 'Sejong City',
    },
  };
}

/**
 * The broadcast number a player page plays, or null. A page whose camera
 * address is itself a web stream (the city's drones) plays that instead, and
 * is left out. Exported for tests.
 */
export function broadcastOf(html: string): string | null {
  const seq = /var lbSeq = "(\d{8,30})"/.exec(html)?.[1];
  const camera = /var lcUrl = "([^"]*)"/.exec(html)?.[1] ?? '';
  return seq && !camera.includes('http') ? seq : null;
}

async function readSeq(page: string): Promise<string | null> {
  try {
    const res = await fetch(page, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(10000) });
    return res.ok ? broadcastOf(await res.text()) : null;
  } catch {
    return null;
  }
}

export const fetchSejongCameras = cachedSource('sejong', async (): Promise<CctvCamera[]> => {
  const res = await fetch(LIST_URL, {
    method: 'POST',
    headers: { 'User-Agent': UA, Accept: 'application/json', 'Content-Type': 'application/json', 'sjn-request-verb': 'find' },
    body: JSON.stringify({ poiCode: 'CT0001' }),
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`Sejong cameras HTTP ${res.status}`);
  const rows: SejongCameraRow[] = await res.json();
  if (!Array.isArray(rows) || !rows.length) throw new Error('Sejong cameras: no list');
  const seen = new Set<string>();
  const queue = rows.map(mapSejongCamera).filter((l): l is Listed => !!l && !seen.has(l.cam.id) && !!seen.add(l.cam.id));
  const listed: CctvCamera[] = [];
  const pages = [...queue];
  await Promise.all(Array.from({ length: Math.min(PAGES_AT_ONCE, pages.length) }, async () => {
    for (let l = pages.shift(); l; l = pages.shift()) {
      const seq = (await readSeq(l.page)) ?? knownSeq.get(l.cam.id);
      if (!seq) continue;
      knownSeq.set(l.cam.id, seq);
      listed.push({ ...l.cam, stream_url: streamOf(seq) });
    }
  }));
  // Back in list order, whatever order the pages answered in.
  const order = new Map(queue.map((l, i) => [l.cam.id, i]));
  listed.sort((a, b) => order.get(a.id)! - order.get(b.id)!);
  const cams = await playingOnly(listed, 6);
  console.log(`[OSIRIS] Sejong cameras: ${cams.length} (${queue.length - cams.length} without a stream or not playing)`);
  return cams;
}, REFRESH_MS);
