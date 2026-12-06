import { request } from 'node:https';
import { cachedSource } from '@/lib/sourceCache';
import type { CctvCamera } from './types';

/**
 * OSIRIS — Puerto Rico's highway cameras (Autoridad de Carreteras y
 * Transportación, the territory's highway authority under the DTOP).
 *
 * The authority's Intelligent Transportation Systems site maps its cameras
 * on PR-18, PR-22, PR-26 and PR-52 and in San Juan. The map reads every
 * camera from one keyless page method, GetCctv: name, location, position and
 * the address of its picture, which the traffic centre renews every few
 * minutes. A camera whose picture has not changed for STALE_MS is left out.
 *
 * Every answer from its.act.pr.gov folds one header onto a line that starts
 * with a space. Browsers and curl accept that; Node's fetch refuses the whole
 * response. So the two requests made here, to that one host only, go through
 * node:https with its lenient header parser, and are capped in size and time.
 */

const UA = 'OSIRIS/5.0 (+https://osirisai.live)';
const SITE = 'https://its.act.pr.gov';
export const LIST_URL = `${SITE}/en/Default.aspx/GetCctv`;
/** An hour without a new picture means the camera has stopped. */
export const STALE_MS = 60 * 60 * 1000;
const CHECK_BUDGET_MS = 6000;
const CHECKS_AT_ONCE = 8;
const MAX_BYTES = 1_000_000;
/** Puerto Rico, padded; a point outside it is misplaced. */
const BOUNDS = { minLat: 17.8, maxLat: 18.6, minLng: -67.4, maxLng: -65.2 };

/** One camera of GetCctv's answer (only the fields we read). */
export interface PuertoRicoCamera {
  Id?: number | null;
  Name?: string | null;
  LocationEn?: string | null;
  Latitude?: number | null;
  Longitude?: number | null;
  ImageUrl?: string | null;
}

/** Map one camera, or null when its picture or position is unusable. Exported for tests. */
export function mapPuertoRicoCamera(c: PuertoRicoCamera): CctvCamera | null {
  const id = c?.Id;
  const picture = c?.ImageUrl ?? '';
  if (!Number.isInteger(id) || !/^\/images\/cameras\/[A-Za-z0-9_.-]{1,60}\.jpg$/.test(picture) || picture.includes('..')) return null;
  const lat = c.Latitude, lng = c.Longitude;
  if (typeof lat !== 'number' || typeof lng !== 'number') return null;
  if (lat < BOUNDS.minLat || lat > BOUNDS.maxLat || lng < BOUNDS.minLng || lng > BOUNDS.maxLng) return null;
  const code = (c.Name ?? '').replace(/\s+/g, ' ').trim();
  /* Highway cameras are coded road-km_n ("26-0.7_02 MD-IPV"). */
  const road = /^(\d{1,3})-(\d{1,3}(?:\.\d{1,2})?)_/.exec(code);
  let name = (c.LocationEn ?? '').replace(/\s+/g, ' ').trim();
  if (!name || name === code) name = road ? `PR-${road[1]} Km ${road[2]}` : code || `Camera ${id}`;
  return {
    id: `pr-act-${id}`,
    lat: Math.round(lat * 1e6) / 1e6,
    lng: Math.round(lng * 1e6) / 1e6,
    name,
    city: road ? `PR-${road[1]}` : 'San Juan',
    country: 'Puerto Rico',
    feed_url: `${SITE}${picture}`,
    source: 'ACT Puerto Rico',
  };
}

/** What the loader needs from one request. */
export interface Answer { status: number; lastModified?: string | null; text: string }
export type Send = (url: string, method: 'HEAD' | 'POST', body?: string) => Promise<Answer>;

/** A request to its.act.pr.gov with Node's lenient header parser (see above). */
const send: Send = (url, method, body) => new Promise((resolve, reject) => {
  if (!url.startsWith(`${SITE}/`)) return reject(new Error('ACT Puerto Rico: unexpected host'));
  const headers: Record<string, string> = { 'User-Agent': UA, Accept: method === 'POST' ? 'application/json' : 'image/*' };
  if (body !== undefined) headers['Content-Type'] = 'application/json; charset=utf-8';
  const req = request(url, { method, headers, insecureHTTPParser: true, timeout: 15000 }, res => {
    const chunks: Buffer[] = [];
    let size = 0;
    res.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BYTES) req.destroy(new Error('ACT Puerto Rico: answer too large'));
      else chunks.push(chunk);
    });
    res.on('end', () => resolve({ status: res.statusCode ?? 0, lastModified: res.headers['last-modified'] ?? null, text: Buffer.concat(chunks).toString('utf8') }));
    res.on('error', reject);
  });
  req.on('timeout', () => req.destroy(new Error('ACT Puerto Rico: timed out')));
  req.on('error', reject);
  req.end(body);
});

/** False only when the picture is gone or has not changed for STALE_MS; an error keeps the camera. */
async function isCurrent(cam: CctvCamera, now: number, http: Send): Promise<boolean> {
  try {
    const res = await http(cam.feed_url!, 'HEAD');
    if (res.status === 404 || res.status === 410) return false;
    const at = Date.parse(res.lastModified ?? '');
    return Number.isNaN(at) || now - at <= STALE_MS;
  } catch {
    return true;
  }
}

/** Read the list and leave out stopped pictures. Exported for tests, which pass their own `http`. */
export async function loadPuertoRicoCameras(http: Send = send, now = Date.now()): Promise<CctvCamera[]> {
  /* An ASP.NET page method: POST {} as JSON, the answer is wrapped in "d". */
  const res = await http(LIST_URL, 'POST', '{}');
  if (res.status !== 200) throw new Error(`ACT Puerto Rico cameras HTTP ${res.status}`);
  const data = JSON.parse(res.text);
  const list: PuertoRicoCamera[] | undefined = data?.d?.Cctv;
  if (data?.d?.Success !== true || !Array.isArray(list)) throw new Error('ACT Puerto Rico cameras: no list');
  const listed = list.map(mapPuertoRicoCamera).filter((c): c is CctvCamera => !!c);
  const keep = listed.map(() => true);
  const deadline = Date.now() + CHECK_BUDGET_MS;
  let next = 0;
  const worker = async () => {
    while (next < listed.length && Date.now() < deadline) {
      const i = next++;
      keep[i] = await isCurrent(listed[i], now, http);
    }
  };
  await Promise.all(Array.from({ length: Math.min(CHECKS_AT_ONCE, listed.length) }, worker));
  const cams = listed.filter((_, i) => keep[i]);
  console.log(`[OSIRIS] ACT Puerto Rico cameras: ${cams.length} current of ${listed.length}`);
  return cams;
}

export const fetchPuertoRicoCameras = cachedSource('puertorico', () => loadPuertoRicoCameras());
