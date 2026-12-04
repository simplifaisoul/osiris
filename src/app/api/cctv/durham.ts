import { cachedSource } from '@/lib/sourceCache';
import { currentOnly } from './queensland';
import type { CctvCamera } from './types';

/**
 * OSIRIS — Durham Region (Ontario) traffic cameras, at the Region's own
 * intersections in Pickering, Ajax, Whitby, Oshawa, Clarington and the north.
 *
 * The Region's Traffic Watch map reads everything it shows from one public
 * file, jsonData.txt: road issues, message signs and cameras, for Durham and
 * its neighbours. Only the Region's own cameras are taken here; Toronto's,
 * York Region's and the MTO's in the same file are already on the map from
 * their own sources. Each picture is 1280×720, stamped, renewed every few
 * minutes at its address on apps.durham.ca.
 *
 * Positions are not written beside each record: the file carries every point
 * in one Google-encoded polyline (CoordsEncoded), read in order — first each
 * issue's NumPoints for its shapes, then one point per entity — the way the
 * map's own GeometryDecoder does.
 */

const UA = 'OSIRIS/5.0 (+https://osirisai.live)';
export const DATA_URL = 'https://apps.durham.ca/Applications/Traffic/TrafficWatch/TrafficWatchData/jsonData.txt';
const SOURCE = 'Regional Municipality of Durham';
const CAMERA = 3;
/** The pictures are renewed every few minutes; an hour without one means the camera has stopped. */
export const STALE_MS = 60 * 60 * 1000;
/** The picture checks (see ./queensland) stop here. */
const CHECK_BUDGET_MS = 6000;
/** The Region, padded; a point outside it is misread. */
const BOUNDS = { minLat: 43.75, maxLat: 44.55, minLng: -79.25, maxLng: -78.55 };

/** The parts of the Traffic Watch file read here. */
export interface DurhamData {
  CoordsEncoded?: string | null;
  Issues?: { Geometry?: { NumPoints?: number }[] | null }[] | null;
  Entities?: {
    EntityType?: number;
    EntityId?: string;
    Location?: string | null;
    ImageUrl?: string | null;
    Source?: string | null;
  }[] | null;
}

/** Decode a Google-encoded polyline (1e-5 degrees) into [lat, lng] points. Exported for tests. */
export function decodePoints(encoded: string): [number, number][] {
  const points: [number, number][] = [];
  let i = 0, lat = 0, lng = 0;
  const next = () => {
    let shift = 0, result = 0, b: number;
    do {
      b = encoded.charCodeAt(i++) - 63;
      result |= (b & 31) << shift;
      shift += 5;
    } while (b >= 32 && i < encoded.length);
    return result & 1 ? ~(result >> 1) : result >> 1;
  };
  while (i < encoded.length) {
    lat += next();
    lng += next();
    points.push([lat / 1e5, lng / 1e5]);
  }
  return points;
}

/** The Region's own cameras in the file, each at its decoded point. Exported for tests. */
export function durhamCameras(data: DurhamData): CctvCamera[] {
  const points = decodePoints(data.CoordsEncoded ?? '');
  let k = 0;
  for (const issue of data.Issues ?? []) for (const g of issue.Geometry ?? []) k += g.NumPoints ?? 0;
  const cams: CctvCamera[] = [];
  for (const e of data.Entities ?? []) {
    const point = points[k++];
    if (e.EntityType !== CAMERA || e.Source !== SOURCE || !point) continue;
    const id = /^3\|(\d{1,12})\|\d+$/.exec(e.EntityId ?? '')?.[1];
    const picture = e.ImageUrl ?? '';
    if (!id || !/^https:\/\/apps\.durham\.ca\/Applications\/Traffic\/TrafficWatch\/TrafficWatchData\/\d{1,14}\.jpg$/.test(picture)) continue;
    const [lat, lng] = point;
    if (lat < BOUNDS.minLat || lat > BOUNDS.maxLat || lng < BOUNDS.minLng || lng > BOUNDS.maxLng) continue;
    cams.push({
      id: `durham-${id}`,
      lat,
      lng,
      name: e.Location?.replace(/\s+/g, ' ').trim() || `Durham Region camera ${id}`,
      city: 'Durham Region',
      country: 'Canada',
      feed_url: picture,
      source: 'Durham Region',
    });
  }
  return cams;
}

export const fetchDurhamCameras = cachedSource('durham', async (): Promise<CctvCamera[]> => {
  const res = await fetch(DATA_URL, { headers: { 'User-Agent': UA, Accept: 'application/json, text/plain' }, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`Durham Region cameras HTTP ${res.status}`);
  const data = JSON.parse(await res.text()) as DurhamData;
  if (!Array.isArray(data?.Entities) || typeof data.CoordsEncoded !== 'string') throw new Error('Durham Region cameras: no entities');
  const listed = durhamCameras(data);
  const cams = await currentOnly(listed, Date.now(), CHECK_BUDGET_MS, { staleMs: STALE_MS });
  console.log(`[OSIRIS] Durham Region cameras: ${cams.length} current of ${listed.length}`);
  return cams;
});
