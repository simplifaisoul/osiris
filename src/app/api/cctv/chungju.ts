import { cachedSource } from '@/lib/sourceCache';
import { playingOnly } from './playing';
import type { CctvCamera } from './types';

/**
 * OSIRIS — Chungju traffic cameras (Chungju City Traffic Information Center,
 * its.chungju.go.kr)
 *
 * The list the city's traffic map reads, keyless: about 55 cameras at its
 * crossings and interchanges and in the Chungju enterprise city, each with a
 * point and a live HLS stream on its.chungju.go.kr:4443
 * (Access-Control-Allow-Origin: *), almost all of them 1920×1080.
 *
 * A camera or two answer 404 at any time, so every playlist is read (see
 * ./playing) and the cameras that answer are kept, every REFRESH_MS.
 */

const UA = 'OSIRIS/5.0 (+https://osirisai.live)';
export const LIST_URL = 'https://its.chungju.go.kr/common/getCctvCtlr.do';
const REFRESH_MS = 2 * 60 * 60_000;
/** The only place a stream may point. Its file name is the camera's own id. */
const STREAM = /^https:\/\/its\.chungju\.go\.kr:4443\/live\/([A-Za-z0-9_-]+)\.stream\/playlist\.m3u8$/;

/** Chungju, padded; a row outside it is mis-geocoded. */
const BOUNDS = { minLat: 36.8, maxLat: 37.2, minLng: 127.7, maxLng: 128.1 };

/** One row of getCctvCtlr (only the fields we read). */
export interface ChungjuCameraRow {
  X_CRDN?: number | string | null;
  Y_CRDN?: number | string | null;
  ISTL_LCTN_NM?: string | null;
  STRM_HTTP_ADDR?: string | null;
  DEL_YN?: string | null;
}

/** Map one row, or null when it is deleted, or has no stream or place. Exported for tests. */
export function mapChungjuCamera(r: ChungjuCameraRow): CctvCamera | null {
  if (r?.DEL_YN !== 'N') return null;
  const m = STREAM.exec(r.STRM_HTTP_ADDR?.trim() ?? '');
  const lat = Number(r.Y_CRDN ?? NaN);
  const lng = Number(r.X_CRDN ?? NaN);
  if (!m || !(lat > BOUNDS.minLat && lat < BOUNDS.maxLat && lng > BOUNDS.minLng && lng < BOUNDS.maxLng)) return null;
  return {
    id: `chungju-${m[1].toLowerCase()}`,
    lat: Math.round(lat * 1e6) / 1e6,
    lng: Math.round(lng * 1e6) / 1e6,
    // The map numbers its places ("01.제1로터리"); the number is not part of the name.
    name: r.ISTL_LCTN_NM?.replace(/^\s*\d+\.\s*/, '').replace(/\s+/g, ' ').trim() || `Chungju camera ${m[1]}`,
    city: 'Chungju',
    country: 'South Korea',
    stream_url: m[0],
    stream_type: 'hls',
    source: 'Chungju City',
  };
}

export const fetchChungjuCameras = cachedSource('chungju', async (): Promise<CctvCamera[]> => {
  const res = await fetch(LIST_URL, {
    method: 'POST',
    headers: { 'User-Agent': UA, Accept: 'application/json' },
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) throw new Error(`Chungju cameras HTTP ${res.status}`);
  const rows: ChungjuCameraRow[] = await res.json();
  if (!Array.isArray(rows) || !rows.length) throw new Error('Chungju cameras: no list');
  const seen = new Set<string>();
  const listed = rows
    .map(mapChungjuCamera)
    .filter((c): c is CctvCamera => !!c && !seen.has(c.id) && !!seen.add(c.id));
  const cams = await playingOnly(listed, 4);
  console.log(`[OSIRIS] Chungju cameras: ${cams.length} (${listed.length - cams.length} not playing)`);
  return cams;
}, REFRESH_MS);
