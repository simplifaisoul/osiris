import { cachedSource } from '@/lib/sourceCache';
import { currentOnly } from './queensland';
import type { CctvCamera } from './types';

/**
 * OSIRIS — agencies that publish their cameras on an ArcGIS map layer
 *
 * Six keyless public layers of the same kind: a row for each camera, with its
 * place and a picture address that stays the same while the picture changes.
 *
 *   Hiroshima   ~118 road cameras of Hiroshima Prefecture, 640×480, a new
 *               picture every ten minutes. From the prefecture's open data
 *               (DoboX, CC BY 4.0), on Japan's national infrastructure data
 *               platform. Its river cameras are ./japan-rivers.
 *   Munakata    10 street and river cameras of the city, 640×360, every five
 *               minutes or so.
 *   DuPage      14 flood-control cameras of DuPage County, Illinois, at its
 *               dams, reservoirs and quarry, most of them 1920×1080.
 *   Loveland    15 junctions in Loveland, Colorado, 640×360 and one 2688×1520,
 *               every few minutes. A junction's first view is shown.
 *   Spokane     11 trailhead cameras of Spokane County, Washington's parks,
 *               up to 1920×1080.
 *   Bellingen   6 low bridges in Bellingen Shire, New South Wales, 1280×720.
 *
 * Only Hiroshima's states terms of reuse. Pictures are checked for their date
 * at each refresh, and a camera that has stopped is left out.
 */

const UA = 'OSIRIS/5.0 (+https://osirisai.live)';

export interface LayerRow {
  attributes: Record<string, unknown>;
  geometry?: { x?: number; y?: number };
}

interface MapLayer {
  /** The layer, and which of its rows are wanted. */
  layer: string;
  where?: string;
  /** The only place a picture may be. */
  pictures: RegExp;
  /** South, north, west, east. */
  bounds: [number, number, number, number];
  city: string;
  country: string;
  source: string;
  page?: string;
  read(a: Record<string, unknown>): { id: unknown; name: unknown; picture: unknown; page?: unknown };
}

const text = (v: unknown) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '');

export const LAYERS = {
  hiroshima: {
    layer: 'https://services8.arcgis.com/7WU6MyYwq0ewt100/arcgis/rest/services/dobox_camera/FeatureServer/0',
    where: "DBXCM_image_system_name='ひろしま道路ナビ'",
    pictures: /^https:\/\/www\.roadnavi\.pref\.hiroshima\.lg\.jp\/snow_pic\/\d+\.jpg$/,
    bounds: [34.0, 35.15, 132.0, 133.5],
    city: 'Hiroshima Prefecture',
    country: 'Japan',
    source: 'Hiroshima Prefecture (DoboX, CC BY 4.0)',
    read: a => ({
      id: a.DBXCM_camera_info_point_id,
      name: `${text(a.DPF_title)} ${text(a.DBXCM_target_route_name).replace(/ /g, '')}`,
      picture: a.DBXCM_image_URLs1,
      page: a.DPF_dataURLs,
    }),
  },
  munakata: {
    layer: 'https://services7.arcgis.com/DvLRfloxPbzDDJvu/arcgis/rest/services/camera_point_view/FeatureServer/0',
    pictures: /^https:\/\/www\.city\.munakata\.lg\.jp\/bousaicamera\//,
    bounds: [33.7, 33.95, 130.4, 130.7],
    city: 'Munakata',
    country: 'Japan',
    source: 'Munakata City',
    read: a => ({ id: a.OBJECTID, name: a.site_location, picture: a.URL }),
  },
  dupage: {
    layer: 'https://services.arcgis.com/neJvtQ4PXvnQ86MJ/arcgis/rest/services/DPC_Watershed_Facilities_091718/FeatureServer/1',
    // The gauge at Irving Park Road posts an empty picture, and ./usgs-rivers has a camera there.
    where: "Name<>'Irving Park Road - Stream Gage'",
    pictures: /^https:\/\/ec\.(dupageco\.org|dupagecounty\.gov)\/Images\//,
    bounds: [41.65, 42.0, -88.3, -87.9],
    city: 'DuPage County, IL',
    country: 'US',
    source: 'DuPage County Stormwater Management',
    read: a => ({ id: a.OBJECTID, name: a.Name, picture: a.URL_Path }),
  },
  loveland: {
    layer: 'https://services1.arcgis.com/d4MV7N9xmuHYbLrF/arcgis/rest/services/Traffic_Cameras_view/FeatureServer/0',
    pictures: /^https:\/\/maps\.cityofloveland\.org\/TrafficJPGs\//,
    bounds: [40.3, 40.5, -105.2, -104.9],
    city: 'Loveland, CO',
    country: 'US',
    source: 'City of Loveland',
    read: a => {
      const view = ['Multi', 'North', 'South', 'East', 'West'].find(v => text(a[v]));
      return { id: a.OBJECTID, name: `${text(a.Name)}${view && view !== 'Multi' ? `, looking ${view.toLowerCase()}` : ''}`, picture: view && a[view] };
    },
  },
  'spokane-county': {
    layer: 'https://gismo.spokanecounty.org/arcgis/rest/services/Parks/Trailhead_WebCam/MapServer/0',
    pictures: /^https:\/\/cp\.spokanecounty\.org\/parks\/parkcams\//,
    bounds: [47.2, 48.1, -117.9, -117.0],
    city: 'Spokane County, WA',
    country: 'US',
    source: 'Spokane County Parks',
    read: a => {
      const [park, view] = [text(a.NAME).replace(/ - .*/, ''), text(a.NOTES)];
      return { id: a.OBJECTID, name: view ? `${park}, ${view}` : park, picture: a.URL };
    },
  },
  bellingen: {
    layer: 'https://services7.arcgis.com/kkiBaYsUIhK1wEpz/arcgis/rest/services/Flood_Camera_Network/FeatureServer/0',
    pictures: /^https:\/\/public\.disasterwatch-iotp\.com\.au\/prospectpublicimages\//,
    bounds: [-30.7, -30.1, 152.4, 153.2],
    city: 'Bellingen',
    country: 'Australia',
    source: 'Bellingen Shire Council flood camera',
    page: 'https://www.bellingen.nsw.gov.au/Services/Bridge-Flood-Camera-Network',
    read: a => ({ id: a.OBJECTID, name: `${text(a.Site)}, ${text(a.Road_Name)}`, picture: a.Hyperlink }),
  },
} satisfies Record<string, MapLayer>;

/** Map one row, or null when it has no picture or place. Exported for tests. */
export function mapRow(key: keyof typeof LAYERS, { attributes, geometry: g }: LayerRow): CctvCamera | null {
  const l: MapLayer = LAYERS[key];
  const { id, name, picture, page } = l.read(attributes);
  const url = text(picture);
  const [south, north, west, east] = l.bounds;
  if (!/^\w+$/.test(String(id ?? '')) || !text(name) || !l.pictures.test(url)) return null;
  if (typeof g?.x !== 'number' || typeof g.y !== 'number' || g.y < south || g.y > north || g.x < west || g.x > east) return null;
  return {
    id: `${key}-${id}`,
    lat: Math.round(g.y * 1e6) / 1e6,
    lng: Math.round(g.x * 1e6) / 1e6,
    name: text(name),
    city: l.city,
    country: l.country,
    feed_url: url,
    external_url: text(page) || l.page,
    source: l.source,
  };
}

const layerSource = (key: keyof typeof LAYERS) => cachedSource(key, async (): Promise<CctvCamera[]> => {
  const l: MapLayer = LAYERS[key];
  const res = await fetch(`${l.layer}/query?where=${encodeURIComponent(l.where ?? '1=1')}&outFields=*&outSR=4326&f=json`, {
    headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(6000),
  });
  if (!res.ok) throw new Error(`${l.source} HTTP ${res.status}`);
  const data = await res.json();
  // ArcGIS reports its own errors with status 200.
  if (!Array.isArray(data?.features)) throw new Error(`${l.source}: no features`);
  const listed = (data.features as LayerRow[]).map(row => mapRow(key, row)).filter((c): c is CctvCamera => !!c);
  if (!listed.length) throw new Error(`${l.source}: no cameras in the layer`);
  const cams = await currentOnly(listed);
  console.log(`[OSIRIS] ${l.source}: ${cams.length} current of ${listed.length}`);
  return cams;
});

export const fetchHiroshimaCameras = layerSource('hiroshima');
export const fetchMunakataCameras = layerSource('munakata');
export const fetchDupageCameras = layerSource('dupage');
export const fetchLovelandCameras = layerSource('loveland');
export const fetchSpokaneCountyCameras = layerSource('spokane-county');
export const fetchBellingenCameras = layerSource('bellingen');
