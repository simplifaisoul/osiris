import { cachedSource } from '@/lib/sourceCache';
import { currentOnly } from './queensland';
import type { CctvCamera } from './types';

/**
 * OSIRIS — NOAA's Great Lakes webcams (Great Lakes Environmental Research
 * Laboratory)
 *
 * GLERL runs weather stations on lighthouses, piers and water-intake cribs
 * around Lakes Michigan, Huron, Erie and Superior, most of them with webcams
 * that post a 1920×1080 or 2688×1512 picture at a fixed address every hour.
 * A station's webcams all stand on it and look out in different directions,
 * so each station has one pin, showing the view GLERL itself puts on its
 * station map. Positions are the ones that map gives the stations; the
 * Muskegon pier light's camera is at the pierhead light as mapped in
 * OpenStreetMap. Some webcams only take pictures by day, and Stannard Rock's
 * only in the warmer months: a picture older than STALE_MS is left out (see
 * ./queensland) until the camera posts again.
 */

const PICTURES = 'https://www.glerl.noaa.gov/metdata/cams';
const SITE = 'https://www.glerl.noaa.gov';
/** Pictures come every hour; three hours without one means the camera has stopped, or it is night. */
export const STALE_MS = 3 * 60 * 60 * 1000;
const CHECK_BUDGET_MS = 6000;

/** Webcam → latitude, longitude, station, lake and GLERL's page for the station. */
export const WEBCAMS: Readonly<Record<string, readonly [number, number, string, string, string]>> = {
  apn01: [45.060359, -83.422986, 'Alpena Light', 'Lake Huron', '/metdata/apn/'],
  tbi01: [45.034817, -83.19415, 'Thunder Bay Island', 'Lake Huron', '/metdata/tbi/'],
  srl01: [45.773104, -84.138083, 'Spectacle Reef Light', 'Lake Huron', '/res/recon/station-srl.html'],
  wsl01: [45.84181, -85.1357, 'White Shoal Light', 'Lake Michigan', '/res/recon/station-wsl.html'],
  chi01: [41.916516, -87.572113, 'Harrison-Dever Crib, off Chicago', 'Lake Michigan', '/metdata/chi/'],
  mcy01: [41.728913, -86.911559, 'Michigan City pier', 'Lake Michigan', '/metdata/mcy/'],
  shv01: [42.401334, -86.287934, 'South Haven pier', 'Lake Michigan', '/metdata/shv/'],
  mkg08: [43.226847, -86.338736, 'Muskegon channel', 'Lake Michigan', '/metdata/mkg/'],
  mkglight01: [43.22667, -86.34133, 'Muskegon pier light', 'Lake Michigan', '/metdata/mkg/'],
  'tol2-01': [41.825501, -83.193558, 'Toledo Light No. 2', 'Lake Erie', '/metdata/tol2/'],
  std01: [47.183457, -87.225097, 'Stannard Rock Light', 'Lake Superior', '/res/recon/station-std.html'],
};

/** The webcams as cameras, before the freshness check. Exported for tests. */
export function glerlCameras(): CctvCamera[] {
  return Object.entries(WEBCAMS).map(([cam, [lat, lng, station, lake, page]]) => ({
    id: `glerl-${cam}`,
    lat,
    lng,
    name: station,
    city: lake,
    country: 'US',
    feed_url: `${PICTURES}/${cam}.jpg`,
    external_url: `${SITE}${page}`,
    source: 'NOAA Great Lakes Environmental Research Laboratory',
  }));
}

export const fetchGlerlCameras = cachedSource('glerl', async (): Promise<CctvCamera[]> => {
  const listed = glerlCameras();
  const cams = await currentOnly(listed, Date.now(), CHECK_BUDGET_MS, { staleMs: STALE_MS });
  console.log(`[OSIRIS] NOAA Great Lakes webcams: ${cams.length} current of ${listed.length}`);
  return cams;
});
