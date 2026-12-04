import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearSourceCache } from '@/lib/sourceCache';
import { BIHAMK_CAMERAS, bihamkCamera, fetchBosniaCameras, STALE_MS } from './bosnia';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  clearSourceCache();
});

describe('Bosnia and Herzegovina cameras', () => {
  it('maps a camera to its picture', () => {
    expect(bihamkCamera(BIHAMK_CAMERAS[0])).toEqual({
      id: 'bihamk-skenderija',
      lat: 43.85516,
      lng: 18.41392,
      name: 'Skenderija',
      city: 'Sarajevo',
      country: 'Bosnia and Herzegovina',
      feed_url: 'https://video-nadzor.bihamk.ba/videosurveillence/SKENDERIJA.jpg',
      source: 'BIHAMK',
    });
  });

  it('places every camera inside the country, each once', () => {
    const cams = BIHAMK_CAMERAS.map(bihamkCamera);
    expect(new Set(cams.map(c => c.id)).size).toBe(cams.length);
    for (const c of cams) {
      expect(c.lat).toBeGreaterThan(42.5);
      expect(c.lat).toBeLessThan(45.3);
      expect(c.lng).toBeGreaterThan(15.7);
      expect(c.lng).toBeLessThan(19.7);
    }
  });

  it('leaves out cameras whose picture has stopped', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.stubGlobal('fetch', vi.fn(async (url: string | URL) => {
      const age = String(url).endsWith('/STUP.jpg') ? STALE_MS + 1000 : 30_000;
      return new Response(null, { headers: { 'last-modified': new Date(Date.now() - age).toUTCString() } });
    }));
    const ids = (await fetchBosniaCameras()).map(c => c.id);
    expect(ids).not.toContain('bihamk-stup');
    expect(ids).toHaveLength(BIHAMK_CAMERAS.length - 1);
  });
});
