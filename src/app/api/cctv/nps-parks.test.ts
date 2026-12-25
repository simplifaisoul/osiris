import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearSourceCache } from '@/lib/sourceCache';
import { fetchNpsParkCameras, npsParkCameras, STALE_MS, WEBCAMS } from './nps-parks';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  clearSourceCache();
});

/** Answer each picture as posted `age(url)` ms ago, or as gone (404). */
function stubPictures(age: (url: string) => number | 'gone') {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.stubGlobal('fetch', vi.fn(async (url: string | URL) => {
    const a = age(String(url));
    if (a === 'gone') return new Response(null, { status: 404 });
    return new Response(null, { headers: { 'last-modified': new Date(Date.now() - a).toUTCString() } });
  }));
}

describe('NPS park webcams', () => {
  it("maps a webcam to its picture, its place and the NPS's page for it", () => {
    expect(npsParkCameras().find(c => c.id === 'nps-yell-west-gate')).toEqual({
      id: 'nps-yell-west-gate', lat: 44.656891, lng: -111.08975, name: 'West entrance, leaving the park',
      city: 'Yellowstone National Park', country: 'US', feed_url: 'https://www.nps.gov/webcams-yell/west_gate.jpg',
      external_url: 'https://www.nps.gov/media/webcam/view.htm?id=81B468C8-1DD8-B71B-0BFE5983E4D2E421',
      source: 'National Park Service',
    });
  });

  it('keeps every webcam in the United States, on www.nps.gov, with its own id', () => {
    const cams = npsParkCameras();
    expect(new Set(cams.map(c => c.id)).size).toBe(cams.length);
    for (const [picture, [lat, lng, view, park, webcam]] of Object.entries(WEBCAMS)) {
      expect(picture).toMatch(/^[a-z]{4}\/[\w&.-]+\.jpe?g$/);
      expect(lat).toBeGreaterThan(24);
      expect(lat).toBeLessThan(59);
      expect(lng).toBeGreaterThan(-137);
      expect(lng).toBeLessThan(-66);
      expect(view).not.toBe('');
      expect(park).not.toBe('');
      expect(webcam).toMatch(/^[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-?[0-9A-F]{12}$/);
    }
  });

  it('leaves out the webcams the USGS volcano cameras already show', () => {
    for (const picture of ['crla/camerasinnott.jpg', 'mora/east.jpg', 'mora/mountain.jpg', 'mora/tatoosh.jpg', 'mora/gh.jpg']) {
      expect(Object.hasOwn(WEBCAMS, picture)).toBe(false);
    }
  });

  it('shows one current webcam per spot', async () => {
    // Boston Light's four webcams stand on one tower; its east one has stopped.
    stubPictures(url => (url.endsWith('-boha/east-001.jpeg') ? STALE_MS + 60_000 : 5 * 60_000));
    const cams = await fetchNpsParkCameras();
    const spots = new Set(Object.values(WEBCAMS).map(([lat, lng]) => `${lat},${lng}`));
    expect(cams.length).toBe(spots.size);
    const boston = cams.filter(c => c.id.startsWith('nps-boha-'));
    expect(boston.map(c => c.id)).toEqual(['nps-boha-north-001']);
  });

  it('leaves out a webcam whose picture is old or gone', async () => {
    stubPictures(url => (url.endsWith('-arch/arch_traffic.jpg') ? 'gone' : url.endsWith('-zion/camera2.jpg') ? STALE_MS + 60_000 : 60_000));
    const ids = (await fetchNpsParkCameras()).map(c => c.id);
    expect(ids).not.toContain('nps-arch-arch-traffic');
    expect(ids).not.toContain('nps-zion-camera2');
    expect(ids).toContain('nps-yell-mammoth-parade');
  });
});
