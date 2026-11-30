import { cachedSource } from '@/lib/sourceCache';
import type { CctvCamera } from './types';

/**
 * OSIRIS — Daegu traffic cameras (Daegu Metropolitan City, car.daegu.go.kr)
 *
 * The list the city's traffic map reads, keyless: about 180 cameras at its
 * main crossings, each a live HLS stream on carcctv.daegu.go.kr
 * (Access-Control-Allow-Origin: *), 640×480 to 1920×1080. The list gives each
 * camera a channel number, and the map's script works out from it which of
 * the server's applications carries the channel, as streamUrl does here.
 *
 * Facility type 04 is a traffic camera. The list also has nine of type 05,
 * mostly forest-fire lookouts, whose streams all answer 404. About four of the
 * traffic cameras are off at any time; they are not looked for, because the
 * server starts a stream only when it is asked for and can take longer to than
 * a check can wait, so checking hid more cameras that work than ones that don't.
 */

const UA = 'OSIRIS/5.0 (+https://osirisai.live)';
export const LIST_URL = 'https://car.daegu.go.kr/map/ajax/getCCTVList/';
const CAMERA = '04';

/** Daegu, padded; a row outside it is mis-geocoded. */
const BOUNDS = { minLat: 35.55, maxLat: 36.35, minLng: 128.3, maxLng: 128.85 };

/** One row of getCCTVList (only the fields we read). */
export interface DaeguCameraRow {
  facTypCd?: string | null;
  facNm?: string | null;
  useYn?: string | null;
  coordX?: number | null;
  coordY?: number | null;
  cctv?: number | null;
}

/** The stream of a channel, or null for a channel the map's script has no server for. Exported for tests. */
export function streamUrl(channel: number): string | null {
  if (!Number.isInteger(channel) || channel < 1 || channel > 300) return null;
  const app = channel <= 75 ? 1 : channel <= 150 ? 2 : channel <= 255 ? 3 : 4;
  return `https://carcctv.daegu.go.kr/live${app}/_definst_/ch${channel}.stream/playlist.m3u8`;
}

/** Map one row, or null when it is not a camera in use, or has no stream or place. Exported for tests. */
export function mapDaeguCamera(r: DaeguCameraRow): CctvCamera | null {
  if (r?.facTypCd !== CAMERA || r.useYn !== 'Y') return null;
  const url = streamUrl(r.cctv ?? NaN);
  const { coordX: lng, coordY: lat } = r;
  if (!url || typeof lat !== 'number' || typeof lng !== 'number') return null;
  if (lat < BOUNDS.minLat || lat > BOUNDS.maxLat || lng < BOUNDS.minLng || lng > BOUNDS.maxLng) return null;
  return {
    id: `daegu-${r.cctv}`,
    lat,
    lng,
    name: r.facNm?.replace(/\s+/g, ' ').trim() || `Daegu camera ${r.cctv}`,
    city: 'Daegu',
    country: 'South Korea',
    stream_url: url,
    stream_type: 'hls',
    source: 'Daegu Metropolitan City',
  };
}

export const fetchDaeguCameras = cachedSource('daegu', async (): Promise<CctvCamera[]> => {
  const res = await fetch(LIST_URL, {
    method: 'POST',
    headers: { 'User-Agent': UA, Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `fac_typ_cd=${CAMERA}`,
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) throw new Error(`Daegu cameras HTTP ${res.status}`);
  const data = await res.json();
  const rows: DaeguCameraRow[] = Array.isArray(data?.result) ? data.result : [];
  if (!rows.length) throw new Error('Daegu cameras: no list');
  const seen = new Set<string>();
  const cams = rows
    .map(mapDaeguCamera)
    .filter((c): c is CctvCamera => !!c && !seen.has(c.id) && !!seen.add(c.id));
  console.log(`[OSIRIS] Daegu cameras: ${cams.length}`);
  return cams;
});
