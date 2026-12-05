import { cachedSource } from '@/lib/sourceCache';
import { onePerSite } from './norway';
import type { CctvCamera } from './types';

/**
 * OSIRIS — ALERTCalifornia's wildfire cameras (UC San Diego, with CAL FIRE).
 *
 * The state-funded network of about 1,300 pan-tilt-zoom cameras on lookouts
 * and ridgetops across California that CAL FIRE and emergency managers use to
 * spot and follow fires; utilities sponsor some of them. Its public viewer
 * reads one keyless list, all_cameras-v3.json: name, position, county and the
 * time of each camera's last frame. Each camera's latest frame is at one
 * address (a short redirect to the timestamped 1920×1080 picture, ACAO *).
 *
 * The list says when each camera last sent a frame, so a camera silent for
 * STALE_S is left out without asking for its picture. Two to four cameras
 * often share a mast, looking different ways; one pin is kept per spot, as
 * for Alaska and Norway. The live feeds may be shown for public use credited
 * "ALERTCalifornia | UC San Diego", which is the source shown on each card.
 * The handful of cameras the network runs outside California are left out.
 */

const UA = 'OSIRIS/5.0 (+https://osirisai.live)';
const DATA = 'https://cameras.alertcalifornia.org/public-camera-data';
export const LIST_URL = `${DATA}/all_cameras-v3.json`;
/** Frames come every minute or so; an hour without one means the camera is down. */
export const STALE_S = 60 * 60;
/** California, padded; a camera outside it is out of state or misplaced. */
const BOUNDS = { minLat: 32.4, maxLat: 42.1, minLng: -124.6, maxLng: -114.0 };

const COUNTIES = [
  'Alameda', 'Alpine', 'Amador', 'Butte', 'Calaveras', 'Colusa', 'Contra Costa', 'Del Norte', 'El Dorado', 'Fresno',
  'Glenn', 'Humboldt', 'Imperial', 'Inyo', 'Kern', 'Kings', 'Lake', 'Lassen', 'Los Angeles', 'Madera', 'Marin',
  'Mariposa', 'Mendocino', 'Merced', 'Modoc', 'Mono', 'Monterey', 'Napa', 'Nevada', 'Orange', 'Placer', 'Plumas',
  'Riverside', 'Sacramento', 'San Benito', 'San Bernardino', 'San Diego', 'San Francisco', 'San Joaquin',
  'San Luis Obispo', 'San Mateo', 'Santa Barbara', 'Santa Clara', 'Santa Cruz', 'Shasta', 'Sierra', 'Siskiyou',
  'Solano', 'Sonoma', 'Stanislaus', 'Sutter', 'Tehama', 'Trinity', 'Tulare', 'Tuolumne', 'Ventura', 'Yolo', 'Yuba',
];
/** The list writes counties run together in lower case ("sanbernardino"). */
const COUNTY_BY_KEY = new Map(COUNTIES.map(c => [c.replace(/ /g, '').toLowerCase(), `${c} County`]));

/** One feature of the list (only the fields we read). */
export interface AlertCaliforniaFeature {
  geometry?: { coordinates?: number[] | null } | null;
  properties?: {
    id?: string | null;
    name?: string | null;
    state?: string | null;
    county?: string | null;
    last_frame_ts?: number | null;
  } | null;
}

/** Map one camera, or null when it is out of state, misplaced or silent. Exported for tests. */
export function mapAlertCaliforniaCamera(f: AlertCaliforniaFeature, nowS: number): CctvCamera | null {
  const p = f?.properties;
  const id = p?.id ?? '';
  if (!/^[a-z0-9-]{1,60}$/.test(id) || p?.state !== 'CA') return null;
  if (typeof p.last_frame_ts !== 'number' || nowS - p.last_frame_ts > STALE_S) return null;
  const [lng, lat] = f.geometry?.coordinates ?? [];
  if (typeof lat !== 'number' || typeof lng !== 'number') return null;
  if (lat < BOUNDS.minLat || lat > BOUNDS.maxLat || lng < BOUNDS.minLng || lng > BOUNDS.maxLng) return null;
  return {
    id: `alertca-${id}`,
    lat: Math.round(lat * 1e6) / 1e6,
    lng: Math.round(lng * 1e6) / 1e6,
    name: p.name?.replace(/\s+/g, ' ').trim() || id,
    city: COUNTY_BY_KEY.get((p.county ?? '').toLowerCase()) ?? 'California',
    country: 'US',
    feed_url: `${DATA}/${id}/latest-frame.jpg`,
    source: 'ALERTCalifornia | UC San Diego',
  };
}

export const fetchAlertCaliforniaCameras = cachedSource('alertcalifornia', async (): Promise<CctvCamera[]> => {
  const res = await fetch(LIST_URL, { headers: { 'User-Agent': UA, Accept: 'application/geo+json, application/json' }, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`ALERTCalifornia cameras HTTP ${res.status}`);
  const data = await res.json();
  if (!Array.isArray(data?.features)) throw new Error('ALERTCalifornia cameras: no features');
  const nowS = Date.now() / 1000;
  const working = (data.features as AlertCaliforniaFeature[])
    .map(f => mapAlertCaliforniaCamera(f, nowS))
    .filter((c): c is CctvCamera => !!c);
  const cams = onePerSite(working);
  console.log(`[OSIRIS] ALERTCalifornia cameras: ${cams.length} sites from ${working.length} working of ${data.features.length}`);
  return cams;
});
