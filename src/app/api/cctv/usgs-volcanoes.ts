import { cachedSource } from '@/lib/sourceCache';
import type { CctvCamera } from './types';

/**
 * OSIRIS — U.S. volcano cameras (USGS Volcano Hazards Program, Ashcam)
 *
 * The cameras the USGS volcano observatories watch: the Aleutians, Hawaii's
 * Kilauea and Mauna Loa, Yellowstone, Mount St. Helens and the rest of the
 * Cascades, with the FAA weather cameras the observatories use across Alaska.
 * volcview.wr.usgs.gov/ashcam-api lists about 460 of them without a key, each
 * with a point, the direction it looks and the time of its newest picture, and
 * keeps that picture at one address (Access-Control-Allow-Origin: *).
 *
 * About half have stopped for the season or for good; one whose newest picture
 * is older than STALE_MS is left out. An FAA site has up to four cameras on one
 * point, and a pin under another cannot be opened, so each spot shows one: the
 * camera that looks at a volcano, where there is one.
 */

const UA = 'OSIRIS/5.0 (+https://osirisai.live)';
export const CAMERAS_URL = 'https://volcview.wr.usgs.gov/ashcam-api/webcamApi/webcams';
/** The only place a picture may come from: Ashcam's own copy. */
const IMAGE = /^https:\/\/volcview\.wr\.usgs\.gov\/ashcam-api\/images\/webcams\/[\w.-]+\/current\.(?:jpe?g|png)$/i;
/** The cameras post every few minutes to an hour; three hours without one means it has stopped. */
export const STALE_MS = 3 * 60 * 60 * 1000;

/** One camera as the API lists it (only the fields we read). */
export interface AshcamWebcam {
  webcamCode?: string | null;
  webcamName?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  vName?: string | null;
  faaInd?: string | null;
  hasImages?: string | null;
  lastImageTimestamp?: number | null;
  currentImageUrl?: string | null;
}

/** Map one camera, or null when it has no place or no current picture. Exported for tests. */
export function mapAshcam(w: AshcamWebcam, now = Date.now()): CctvCamera | null {
  const code = w?.webcamCode?.trim();
  if (!code || !/^[\w.-]+$/.test(code) || w.hasImages !== 'Y') return null;
  const { latitude: lat, longitude: lng } = w;
  if (typeof lat !== 'number' || typeof lng !== 'number' || (lat === 0 && lng === 0)) return null;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  const image = w.currentImageUrl?.trim() ?? '';
  if (!IMAGE.test(image)) return null;
  if (!(now - (w.lastImageTimestamp ?? NaN) * 1000 < STALE_MS)) return null;

  const name = w.webcamName?.replace(/\s+/g, ' ').trim() || code;
  const volcano = w.vName?.trim();
  return {
    id: `usgs-volcano-${code}`,
    lat,
    lng,
    name: volcano && !name.toLowerCase().includes(volcano.toLowerCase()) ? `${volcano}: ${name}` : name,
    city: volcano || 'Alaska',
    country: 'US',
    feed_url: image,
    source: w.faaInd === 'Y' ? 'USGS Ashcam / FAA' : 'USGS Ashcam',
  };
}

export const fetchUsgsVolcanoCameras = cachedSource('usgs-volcanoes', async (): Promise<CctvCamera[]> => {
  const res = await fetch(CAMERAS_URL, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`USGS Ashcam HTTP ${res.status}`);
  const data = await res.json();
  const rows: AshcamWebcam[] = Array.isArray(data?.webcams) ? data.webcams : [];
  if (!rows.length) throw new Error('USGS Ashcam: no webcams');
  const seen = new Set<string>();
  const cams = [...rows]
    .sort((a, b) => Number(!!b?.vName) - Number(!!a?.vName))
    .map(row => mapAshcam(row))
    .filter((c): c is CctvCamera => !!c && !seen.has(`${c.lat},${c.lng}`) && !!seen.add(`${c.lat},${c.lng}`));
  console.log(`[OSIRIS] Volcano cameras — USGS Ashcam: ${cams.length} current of ${rows.length}`);
  return cams;
});
