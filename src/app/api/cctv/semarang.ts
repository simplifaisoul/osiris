import { cachedSource } from '@/lib/sourceCache';
import { playingOnly } from './playing';
import type { CctvCamera } from './types';

/**
 * OSIRIS — Semarang city cameras (Pantau Semarang, Central Java)
 *
 * The city government's public camera wall, pantausemar.semarangkota.go.id,
 * keyless: about 75 live cameras of its transport, public-works and
 * information departments, at crossings, flood pumps and the waterfront. The
 * page's map carries them as a script array, `var cctvs = [...]`, each with a
 * point and an HLS stream on livepantau.semarangkota.go.id
 * (Access-Control-Allow-Origin: *), 352×288 up to 4K.
 *
 * About a quarter answer 404 at any time, so every playlist is read (see
 * ./playing) and the cameras that answer are kept, every REFRESH_MS.
 */

const UA = 'OSIRIS/5.0 (+https://osirisai.live)';
export const PAGE_URL = 'https://pantausemar.semarangkota.go.id/';
const REFRESH_MS = 2 * 60 * 60_000;
/** The only place a stream may point. Its path is the stream's own id. */
const STREAM = /^https:\/\/livepantau\.semarangkota\.go\.id\/([0-9a-f]{8}-[0-9a-f-]{27})\/index\.m3u8$/;

/** The city, padded; a row outside it is mis-geocoded. */
const BOUNDS = { minLat: -7.2, maxLat: -6.85, minLng: 110.2, maxLng: 110.6 };

/** One site of the array (only the fields we read). */
export interface SemarangSite {
  lat?: string | number | null;
  lng?: string | number | null;
  owner_name?: string | null;
  links?: Array<{ name?: string | null; url?: string | null }> | null;
}

/** The map's camera array, read out of the page. Throws when there is none. Exported for tests. */
export function readSites(html: string): SemarangSite[] {
  const json = html.match(/var\s+cctvs\s*=\s*(\[[^\n]*\])\s*;/)?.[1];
  if (!json) throw new Error('Semarang cameras: the page has no camera list');
  return JSON.parse(json) as SemarangSite[];
}

/** Map one site to its cameras. Exported for tests. */
export function mapSemarangSite(s: SemarangSite): CctvCamera[] {
  const lat = Number(s?.lat || NaN);
  const lng = Number(s?.lng || NaN);
  if (!(lat > BOUNDS.minLat && lat < BOUNDS.maxLat && lng > BOUNDS.minLng && lng < BOUNDS.maxLng)) return [];
  return (s.links ?? []).flatMap((link): CctvCamera[] => {
    const m = STREAM.exec(link?.url?.trim() ?? '');
    if (!m) return [];
    return [{
      id: `semarang-${m[1]}`,
      lat: Math.round(lat * 1e6) / 1e6,
      lng: Math.round(lng * 1e6) / 1e6,
      name: link.name?.replace(/\s+/g, ' ').trim() || s.owner_name?.replace(/\s+/g, ' ').trim() || 'Semarang camera',
      city: 'Semarang',
      country: 'Indonesia',
      stream_url: m[0],
      stream_type: 'hls',
      source: 'Pemerintah Kota Semarang',
    }];
  });
}

export const fetchSemarangCameras = cachedSource('semarang', async (): Promise<CctvCamera[]> => {
  const res = await fetch(PAGE_URL, { headers: { 'User-Agent': UA, Accept: 'text/html' }, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`Semarang cameras HTTP ${res.status}`);
  const seen = new Set<string>();
  const listed = readSites(await res.text())
    .flatMap(mapSemarangSite)
    .filter(c => !seen.has(c.id) && !!seen.add(c.id));
  const cams = await playingOnly(listed, 6);
  console.log(`[OSIRIS] Semarang cameras: ${cams.length} (${listed.length - cams.length} not playing)`);
  return cams;
}, REFRESH_MS);
