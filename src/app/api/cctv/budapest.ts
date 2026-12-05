import { cachedSource } from '@/lib/sourceCache';
import type { CctvCamera } from './types';

/**
 * OSIRIS — Budapest's traffic cameras (Budapest Közút, the city's road
 * operator).
 *
 * About 280 cameras at the city's junctions and bridges, the ones its public
 * Közútfigyelő map shows (kozutfigyelo.budapestkozut.hu). The map's own API
 * answers without a key: POST /ikszr/list pages through the cameras (id, place,
 * position, status, when it last sent a picture), and POST /ikszr/cameraimage
 * answers one camera's current picture, 1920×1126, as base64 inside JSON. A
 * browser cannot show that as an image, so each camera points at
 * ./budapest/picture/route.ts, which asks for the picture when the camera is
 * opened.
 *
 * A camera the list marks inactive, or that has sent nothing for an hour, is
 * left out. Cameras facing different ways from one junction share its point;
 * the map shows one per junction, as it does for Alaska's.
 */

const API = 'https://kozutfigyelo-back.budapestkozut.hu/api';
const UA = 'OSIRIS/5.0 (+https://osirisai.live)';
/** The API refuses a page larger than this. */
const PAGE_SIZE = 100;
/** Ten pages is 1,000 cameras, well past the ~280 there are; a guard against a runaway page count. */
const MAX_PAGES = 10;
/** A camera that has sent nothing for this long, next to the newest in the list, has stopped. */
export const STALE_MS = 60 * 60 * 1000;
/** Budapest, padded; a row outside it is misplaced. */
const BOUNDS = { minLat: 47.3, maxLat: 47.65, minLng: 18.9, maxLng: 19.35 };

/** One camera as /ikszr/list answers it (only the fields we read). */
export interface BudapestCameraRow {
  external_id?: string | null;
  location_description?: string | null;
  latitude?: string | number | null;
  longitude?: string | number | null;
  is_active?: boolean | null;
  status?: string | null;
  last_data?: string | null;
}

/** "2026-12-04 06:07:05" → ms. The list writes every time in one zone, so only differences between them are used. */
const timeOf = (s: string | null | undefined) => Date.parse(`${s?.trim().replace(' ', 'T')}Z`);

/** Map one row, or null when it is inactive or has no usable id or position. Exported for tests. */
export function mapBudapestCamera(r: BudapestCameraRow): CctvCamera | null {
  const id = String(r?.external_id ?? '').trim();
  if (!/^\d{1,6}$/.test(id) || r.is_active !== true || r.status !== 'active') return null;
  const lat = Number(r.latitude);
  const lng = Number(r.longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < BOUNDS.minLat || lat > BOUNDS.maxLat || lng < BOUNDS.minLng || lng > BOUNDS.maxLng) return null;
  return {
    id: `bp-kozut-${id}`,
    lat: Math.round(lat * 1e6) / 1e6,
    lng: Math.round(lng * 1e6) / 1e6,
    name: r.location_description?.replace(/\s+/g, ' ').trim() || `Budapest camera ${id}`,
    city: 'Budapest',
    country: 'Hungary',
    feed_url: `/api/cctv/budapest/picture?id=${id}`,
    source: 'Budapest Közút',
  };
}

/**
 * The working cameras, one per junction: rows that map, whose last picture is
 * within STALE_MS of the newest one in the list. Exported for tests.
 */
export function workingCameras(rows: BudapestCameraRow[]): CctvCamera[] {
  const newest = Math.max(...rows.map(r => timeOf(r.last_data)).filter(Number.isFinite));
  const bySpot = new Map<string, CctvCamera>();
  for (const r of rows) {
    const sent = timeOf(r.last_data);
    if (!Number.isFinite(sent) || newest - sent > STALE_MS) continue;
    const cam = mapBudapestCamera(r);
    const spot = cam && `${cam.lat},${cam.lng}`;
    if (cam && !bySpot.has(spot!)) bySpot.set(spot!, cam);
  }
  return [...bySpot.values()];
}

async function post<T>(path: string, body: unknown, timeoutMs: number): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    method: 'POST',
    headers: { 'User-Agent': UA, Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`Budapest Közút ${path} HTTP ${res.status}`);
  return res.json() as Promise<T>;
}

interface ListAnswer { success?: boolean; data?: { docs?: BudapestCameraRow[]; pages?: number } }
interface PictureAnswer { success?: boolean; data?: { image?: string } }

/** The camera's current picture, or null when it has none. Throws when Budapest Közút cannot be read. */
export async function fetchBudapestPicture(id: string): Promise<Buffer | null> {
  const answer = await post<PictureAnswer>('/ikszr/cameraimage', { thumbnail: 0, externalId: id }, 10_000);
  const image = answer?.success ? answer.data?.image : undefined;
  if (typeof image !== 'string' || !image) return null;
  const jpeg = Buffer.from(image, 'base64');
  // A JPEG starts FF D8; anything else is not a picture.
  return jpeg.length > 2 && jpeg[0] === 0xff && jpeg[1] === 0xd8 ? jpeg : null;
}

export const fetchBudapestCameras = cachedSource('budapest', async (): Promise<CctvCamera[]> => {
  const rows: BudapestCameraRow[] = [];
  for (let page = 1, pages = 1; page <= Math.min(pages, MAX_PAGES); page++) {
    const answer = await post<ListAnswer>('/ikszr/list', { page, limit: PAGE_SIZE, objectType: 'cameras', filter: '' }, 12_000);
    if (!answer?.success || !Array.isArray(answer.data?.docs)) throw new Error('Budapest Közút cameras: no list');
    rows.push(...answer.data.docs);
    pages = Number(answer.data.pages) || 1;
  }
  const cams = workingCameras(rows);
  console.log(`[OSIRIS] Budapest cameras — Budapest Közút: ${cams.length} junctions from ${rows.length} cameras`);
  return cams;
});
