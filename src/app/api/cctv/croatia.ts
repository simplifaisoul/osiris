import { cachedSource } from '@/lib/sourceCache';
import { fetchAsfinagCameras } from './asfinag';
import { onePerSite } from './norway';
import { currentOnly } from './queensland';
import { withoutCamerasNear, type CctvCamera } from './types';

/**
 * OSIRIS — Croatia's motorway cameras (Hrvatske autoceste and Bina-Istra).
 *
 * Hrvatske autoceste (HAC), the state motorway company, shows its traffic
 * cameras on its public LiveTrafficHR map (karta.hac.hr), together with those
 * of the Istrian Y concession, Bina-Istra. The map reads every camera, with
 * its position, name and current picture, from one keyless list.
 *
 * The same list also carries the Croatian Auto Club's (HAK) copies of HAC's
 * cameras. Their positions can sit kilometres from HAC's own, so they cannot
 * be told apart from HAK's other cameras; the list's HAK rows are left out.
 * ASFINAG's list already shows HAK pictures, many of them HAC's cameras, so a
 * camera within 50 m of one of those is left to it. Pictures that have
 * stopped are left out (see ./queensland), and cameras that share a spot get
 * one pin (see ./norway).
 */

const UA = 'OSIRIS/5.0 (+https://osirisai.live)';
export const LIST_URL = 'https://cro3-tmp.hac.hr/api/publications/Cameras?filters=ImageUrl!=null';
/** Pictures come every few minutes; an hour without one means the camera has stopped. */
export const STALE_MS = 60 * 60 * 1000;
const CHECK_BUDGET_MS = 15000;
/** Croatia, padded; a point outside it is misplaced. */
const BOUNDS = { minLat: 42.3, maxLat: 46.6, minLng: 13.4, maxLng: 19.5 };

/** The picture hosts we accept, and who runs each. */
const OWNERS: ReadonlyArray<{ picture: RegExp; source: string }> = [
  { picture: /^https:\/\/cro3-tmp\.hac\.hr\/cameras\/[0-9a-f-]{36}\.jpg$/, source: 'Hrvatske autoceste' },
  { picture: /^https:\/\/kamere\.binaistra\.com\/[A-Za-z0-9_.-]{1,80}\.jpg$/, source: 'Bina-Istra' },
];

/** One row of the list (only the fields we read). */
export interface HacCamera {
  Id?: string | number | null;
  Latitude?: number | null;
  Longitude?: number | null;
  ImageUrl?: string | null;
  Titles?: Array<{ lang?: string; value?: string | null }> | null;
}

/** Map one camera, or null when its picture, owner or position is unusable. Exported for tests. */
export function mapCroatiaCamera(c: HacCamera): CctvCamera | null {
  const id = String(c?.Id ?? '');
  const picture = c?.ImageUrl ?? '';
  const owner = OWNERS.find(o => o.picture.test(picture) && !picture.includes('..'));
  const lat = c?.Latitude, lng = c?.Longitude;
  /* HAC's ids look like CAMERA:A1:BOS:154004; Bina-Istra's are long numbers. */
  if (!/^[A-Za-z0-9:_-]{1,48}$/.test(id) || !owner || typeof lat !== 'number' || typeof lng !== 'number') return null;
  if (lat < BOUNDS.minLat || lat > BOUNDS.maxLat || lng < BOUNDS.minLng || lng > BOUNDS.maxLng) return null;
  const title = (c.Titles?.find(t => t?.lang === 'hr') ?? c.Titles?.[0])?.value?.replace(/\s+/g, ' ').trim();
  return {
    id: `hr-${id.toLowerCase().replace(/[:_]/g, '-')}`,
    lat: Math.round(lat * 1e6) / 1e6,
    lng: Math.round(lng * 1e6) / 1e6,
    name: title || `Kamera ${id}`,
    city: title || 'Croatia',
    country: 'Croatia',
    feed_url: picture,
    source: owner.source,
  };
}

export const fetchCroatiaCameras = cachedSource('croatia', async (): Promise<CctvCamera[]> => {
  const res = await fetch(LIST_URL, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`HAC cameras HTTP ${res.status}`);
  const data = await res.json();
  if (!Array.isArray(data)) throw new Error('HAC cameras: no list');
  const all = (data as HacCamera[]).map(mapCroatiaCamera).filter((c): c is CctvCamera => !!c);
  // ASFINAG's list (./asfinag) already shows HAK's copies of many of these cameras; if it is down, show them all.
  const listed = withoutCamerasNear(all, await fetchAsfinagCameras().catch(() => []), 50);
  const cams = onePerSite(await currentOnly(listed, Date.now(), CHECK_BUDGET_MS, { staleMs: STALE_MS }));
  console.log(`[OSIRIS] Croatia cameras — HAC and Bina-Istra: ${cams.length} sites from ${listed.length} cameras (${all.length - listed.length} left to ASFINAG)`);
  return cams;
});
