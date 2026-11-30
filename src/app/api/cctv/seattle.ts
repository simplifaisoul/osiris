import { cachedSource } from '@/lib/sourceCache';
import { playingOnly } from './playing';
import type { CctvCamera } from './types';

/**
 * OSIRIS — City of Seattle traffic cameras (SDOT Travelers)
 *
 * SDOT's public ArcGIS layer "SDOT Travelers Cameras", keyless: about 390 of
 * the city's own cameras, each with a live HLS stream on its Wowza server
 * (Access-Control-Allow-Origin: *), a third of them 1920×1080. The layer also
 * carries WSDOT's cameras, which the state's own feed already shows; those
 * have no stream of the city's and are left out. So are the pictures: the
 * city's server refuses to let another site embed its stills.
 *
 * About a quarter of the streams answer 404 at any time, and the layer's own
 * status field does not say which, so every playlist is read (see ./playing)
 * and the cameras that answer are kept. That takes about 15 s, every REFRESH_MS.
 */

const UA = 'OSIRIS/5.0 (+https://osirisai.live)';
export const CAMERAS_URL = 'https://utility.arcgis.com/usrsvcs/servers/1084846a51394d5185705fa128b65a20/rest/services/secure/SDOT_TravelersCameras/FeatureServer/0/query'
  + '?where=1%3D1&outFields=ASSET_ID,CAMERA_NAME,STREAM_URL&outSR=4326&f=json';
const REFRESH_MS = 6 * 60 * 60_000;
/** The only place a stream may point: the city's Wowza server. */
const STREAM = /^https:\/\/61e0c5d388c2e\.streamlock\.net\/live\/[\w.-]+\.stream\/playlist\.m3u8$/;

/** Seattle, padded; a row outside it is mis-geocoded. */
const BOUNDS = { minLat: 47.45, maxLat: 47.8, minLng: -122.5, maxLng: -122.2 };

/** One feature of the layer (only the fields we read). */
export interface SdotCameraFeature {
  attributes?: { ASSET_ID?: string | null; CAMERA_NAME?: string | null; STREAM_URL?: string | null } | null;
  geometry?: { x?: number | null; y?: number | null } | null;
}

/** Map one feature, or null when it has no stream of the city's or no place. Exported for tests. */
export function mapSdotCamera(f: SdotCameraFeature): CctvCamera | null {
  const a = f?.attributes;
  const asset = a?.ASSET_ID?.trim();
  const stream = a?.STREAM_URL?.trim() ?? '';
  if (!asset || !/^[\w-]+$/.test(asset) || !STREAM.test(stream)) return null;
  const { x: lng, y: lat } = f.geometry ?? {};
  if (typeof lat !== 'number' || typeof lng !== 'number') return null;
  if (lat < BOUNDS.minLat || lat > BOUNDS.maxLat || lng < BOUNDS.minLng || lng > BOUNDS.maxLng) return null;
  return {
    id: `sdot-${asset}`,
    lat: Math.round(lat * 1e6) / 1e6,
    lng: Math.round(lng * 1e6) / 1e6,
    name: a?.CAMERA_NAME?.replace(/\s+/g, ' ').trim() || `Seattle camera ${asset}`,
    city: 'Seattle',
    country: 'US',
    stream_url: stream,
    stream_type: 'hls',
    source: 'SDOT Seattle',
  };
}

export const fetchSeattleCameras = cachedSource('seattle', async (): Promise<CctvCamera[]> => {
  const res = await fetch(CAMERAS_URL, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(12000) });
  if (!res.ok) throw new Error(`Seattle cameras HTTP ${res.status}`);
  const data = await res.json();
  if (data?.error) throw new Error(`Seattle cameras: ${JSON.stringify(data.error).slice(0, 200)}`);
  const features: SdotCameraFeature[] = Array.isArray(data?.features) ? data.features : [];
  const seen = new Set<string>();
  const listed = features
    .map(mapSdotCamera)
    .filter((c): c is CctvCamera => !!c && !seen.has(c.id) && !!seen.add(c.id));
  const cams = await playingOnly(listed, 8);
  console.log(`[OSIRIS] Seattle cameras — SDOT: ${cams.length} (${listed.length - cams.length} not playing)`);
  return cams;
}, REFRESH_MS);
