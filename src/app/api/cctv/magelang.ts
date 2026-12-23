import { cachedSource } from '@/lib/sourceCache';
import { playingOnly } from './playing';
import type { CctvCamera } from './types';

/**
 * OSIRIS — Magelang city cameras (Pemerintah Kota Magelang, CCTV Kota
 * Magelang)
 *
 * The city government's public camera map, cctv.magelangkota.go.id/map,
 * keyless: ~115 camera points at the city's junctions, terminal and parks.
 * The page carries them in its map element's data-locations attribute, each
 * with a point and its monitor: an HLS stream and a private flag. Only the
 * public ones are shown.
 *
 * The streams sit on three of the city's servers. Only
 * dev.cctv.magelangkota.go.id answers a browser on another site
 * (Access-Control-Allow-Origin: *); restreamer.magelangkota.go.id sends no
 * such header and stream.cctv.magelangkota.go.id does not answer, so STREAM
 * keeps the first. That one carries every HD camera the city has: 16
 * at 1280×720 to 2688×1520, the rest 640×360 to 704×576.
 *
 * A few answer 404 at any time, so every playlist is read (see ./playing) and
 * the cameras that answer are kept, every REFRESH_MS.
 */

const UA = 'OSIRIS/5.0 (+https://osirisai.live)';
export const MAP_URL = 'https://cctv.magelangkota.go.id/map';
const REFRESH_MS = 2 * 60 * 60_000;
/** The only place a stream may point. */
const STREAM = /^https:\/\/dev\.cctv\.magelangkota\.go\.id\/memfs\/[0-9a-f-]{36}\.m3u8$/;

/** The city, padded; a row outside it is mis-geocoded. */
const BOUNDS = { minLat: -7.56, maxLat: -7.39, minLng: 110.17, maxLng: 110.27 };

/** One point of the map (only the fields we read). */
export interface MagelangLocation {
  id?: number | string | null;
  name?: string | null;
  latitude?: string | number | null;
  longitude?: string | number | null;
  monitor?: { hls_link?: string | null; private?: boolean | null } | null;
}

/** The map page's points, or null when the page has none. Exported for tests. */
export function locationsOf(html: string): MagelangLocation[] | null {
  const attr = /data-locations='([^']*)'/.exec(html)?.[1];
  if (!attr) return null;
  const json = attr
    .replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  try {
    const rows = JSON.parse(json);
    return Array.isArray(rows) ? rows : null;
  } catch {
    return null;
  }
}

/** Map one point, or null when it is private, or has no stream or place. Exported for tests. */
export function mapMagelangCamera(r: MagelangLocation): CctvCamera | null {
  const id = String(r?.id ?? '');
  const url = r?.monitor?.hls_link?.trim() ?? '';
  const lat = Number(r?.latitude ?? NaN);
  const lng = Number(r?.longitude ?? NaN);
  if (r?.monitor?.private !== false || !/^\d+$/.test(id) || !STREAM.test(url)) return null;
  if (!(lat > BOUNDS.minLat && lat < BOUNDS.maxLat && lng > BOUNDS.minLng && lng < BOUNDS.maxLng)) return null;
  return {
    id: `magelang-${id}`,
    lat: Math.round(lat * 1e6) / 1e6,
    lng: Math.round(lng * 1e6) / 1e6,
    name: r.name?.replace(/^\s*CCTV[\s-]+/i, '').replace(/\s+/g, ' ').trim() || `Magelang camera ${id}`,
    city: 'Magelang',
    country: 'Indonesia',
    stream_url: url,
    stream_type: 'hls',
    source: 'Pemerintah Kota Magelang',
  };
}

export const fetchMagelangCameras = cachedSource('magelang', async (): Promise<CctvCamera[]> => {
  const res = await fetch(MAP_URL, { headers: { 'User-Agent': UA, Accept: 'text/html' }, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`Magelang cameras HTTP ${res.status}`);
  const rows = locationsOf(await res.text());
  if (!rows?.length) throw new Error('Magelang cameras: no map points');
  // Ids and streams both unique: a stream can be listed at more than one point.
  const seen = new Set<string>();
  const listed = rows
    .map(mapMagelangCamera)
    .filter((c): c is CctvCamera => !!c && !seen.has(c.id) && !seen.has(c.stream_url!) && !!seen.add(c.id).add(c.stream_url!));
  const cams = await playingOnly(listed, 6);
  console.log(`[OSIRIS] Magelang cameras: ${cams.length} (${listed.length - cams.length} not playing)`);
  return cams;
}, REFRESH_MS);
