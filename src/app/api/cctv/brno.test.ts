import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearSourceCache } from '@/lib/sourceCache';
import { brnoCamera, FEATURES_URL, fetchBrnoCameras, krovakToBessel, LAYER, readMaptip, sjtskToWgs84 } from './brno';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  clearSourceCache();
});

const ID = 'e2acb6a9-7dd4-49ef-84a2-e9ba828d968f';
const MAPTIP = `<div class="map-window camera-tooltip">
  <div class="header" style="background-image:url(/content/tilemap/img/mapObjects/camera/c1.png);">
    &nbsp;Kolišt&#283;-Milady Hor&#225;kov&#233;
  </div>
  <div class="content"><iframe src="https://www.youtube.com/embed/jCqmh-Vvq78?autoplay=1&amp;mute=1"></iframe></div>
</div>`;

describe('DIC Brno live cameras', () => {
  it('inverts the Krovak projection (IOGP 373-7-2 worked example)', () => {
    const [lat, lng] = krovakToBessel(1050538.643, 568991.0);
    expect(lat).toBeCloseTo(50 + 12 / 60 + 32.442 / 3600, 6);
    expect(lng).toBeCloseTo(16 + 50 / 60 + 59.179 / 3600, 6);
  });

  it('places a camera on its junction in WGS 84', () => {
    // Koliště / Milady Horákové, about 49.1997 N 16.6101 E.
    const [lat, lng] = sjtskToWgs84(-597955, -1160263);
    expect(lat).toBeCloseTo(49.19972, 4);
    expect(lng).toBeCloseTo(16.61011, 4);
  });

  it('reads a pop-up and builds the camera', () => {
    const tip = readMaptip(MAPTIP);
    expect(tip).toEqual({ name: 'Koliště-Milady Horákové', video: 'jCqmh-Vvq78' });
    expect(brnoCamera({ id: ID, x: -597955, y: -1160263 }, tip)).toMatchObject({
      id: `brno-${ID}`,
      name: 'Koliště-Milady Horákové',
      city: 'Brno',
      country: 'Czechia',
      stream_url: 'https://www.youtube.com/embed/jCqmh-Vvq78?autoplay=1&mute=1&controls=0&modestbranding=1&rel=0',
      stream_type: 'iframe',
      source: 'DIC Brno',
    });
    expect(readMaptip('<div class="header">No stream</div>')).toBeNull();
    expect(brnoCamera({ id: 'not-a-guid', x: -597955, y: -1160263 }, tip)).toBeNull();
    expect(brnoCamera({ id: ID, x: -742000, y: -1043000 }, tip)).toBeNull(); // Prague, outside Brno
  });

  it('asks for the live layer, then each camera pop-up', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.stubGlobal('fetch', vi.fn(async (url: string | URL, init?: RequestInit) => {
      if (String(url) === FEATURES_URL) {
        expect(JSON.parse(String(init?.body)).layerFilterList).toEqual([{ id: LAYER }]);
        return Response.json({ layers: [{ id: LAYER, featureList: [{ id: ID, x: -597955, y: -1160263 }, { id: '00000000-0000-0000-0000-000000000000', x: -598459, y: -1160587 }] }] });
      }
      return String(url).includes(encodeURIComponent(ID)) ? new Response(MAPTIP) : new Response('gone', { status: 404 });
    }));
    expect((await fetchBrnoCameras()).map(c => c.id)).toEqual([`brno-${ID}`]);
  });
});
