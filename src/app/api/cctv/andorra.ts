import { cachedSource } from '@/lib/sourceCache';
import { currentOnly } from './queensland';
import type { CctvCamera } from './types';

/**
 * OSIRIS — Andorra road cameras (Mobilitat, Govern d'Andorra)
 *
 * The government's traffic site, www.mobilitat.ad, reads its cameras from
 * app.mobilitat.ad/api/v1/cameras, keyless: 70 on the country's main roads,
 * passes and the two border posts. A camera's "picture" is a short animated
 * GIF of its last few frames, 470×320 with the road and time written below,
 * renewed every few minutes.
 *
 * The GIFs are 1–2 MB, too much to ask for every few seconds as a still is, so
 * they are shown the way a motion-JPEG stream is: loaded once and left to run.
 * The agency's own page adds a time stamp to each link to get past its CDN,
 * which otherwise holds a GIF for half an hour. LOOP_ROUTE does the same with
 * one stamp per LOOP_MS, so everyone watching a camera shares one copy.
 */

const UA = 'OSIRIS/5.0 (+https://osirisai.live)';
export const CAMERAS_URL = 'https://app.mobilitat.ad/api/v1/cameras';
/** Where a camera's stream_url sends the browser: its current loop. */
export const LOOP_ROUTE = '/api/cctv/andorra';
export const LOOP_MS = 5 * 60 * 1000;
/** The only place a loop may come from. */
const IMAGE_BASE = 'https://imgs.mobilitat.ad/prod/';
const IMAGE = /^https:\/\/imgs\.mobilitat\.ad\/prod\/([\w-]+\.gif)(?:\?|$)/i;

/** Andorra, padded; a row outside it is mis-geocoded. */
const BOUNDS = { minLat: 42.4, maxLat: 42.7, minLng: 1.38, maxLng: 1.82 };

/** One row of /cameras (only the fields we read). */
export interface AndorraCameraRow {
  id?: number | null;
  title?: string | null;
  lat?: string | number | null;
  lng?: string | number | null;
  url_gif?: string | null;
}

/** "CG2 / PK 18+350 (Soldeu Nord) / 1.854 metres" → "CG2 / PK 18+350 (Soldeu Nord)". Exported for tests. */
export const cameraName = (title: string | null | undefined) =>
  (title ?? '').replace(/\s+/g, ' ').replace(/\s*\/?\s*[\d.,]+\s*metres?\.?\s*$/i, '').trim();

/** The link to a camera's loop as it is now, or null when `file` is not the name of one. */
export function currentLoopUrl(file: string, now = Date.now()): string | null {
  return /^[\w-]+\.gif$/i.test(file) ? `${IMAGE_BASE}${file}?t=${Math.floor(now / LOOP_MS)}` : null;
}

/** Map one row, or null when it has no place or picture. Exported for tests. */
export function mapAndorraCamera(r: AndorraCameraRow): CctvCamera | null {
  const file = IMAGE.exec(r?.url_gif?.trim() ?? '')?.[1];
  if (!file || !Number.isInteger(r.id)) return null;
  const lat = Number(r.lat || NaN);
  const lng = Number(r.lng || NaN);
  if (!(lat > BOUNDS.minLat && lat < BOUNDS.maxLat && lng > BOUNDS.minLng && lng < BOUNDS.maxLng)) return null;
  return {
    id: `andorra-${r.id}`,
    lat: Math.round(lat * 1e6) / 1e6,
    lng: Math.round(lng * 1e6) / 1e6,
    name: cameraName(r.title) || `Andorra camera ${r.id}`,
    city: 'Andorra',
    country: 'Andorra',
    stream_url: `${LOOP_ROUTE}?img=${file}`,
    stream_type: 'mjpeg',
    source: "Mobilitat, Govern d'Andorra",
  };
}

export const fetchAndorraCameras = cachedSource('andorra', async (): Promise<CctvCamera[]> => {
  const res = await fetch(CAMERAS_URL, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(12000) });
  if (!res.ok) throw new Error(`Andorra cameras HTTP ${res.status}`);
  const data = await res.json();
  const rows: AndorraCameraRow[] = Array.isArray(data?.result) ? data.result : [];
  if (!rows.length) throw new Error('Andorra cameras: no list');
  const seen = new Set<string>();
  const listed = rows
    .map(mapAndorraCamera)
    .filter((c): c is CctvCamera => !!c && !seen.has(c.id) && !!seen.add(c.id));
  // The check reads a picture's date, so it is given each loop's own address.
  const loopOf = (c: CctvCamera) => currentLoopUrl(c.stream_url!.split('img=')[1])!;
  const current = new Set((await currentOnly(listed.map(c => ({ ...c, feed_url: loopOf(c) })))).map(c => c.id));
  const cams = listed.filter(c => current.has(c.id));
  console.log(`[OSIRIS] Andorra cameras — Mobilitat: ${cams.length} current of ${listed.length}`);
  return cams;
});
