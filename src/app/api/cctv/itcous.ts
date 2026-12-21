import { cachedSource } from '@/lib/sourceCache';
import { playingOnly } from './playing';
import type { CctvCamera } from './types';

/**
 * OSIRIS — Yeosu and Jecheon traffic cameras (South Korea)
 *
 * Both cities' traffic information centres (its.yeosu.go.kr,
 * its.jecheon.go.kr) run the same web software, named "itcous" in its scripts,
 * and its map reads the same list from each: keyless, a point and a live HLS
 * stream per camera (Access-Control-Allow-Origin: *).
 *   Yeosu:   114 cameras, 6 of them 1920×1080, 29 1280×720, most of the rest
 *            720×480, the city's own and the national roads'.
 *   Jecheon: 7 cameras, all 1920×1080.
 *
 * A camera can stop at any time, so every playlist is read (see ./playing) and
 * the cameras that answer are kept, every REFRESH_MS.
 */

const UA = 'OSIRIS/5.0 (+https://osirisai.live)';
const REFRESH_MS = 2 * 60 * 60_000;

export interface ItcousCity {
  key: string;
  city: string;
  listUrl: string;
  /** The only places a stream may point. Its file name is the camera's own id. */
  stream: RegExp;
  /** The city, padded; a row outside it is mis-geocoded. */
  bounds: { minLat: number; maxLat: number; minLng: number; maxLng: number };
}

export const YEOSU: ItcousCity = {
  key: 'yeosu',
  city: 'Yeosu',
  listUrl: 'https://its.yeosu.go.kr/traffic/getCctvList',
  stream: /^https:\/\/(?:itsstream\.yeosu\.go\.kr:443\/live|its\.yeosu\.go\.kr\/stream)\/(\w+)\.stream\/playlist\.m3u8$/,
  bounds: { minLat: 34.4, maxLat: 35.05, minLng: 127.4, maxLng: 127.95 },
};

export const JECHEON: ItcousCity = {
  key: 'jecheon',
  city: 'Jecheon',
  listUrl: 'https://its.jecheon.go.kr/traffic/getCctvList.do',
  stream: /^https:\/\/its\.jecheon\.go\.kr:8080\/live\/(\w+)\.stream\/playlist\.m3u8$/,
  bounds: { minLat: 36.9, maxLat: 37.3, minLng: 127.9, maxLng: 128.5 },
};

/** One row of the camera list (only the fields we read). */
export interface ItcousCameraRow {
  CCTV_NM?: string | null;
  HTTPADDR?: string | null;
  X_CRDN?: number | string | null;
  Y_CRDN?: number | string | null;
}

/** Map one row, or null when it has no usable stream or place. Exported for tests. */
export function mapItcousCamera(r: ItcousCameraRow, c: ItcousCity): CctvCamera | null {
  const m = c.stream.exec(r?.HTTPADDR?.trim() ?? '');
  const lat = Number(r?.Y_CRDN ?? NaN);
  const lng = Number(r?.X_CRDN ?? NaN);
  const b = c.bounds;
  if (!m || !(lat > b.minLat && lat < b.maxLat && lng > b.minLng && lng < b.maxLng)) return null;
  return {
    id: `${c.key}-${m[1].toLowerCase()}`,
    lat: Math.round(lat * 1e6) / 1e6,
    lng: Math.round(lng * 1e6) / 1e6,
    name: r.CCTV_NM?.replace(/\s+/g, ' ').trim() || `${c.city} camera ${m[1]}`,
    city: c.city,
    country: 'South Korea',
    stream_url: m[0],
    stream_type: 'hls',
    source: `${c.city} City`,
  };
}

async function fetchCity(c: ItcousCity): Promise<CctvCamera[]> {
  const res = await fetch(c.listUrl, {
    method: 'POST',
    headers: { 'User-Agent': UA, Accept: 'application/json' },
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) throw new Error(`${c.city} cameras HTTP ${res.status}`);
  // Yeosu's newer version wraps the list in `data`.
  const body: { resultList?: ItcousCameraRow[]; data?: { resultList?: ItcousCameraRow[] } } = await res.json();
  const rows = body?.resultList ?? body?.data?.resultList;
  if (!Array.isArray(rows) || !rows.length) throw new Error(`${c.city} cameras: no list`);
  const seen = new Set<string>();
  const listed = rows
    .map(r => mapItcousCamera(r, c))
    .filter((cam): cam is CctvCamera => !!cam && !seen.has(cam.id) && !!seen.add(cam.id));
  const cams = await playingOnly(listed, 6);
  console.log(`[OSIRIS] ${c.city} cameras: ${cams.length} (${listed.length - cams.length} not playing)`);
  return cams;
}

export const fetchYeosuCameras = cachedSource('yeosu', () => fetchCity(YEOSU), REFRESH_MS);
export const fetchJecheonCameras = cachedSource('jecheon', () => fetchCity(JECHEON), REFRESH_MS);
