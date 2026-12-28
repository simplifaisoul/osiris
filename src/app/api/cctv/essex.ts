import { cachedSource } from '@/lib/sourceCache';
import type { CctvCamera } from './types';

/**
 * OSIRIS — Essex, England (Essex Highways traffic monitoring cameras)
 *
 * The county council's junction cameras in Basildon, Braintree, Chelmsford,
 * Colchester, Danbury, Harlow and Rayleigh: keyless stills, most of them
 * 1280×720, renewed every few minutes. © Essex County Council, whose terms ask
 * that it be acknowledged wherever its material is re-published, so the source
 * name carries it.
 *
 * The council's page names each camera's junction but gives no position. The
 * positions here are those junctions' own, from OpenStreetMap (© OpenStreetMap
 * contributors, ODbL). Left out: 0502 Southern Way, 0702 Baddow bypass and 1103
 * A127 Rawreth, which name a length of road and no junction; 0316 Via Urbis
 * Romanae/Tower Lane, two roads that do not meet on the map; and Thurrock's
 * five (12K01 to 12K05), whose pictures are gone.
 *
 * A camera in operational use, or broken, posts a blue "not available" card.
 * The card is stamped with the time, so its bytes change, but it has a size in
 * pixels that no camera has; the first bytes of each picture tell.
 */

const UA = 'OSIRIS/5.0 (+https://osirisai.live)';
const PAGE = 'https://www.essexhighways.org/interactive-maps-and-live-travel-information/traffic-cameras-and-car-parks/cctv';
const PICTURES = 'https://cctv.essexhighways.org/';
/** "Image not available" and "Camera not available". */
const CARD_SIZES = new Set(['704x528', '703x529']);
/** Pictures come every few minutes; three hours without one means the camera has stopped. */
export const STALE_MS = 3 * 60 * 60_000;

/** Picture, junction, town, latitude, longitude. */
const SITES: [string, string, string, number, number][] = [
  ['10k01', 'A127 Fortune of War', 'Basildon', 51.58386, 0.42465],
  ['10k02', 'A13 Sadlers Farm, west', 'Basildon', 51.56676, 0.54085],
  ['10k03', 'A13 Sadlers Farm, northeast', 'Basildon', 51.5672, 0.5432],
  ['10k04', 'A127/A132 Nevendon, north', 'Basildon', 51.5934, 0.49929],
  ['10k05', 'A127/A132 Nevendon, south', 'Basildon', 51.59204, 0.49929],
  ['10k06', 'A127 Noak Bridge', 'Basildon', 51.58464, 0.44114],
  ['10k07', 'Broadmayne/Southernhay', 'Basildon', 51.57261, 0.46271],
  ['10k08', 'Nether Mayne', 'Basildon', 51.56137, 0.45294],
  ['10k09', 'A13 Five Bells', 'Basildon', 51.55113, 0.46449],
  ['02k01', 'Galleys Corner roundabout', 'Braintree', 51.86816, 0.58224],
  ['07k01', 'Army and Navy roundabout', 'Chelmsford', 51.72669, 0.48162],
  ['07k03', 'Three Mile Hill, A414/A12', 'Chelmsford', 51.69547, 0.42511],
  ['07k04', 'A414 Widford roundabout', 'Chelmsford', 51.71909, 0.4521],
  ['07k05', 'Miami roundabout', 'Chelmsford', 51.72186, 0.46015],
  ['07k09', 'Howe Green, A130/A12', 'Chelmsford', 51.70292, 0.51669],
  ['07k10', 'A130 Rettendon Turnpike', 'Chelmsford', 51.6291, 0.56054],
  ['07k11', 'Parkway/Rainsford Lane', 'Chelmsford', 51.7371, 0.46178],
  ['07k12', 'Boreham interchange', 'Chelmsford', 51.75605, 0.5228],
  ['07k13', 'Chelmer Valley Road/Valley Bridge', 'Chelmsford', 51.75204, 0.47627],
  ['07k14', 'Chelmer Valley Road/Lawn Lane', 'Chelmsford', 51.75543, 0.48627],
  ['07k15', 'Robjohns Road/Westway', 'Chelmsford', 51.72251, 0.45058],
  ['07k16', 'Britvic roundabout', 'Chelmsford', 51.72062, 0.4527],
  ['07k17', 'Parkway/High Chelmer', 'Chelmsford', 51.73314, 0.46936],
  ['07k19', 'Sandon Park and Ride', 'Chelmsford', 51.7215, 0.52622],
  ['07k20', 'Parkway/New London Road', 'Chelmsford', 51.73115, 0.4719],
  ['03k07', 'Petrolea Close', 'Colchester', 51.90117, 0.89672],
  ['03k08', 'Westway/Station Way', 'Colchester', 51.89692, 0.89112],
  ['03k09', 'Tollgate roundabout', 'Colchester', 51.88724, 0.83365],
  ['03k10', 'Cowdray Avenue/Ipswich Road', 'Colchester', 51.89315, 0.91768],
  ['03k12', 'Greenstead roundabout', 'Colchester', 51.88444, 0.9327],
  ['03k13', 'Marks Tey, A12/A120', 'Colchester', 51.8789, 0.7807],
  ['03k14', 'A134 Northern Approach Road/Mill Road', 'Colchester', 51.9133, 0.89714],
  ['03k15', 'A134 Northern Approach Road/Via Urbis Romanae', 'Colchester', 51.91463, 0.89647],
  ['03k17', 'Brook Street/East Hill', 'Colchester', 51.8899, 0.91287],
  ['07k21', 'A414 Main Road, west of Eves Corner', 'Danbury', 51.71637, 0.5803],
  ['07k22', 'Mayes Lane, south of Eves Corner', 'Danbury', 51.71625, 0.58066],
  ['07k23', 'Little Baddow Road, north of Eves Corner', 'Danbury', 51.71655, 0.58088],
  ['06k01', 'M11 J7, north', 'Harlow', 51.7446, 0.13671],
  ['06k02', 'M11 J7, south', 'Harlow', 51.74245, 0.13671],
  ['06k03', 'Hastingwood Road', 'Harlow', 51.74244, 0.14001],
  ['11k02', 'A127 Rayleigh Weir', 'Rayleigh', 51.57715, 0.59884],
  ['11k04', 'Fairglen Interchange, north', 'Rayleigh', 51.58855, 0.56809],
  ['13k01', 'A129 Rayleigh Road/Stadium Way', 'Rayleigh', 51.57558, 0.59765],
];

export const ESSEX_CAMERAS: CctvCamera[] = SITES.map(([file, name, town, lat, lng]) => ({
  id: `essex-${file}`,
  lat,
  lng,
  name,
  city: `${town}, Essex`,
  country: 'United Kingdom',
  feed_url: `${PICTURES}${file}.jpg`,
  external_url: PAGE,
  source: 'Essex Highways, © Essex County Council',
}));

/** A JPEG's width and height, "1280x720", from its first bytes; null when they do not say. Exported for tests. */
export function jpegSize(b: Buffer): string | null {
  for (let i = 2; i + 9 <= b.length && b[i] === 0xff; i += 2 + b.readUInt16BE(i + 2)) {
    if (b[i + 1] >= 0xc0 && b[i + 1] <= 0xc3) return `${b.readUInt16BE(i + 7)}x${b.readUInt16BE(i + 5)}`;
  }
  return null;
}

/** Whether a camera has a picture to show. Throws when Essex Highways cannot be reached. */
async function isShowing(cam: CctvCamera): Promise<boolean> {
  const res = await fetch(cam.feed_url!, { headers: { 'User-Agent': UA, Range: 'bytes=0-1023' }, signal: AbortSignal.timeout(6000) });
  if (res.status >= 500) throw new Error(`Essex Highways cameras HTTP ${res.status}`);
  if (!res.ok || Date.now() - Date.parse(res.headers.get('last-modified') ?? '') > STALE_MS) return false;
  return !CARD_SIZES.has(jpegSize(Buffer.from(await res.arrayBuffer())) ?? '');
}

export const fetchEssexCameras = cachedSource('essex', async (): Promise<CctvCamera[]> => {
  const checks = await Promise.allSettled(ESSEX_CAMERAS.map(isShowing));
  const failed = checks.find(c => c.status === 'rejected');
  if (failed && checks.every(c => c.status === 'rejected')) throw failed.reason;
  /* A check that fails on its own says nothing about the camera, which keeps its place. */
  const cams = ESSEX_CAMERAS.filter((_, i) => { const c = checks[i]; return c.status === 'rejected' || c.value; });
  console.log(`[OSIRIS] Essex cameras: ${cams.length} showing of ${ESSEX_CAMERAS.length}`);
  return cams;
});
