import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearSourceCache } from '@/lib/sourceCache';
import { DWD_CAMERAS, fetchDwdCameras } from './dwd';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  clearSourceCache();
});

describe('Deutscher Wetterdienst cameras', () => {
  it('has each camera once, in Germany, with its newest picture', () => {
    expect(new Set(DWD_CAMERAS.map(c => c.id)).size).toBe(DWD_CAMERAS.length);
    for (const c of DWD_CAMERAS) {
      expect(c.lat).toBeGreaterThan(47);
      expect(c.lat).toBeLessThan(55.1);
      expect(c.lng).toBeGreaterThan(5.8);
      expect(c.lng).toBeLessThan(15.1);
    }
    expect(DWD_CAMERAS[0].feed_url).toBe('https://opendata.dwd.de/weather/webcam/Hamburg-SO/Hamburg-SO_latest_1200.jpg');
  });

  it('leaves out a camera that has stopped', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.stubGlobal('fetch', vi.fn(async (url: string | URL) => {
      const age = String(url).includes('Offenbach') ? 24 * 3600_000 : 60_000;
      return new Response(null, { headers: { 'last-modified': new Date(Date.now() - age).toUTCString() } });
    }));
    const ids = (await fetchDwdCameras()).map(c => c.id);
    expect(ids).toHaveLength(DWD_CAMERAS.length - 2);
    expect(ids).not.toContain('dwd-offenbach-o');
  });
});
