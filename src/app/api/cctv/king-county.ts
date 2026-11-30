import { cachedSource } from '@/lib/sourceCache';
import { currentOnly } from './queensland';
import type { CctvCamera } from './types';

/**
 * OSIRIS — King County and City of Kirkland traffic cameras (east of Seattle)
 *
 * Two public ArcGIS layers, keyless. King County's has the county's own
 * cameras on its arterials from Woodinville to Maple Valley, about 60, stills
 * at 352×288 with the time written below; Kirkland's has the city's, about 30,
 * at 480×270, a new one every minute. Both layers also list WSDOT's and their
 * neighbours' cameras, so only each agency's own picture server is accepted.
 */

const UA = 'OSIRIS/5.0 (+https://osirisai.live)';
export const COUNTY_URL = 'https://services.arcgis.com/Ej0PsM5Aw677QF1W/arcgis/rest/services/TRAFFICCAMERA_POINT_2029/FeatureServer/0/query'
  + '?where=CurrentStatus%3D%27Active%27+AND+Live%3D1&outFields=TrafficCameraID,Location,ImageURL&outSR=4326&f=json';
export const KIRKLAND_URL = 'https://services2.arcgis.com/loGMwowmR0OPlOQb/arcgis/rest/services/TRN_TrafficCams_10032022/FeatureServer/0/query'
  + '?where=1%3D1&outFields=LOCATION,IMAGE_&outSR=4326&f=json';
/** The only places a picture may come from. The county's links are http; its server answers https as well. */
const COUNTY_IMAGE = /^https?:\/\/info\.kingcounty\.gov(\/transportation\/kcdot\/Roads\/TrafficCameras\/ImageHandler\/Handler\.ashx\?id=[\w.-]+\.jpe?g)$/i;
const KIRKLAND_IMAGE = /^https:\/\/its\.kirklandwa\.gov\/CamView\/([\w-]+)\.jpe?g$/i;

/** The picture checks (see ./queensland) stop here. */
const CHECK_BUDGET_MS = 5000;
/** Byte size of Kirkland's stand-in card, "This image is temporarily unavailable". */
const CARD_BYTES = new Set([20792]);

/** The county, padded; a row outside it is mis-geocoded. */
const BOUNDS = { minLat: 47.05, maxLat: 47.85, minLng: -122.6, maxLng: -121.0 };

/** One feature of either layer (only the fields we read). */
export interface KingCameraFeature {
  attributes?: {
    TrafficCameraID?: number | null; Location?: string | null; ImageURL?: string | null;
    LOCATION?: string | null; IMAGE_?: string | null;
  } | null;
  geometry?: { x?: number | null; y?: number | null } | null;
}

function pin(f: KingCameraFeature, id: string, name: string | null | undefined, image: string, city: string, source: string): CctvCamera | null {
  const { x: lng, y: lat } = f.geometry ?? {};
  if (typeof lat !== 'number' || typeof lng !== 'number') return null;
  if (lat < BOUNDS.minLat || lat > BOUNDS.maxLat || lng < BOUNDS.minLng || lng > BOUNDS.maxLng) return null;
  return {
    id,
    lat: Math.round(lat * 1e6) / 1e6,
    lng: Math.round(lng * 1e6) / 1e6,
    name: name?.replace(/\s+/g, ' ').trim() || `${source} camera`,
    city,
    country: 'US',
    feed_url: image,
    source,
  };
}

/** Map one of the county's features, or null. Exported for tests. */
export function mapCountyCamera(f: KingCameraFeature): CctvCamera | null {
  const a = f?.attributes;
  const path = COUNTY_IMAGE.exec(a?.ImageURL?.trim() ?? '')?.[1];
  if (!path || !Number.isInteger(a?.TrafficCameraID)) return null;
  return pin(f, `kingcounty-${a!.TrafficCameraID}`, a!.Location, `https://info.kingcounty.gov${path}`, 'King County, Washington', 'King County');
}

/** Map one of Kirkland's features, or null. Exported for tests. */
export function mapKirklandCamera(f: KingCameraFeature): CctvCamera | null {
  const a = f?.attributes;
  // Most rows have no number of their own; the picture's name is the stable id.
  const m = KIRKLAND_IMAGE.exec(a?.IMAGE_?.trim() ?? '');
  if (!m) return null;
  return pin(f, `kirkland-${m[1]}`, a!.LOCATION, m[0], 'Kirkland, Washington', 'City of Kirkland');
}

async function load(url: string, map: (f: KingCameraFeature) => CctvCamera | null): Promise<CctvCamera[]> {
  const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(12000) });
  if (!res.ok) throw new Error(`King County cameras HTTP ${res.status}`);
  const data = await res.json();
  if (!Array.isArray(data?.features)) throw new Error('King County cameras: no features');
  return (data.features as KingCameraFeature[]).map(map).filter((c): c is CctvCamera => !!c);
}

export const fetchKingCountyCameras = cachedSource('king-county', async (): Promise<CctvCamera[]> => {
  /* Either layer can fail on its own; the other still loads. */
  const loaded = await Promise.allSettled([load(COUNTY_URL, mapCountyCamera), load(KIRKLAND_URL, mapKirklandCamera)]);
  for (const r of loaded) if (r.status === 'rejected') console.warn('[OSIRIS]', r.reason instanceof Error ? r.reason.message : r.reason);
  const seen = new Set<string>();
  const listed = loaded
    .flatMap(r => (r.status === 'fulfilled' ? r.value : []))
    .filter(c => !seen.has(c.id) && !!seen.add(c.id));
  if (!listed.length) throw new Error('King County cameras: neither layer answered');
  const cams = await currentOnly(listed, Date.now(), CHECK_BUDGET_MS, { cards: CARD_BYTES });
  console.log(`[OSIRIS] King County and Kirkland cameras: ${cams.length} of ${listed.length}`);
  return cams;
});
