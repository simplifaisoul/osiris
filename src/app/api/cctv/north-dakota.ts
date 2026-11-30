import { cachedSource } from '@/lib/sourceCache';
import { currentOnly } from './queensland';
import type { CctvCamera } from './types';

/**
 * OSIRIS — North Dakota DOT cameras (ND Roads)
 *
 * The file the department's travel map reads, keyless and
 * Access-Control-Allow-Origin: *: about 190 sites on the interstates and US
 * highways, mostly road-weather stations, each with three or four views of the
 * road (one of them down at the pavement). The stills are on www.dot.nd.gov,
 * 1920×1080, a new one about every ten minutes. One pin per site, showing its
 * first view along the road.
 *
 * The old feed, dotfiles.azureedge.net behind 511.nd.gov, is gone.
 */

const UA = 'OSIRIS/5.0 (+https://osirisai.live)';
export const CAMERAS_URL = 'https://travelfiles.dot.nd.gov/geojson_nc/cameras.json';
/** The only place a picture may come from. The list misses the slash in one and pads some with spaces. */
const IMAGE = /^https:\/\/www\.dot\.nd\.gov\/travel-info\/cameras\/[^?#\s/]+\.jpe?g$/i;
/** The picture checks (see ./queensland) stop here; the department's server is slow to connect. */
const CHECK_BUDGET_MS = 8000;

/** The state, padded; a row outside it is mis-geocoded. */
const BOUNDS = { minLat: 45.8, maxLat: 49.1, minLng: -104.2, maxLng: -96.4 };

/** One site of cameras.json (only the fields we read). */
export interface NdSite {
  geometry?: { coordinates?: number[] | null } | null;
  properties?: {
    ObjectID?: number | null;
    Region?: string | null;
    Cameras?: Array<{ Description?: string | null; FullPath?: string | null; Direction?: string | null }> | null;
  } | null;
}

/** Map one site to a pin with its first view, or null when it has no place or picture. Exported for tests. */
export function mapNdSite(s: NdSite): CctvCamera | null {
  const p = s?.properties;
  if (!p || !Number.isInteger(p.ObjectID)) return null;
  const views = (p.Cameras ?? []).flatMap(c => {
    const image = c?.FullPath?.trim() ?? '';
    return IMAGE.test(image) ? [{ image, name: c.Description ?? '', pavement: /pavement/i.test(c.Direction ?? '') }] : [];
  });
  const view = views.find(v => !v.pavement) ?? views[0];
  const [lng, lat] = s.geometry?.coordinates ?? [];
  if (!view || typeof lat !== 'number' || typeof lng !== 'number') return null;
  if (lat < BOUNDS.minLat || lat > BOUNDS.maxLat || lng < BOUNDS.minLng || lng > BOUNDS.maxLng) return null;

  const region = p.Region?.replace(/\s*Area$/i, '').trim();
  return {
    id: `nddot-${p.ObjectID}`,
    lat,
    lng,
    // "Ray - West (US 2 MP 51.3) - NDDOT": the department is the source, not part of the place.
    name: view.name.replace(/\s*-\s*NDDOT\s*$/i, '').replace(/\s+/g, ' ').trim() || `North Dakota camera ${p.ObjectID}`,
    city: region ? `${region}, North Dakota` : 'North Dakota',
    country: 'US',
    feed_url: view.image,
    source: 'NDDOT',
  };
}

export const fetchNorthDakotaCameras = cachedSource('north-dakota', async (): Promise<CctvCamera[]> => {
  const res = await fetch(CAMERAS_URL, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(12000) });
  if (!res.ok) throw new Error(`NDDOT cameras HTTP ${res.status}`);
  const data = await res.json();
  const sites: NdSite[] = Array.isArray(data?.features) ? data.features : [];
  if (!sites.length) throw new Error('NDDOT cameras: no features');
  const seen = new Set<string>();
  const listed = sites
    .map(mapNdSite)
    .filter((c): c is CctvCamera => !!c && !seen.has(c.id) && !!seen.add(c.id));
  const cams = await currentOnly(listed, Date.now(), CHECK_BUDGET_MS);
  console.log(`[OSIRIS] North Dakota cameras — NDDOT: ${cams.length} current of ${listed.length}`);
  return cams;
});
