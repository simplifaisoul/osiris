import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearSourceCache } from '@/lib/sourceCache';
import { IDAHO_VIEWS, fetchIdahoViewCameras } from './idaho-views';
import { fetchLovelandCameras, mapRow } from './map-layer-cameras';
import { fetchPortHoustonCameras, PORT_HOUSTON_CAMERAS } from './port-houston';

const HOUR = 60 * 60_000;
const head = (age = 60_000) => new Response(null, { headers: { 'last-modified': new Date(Date.now() - age).toUTCString() } });

beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  clearSourceCache();
});

describe('cameras on agencies’ map layers', () => {
  it('maps a row of each layer', () => {
    const at = (lng: number, lat: number, attributes: Record<string, unknown>) => ({ attributes, geometry: { x: lng, y: lat } });
    expect(mapRow('hiroshima', at(132.896, 34.76084, {
      DBXCM_camera_info_point_id: '130', DPF_title: '小田幸町', DBXCM_target_route_name: '国道　375号',
      DBXCM_image_URLs1: 'https://www.roadnavi.pref.hiroshima.lg.jp/snow_pic/130.jpg', DPF_dataURLs: 'https://www.roadnavi.pref.hiroshima.lg.jp/camera_detail.php?id=130',
    }))).toEqual({
      id: 'hiroshima-130', lat: 34.76084, lng: 132.896, name: '小田幸町 国道375号', city: 'Hiroshima Prefecture', country: 'Japan',
      feed_url: 'https://www.roadnavi.pref.hiroshima.lg.jp/snow_pic/130.jpg',
      external_url: 'https://www.roadnavi.pref.hiroshima.lg.jp/camera_detail.php?id=130', source: 'Hiroshima Prefecture (DoboX, CC BY 4.0)',
    });
    expect(mapRow('munakata', at(130.558, 33.809, { OBJECTID: 1, site_location: '河東①', URL: 'https://www.city.munakata.lg.jp/bousaicamera/katou.jpg' }))?.name).toBe('河東①');
    expect(mapRow('dupage', at(-88.13, 41.92, { OBJECTID: 9, Name: 'Armstrong Park\r\n', URL_Path: 'https://ec.dupageco.org/Images/ArmstrongPark/a.jpg' }))?.name).toBe('Armstrong Park');
    expect(mapRow('spokane-county', at(-117.28, 47.6, { OBJECTID: 2, NAME: 'Dishman Hills Conservation Area - Iller Creek', NOTES: 'Iller Creek', URL: 'https://cp.spokanecounty.org/parks/parkcams/a.jpg' }))?.name)
      .toBe('Dishman Hills Conservation Area, Iller Creek');
    expect(mapRow('bellingen', at(152.898, -30.451, { OBJECTID: 1, Site: 'Lavenders Bridge', Road_Name: 'Bridge Street', Hyperlink: 'https://public.disasterwatch-iotp.com.au/prospectpublicimages/997/a.jpeg' }))?.name)
      .toBe('Lavenders Bridge, Bridge Street');
  });

  it('shows a junction’s first view, and refuses rows without a picture of the agency’s or a place', () => {
    const loveland = (attributes: Record<string, unknown>, x = -105.05) => mapRow('loveland', { attributes: { OBJECTID: 3, Name: 'Kendall Pkwy', ...attributes }, geometry: { x, y: 40.43 } });
    const picture = 'https://maps.cityofloveland.org/TrafficJPGs/8.jpg';
    expect(loveland({ West: 'https://maps.cityofloveland.org/TrafficJPGs/7.jpg', South: picture })).toMatchObject({ name: 'Kendall Pkwy, looking south', feed_url: picture });
    expect(loveland({ Multi: picture })?.name).toBe('Kendall Pkwy');
    expect(loveland({})).toBeNull();
    expect(loveland({ North: 'https://example.com/8.jpg' })).toBeNull();
    expect(loveland({ North: picture }, 0)).toBeNull();
  });

  it('leaves out stopped cameras, and fails when the layer answers with an error', async () => {
    const row = (id: number) => ({ attributes: { OBJECTID: id, Name: 'A', East: `https://maps.cityofloveland.org/TrafficJPGs/${id}.jpg` }, geometry: { x: -105, y: 40.4 } });
    vi.stubGlobal('fetch', vi.fn(async (url: string) =>
      (url.includes('/query?') ? Response.json({ features: [row(1), row(2)] }) : head(url.endsWith('2.jpg') ? 4 * HOUR : 60_000))));
    expect((await fetchLovelandCameras()).map(c => c.id)).toEqual(['loveland-1']);
    clearSourceCache();
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ error: { code: 500 } })));
    expect(await fetchLovelandCameras()).toEqual([]);
  });
});

describe('Port Houston and Idaho views', () => {
  it('lists each camera once, in its place', () => {
    const all = [...PORT_HOUSTON_CAMERAS, ...IDAHO_VIEWS];
    expect(new Set(all.map(c => c.id)).size).toBe(all.length);
    expect(new Set(all.map(c => `${c.lat},${c.lng}`)).size).toBe(all.length);
    for (const c of PORT_HOUSTON_CAMERAS) expect(Math.abs(c.lat - 29.64) + Math.abs(c.lng + 95)).toBeLessThan(0.1);
    for (const c of IDAHO_VIEWS) expect(c.lat > 42 && c.lat < 49 && c.lng > -117.3 && c.lng < -111).toBe(true);
  });

  it('leaves out stopped cameras', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => head(/Hub|wharf_2/.test(url) ? 4 * HOUR : 60_000)));
    expect(await fetchPortHoustonCameras()).toHaveLength(PORT_HOUSTON_CAMERAS.length - 1);
    expect((await fetchIdahoViewCameras()).map(c => c.id)).not.toContain('idaho-deq-hub');
  });
});
