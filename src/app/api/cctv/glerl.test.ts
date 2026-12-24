import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearSourceCache } from '@/lib/sourceCache';
import { fetchGlerlCameras, glerlCameras, STALE_MS, WEBCAMS } from './glerl';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  clearSourceCache();
});

describe('NOAA Great Lakes webcams', () => {
  it("maps a webcam to its picture and GLERL's station page", () => {
    expect(glerlCameras().find(c => c.id === 'glerl-chi01')).toEqual({
      id: 'glerl-chi01', lat: WEBCAMS.chi01[0], lng: WEBCAMS.chi01[1], name: 'Harrison-Dever Crib, off Chicago',
      city: 'Lake Michigan', country: 'US', feed_url: 'https://www.glerl.noaa.gov/metdata/cams/chi01.jpg',
      external_url: 'https://www.glerl.noaa.gov/metdata/chi/', source: 'NOAA Great Lakes Environmental Research Laboratory',
    });
  });

  it('keeps every webcam on the Great Lakes, one per spot', () => {
    const spots = new Set<string>();
    for (const [lat, lng] of Object.values(WEBCAMS)) {
      expect(lat).toBeGreaterThan(41.3);
      expect(lat).toBeLessThan(49.1);
      expect(lng).toBeGreaterThan(-92.3);
      expect(lng).toBeLessThan(-82.3);
      spots.add(`${lat},${lng}`);
    }
    expect(spots.size).toBe(Object.keys(WEBCAMS).length);
  });

  it('leaves out webcams whose newest picture is old', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.stubGlobal('fetch', vi.fn(async (url: string | URL) => {
      const age = /\/(std01|mcy01)\.jpg$/.test(String(url)) ? STALE_MS + 60_000 : 20 * 60_000;
      return new Response(null, { headers: { 'last-modified': new Date(Date.now() - age).toUTCString() } });
    }));
    const ids = (await fetchGlerlCameras()).map(c => c.id);
    expect(ids).not.toContain('glerl-std01');
    expect(ids).not.toContain('glerl-mcy01');
    expect(ids.length).toBe(Object.keys(WEBCAMS).length - 2);
  });
});
