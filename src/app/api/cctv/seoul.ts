import { cachedSource } from '@/lib/sourceCache';
import type { CctvCamera } from './types';

/**
 * OSIRIS — Seoul traffic cameras (TOPIS, Seoul Metropolitan Government)
 *
 * The camera search of Seoul's transport centre, topis.seoul.go.kr, lists its
 * cameras with a point and a name, without a key: about 500 on the urban
 * expressways and main roads, from the city and the Seoul police. The list
 * does not say where a camera's live stream is; the map asks for that when a
 * camera is opened (selectCctvInfo.do), and so does OSIRIS: a camera's
 * stream_url is /api/cctv/stream?src=seoul, which looks the stream up and
 * redirects to it (HLS, mostly 720×480, Access-Control-Allow-Origin: *).
 */

const UA = 'OSIRIS/5.0 (+https://osirisai.live)';
export const LIST_URL = 'https://topis.seoul.go.kr/map/cctv/selectCctvList.do';

/** Seoul, padded; a row outside it is mis-geocoded. */
const BOUNDS = { minLat: 37.4, maxLat: 37.75, minLng: 126.7, maxLng: 127.25 };

/** One row of the list (only the fields we read). */
export interface TopisCameraRow {
  camId?: string | number | null;
  camName?: string | null;
  lat?: number | null;
  lng?: number | null;
}

/** Map one row, or null when it has no place. Exported for tests. */
export function mapTopisCamera(r: TopisCameraRow): CctvCamera | null {
  const id = String(r?.camId ?? '').trim();
  if (!/^\d{1,6}$/.test(id)) return null;
  const { lat, lng } = r;
  if (typeof lat !== 'number' || typeof lng !== 'number') return null;
  if (lat < BOUNDS.minLat || lat > BOUNDS.maxLat || lng < BOUNDS.minLng || lng > BOUNDS.maxLng) return null;
  return {
    id: `seoul-${id}`,
    lat,
    lng,
    name: r.camName?.replace(/\s+/g, ' ').trim() || `Seoul camera ${id}`,
    city: 'Seoul',
    country: 'South Korea',
    stream_url: `/api/cctv/stream?src=seoul&cam=${id}`,
    stream_type: 'hls',
    source: 'Seoul TOPIS',
  };
}

export const fetchSeoulCameras = cachedSource('seoul', async (): Promise<CctvCamera[]> => {
  const res = await fetch(LIST_URL, {
    method: 'POST',
    headers: { 'User-Agent': UA, Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' },
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) throw new Error(`Seoul cameras HTTP ${res.status}`);
  const data = await res.json();
  const rows: TopisCameraRow[] = Array.isArray(data?.rows) ? data.rows : [];
  if (!rows.length) throw new Error('Seoul cameras: no list');
  const seen = new Set<string>();
  const cams = rows
    .map(mapTopisCamera)
    .filter((c): c is CctvCamera => !!c && !seen.has(c.id) && !!seen.add(c.id));
  console.log(`[OSIRIS] Seoul cameras — TOPIS: ${cams.length}`);
  return cams;
});
