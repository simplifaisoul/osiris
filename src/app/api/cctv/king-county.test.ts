import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearSourceCache } from '@/lib/sourceCache';
import { COUNTY_URL, fetchKingCountyCameras, KIRKLAND_URL, mapCountyCamera, mapKirklandCamera, type KingCameraFeature } from './king-county';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  clearSourceCache();
});

const geometry = { x: -122.08043057815713, y: 47.75486993497617 };
const HANDLER = 'info.kingcounty.gov/transportation/kcdot/Roads/TrafficCameras/ImageHandler/Handler.ashx?id=';

/** A camera as each layer publishes it. */
const county = (id: number, ImageURL = `http://${HANDLER}AvonNE_WoodDuv_sec.jpg`): KingCameraFeature =>
  ({ attributes: { TrafficCameraID: id, Location: 'Avondale Rd NE & NE Woodinville-Duvall Rd, SE corner', ImageURL }, geometry });
const kirkland = (IMAGE_ = 'https://its.kirklandwa.gov/CamView/100thAve132ndStPTZ.jpg'): KingCameraFeature =>
  ({ attributes: { LOCATION: '100th Ave. N.E. and N.E. 132nd St.', IMAGE_ }, geometry: { x: -122.207748594, y: 47.71846551937438 } });

describe('King County and Kirkland cameras', () => {
  it("maps the county's camera, over https", () => {
    expect(mapCountyCamera(county(224))).toEqual({
      id: 'kingcounty-224',
      lat: 47.75487,
      lng: -122.080431,
      name: 'Avondale Rd NE & NE Woodinville-Duvall Rd, SE corner',
      city: 'King County, Washington',
      country: 'US',
      feed_url: `https://${HANDLER}AvonNE_WoodDuv_sec.jpg`,
      source: 'King County',
    });
  });

  it("maps Kirkland's camera", () => {
    expect(mapKirklandCamera(kirkland())).toMatchObject({
      id: 'kirkland-100thAve132ndStPTZ',
      lat: 47.718466,
      lng: -122.207749,
      city: 'Kirkland, Washington',
      feed_url: 'https://its.kirklandwa.gov/CamView/100thAve132ndStPTZ.jpg',
      source: 'City of Kirkland',
    });
  });

  it("leaves out the neighbours' pictures, odd links and misplaced rows", () => {
    expect(mapCountyCamera(county(1, 'http://images.wsdot.wa.gov/nw/005vc18997.jpg'))).toBeNull();
    expect(mapCountyCamera(county(1, `http://${HANDLER}../x.jpg`))).toBeNull();
    expect(mapCountyCamera({ ...county(1), geometry: { x: 0, y: 0 } })).toBeNull();
    expect(mapKirklandCamera(kirkland('https://trafficmap.bellevuewa.gov/'))).toBeNull();
    expect(mapKirklandCamera({ ...kirkland(), geometry: null })).toBeNull();
  });

  it("leaves out Kirkland's stand-in card", async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const other = 'https://its.kirklandwa.gov/CamView/85thSt114thAvePTZ.jpg';
    vi.stubGlobal('fetch', vi.fn(async (url: string | URL) => {
      const u = String(url);
      if (u === COUNTY_URL) return Response.json({ features: [] });
      if (u === KIRKLAND_URL) return Response.json({ features: [kirkland(), kirkland(other)] });
      return new Response(null, { headers: { 'content-length': u === other ? '20792' : '17012' } });
    }));
    expect((await fetchKingCountyCameras()).map(c => c.id)).toEqual(['kirkland-100thAve132ndStPTZ']);
  });

  it('shows one layer when the other fails, and lists each camera once', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubGlobal('fetch', vi.fn(async (url: string | URL) => {
      const u = String(url);
      if (u === COUNTY_URL) return Response.json({ features: [county(1), county(1), county(2, `http://${HANDLER}gone.jpg`)] });
      if (u === KIRKLAND_URL) return new Response('', { status: 503 });
      return new Response(null, { status: u.endsWith('gone.jpg') ? 500 : 200 });
    }));
    expect((await fetchKingCountyCameras()).map(c => c.id)).toEqual(['kingcounty-1']);
  });
});
