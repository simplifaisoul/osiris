import { cachedSource } from '@/lib/sourceCache';
import type { CctvCamera } from './types';

/**
 * OSIRIS — Brisbane's flood cameras (Brisbane City Council)
 *
 * Fifteen cameras at the creek crossings and low roads that flood first, from
 * the council's public map layer, keyless — 1920×1080, a new picture about
 * every half hour. The state's own flood cameras are ./queensland.
 *
 * Each picture is an attachment of its row, and every update gives it a new
 * number, so, as with Wellington's cameras (see ./wellington), a camera's
 * feed_url is FRAME_ROUTE, which looks up its current picture and redirects to it.
 */

const UA = 'OSIRIS/5.0 (+https://osirisai.live)';
export const LAYER = 'https://services2.arcgis.com/dEKgZETqwmDAh1rP/arcgis/rest/services/BCC_City_Resilience_cameras_view/FeatureServer/0';
/** Where a camera's feed_url sends the browser: the current picture. */
export const FRAME_ROUTE = '/api/cctv/brisbane-floods';
/** Pictures come about every half hour; three hours without one means the camera has stopped. */
export const STALE_MS = 3 * 60 * 60_000;
/** How long one look at the layer is shared. Short, as an update ends every old picture's address at once. */
export const LOOKUP_MS = 10_000;

export interface FloodCamera {
  name: string;
  lat: number;
  lng: number;
  url: string;
  at: number;
}

interface LayerRow {
  attributes: { OBJECTID: number; location_name?: string | null; image_last_updated?: number | null };
  geometry?: { x?: number; y?: number };
}
interface AttachmentGroup {
  parentObjectId: number;
  attachmentInfos?: { id: number; contentType?: string }[];
}

/** Each camera with its newest picture, by row number. Exported for tests. */
export function floodCameras(rows: LayerRow[], groups: AttachmentGroup[]): Map<string, FloodCamera> {
  const pictures = new Map(groups.map(g => [
    g.parentObjectId,
    Math.max(0, ...(g.attachmentInfos ?? []).filter(a => a.contentType === 'image/jpeg').map(a => a.id)),
  ]));
  const cams = new Map<string, FloodCamera>();
  for (const { attributes: a, geometry: g } of rows) {
    const picture = pictures.get(a.OBJECTID);
    if (!picture || typeof g?.x !== 'number' || typeof g.y !== 'number') continue;
    cams.set(String(a.OBJECTID), {
      name: a.location_name?.replace(/\s+/g, ' ').trim() || 'Flood camera',
      lat: Math.round(g.y * 1e6) / 1e6,
      lng: Math.round(g.x * 1e6) / 1e6,
      url: `${LAYER}/${a.OBJECTID}/attachments/${picture}`,
      at: a.image_last_updated ?? 0,
    });
  }
  return cams;
}

async function query<T>(path: string, field: string): Promise<T[]> {
  const res = await fetch(`${LAYER}/${path}`, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error(`Brisbane flood cameras HTTP ${res.status}`);
  const data = await res.json();
  // ArcGIS reports its own errors with status 200.
  if (!Array.isArray(data?.[field])) throw new Error(`Brisbane flood cameras: no ${field}`);
  return data[field];
}

let lookup: { until: number; cams: Promise<Map<string, FloodCamera>> } | null = null;

/** The layer's cameras. Requests within LOOKUP_MS share one look; when a look fails, the last one stands until the next. */
function lookUp(): Promise<Map<string, FloodCamera>> {
  if (lookup && Date.now() < lookup.until) return lookup.cams;
  const last = lookup?.cams;
  lookup = {
    until: Date.now() + LOOKUP_MS,
    cams: Promise.all([
      query<LayerRow>('query?where=1%3D1&outFields=OBJECTID,location_name,image_last_updated&outSR=4326&f=json', 'features'),
      // The service hands out a kept answer for 30 seconds; _ts, as Esri's own maps send it, gets the list as it is now.
      query<AttachmentGroup>(`queryAttachments?definitionExpression=1%3D1&f=json&_ts=${Date.now()}`, 'attachmentGroups'),
    ]).then(([rows, groups]) => floodCameras(rows, groups)).catch(() => last ?? new Map<string, FloodCamera>()),
  };
  return lookup.cams;
}

const isCurrent = (cam: FloodCamera | undefined): cam is FloodCamera => !!cam && Date.now() - cam.at < STALE_MS;

/** The link to a camera's current picture, or null when it has none. */
export async function currentFrameUrl(id: string): Promise<string | null> {
  if (!/^[1-9]\d{0,3}$/.test(id)) return null;
  const cam = (await lookUp()).get(id);
  return isCurrent(cam) ? cam.url : null;
}

export const fetchBrisbaneFloodCameras = cachedSource('brisbane-floods', async (): Promise<CctvCamera[]> => {
  const all = await lookUp();
  const cams = [...all].filter(([, cam]) => isCurrent(cam)).map(([id, { name, lat, lng }]) => ({
    id: `brisbane-flood-${id}`, lat, lng, name, city: 'Brisbane', country: 'Australia',
    feed_url: `${FRAME_ROUTE}?id=${id}`, source: 'Brisbane City Council flood camera',
  }));
  console.log(`[OSIRIS] Brisbane flood cameras: ${cams.length} current of ${all.size}`);
  return cams;
});

/** For tests: forget the last look at the layer. */
export const resetBrisbaneLookup = () => { lookup = null; };
