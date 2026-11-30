import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearSourceCache } from '@/lib/sourceCache';
import { CAMERAS_URL, fetchHorizonsCameras, mapHorizonsCamera, type HorizonsCameraFeature } from './horizons';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  clearSourceCache();
});

/** A camera as the council's layer publishes it. */
const horizons = (Link: string, extra: Partial<HorizonsCameraFeature> = {}): HorizonsCameraFeature => ({
  attributes: { WebcamID: 31, Name: 'Whanganui -Pipiriki', Link },
  geometry: { x: 175.0455, y: -39.4779 },
  ...extra,
});
const PIPIRIKI = 'https:///www.horizons.govt.nz/media/webcam/Pipiriki_latest_photo.jpg';

describe('Horizons Regional Council cameras', () => {
  it("maps a camera, mending the link's extra slash", () => {
    expect(mapHorizonsCamera(horizons(PIPIRIKI))).toEqual({
      id: 'horizons-Pipiriki',
      lat: -39.4779,
      lng: 175.0455,
      name: 'Whanganui - Pipiriki',
      city: 'Manawatū-Whanganui',
      country: 'New Zealand',
      feed_url: 'https://www.horizons.govt.nz/media/webcam/Pipiriki_latest_photo.jpg',
      source: 'Horizons Regional Council',
    });
    expect(mapHorizonsCamera(horizons('https://www.horizons.govt.nz/media/webcam/Akitio_latest_photo.jpg?v=2'))?.feed_url)
      .toBe('https://www.horizons.govt.nz/media/webcam/Akitio_latest_photo.jpg');
  });

  it("leaves out other agencies' pictures and misplaced rows", () => {
    expect(mapHorizonsCamera(horizons('http://images.geonet.org.nz/volcano/cameras/latest/m-ngauruhoe.jpg'))).toBeNull();
    expect(mapHorizonsCamera(horizons('https://www.trafficnz.info/camera/784.jpg'))).toBeNull();
    expect(mapHorizonsCamera(horizons('https://www.horizons.govt.nz/media/webcam/../x.jpg'))).toBeNull();
    expect(mapHorizonsCamera(horizons(PIPIRIKI, { geometry: { x: 0, y: 0 } }))).toBeNull();
  });

  it('shows a picture listed twice once, and leaves out stopped ones', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.stubGlobal('fetch', vi.fn(async (url: string | URL) => {
      const u = String(url);
      if (u === CAMERAS_URL) return Response.json({ features: [horizons(PIPIRIKI), horizons(PIPIRIKI), horizons('https://www.horizons.govt.nz/media/webcam/Tukino_latest_photo.jpg')] });
      const age = u.includes('Tukino') ? 24 * 3600_000 : 60_000;
      return new Response(null, { headers: { 'last-modified': new Date(Date.now() - age).toUTCString() } });
    }));
    expect((await fetchHorizonsCameras()).map(c => c.id)).toEqual(['horizons-Pipiriki']);
  });
});
