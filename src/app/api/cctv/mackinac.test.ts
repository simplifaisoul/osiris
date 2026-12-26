import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearSourceCache } from '@/lib/sourceCache';
import { CAMERAS, fetchMackinacCameras, LOOKUP_MS, PAGE_URL, resetMackinacLookups, SETTLE_MS, STALE_MS } from './mackinac';
import { GET } from './mackinac/route';

const NOW = Date.UTC(2026, 11, 26, 19, 45);
const PICTURE = 'https://www.mackinacbridge.org/wp-content/camimages/MacBridge_image';

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
  vi.spyOn(console, 'log').mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  resetMackinacLookups();
  clearSourceCache();
});

/** Answer each picture as posted at `at(url)`, or as gone. */
function stubPictures(at: (url: string) => number | 'gone') {
  const fetchMock = vi.fn(async (url: string | URL) => {
    const t = at(String(url));
    return t === 'gone' ? new Response(null, { status: 404 }) : new Response(null, { headers: { 'last-modified': new Date(t).toUTCString() } });
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

const ask = (id: string) => GET(new Request(`https://osiris.example/api/cctv/mackinac?id=${id}`));

describe('Mackinac Bridge cameras', () => {
  it('shows the cameras with a current picture', async () => {
    stubPictures(url => (url.includes('image2') ? 'gone' : url.includes('image4') ? NOW - STALE_MS : NOW - 60_000));
    const cams = await fetchMackinacCameras();
    expect(cams.map(c => c.id)).toEqual(['mackinac-1', 'mackinac-3', 'mackinac-5']);
    expect(cams[0]).toEqual({
      id: 'mackinac-1', lat: 45.848344, lng: -84.723123, name: 'Mackinac Bridge from the Administration Building', city: 'St. Ignace',
      country: 'US', feed_url: '/api/cctv/mackinac?id=1', external_url: PAGE_URL, source: 'Mackinac Bridge Authority',
    });
  });

  it('keeps every camera at the Straits of Mackinac', () => {
    for (const [, lat, lng] of Object.values(CAMERAS)) {
      expect(lat > 45.77 && lat < 45.88 && lng > -84.75 && lng < -84.71).toBe(true);
    }
  });

  it('gives a picture one link until a new one is posted', async () => {
    let posted = NOW - 30_000;
    const fetchMock = stubPictures(() => posted);
    const [first] = await Promise.all([ask('1'), ask('1')]);
    expect(first.status).toBe(302);
    expect(first.headers.get('location')).toBe(`${PICTURE}1_medium.jpg?v=${(NOW - 30_000) / 1000}`);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    posted = NOW + 10_000;
    vi.setSystemTime(NOW + LOOKUP_MS);
    expect((await ask('1')).headers.get('location')).toBe(`${PICTURE}1_medium.jpg?v=${(NOW + 10_000) / 1000}`);
  });

  it('keeps the last picture while a new one is being written', async () => {
    let posted = NOW - 30_000;
    stubPictures(() => posted);
    const link = async () => (await ask('1')).headers.get('location');
    const before = await link();
    posted = NOW + LOOKUP_MS - 2_000;
    vi.setSystemTime(NOW + LOOKUP_MS);
    expect(await link()).toBe(before);
    vi.setSystemTime(NOW + 2 * LOOKUP_MS);
    expect(await link()).toBe(`${PICTURE}1_medium.jpg?v=${posted / 1000}`);
  });

  it('gives a picture still being written, when it has no other, a link of its own', async () => {
    const posted = NOW - SETTLE_MS + 1_000;
    stubPictures(() => posted);
    const link = async () => (await ask('1')).headers.get('location');
    expect(await link()).toBe(`${PICTURE}1_medium.jpg?v=${posted / 1000}-${NOW}`);
    vi.setSystemTime(NOW + LOOKUP_MS);
    expect(await link()).toBe(`${PICTURE}1_medium.jpg?v=${posted / 1000}`);
  });

  it('answers 404 for a stopped camera and an unknown one, asking nothing for the latter', async () => {
    const fetchMock = stubPictures(() => NOW - STALE_MS);
    expect((await ask('3')).status).toBe(404);
    fetchMock.mockClear();
    for (const id of ['6', '', 'constructor', '../1']) expect((await ask(id)).status).toBe(404);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
