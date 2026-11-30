import { cachedSource } from '@/lib/sourceCache';
import type { CctvCamera } from './types';

/**
 * OSIRIS — U.S. Geological Survey river cameras (National Imagery Management System)
 *
 * The USGS keeps cameras at its stream gauges in almost every state: rivers,
 * dams, coasts and flood-prone bridges. Its NIMS API lists them without a key
 * (api.waterdata.usgs.gov/nims, documented there and in the public domain),
 * about 1,400, each with a point, its gauge and the time of its newest picture.
 * The newest picture keeps one address, `<camera>_newest.jpg` in the folder the
 * list names, with the place and time written across the top.
 *
 * A third of the cameras only take pictures in daylight and others are out for
 * repair; their last picture stays online. One whose newest picture is older
 * than STALE_MS is left out, so the night-time list is shorter than the day's.
 * Cameras on one mast share its point exactly, and a pin under another cannot
 * be opened, so each spot shows the first camera listed there.
 */

const UA = 'OSIRIS/5.0 (+https://osirisai.live)';
export const CAMERAS_URL = 'https://api.waterdata.usgs.gov/nims/v0/cameras?enabled=true';
/** The only place a picture may come from: the NIMS picture bucket. */
const IMAGE_BASE = 'https://usgs-nims-images.s3.amazonaws.com/overlay/';
/** The cameras post every 15 minutes to an hour; three hours without one means it is not watching now. */
export const STALE_MS = 3 * 60 * 60 * 1000;

/** The states and territories, Guam included; a row outside it is mis-geocoded. */
const inUsa = (lat: number, lng: number) => lat > 13 && lat < 72 && ((lng > -180 && lng < -60) || (lng > 144 && lng < 146));

/** One camera as the API lists it (only the fields we read). */
export interface NimsCamera {
  camId?: string | null;
  camName?: string | null;
  camDesc?: string | null;
  lat?: string | number | null;
  lng?: string | number | null;
  stateAbrv?: string | null;
  newestImageDT?: string | null;
  hideCam?: boolean | null;
}

/** Map one camera, or null when it is hidden, misplaced or has no current picture. Exported for tests. */
export function mapNimsCamera(c: NimsCamera, now = Date.now()): CctvCamera | null {
  const id = c?.camId?.trim();
  if (!id || c.hideCam || !/^[\w().-]+$/.test(id)) return null;
  const lat = Number(c.lat || NaN);
  const lng = Number(c.lng || NaN);
  if (!inUsa(lat, lng)) return null;
  if (!(now - Date.parse(c.newestImageDT ?? '') < STALE_MS)) return null;
  return {
    id: `usgs-nims-${id}`,
    lat: Math.round(lat * 1e6) / 1e6,
    lng: Math.round(lng * 1e6) / 1e6,
    name: c.camName?.replace(/\s+/g, ' ').trim() || c.camDesc?.replace(/\s+/g, ' ').trim() || 'USGS river camera',
    city: c.stateAbrv?.trim() || 'USA',
    country: 'US',
    feed_url: `${IMAGE_BASE}${encodeURIComponent(id)}/${encodeURIComponent(id)}_newest.jpg`,
    source: 'USGS river camera',
  };
}

export const fetchUsgsRiverCameras = cachedSource('usgs-rivers', async (): Promise<CctvCamera[]> => {
  const res = await fetch(CAMERAS_URL, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`USGS NIMS cameras HTTP ${res.status}`);
  const rows: NimsCamera[] = await res.json();
  if (!Array.isArray(rows)) throw new Error('USGS NIMS cameras: not a list');
  const seen = new Set<string>();
  const cams = rows
    .map(row => mapNimsCamera(row))
    .filter((c): c is CctvCamera => !!c && !seen.has(`${c.lat},${c.lng}`) && !!seen.add(`${c.lat},${c.lng}`));
  console.log(`[OSIRIS] USGS river cameras — NIMS: ${cams.length} current of ${rows.length}`);
  return cams;
});
