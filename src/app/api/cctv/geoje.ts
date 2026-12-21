import { cachedSource } from '@/lib/sourceCache';
import { playingOnly } from './playing';
import type { CctvCamera } from './types';

/**
 * OSIRIS — Geoje traffic cameras (Geoje City Intelligent Transport System,
 * its.geoje.go.kr)
 *
 * The list the city's traffic map reads, keyless: 64 cameras at the island's
 * junctions, each with a point and a live HLS stream on the city's Wowza
 * account (Access-Control-Allow-Origin: *). 54 are 1920×1080 and 10 are
 * 1280×720. The list also carries eight cameras of the Busan–Geoje bridge
 * company on www.gklink.com, a server that does not answer; STREAM leaves
 * them out.
 *
 * A camera can stop at any time, so every playlist is read (see ./playing) and
 * the cameras that answer are kept, every REFRESH_MS.
 */

const UA = 'OSIRIS/5.0 (+https://osirisai.live)';
export const LIST_URL = 'https://its.geoje.go.kr/trafficinfo/cctvList.do';
const REFRESH_MS = 2 * 60 * 60_000;
const CAMERA_ID = /^CTV-\d+$/;
/** The only place a stream may point: streamlock.net gives each Wowza customer a host of its own, and this is Geoje's. */
const STREAM = /^https:\/\/637bef0325205\.streamlock\.net\/live\/\w+\.stream\/playlist\.m3u8$/;

/** Geoje, padded; a row outside it is mis-geocoded. */
const BOUNDS = { minLat: 34.6, maxLat: 35.1, minLng: 128.35, maxLng: 128.85 };

/** One row of the camera list (only the fields we read). */
export interface GeojeCameraRow {
  cctvId?: string | null;
  cctvNm?: string | null;
  cctvUrl?: string | null;
  xPos?: number | string | null;
  yPos?: number | string | null;
}

/** Map one row, or null when it has no usable id, stream or place. Exported for tests. */
export function mapGeojeCamera(r: GeojeCameraRow): CctvCamera | null {
  const id = r?.cctvId?.trim() ?? '';
  const stream = r?.cctvUrl?.trim() ?? '';
  const lat = Number(r?.yPos ?? NaN);
  const lng = Number(r?.xPos ?? NaN);
  if (!CAMERA_ID.test(id) || !STREAM.test(stream)) return null;
  if (!(lat > BOUNDS.minLat && lat < BOUNDS.maxLat && lng > BOUNDS.minLng && lng < BOUNDS.maxLng)) return null;
  return {
    id: `geoje-${id.toLowerCase()}`,
    lat: Math.round(lat * 1e6) / 1e6,
    lng: Math.round(lng * 1e6) / 1e6,
    name: r.cctvNm?.replace(/\s+/g, ' ').trim() || `Geoje camera ${id}`,
    city: 'Geoje',
    country: 'South Korea',
    stream_url: stream,
    stream_type: 'hls',
    source: 'Geoje City',
  };
}

export const fetchGeojeCameras = cachedSource('geoje', async (): Promise<CctvCamera[]> => {
  const res = await fetch(LIST_URL, {
    headers: { 'User-Agent': UA, Accept: 'application/json' },
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) throw new Error(`Geoje cameras HTTP ${res.status}`);
  const body: { resultList?: GeojeCameraRow[] } = await res.json();
  if (!Array.isArray(body?.resultList) || !body.resultList.length) throw new Error('Geoje cameras: no list');
  const seen = new Set<string>();
  const listed = body.resultList
    .map(mapGeojeCamera)
    .filter((c): c is CctvCamera => !!c && !seen.has(c.id) && !!seen.add(c.id));
  const cams = await playingOnly(listed, 6);
  console.log(`[OSIRIS] Geoje cameras: ${cams.length} (${listed.length - cams.length} not playing)`);
  return cams;
}, REFRESH_MS);
