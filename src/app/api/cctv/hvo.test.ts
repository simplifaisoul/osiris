import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearSourceCache } from '@/lib/sourceCache';
import { fetchHvoCameras, hvoCameras, STALE_MS, WEBCAMS } from './hvo';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  clearSourceCache();
});

describe('Hawaiian Volcano Observatory webcams', () => {
  it("maps a webcam to its latest frame and USGS's page", () => {
    expect(hvoCameras().find(c => c.id === 'hvo-mlcam')).toEqual({
      id: 'hvo-mlcam', lat: WEBCAMS.MLcam[0], lng: WEBCAMS.MLcam[1], name: 'Mokuʻāweoweo caldera from the northwest rim',
      city: 'Mauna Loa', country: 'US', feed_url: 'https://volcanoes.usgs.gov/observatories/hvo/cams/MLcam/images/M.jpg',
      external_url: 'https://www.usgs.gov/observatories/hvo/multimedia/webcams?cam=MLcam', source: 'USGS Hawaiian Volcano Observatory',
    });
  });

  it('keeps every webcam on the Island of Hawaiʻi', () => {
    for (const [lat, lng] of Object.values(WEBCAMS)) {
      expect(lat).toBeGreaterThan(18.9);
      expect(lat).toBeLessThan(20.3);
      expect(lng).toBeGreaterThan(-156.1);
      expect(lng).toBeLessThan(-154.8);
    }
  });

  it('leaves out stopped frames and gives a shared spot one pin', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.stubGlobal('fetch', vi.fn(async (url: string | URL) => {
      const age = /\/(MOcam|PWcam)\//.test(String(url)) ? STALE_MS + 1000 : 60_000;
      return new Response(null, { headers: { 'last-modified': new Date(Date.now() - age).toUTCString() } });
    }));
    const ids = (await fetchHvoCameras()).map(c => c.id);
    expect(ids).not.toContain('hvo-mocam');
    expect(ids).not.toContain('hvo-pwcam');
    // KOcam and MUcam both look out from Mauna Ulu.
    expect(ids.filter(id => id === 'hvo-kocam' || id === 'hvo-mucam')).toEqual(['hvo-kocam']);
    expect(ids.length).toBe(Object.keys(WEBCAMS).length - 3);
  });
});
