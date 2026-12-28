import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearSourceCache } from '@/lib/sourceCache';
import { CARD_BYTES as CHMI_CARD, fetchChmiCameras, LIST_URL as CHMI_LIST, mapChmiCamera } from './chmi';
import { fetchRedmondCameras, LIST_URL as REDMOND_LIST, mapRedmondCamera } from './redmond';
import { CARD_BYTES as SURREY_CARD, fetchSurreyCameras, LIST_URL as SURREY_LIST, surreyCameras } from './surrey';
import { CARD_BYTES as VANCOUVER_CARD, fetchVancouverCameras, LIST_URL as VANCOUVER_LIST, mapVancouverSite } from './vancouver';
import { VANCOUVER_PICTURES } from './vancouver.generated';

const HOUR = 60 * 60_000;

beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  clearSourceCache();
});

/** Answer `list` with `body`, and every picture's HEAD with what `picture` says about it. */
function stub(list: string, body: unknown, picture: (url: string) => { status?: number; age?: number; bytes?: number }) {
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (url === list) return Response.json(body);
    expect(init?.method).toBe('HEAD');
    const { status = 200, age = 60_000, bytes = 90_000 } = picture(url);
    return new Response(null, { status, headers: { 'last-modified': new Date(Date.now() - age).toUTCString(), 'content-length': String(bytes) } });
  }));
}

describe('Czech weather cameras', () => {
  const row = (file: string, more = {}) => ({ name: 'Cheb', name2: 'Cheb', file, lat: '50.068486', lon: '12.391209', smer: 'SV', ...more });

  it('maps a row, with the way the camera faces', () => {
    expect(mapChmiCamera(row('cheb'))).toEqual({
      id: 'chmi-cheb', lat: 50.068486, lng: 12.391209, name: 'Cheb, looking northeast', city: 'Cheb', country: 'Czechia',
      feed_url: 'https://produkty.chmi.cz/webkamery/input_data/kam/cheb.jpg', external_url: 'https://produkty.chmi.cz/webkamery/', source: 'ČHMÚ',
    });
    expect(mapChmiCamera(row('libus', { smer: 'otočný' }))?.name).toBe('Cheb');
    expect(mapChmiCamera(row('lkkv', { smer: 'V-JV' }))?.name).toBe('Cheb, looking east-southeast');
  });

  it('refuses a row with no place, no picture or a path for a file name', () => {
    for (const bad of [row('cheb', { lat: '' }), row('cheb', { lat: '12.39', lon: '50.06' }), row(''), row('../x'), row('cheb', { name: ' ' })]) {
      expect(mapChmiCamera(bad)).toBeNull();
    }
  });

  it('leaves out stopped cameras and out-of-order cards before it picks one camera to a spot', async () => {
    stub(CHMI_LIST, [row('a'), row('b'), row('c'), row('old', { lat: '49.5' }), row('card', { lat: '49.6' })], url =>
      (url.endsWith('/a.jpg') || url.endsWith('/card.jpg') ? { bytes: CHMI_CARD } : url.endsWith('/old.jpg') ? { age: 4 * HOUR } : {}));
    expect((await fetchChmiCameras()).map(c => c.id)).toEqual(['chmi-b']);
  });
});

describe('Redmond cameras', () => {
  const row = (id: number, more = {}) => ({
    attributes: {
      TCID: id, Description: '2600 Block of 152nd Ave NE', ImagePath: `https://gis.redmond.gov/traffic/tcimages/${id}.jpg`,
      d_CameraStatus: 'Enabled', d_Published: 'Yes', ...more,
    },
    geometry: { x: -122.13770933633947, y: 47.633154570483375 },
  });

  it('maps the published cameras', () => {
    expect(mapRedmondCamera(row(16))).toEqual({
      id: 'redmond-16', lat: 47.633155, lng: -122.137709, name: '2600 Block of 152nd Ave NE', city: 'Redmond', country: 'US',
      feed_url: 'https://gis.redmond.gov/traffic/tcimages/16.jpg', external_url: 'https://gis.redmond.gov/traffic/', source: 'City of Redmond',
    });
    for (const more of [{ d_CameraStatus: 'Disabled' }, { d_Published: 'No' }, { ImagePath: 'https://elsewhere.example/16.jpg' }]) {
      expect(mapRedmondCamera(row(16, more))).toBeNull();
    }
  });

  it('leaves out a camera that has stopped', async () => {
    stub(REDMOND_LIST, { features: [row(16), row(26)] }, url => (url.endsWith('/26.jpg') ? { age: 2000 * HOUR } : {}));
    expect((await fetchRedmondCameras()).map(c => c.id)).toEqual(['redmond-16']);
  });
});

describe('Surrey cameras', () => {
  const blob = (file: string) => `https://stcameleonprod.blob.core.windows.net/prodcameleon-blob/TMCNVR02/${file}`;
  const row = (IMAGE: string | null, LOCATION: string | null = '83A Ave & 140 St') => ({ attributes: { LOCATION, IMAGE }, geometry: { x: -122.83443996879859, y: 49.154528432473406 } });

  it("takes the city's own cameras, each once", () => {
    const cams = surreyCameras([
      row(blob('enc_83A_140_cam1.jpg')), row(blob('enc_83A_140_cam1.jpg')), row(`${blob('enc_80 _120A_pano.jpg')}\n `, null),
      row('https://www.drivebc.ca/images/392.jpg'), row(blob('enc_88_164_cam1.pano')), row(null),
    ]);
    expect(cams.map(c => [c.id, c.name, c.feed_url])).toEqual([
      ['surrey-83A_140_cam1', '83A Ave & 140 St', blob('enc_83A_140_cam1.jpg')],
      ['surrey-80_120A_pano', 'Surrey traffic camera', blob('enc_80%20_120A_pano.jpg')],
    ]);
    expect(cams[0]).toMatchObject({ lat: 49.154528, lng: -122.83444, city: 'Surrey', country: 'Canada', source: 'City of Surrey' });
  });

  it('leaves out missing pictures and "not available" cards', async () => {
    stub(SURREY_LIST, { features: [row(blob('enc_a.jpg')), row(blob('enc_b.jpg')), row(blob('enc_c.jpg'))] }, url =>
      (url.endsWith('enc_a.jpg') ? { status: 404 } : url.endsWith('enc_b.jpg') ? { bytes: SURREY_CARD } : {}));
    expect((await fetchSurreyCameras()).map(c => c.id)).toEqual(['surrey-c']);
  });

  it('keeps the last list when ArcGIS answers with an error, which it sends with status 200', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    stub(SURREY_LIST, { features: [row(blob('enc_a.jpg'))] }, () => ({}));
    const cams = await fetchSurreyCameras();
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + HOUR);
    stub(SURREY_LIST, { error: { code: 500 } }, () => ({}));
    expect(await fetchSurreyCameras()).toEqual(cams);
    expect(cams).toHaveLength(1);
  });
});

describe('Vancouver cameras', () => {
  const row = (mapid: string) => ({
    mapid, name: 'Cambie Bridge', url: 'https://trafficcams.vancouver.ca/cambiebridge.htm', geo_point_2d: { lon: -123.114909, lat: 49.270967 },
  });

  it('maps a site to its first picture', () => {
    expect(mapVancouverSite(row('TCM005'))).toEqual({
      id: 'vancouver-tcm005', lat: 49.270967, lng: -123.114909, name: 'Cambie Bridge', city: 'Vancouver', country: 'Canada',
      feed_url: 'https://trafficcams.vancouver.ca/cameraimages/CambieBridgeNorth.jpg',
      external_url: 'https://trafficcams.vancouver.ca/cambiebridge.htm', source: 'City of Vancouver',
    });
    expect(mapVancouverSite(row('TCM999'))).toBeNull();
    expect(mapVancouverSite({ ...row('TCM005'), geo_point_2d: null })).toBeNull();
    expect(mapVancouverSite({ ...row('TCM005'), url: 'https://elsewhere.example/' })?.external_url).toBe('https://trafficcams.vancouver.ca/');
  });

  it('has a picture of its own for every site', () => {
    const files = Object.values(VANCOUVER_PICTURES);
    expect(new Set(files).size).toBe(files.length);
    for (const file of files) expect(file).toMatch(/^[\w.-]+\.jpg$/);
  });

  it('leaves out a site that shows the "no picture" card', async () => {
    stub(VANCOUVER_LIST, [row('TCM005'), row('TCM217')], url => (url.endsWith('oak57north.jpg') ? { bytes: VANCOUVER_CARD } : {}));
    expect((await fetchVancouverCameras()).map(c => c.id)).toEqual(['vancouver-tcm005']);
  });
});
