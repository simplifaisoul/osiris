import { cachedSource } from '@/lib/sourceCache';
import { jpegSize } from './essex';
import type { CctvCamera } from './types';

/**
 * OSIRIS — North Yorkshire, England (North Yorkshire Council's weather station cameras)
 *
 * The council's roadside weather stations on the moors, in the dales and
 * across the vale: keyless stills, most of them 640×480, renewed every ten
 * minutes. The council's terms restrict its maps and say nothing of these.
 *
 * Its page names each camera's road and place but gives no position. The
 * positions here are that road at that place, from OpenStreetMap
 * (© OpenStreetMap contributors, ODbL), so a camera on the edge of a village
 * can be a few hundred metres out. Left out: the Harrogate and Selby bypasses
 * and Cowling Moss, which name no one place, and Riccall. Blue Bank and Sutton
 * Bank have two cameras on one mast; the first stands for both.
 *
 * A camera with no picture answers 503 or shows a card of CARD_SIZE. The
 * pictures carry their time on them, but the server does not say it.
 */

const UA = 'OSIRIS/5.0 (+https://osirisai.live)';
const PAGE = 'https://www.northyorks.gov.uk/roads-parking-and-travel/winter-service/road-cameras-and-weather-conditions';
const PICTURES = 'https://www.northyorks.gov.uk/nycc_weather_cameras/cameras/';
/** The "No Images!" card. */
const CARD_SIZE = '320x240';
/** Each picture is made by the council's website, so they are asked for a few at a time. */
const CHECKS_AT_ONCE = 6;

/** Station, picture, name, latitude, longitude. */
const SITES: [number, string, string, number, number][] = [
  [10888, '10888&cam=1', 'A169 Blue Bank, near Sleights', 54.43984, -0.66511],
  [12919, '12919', 'A169 Hole of Horcum', 54.33526, -0.69508],
  [4851, '4851', 'A170 Sutton Bank', 54.23739, -1.21325],
  [32, '32', 'A172 Faceby', 54.42522, -1.25014],
  [2141, '2141', 'B1257 Chop Gate', 54.39064, -1.14052],
  [12916, '12916', 'B1257 Clay Bank', 54.43212, -1.12891],
  [12918, '12918', 'Blakey Ridge', 54.38809, -0.95534],
  [12917, '12917', 'A6108 Low Burton, near Masham', 54.22655, -1.6441],
  [108, '108', 'A65 Settle', 54.0517, -2.28734],
  [115, '115', 'A684 Leyburn', 54.30966, -1.82966],
  [12921, '12921', 'B6255 Ribblehead', 54.20718, -2.36284],
  [2962, '2962', 'B6265 Grassington', 54.07145, -1.99834],
  [12923, '12923', 'B6265 Greenhow Hill', 54.07368, -1.82851],
  [12925, '12925', 'A167 Entercommon, near Croft-on-Tees', 54.44548, -1.47937],
  [3880, '3880', 'A61 Carlton Miniott, near Thirsk', 54.22343, -1.39478],
  [116, '116', 'B1363 Stillington, near Easingwold', 54.10286, -1.11065],
  [5887, '5887', 'A165 Reighton, near Filey', 54.16045, -0.27686],
  [12920, '12920', 'B1248 Wharram-le-Street, near Malton', 54.08288, -0.67982],
  [2142, '2142', 'B1253 North Grimston, near Malton', 54.09597, -0.70456],
];

export const NORTH_YORKSHIRE_CAMERAS: CctvCamera[] = SITES.map(([id, picture, name, lat, lng]) => ({
  id: `northyorks-${id}`,
  lat,
  lng,
  name,
  city: 'North Yorkshire',
  country: 'United Kingdom',
  feed_url: PICTURES + picture,
  external_url: PAGE,
  source: 'North Yorkshire Council',
}));

/** Whether a camera has a picture to show. Throws when the council's site does not answer. */
async function isShowing(cam: CctvCamera): Promise<boolean> {
  const res = await fetch(cam.feed_url!, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(6000) });
  if (!res.ok) return false;
  const size = jpegSize(Buffer.from(await res.arrayBuffer()));
  return !!size && size !== CARD_SIZE;
}

export const fetchNorthYorkshireCameras = cachedSource('north-yorkshire', async (): Promise<CctvCamera[]> => {
  const showing = new Map<CctvCamera, boolean>();
  let failure: unknown;
  const queue = [...NORTH_YORKSHIRE_CAMERAS];
  await Promise.all(Array.from({ length: CHECKS_AT_ONCE }, async () => {
    for (let cam = queue.shift(); cam; cam = queue.shift()) {
      try {
        showing.set(cam, await isShowing(cam));
      } catch (e) {
        failure = e;
      }
    }
  }));
  if (!showing.size) throw failure;
  /* A check that fails on its own says nothing about the camera, which keeps its place. */
  const cams = NORTH_YORKSHIRE_CAMERAS.filter(c => showing.get(c) !== false);
  console.log(`[OSIRIS] North Yorkshire cameras: ${cams.length} showing of ${NORTH_YORKSHIRE_CAMERAS.length}`);
  return cams;
});
