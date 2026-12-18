import { cachedSource } from '@/lib/sourceCache';
import { playingOnly } from './playing';
import type { CctvCamera } from './types';

/**
 * OSIRIS — Ansan traffic cameras (Ansan City Traffic Information Center,
 * its.ansan.go.kr)
 *
 * Two calls the city's traffic map makes, keyless. selectCCTVListAll lists
 * about 90 cameras at its crossings, the Sihwa seawall and Daebu Island, with
 * points in the Korean TM grid. The map then asks selectCCTVDetail for the one
 * clicked, which gives its point in WGS84 and its live HLS stream on
 * its.ansan.go.kr (ports 50004 and 50005, Access-Control-Allow-Origin: *),
 * 1280×720 or 1920×1080. The stream's address is in the detail only, so each
 * camera's detail is read, DETAILS_AT_ONCE at a time.
 *
 * A camera or two answer 404 at any time, so every playlist is read (see
 * ./playing) and the cameras that answer are kept, every REFRESH_MS.
 */

const UA = 'OSIRIS/5.0 (+https://osirisai.live)';
export const LIST_URL = 'https://its.ansan.go.kr/traffic/selectCCTVListAll.do';
export const DETAIL_URL = 'https://its.ansan.go.kr/traffic/selectCCTVDetail.do';
const REFRESH_MS = 2 * 60 * 60_000;
const DETAILS_AT_ONCE = 3;
/** The only place a stream may point. */
const STREAM = /^https:\/\/its\.ansan\.go\.kr:5000\d\/live\/[A-Za-z0-9_]+\.stream\/playlist\.m3u8$/;
/** A camera id as the list gives it ("CC0003000"). */
const CAMERA_ID = /^[A-Z]{2}\d{7}$/;

/** Ansan with Daebu Island, padded; a row outside it is mis-geocoded. */
const BOUNDS = { minLat: 37.15, maxLat: 37.4, minLng: 126.5, maxLng: 126.98 };

/** One row of selectCCTVListAll (only the fields we read). */
export interface AnsanListRow {
  facId?: string | null;
  facLocation?: string | null;
}

/** One row of selectCCTVDetail (only the fields we read). */
export interface AnsanDetailRow {
  cctvId?: string | null;
  facLocation?: string | null;
  url?: string | null;
  wgs84X?: number | null;
  wgs84Y?: number | null;
}

/** Map one camera's detail, or null when it has no stream or place. Exported for tests. */
export function mapAnsanCamera(d: AnsanDetailRow): CctvCamera | null {
  const id = d?.cctvId?.trim() ?? '';
  const url = d.url?.trim() ?? '';
  const { wgs84Y: lat, wgs84X: lng } = d;
  if (!CAMERA_ID.test(id) || !STREAM.test(url) || typeof lat !== 'number' || typeof lng !== 'number') return null;
  if (!(lat > BOUNDS.minLat && lat < BOUNDS.maxLat && lng > BOUNDS.minLng && lng < BOUNDS.maxLng)) return null;
  return {
    id: `ansan-${id.toLowerCase()}`,
    lat: Math.round(lat * 1e6) / 1e6,
    lng: Math.round(lng * 1e6) / 1e6,
    name: d.facLocation?.replace(/\s+/g, ' ').trim() || `Ansan camera ${id}`,
    city: 'Ansan',
    country: 'South Korea',
    stream_url: url,
    stream_type: 'hls',
    source: 'Ansan City',
  };
}

async function post(url: string, body: string): Promise<{ rows?: unknown }> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'User-Agent': UA, Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) throw new Error(`Ansan cameras HTTP ${res.status}`);
  return res.json();
}

/** One camera's detail, or null if it could not be read. */
async function detail(id: string): Promise<AnsanDetailRow | null> {
  try {
    const data = await post(DETAIL_URL, `sCctvId=${encodeURIComponent(id)}`);
    return Array.isArray(data?.rows) ? (data.rows[0] as AnsanDetailRow) ?? null : null;
  } catch {
    return null;
  }
}

export const fetchAnsanCameras = cachedSource('ansan', async (): Promise<CctvCamera[]> => {
  const list = await post(LIST_URL, '');
  const rows = Array.isArray(list?.rows) ? (list.rows as AnsanListRow[]) : [];
  const ids = [...new Set(rows.map(r => r?.facId?.trim() ?? '').filter(id => CAMERA_ID.test(id)))];
  if (!ids.length) throw new Error('Ansan cameras: no list');

  const details: AnsanDetailRow[] = [];
  const queue = [...ids];
  await Promise.all(Array.from({ length: DETAILS_AT_ONCE }, async () => {
    for (let id = queue.shift(); id; id = queue.shift()) {
      const d = await detail(id);
      if (d) details.push(d);
    }
  }));

  const seen = new Set<string>();
  const listed = details
    .map(mapAnsanCamera)
    .filter((c): c is CctvCamera => !!c && !seen.has(c.id) && !!seen.add(c.id))
    .sort((a, b) => (a.id < b.id ? -1 : 1));
  if (!listed.length) throw new Error('Ansan cameras: no camera details');
  const cams = await playingOnly(listed, 4);
  console.log(`[OSIRIS] Ansan cameras: ${cams.length} of ${ids.length} (${listed.length - cams.length} not playing)`);
  return cams;
}, REFRESH_MS);
