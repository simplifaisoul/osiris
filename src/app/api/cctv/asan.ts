import { cachedSource } from '@/lib/sourceCache';
import { playingOnly } from './playing';
import type { CctvCamera } from './types';

/**
 * OSIRIS — Asan traffic cameras (Asan City Traffic Information Center,
 * its.asan.go.kr)
 *
 * The list the city's traffic map reads, keyless: about 125 cameras, the city's
 * own and the national-road cameras of the Daejeon Regional Office of Land,
 * Infrastructure and Transport. Each has a point and a live HLS stream on
 * strm1its/strm2its.asan.go.kr (Access-Control-Allow-Origin: *), mostly
 * 720×480, about 20 of them 1920×1080.
 *
 * Some cameras answer 404 at any time, so every playlist is read (see
 * ./playing) and the cameras that answer are kept, every REFRESH_MS.
 */

const UA = 'OSIRIS/5.0 (+https://osirisai.live)';
export const LIST_URL = 'https://its.asan.go.kr/api/cctv/list.do';
const REFRESH_MS = 2 * 60 * 60_000;
const CAMERA_ID = /^[A-Z]+\d+$/;
/** The only place a stream may point. */
const STREAM = /^https:\/\/strm\d+its\.asan\.go\.kr\/live\/[A-Za-z0-9_]+\.stream\/playlist\.m3u8$/;

/** Asan, padded; a row outside it is mis-geocoded. */
const BOUNDS = { minLat: 36.55, maxLat: 37.05, minLng: 126.75, maxLng: 127.25 };

/** One row of the camera list (only the fields we read). */
export interface AsanCameraRow {
  cctvId?: string | null;
  installLocation?: string | null;
  latitude?: number | string | null;
  longitude?: number | string | null;
  hlsAddr?: string | null;
}

/** Map one row, or null when it has no usable id, stream or place. Exported for tests. */
export function mapAsanCamera(r: AsanCameraRow): CctvCamera | null {
  const id = r?.cctvId?.trim() ?? '';
  const stream = r?.hlsAddr?.trim() ?? '';
  const lat = Number(r?.latitude ?? NaN);
  const lng = Number(r?.longitude ?? NaN);
  if (!CAMERA_ID.test(id) || !STREAM.test(stream)) return null;
  if (!(lat > BOUNDS.minLat && lat < BOUNDS.maxLat && lng > BOUNDS.minLng && lng < BOUNDS.maxLng)) return null;
  return {
    id: `asan-${id.toLowerCase()}`,
    lat: Math.round(lat * 1e6) / 1e6,
    lng: Math.round(lng * 1e6) / 1e6,
    // Each place ends with its operator ("배방교차로(아산시 교통정보센터)"), which is not part of the name.
    name: r.installLocation?.replace(/\([^()]*\)\s*$/, '').replace(/\s+/g, ' ').trim() || `Asan camera ${id}`,
    city: 'Asan',
    country: 'South Korea',
    stream_url: stream,
    stream_type: 'hls',
    source: 'Asan City',
  };
}

export const fetchAsanCameras = cachedSource('asan', async (): Promise<CctvCamera[]> => {
  const res = await fetch(LIST_URL, {
    headers: { 'User-Agent': UA, Accept: 'application/json' },
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) throw new Error(`Asan cameras HTTP ${res.status}`);
  const body: { list?: AsanCameraRow[] } = await res.json();
  if (!Array.isArray(body?.list) || !body.list.length) throw new Error('Asan cameras: no list');
  const seen = new Set<string>();
  const listed = body.list
    .map(mapAsanCamera)
    .filter((c): c is CctvCamera => !!c && !seen.has(c.id) && !!seen.add(c.id));
  const cams = await playingOnly(listed, 6);
  console.log(`[OSIRIS] Asan cameras: ${cams.length} (${listed.length - cams.length} not playing)`);
  return cams;
}, REFRESH_MS);
