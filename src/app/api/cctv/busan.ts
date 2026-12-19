import { cachedSource } from '@/lib/sourceCache';
import { playingOnly } from './playing';
import type { CctvCamera } from './types';

/**
 * OSIRIS — Busan traffic cameras (Busan Metropolitan City ITS,
 * its.busan.go.kr)
 *
 * The list the city's traffic map reads, keyless: about 355 cameras on Busan's
 * roads, bridges and tunnels, each with a point and a live HLS stream on one of
 * the its-streamN.busan.go.kr:8443 servers (Access-Control-Allow-Origin: *).
 * Quality is mixed: about 75 stream at 1280×720 or more, about half at 320×240
 * or 352×240.
 *
 * A few cameras answer 404 at any time, so every playlist is read (see
 * ./playing) and the cameras that answer are kept, every REFRESH_MS.
 */

const UA = 'OSIRIS/5.0 (+https://osirisai.live)';
export const LIST_URL = 'https://its.busan.go.kr/api-n/v1/bsits/user/cctvs';
const REFRESH_MS = 2 * 60 * 60_000;
const CAMERA_ID = /^[A-Z]+\d+$/;
/** The only place a stream may point. */
const STREAM = /^https:\/\/its-stream\d+\.busan\.go\.kr:8443\/rtplive\/[A-Za-z0-9_-]+\.stream\/playlist\.m3u8$/;

/** Busan, padded; a row outside it is mis-geocoded. */
const BOUNDS = { minLat: 34.95, maxLat: 35.45, minLng: 128.75, maxLng: 129.35 };

/** One row of the camera list (only the fields we read). */
export interface BusanCameraRow {
  cctvId?: string | null;
  instlPos?: string | null;
  lat?: number | string | null;
  lot?: number | string | null;
  hlsAddr?: string | null;
}

/** Map one row, or null when it has no usable id, stream or place. Exported for tests. */
export function mapBusanCamera(r: BusanCameraRow): CctvCamera | null {
  const id = r?.cctvId?.trim() ?? '';
  const stream = r?.hlsAddr?.trim() ?? '';
  const lat = Number(r?.lat ?? NaN);
  const lng = Number(r?.lot ?? NaN);
  if (!CAMERA_ID.test(id) || !STREAM.test(stream)) return null;
  if (!(lat > BOUNDS.minLat && lat < BOUNDS.maxLat && lng > BOUNDS.minLng && lng < BOUNDS.maxLng)) return null;
  return {
    id: `busan-${id.toLowerCase()}`,
    lat: Math.round(lat * 1e6) / 1e6,
    lng: Math.round(lng * 1e6) / 1e6,
    name: r.instlPos?.replace(/\s+/g, ' ').trim() || `Busan camera ${id}`,
    city: 'Busan',
    country: 'South Korea',
    stream_url: stream,
    stream_type: 'hls',
    source: 'Busan City',
  };
}

export const fetchBusanCameras = cachedSource('busan', async (): Promise<CctvCamera[]> => {
  const res = await fetch(LIST_URL, {
    headers: { 'User-Agent': UA, Accept: 'application/json' },
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) throw new Error(`Busan cameras HTTP ${res.status}`);
  const rows: BusanCameraRow[] = await res.json();
  if (!Array.isArray(rows) || !rows.length) throw new Error('Busan cameras: no list');
  const seen = new Set<string>();
  const listed = rows
    .map(mapBusanCamera)
    .filter((c): c is CctvCamera => !!c && !seen.has(c.id) && !!seen.add(c.id));
  const cams = await playingOnly(listed, 8);
  console.log(`[OSIRIS] Busan cameras: ${cams.length} (${listed.length - cams.length} not playing)`);
  return cams;
}, REFRESH_MS);
