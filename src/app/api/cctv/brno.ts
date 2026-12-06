import { cachedSource } from '@/lib/sourceCache';
import type { CctvCamera } from './types';

/**
 * OSIRIS — Brno's live traffic cameras (DIC Brno, the city's traffic
 * information centre, run by the city-owned Brněnské komunikace).
 *
 * The centre's map at doprava-brno.cz streams its junction cameras live on
 * YouTube, round the clock. The map asks its keyless feature service for the
 * "Kamery point live" layer (each camera's id and position in the Czech
 * national grid, S-JTSK / Krovak East North, EPSG:5514), then the camera's
 * pop-up for its name and the YouTube video it is streaming now. A stream
 * that restarts gets a new video, so the video is read again with the list.
 */

const UA = 'OSIRIS/5.0 (+https://osirisai.live)';
const SITE = 'https://www.doprava-brno.cz';
export const FEATURES_URL = `${SITE}/FeatureService/GetFeatures`;
export const LAYER = 'Kamery point live';
/** Brno and its ring road in S-JTSK metres. */
const EXTENT = { xmin: -625000, ymin: -1185000, xmax: -575000, ymax: -1135000 };
/** Brno, padded; a point outside it is misread. */
const BOUNDS = { minLat: 49.08, maxLat: 49.32, minLng: 16.42, maxLng: 16.8 };
const MAX_CAMERAS = 40;

const RAD = Math.PI / 180;
/* Krovak on the Bessel 1841 ellipsoid, with the EPSG:5514 constants (IOGP 373-7-2). */
const A_BESSEL = 6377397.155;
const F_BESSEL = 1 / 299.1528128;
const E2 = 2 * F_BESSEL - F_BESSEL * F_BESSEL;
const E = Math.sqrt(E2);
const PHI_C = 49.5 * RAD;
const LAMBDA_O = (24 + 50 / 60) * RAD;
const ALPHA_C = (30 + 17 / 60 + 17.30311 / 3600) * RAD;
const PHI_P = 78.5 * RAD;
const K_P = 0.9999;
const A = (A_BESSEL * Math.sqrt(1 - E2)) / (1 - E2 * Math.sin(PHI_C) ** 2);
const B = Math.sqrt(1 + (E2 * Math.cos(PHI_C) ** 4) / (1 - E2));
const GAMMA_O = Math.asin(Math.sin(PHI_C) / B);
const T_O = (Math.tan(Math.PI / 4 + GAMMA_O / 2) * ((1 + E * Math.sin(PHI_C)) / (1 - E * Math.sin(PHI_C))) ** ((E * B) / 2)) / Math.tan(Math.PI / 4 + PHI_C / 2) ** B;
const N = Math.sin(PHI_P);
const R_O = (K_P * A) / Math.tan(PHI_P);

/** Krovak southing and westing (metres) → latitude and longitude on S-JTSK's Bessel ellipsoid. Exported for tests. */
export function krovakToBessel(southing: number, westing: number): [number, number] {
  const r = Math.hypot(southing, westing);
  const d = Math.atan2(westing, southing) / Math.sin(PHI_P);
  const t = 2 * (Math.atan((R_O / r) ** (1 / N) * Math.tan(Math.PI / 4 + PHI_P / 2)) - Math.PI / 4);
  const u = Math.asin(Math.cos(ALPHA_C) * Math.sin(t) - Math.sin(ALPHA_C) * Math.cos(t) * Math.cos(d));
  const v = Math.asin((Math.cos(t) * Math.sin(d)) / Math.cos(u));
  let phi = u;
  for (let i = 0; i < 8; i++) {
    phi = 2 * (Math.atan(T_O ** (-1 / B) * Math.tan(u / 2 + Math.PI / 4) ** (1 / B) * ((1 + E * Math.sin(phi)) / (1 - E * Math.sin(phi))) ** (E / 2)) - Math.PI / 4);
  }
  return [phi / RAD, (LAMBDA_O - v / B) / RAD];
}

/** S-JTSK latitude and longitude → WGS 84, by the three-parameter shift (589, 76, 480 m; EPSG:1623). */
function besselToWgs84(latDeg: number, lngDeg: number): [number, number] {
  const lat = latDeg * RAD, lng = lngDeg * RAD;
  const nb = A_BESSEL / Math.sqrt(1 - E2 * Math.sin(lat) ** 2);
  const x = nb * Math.cos(lat) * Math.cos(lng) + 589;
  const y = nb * Math.cos(lat) * Math.sin(lng) + 76;
  const z = nb * (1 - E2) * Math.sin(lat) + 480;
  const aw = 6378137, fw = 1 / 298.257223563, e2w = 2 * fw - fw * fw;
  const p = Math.hypot(x, y);
  let phi = Math.atan2(z, p * (1 - e2w));
  for (let i = 0; i < 6; i++) phi = Math.atan2(z + (e2w * aw * Math.sin(phi)) / Math.sqrt(1 - e2w * Math.sin(phi) ** 2), p);
  return [phi / RAD, Math.atan2(y, x) / RAD];
}

/** EPSG:5514 easting and northing (both negative in Czechia) → WGS 84 [lat, lng]. Exported for tests. */
export function sjtskToWgs84(x: number, y: number): [number, number] {
  return besselToWgs84(...krovakToBessel(-y, -x));
}

const decode = (s: string) => s
  .replace(/&#(\d{1,7});/g, (_, n) => String.fromCodePoint(Number(n)))
  .replace(/&#x([0-9a-f]{1,6});/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"').replace(/&apos;|&#39;/g, "'")
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

/** A camera pop-up's name and current YouTube video. Exported for tests. */
export function readMaptip(html: string): { name: string; video: string } | null {
  const name = decode(/class="header"[^>]*>([\s\S]*?)<\/div>/.exec(html)?.[1] ?? '').replace(/\s+/g, ' ').trim();
  const video = /youtube\.com\/embed\/([A-Za-z0-9_-]{11})/.exec(html)?.[1];
  return name && video ? { name, video } : null;
}

/** One camera of the feature service's answer. */
export interface BrnoFeature { id?: string; x?: number; y?: number }

/** The camera, or null when it is misplaced or has no stream. Exported for tests. */
export function brnoCamera(f: BrnoFeature, tip: { name: string; video: string } | null): CctvCamera | null {
  if (!tip || typeof f.x !== 'number' || typeof f.y !== 'number' || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(f.id ?? '')) return null;
  const [lat, lng] = sjtskToWgs84(f.x, f.y);
  if (lat < BOUNDS.minLat || lat > BOUNDS.maxLat || lng < BOUNDS.minLng || lng > BOUNDS.maxLng) return null;
  return {
    id: `brno-${f.id!.toLowerCase()}`,
    lat: Math.round(lat * 1e6) / 1e6,
    lng: Math.round(lng * 1e6) / 1e6,
    name: tip.name,
    city: 'Brno',
    country: 'Czechia',
    stream_url: `https://www.youtube.com/embed/${tip.video}?autoplay=1&mute=1&controls=0&modestbranding=1&rel=0`,
    stream_type: 'iframe',
    external_url: SITE,
    source: 'DIC Brno',
  };
}

async function maptip(id: string): Promise<{ name: string; video: string } | null> {
  const context = encodeURIComponent(JSON.stringify({ id }));
  const res = await fetch(`${SITE}/Map/CameraLiveMaptip?context=${context}`, { headers: { 'User-Agent': UA, Accept: 'text/html' }, signal: AbortSignal.timeout(10000) });
  return res.ok ? readMaptip(await res.text()) : null;
}

export const fetchBrnoCameras = cachedSource('brno', async (): Promise<CctvCamera[]> => {
  const res = await fetch(FEATURES_URL, {
    method: 'POST',
    headers: { 'User-Agent': UA, 'Content-Type': 'application/json; charset=utf-8', Accept: 'application/json' },
    body: JSON.stringify({ scale: 100000, resolution: 30, extent: EXTENT, layerFilterList: [{ id: LAYER }] }),
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`DIC Brno cameras HTTP ${res.status}`);
  const data = await res.json();
  const features: BrnoFeature[] | undefined = data?.layers?.find((l: { id?: string }) => l?.id === LAYER)?.featureList;
  if (!Array.isArray(features)) throw new Error('DIC Brno cameras: no camera layer');
  const listed = features.slice(0, MAX_CAMERAS);
  const tips = await Promise.all(listed.map(f => (f?.id ? maptip(f.id).catch(() => null) : Promise.resolve(null))));
  const cams = listed.map((f, i) => brnoCamera(f, tips[i])).filter((c): c is CctvCamera => !!c);
  console.log(`[OSIRIS] DIC Brno cameras: ${cams.length} streaming of ${features.length}`);
  return cams;
});
