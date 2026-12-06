import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearSourceCache } from '@/lib/sourceCache';
import { fetchGenevaCameras, LAYER_URL, mapGenevaCamera, STALE_MS, type GenevaFeature } from './geneva';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  clearSourceCache();
});

const feature = (n: number, extra: Partial<NonNullable<GenevaFeature['attributes']>> = {}, x = 6.134714835066897, y = 46.266294525296495): GenevaFeature => ({
  attributes: { OBJECTID: n, NOM: 'Vengeron', IMAGE_ALLER: `https://app2.ge.ch/tercameras/CAM_${n}.jpg`, ...extra },
  geometry: { x, y },
});

describe('Geneva motorway cameras', () => {
  it('maps a camera to its picture', () => {
    expect(mapGenevaCamera(feature(2))).toEqual({
      id: 'geneve-cam-2', lat: 46.266295, lng: 6.134715, name: 'Vengeron', city: 'Genève', country: 'Switzerland',
      feed_url: 'https://app2.ge.ch/tercameras/CAM_2.jpg', source: 'Canton de Genève',
    });
  });

  it('leaves out other hosts and misplaced cameras', () => {
    expect(mapGenevaCamera(feature(2, { IMAGE_ALLER: 'https://elsewhere.example/CAM_2.jpg' }))).toBeNull();
    expect(mapGenevaCamera(feature(2, {}, 7.44, 46.95))).toBeNull(); // Bern
  });

  it('leaves out cameras whose picture has stopped', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.stubGlobal('fetch', vi.fn(async (url: string | URL) => {
      if (String(url) === LAYER_URL) return Response.json({ features: [feature(2), feature(4, { NOM: 'Aéroport' })] });
      const age = String(url).endsWith('/CAM_4.jpg') ? STALE_MS + 1000 : 60_000;
      return new Response(null, { headers: { 'last-modified': new Date(Date.now() - age).toUTCString() } });
    }));
    expect((await fetchGenevaCameras()).map(c => c.id)).toEqual(['geneve-cam-2']);
  });
});
