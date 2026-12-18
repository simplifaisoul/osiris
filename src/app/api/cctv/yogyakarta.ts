import { cachedSource } from '@/lib/sourceCache';
import { onePerSite } from './norway';
import { playingOnly } from './playing';
import type { CctvCamera } from './types';

/**
 * OSIRIS — Yogyakarta city cameras (Pemerintah Kota Yogyakarta, Jogja Smart
 * Service)
 *
 * The city government's public camera map, cctv.jogjakota.go.id, keyless:
 * about 150 live cameras of its transport agency's traffic-light junctions
 * (ATCS), Malioboro and the Tugu–Kraton axis, its parks, river banks and
 * public buildings. The map reads them from home/getdata, each with a point
 * and an HLS stream on cctvjss.jogjakota.go.id (Access-Control-Allow-Origin:
 * *), mostly 1280×720, some 1920×1080. That endpoint answers only a request
 * that says it is the page's own script (X-Requested-With), so it is sent.
 *
 * The list marks each camera public, private or under maintenance; only the
 * public ones are shown. A few answer 404 at any time, so every playlist is
 * read (see ./playing) and the cameras that answer are kept, every REFRESH_MS.
 * Cameras that share a point get one pin (see ./norway).
 */

const UA = 'OSIRIS/5.0 (+https://osirisai.live)';
export const LIST_URL = 'https://cctv.jogjakota.go.id/home/getdata';
const REFRESH_MS = 2 * 60 * 60_000;
const PUBLIC = '0';
/** The only place a stream may point. */
const STREAM = /^https:\/\/cctvjss\.jogjakota\.go\.id\/[A-Za-z0-9_-]+\/[A-Za-z0-9_.-]+\.stream\/playlist\.m3u8$/;

/** The city, padded; a row outside it is mis-geocoded. */
const BOUNDS = { minLat: -7.88, maxLat: -7.7, minLng: 110.3, maxLng: 110.45 };

/** One row of home/getdata (only the fields we read). */
export interface YogyakartaCameraRow {
  cctv_id?: string | null;
  cctv_title?: string | null;
  cctv_link?: string | null;
  cctv_latitude?: string | number | null;
  cctv_longitude?: string | number | null;
  cctv_status?: string | null;
}

/** Map one row, or null when it is not public, or has no stream or place. Exported for tests. */
export function mapYogyakartaCamera(r: YogyakartaCameraRow): CctvCamera | null {
  if (r?.cctv_status !== PUBLIC || !/^\d+$/.test(r.cctv_id ?? '')) return null;
  const url = r.cctv_link?.trim() ?? '';
  const lat = Number(r.cctv_latitude || NaN);
  const lng = Number(r.cctv_longitude || NaN);
  if (!STREAM.test(url) || !(lat > BOUNDS.minLat && lat < BOUNDS.maxLat && lng > BOUNDS.minLng && lng < BOUNDS.maxLng)) return null;
  return {
    id: `yogyakarta-${r.cctv_id}`,
    lat: Math.round(lat * 1e6) / 1e6,
    lng: Math.round(lng * 1e6) / 1e6,
    name: r.cctv_title?.replace(/_/g, ' ').replace(/\s+/g, ' ').trim() || `Yogyakarta camera ${r.cctv_id}`,
    city: 'Yogyakarta',
    country: 'Indonesia',
    stream_url: url,
    stream_type: 'hls',
    source: 'Pemerintah Kota Yogyakarta',
  };
}

export const fetchYogyakartaCameras = cachedSource('yogyakarta', async (): Promise<CctvCamera[]> => {
  const res = await fetch(LIST_URL, {
    headers: { 'User-Agent': UA, Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`Yogyakarta cameras HTTP ${res.status}`);
  const rows: YogyakartaCameraRow[] = await res.json();
  if (!Array.isArray(rows) || !rows.length) throw new Error('Yogyakarta cameras: no list');
  // Ids and streams both unique: two rows can share one stream.
  const seen = new Set<string>();
  const listed = rows
    .map(mapYogyakartaCamera)
    .filter((c): c is CctvCamera => !!c && !seen.has(c.id) && !seen.has(c.stream_url!) && !!seen.add(c.id).add(c.stream_url!));
  const playing = await playingOnly(listed, 6);
  const cams = onePerSite(playing);
  console.log(`[OSIRIS] Yogyakarta cameras: ${cams.length} sites (${listed.length - playing.length} not playing)`);
  return cams;
}, REFRESH_MS);
