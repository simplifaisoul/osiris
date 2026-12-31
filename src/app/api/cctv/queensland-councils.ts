import { cachedSource } from '@/lib/sourceCache';
import { fetchBrisbaneFloodCameras } from './brisbane-floods';
import { jpegSize } from './essex';
import { fetchQueenslandCameras, isCurrent } from './queensland';
import { withoutCamerasNear, type CctvCamera } from './types';

/**
 * OSIRIS — Queensland's councils' flood cameras
 *
 * About 500 sites in fifty council areas, at the creek crossings, causeways
 * and low roads that flood first, most of them 1920×1080 or larger. The
 * councils' disaster management teams publish them on one public map layer,
 * "QLD Flood Cameras", keyless; it states no terms of reuse and warns that
 * the addresses change, so the layer is read again at every refresh. The
 * state's own cameras are ./queensland, and Brisbane's ./brisbane-floods.
 *
 * Each council's supplier keeps the pictures on its own servers. Only those in
 * PICTURES are used. Left out: Spectur's, whose links carry a password, links
 * that expire, Airservices Australia's, which are for personal use, copies of
 * the state's own pictures and of Valora's, and two councils' servers whose
 * robots.txt asks programs to stay away.
 *
 * A site may have up to eight views; it shows its first current one.
 */

const UA = 'OSIRIS/5.0 (+https://osirisai.live)';
export const LIST_URL = 'https://services7.arcgis.com/si70weKpzPSa0BGV/arcgis/rest/services/Web%20Cameras%20-%20LIVE/FeatureServer/0/query'
  + '?where=Display%3D%27Public%27&outFields=*&outSR=4326&f=json';
const PAGE = 'https://www.arcgis.com/home/item.html?id=586b27c10999490eb4314fecfe322612';
const ENVAULT = 'https://www.envault.com.au/api?contentUrl=';
/** The only places a picture may be. */
const PICTURES = [
  ENVAULT,
  'https://public.disasterwatch-iotp.com.au/prospectpublicimages/',
  'https://prospectsstorageaccount.blob.core.windows.net/prospectpublicimages/',
  'https://portal.sightmaster.com.au/latest/',
  'https://images.valora1.com.au/',
  'https://static.tr.qld.gov.au/otherApps/FloodCams/',
  'https://media.floodmonitoraustralia.com/images/',
  'https://rcc-flood-images.s3.ap-southeast-2.amazonaws.com/',
];
/*
 * Envault's pictures carry no date in their headers, only printed on them. A
 * camera that stops gets a "Photo Not Available" card, either as it is, or
 * drawn at the camera's own size, when its blank white top is this in JPEG.
 */
const ENVAULT_CARD = '1200x900';
const BLANK_TOP = Buffer.from('0a28a280'.repeat(250), 'hex');
/** As much of a picture as tells its size and whether its top is blank. */
const START_BYTES = 4096;
/** Endeavour Valley Road repeats the views of the row beside it, and Ripley Road is put on Brisbane Road's bridge. */
const LEFT_OUT = new Set(['58890c5e-b934-485c-b85d-a3a4a7c821f6', '231ad727-d129-4f5f-8454-7850501869c6']);
/** A council's camera this close to one of the state's or Brisbane's is taken to be the same one. */
const SAME_CAMERA_M = 60;
/** The pictures are on a dozen servers. */
const CHECKS_AT_ONCE = 40;
const CHECK_TIMEOUT_MS = 6000;
/** The checks stop here, inside the route's 30 s for slow regions; a site not reached by then keeps its first view. */
const CHECK_BUDGET_MS = 15_000;
/** Queensland, with its islands. */
const BOUNDS = { minLat: -29.3, maxLat: -9.0, minLng: 137.9, maxLng: 154.0 };

export interface CouncilRow {
  attributes: Record<string, unknown>;
  geometry?: { x?: number; y?: number };
}

const text = (v: unknown) => (typeof v === 'string' ? v.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim() : '');

/** Map one row to a camera for each of its views, first view first. Exported for tests. */
export function mapSite({ attributes: a, geometry: g }: CouncilRow): CctvCamera[] {
  const id = text(a.GlobalID_2);
  if (!id || LEFT_OUT.has(id) || typeof g?.x !== 'number' || typeof g.y !== 'number') return [];
  if (g.y < BOUNDS.minLat || g.y > BOUNDS.maxLat || g.x < BOUNDS.minLng || g.x > BOUNDS.maxLng) return [];
  const site = {
    lat: Math.round(g.y * 1e6) / 1e6,
    lng: Math.round(g.x * 1e6) / 1e6,
    name: text(a.Location_Name) || 'Flood camera',
    city: text(a.Local_Government_Name).replace(/ (Aboriginal )?(Regional|Shire|City)$/, '') || 'Queensland',
    country: 'Australia',
    external_url: PAGE,
    source: 'Queensland council flood camera',
  };
  return ['', 2, 3, 4, 5, 6, 7, 8].flatMap((n, i) => {
    const url = text(a[`Image_Url${n}`]);
    return PICTURES.some(p => url.startsWith(p)) ? [{ ...site, id: `qld-council-${id}-${i + 1}`, feed_url: url }] : [];
  });
}

/** Whether an Envault camera has a picture. Its start tells; the rest is not downloaded. A check that fails keeps the camera. */
async function hasPhoto(cam: CctvCamera): Promise<boolean> {
  try {
    const res = await fetch(cam.feed_url!, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(CHECK_TIMEOUT_MS) });
    const reader = res.body?.getReader();
    let start = Buffer.alloc(0);
    while (reader && start.length < START_BYTES) {
      const { done, value } = await reader.read();
      if (done) break;
      start = Buffer.concat([start, value]);
    }
    await reader?.cancel();
    const size = jpegSize(start);
    return res.ok && !!size && size !== ENVAULT_CARD && !start.includes(BLANK_TOP);
  } catch {
    return true;
  }
}

/** A site's first current view, or none. */
async function firstCurrent(views: CctvCamera[], now: number): Promise<CctvCamera | undefined> {
  for (const view of views) {
    if (await (view.feed_url!.startsWith(ENVAULT) ? hasPhoto(view) : isCurrent(view, now, { timeoutMs: CHECK_TIMEOUT_MS }))) return view;
  }
}

export const fetchQueenslandCouncilCameras = cachedSource('queensland-councils', async (): Promise<CctvCamera[]> => {
  const [res, ...shown] = await Promise.all([
    fetch(LIST_URL, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(12000) }),
    fetchQueenslandCameras().catch(() => []),
    fetchBrisbaneFloodCameras().catch(() => []),
  ]);
  if (!res.ok) throw new Error(`Queensland council cameras HTTP ${res.status}`);
  const data = await res.json();
  // ArcGIS reports its own errors with status 200.
  if (!Array.isArray(data?.features) || !data.features.length) throw new Error('Queensland council cameras: no features');

  // Two rows on one spot are two views of one site.
  const sites = new Map<string, CctvCamera[]>();
  for (const view of withoutCamerasNear((data.features as CouncilRow[]).flatMap(mapSite), shown.flat(), SAME_CAMERA_M)) {
    const spot = `${view.lat},${view.lng}`;
    sites.set(spot, [...(sites.get(spot) ?? []), view]);
  }
  const now = Date.now();
  const cams: CctvCamera[] = [];
  const queue = [...sites.values()];
  await Promise.all(Array.from({ length: CHECKS_AT_ONCE }, async () => {
    for (let views = queue.shift(); views; views = queue.shift()) {
      const cam = Date.now() - now < CHECK_BUDGET_MS ? await firstCurrent(views, now) : views[0];
      if (cam) cams.push(cam);
    }
  }));
  console.log(`[OSIRIS] Queensland council cameras: ${cams.length} current of ${sites.size} sites`);
  return cams;
});
