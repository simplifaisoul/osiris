import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearSourceCache } from '@/lib/sourceCache';
import { fetchTallinnCameras, LAYER_URLS, mapTallinnCamera, STALE_MS, type TallinnCameraFeature } from './tallinn';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  clearSourceCache();
});

/** A camera as the transport map's layer publishes it. */
const cam = (n: string, extra: Partial<TallinnCameraFeature> = {}): TallinnCameraFeature => ({
  attributes: { name: 'Laagna tee - Kärberi tn  (suund kesklinn)', www: `https://ristmikud.tallinn.ee/index.php/cams?cam=cam${n}&reload_all=500&monitor=true` },
  geometry: { x: 24.898112009078318, y: 59.446477295332166 },
  ...extra,
});

describe('Tallinn cameras', () => {
  it('maps a camera to its current picture', () => {
    expect(mapTallinnCamera(cam('224'))).toEqual({
      id: 'tallinn-224',
      lat: 59.446477,
      lng: 24.898112,
      name: 'Laagna tee - Kärberi tn (suund kesklinn)',
      city: 'Tallinn',
      country: 'Estonia',
      feed_url: 'https://ristmikud.tallinn.ee/last/cam224.jpg',
      source: 'City of Tallinn',
    });
  });

  it('leaves out other sites, odd numbers and misplaced rows', () => {
    expect(mapTallinnCamera(cam('224', { attributes: { name: 'x', www: 'https://kaamerad.viimsivald.ee/camera/pargi-ja-reisi-1/' } }))).toBeNull();
    expect(mapTallinnCamera(cam('224', { attributes: { name: 'x', www: 'https://elsewhere.example/?x=https://ristmikud.tallinn.ee/cams?cam=cam224' } }))).toBeNull();
    expect(mapTallinnCamera(cam('1/../2'))).toBeNull();
    expect(mapTallinnCamera(cam('224', { geometry: { x: 0, y: 0 } }))).toBeNull();
    expect(mapTallinnCamera(cam('224', { geometry: null }))).toBeNull();
  });

  it('reads both layers, lists each camera once and leaves out stopped ones', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.stubGlobal('fetch', vi.fn(async (url: string | URL) => {
      const u = String(url);
      if (u === LAYER_URLS[0]) return Response.json({ features: [cam('1'), cam('1'), cam('2')] });
      if (u === LAYER_URLS[1]) return Response.json({ features: [cam('3')] });
      const age = u.endsWith('cam2.jpg') ? STALE_MS + 1000 : 5_000;
      return new Response(null, { headers: { 'last-modified': new Date(Date.now() - age).toUTCString() } });
    }));
    expect((await fetchTallinnCameras()).map(c => c.id)).toEqual(['tallinn-1', 'tallinn-3']);
  });
});
