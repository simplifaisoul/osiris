import { afterEach, describe, expect, it, vi } from 'vitest';
import { LIST_URL, loadPuertoRicoCameras, mapPuertoRicoCamera, STALE_MS, type PuertoRicoCamera, type Send } from './puertorico';

afterEach(() => {
  vi.restoreAllMocks();
});

/** A camera as GetCctv lists it. */
const cam = (extra: PuertoRicoCamera = {}): PuertoRicoCamera => ({
  Id: 13, Name: '26-0.7_02 MD-IPV', LocationEn: 'PR-26 Miramar ', Latitude: 18.456976, Longitude: -66.080456,
  ImageUrl: '/images/cameras/26-0.7_02_MD-IPV.jpg', ...extra,
});

describe('Puerto Rico highway cameras', () => {
  it('maps a camera to its picture', () => {
    expect(mapPuertoRicoCamera(cam())).toEqual({
      id: 'pr-act-13', lat: 18.456976, lng: -66.080456,
      name: 'PR-26 Miramar', city: 'PR-26', country: 'Puerto Rico',
      feed_url: 'https://its.act.pr.gov/images/cameras/26-0.7_02_MD-IPV.jpg', source: 'ACT Puerto Rico',
    });
  });

  it('names a camera listed only by its code from road and kilometre', () => {
    expect(mapPuertoRicoCamera(cam({ Name: '26-0.1_01 MD-IPV', LocationEn: '26-0.1_01 MD-IPV' }))?.name).toBe('PR-26 Km 0.1');
    const city = mapPuertoRicoCamera(cam({ Name: 'SAN JUAN-CAM 12', LocationEn: 'MINILLAS NE' }));
    expect([city?.name, city?.city]).toEqual(['MINILLAS NE', 'San Juan']);
  });

  it('leaves out odd pictures and misplaced cameras', () => {
    expect(mapPuertoRicoCamera(cam({ ImageUrl: 'https://elsewhere.example/x.jpg' }))).toBeNull();
    expect(mapPuertoRicoCamera(cam({ ImageUrl: '/images/cameras/../x.jpg' }))).toBeNull();
    expect(mapPuertoRicoCamera(cam({ Latitude: 0, Longitude: 0 }))).toBeNull();
    expect(mapPuertoRicoCamera(cam({ Id: null }))).toBeNull();
  });

  it('asks the page method with POST and leaves out stopped or missing pictures', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const now = Date.now();
    const http: Send = vi.fn(async (url, method, body) => {
      if (url === LIST_URL) {
        expect([method, body]).toEqual(['POST', '{}']);
        const Cctv = [cam(), cam({ Id: 14, ImageUrl: '/images/cameras/old.jpg' }), cam({ Id: 15, ImageUrl: '/images/cameras/gone.jpg' }), cam({ Id: 16, ImageUrl: '/images/cameras/down.jpg' })];
        return { status: 200, text: JSON.stringify({ d: { Success: true, Cctv } }) };
      }
      expect(method).toBe('HEAD');
      if (url.endsWith('/gone.jpg')) return { status: 404, text: '' };
      if (url.endsWith('/down.jpg')) throw new Error('reset');
      const age = url.endsWith('/old.jpg') ? STALE_MS + 1000 : 60_000;
      return { status: 200, lastModified: new Date(now - age).toUTCString(), text: '' };
    });
    // A request that fails says nothing about the picture, so that camera stays.
    expect((await loadPuertoRicoCameras(http, now)).map(c => c.id)).toEqual(['pr-act-13', 'pr-act-16']);
  });

  it('fails when the page method answers without a list', async () => {
    const http: Send = async () => ({ status: 200, text: JSON.stringify({ d: { Success: false, Message: 'x' } }) });
    await expect(loadPuertoRicoCameras(http)).rejects.toThrow('no list');
  });
});
