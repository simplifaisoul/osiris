import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearSourceCache } from '@/lib/sourceCache';
import { atRiverStation, fetchTaiwanRiverCameras, LOOKUP_MS, newestFrames, PICTURES_URL, resetRiverLookups, STALE_MS } from './taiwan-rivers';
import { RIVER_CAMERAS } from './taiwan-rivers.generated';
import { GET } from './taiwan-rivers/route';

const NOW = 1798326600_000;
const picture = (camera: string, stamp: number) => `https://fmg.wra.gov.tw/singlefmg/new/${camera}/${stamp}.jpg`;

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
  vi.spyOn(console, 'log').mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  resetRiverLookups();
  clearSourceCache();
});

/** Answer each station's list with the pictures `at` gives it; null fails, as when the agency is down. */
function agency(at: (station: string) => string[] | null) {
  const fetchMock = vi.fn(async (url: string) => {
    const images = at(url.slice(PICTURES_URL.length));
    return images ? Response.json([{ cameras: [{ id: '2', images }] }]) : new Response('', { status: 503 });
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

const ask = (id: string) => GET(new Request(`https://osiris.example/api/cctv/taiwan-rivers?id=${id}`));

describe("Taiwan's river cameras", () => {
  it('lists each camera once, one to a station, in Taiwan', () => {
    const cams = Object.values(RIVER_CAMERAS);
    expect(cams.length).toBeGreaterThan(150);
    expect(new Set(cams.map(c => c[0])).size).toBe(cams.length);
    for (const [station, lat, lng, name, city] of cams) {
      expect(station).toMatch(/^(1|3|21)\/\d+$/);
      expect(lat > 21.9 && lat < 25.4 && lng > 119.9 && lng < 122.1, name).toBe(true);
      expect(name).not.toMatch(/介接|旁收|\u200b/);
      expect(city).toMatch(/^[A-Z][A-Za-z ]+$/);
    }
  });

  it('knows its own spots, so a copy of one from another index can be left out', () => {
    const [, lat, lng] = RIVER_CAMERAS[41];
    expect(atRiverStation(lat + 0.0001, lng)).toBe(true);
    expect(atRiverStation(lat + 0.0003, lng)).toBe(false);
  });

  it('takes the newest picture of each camera', () => {
    const frames = newestFrames([{ cameras: [
      { images: [picture('41', 1798326500), picture('41', 1798326400), 'https://elsewhere.example/singlefmg/new/41/1798326599.jpg'] },
      { images: null }, { images: [picture('42', 1798326300)] },
    ] }]);
    expect(frames).toEqual(new Map([
      ['41', { url: picture('41', 1798326500), at: 1798326500_000 }],
      ['42', { url: picture('42', 1798326300), at: 1798326300_000 }],
    ]));
  });

  it('shows the stations with a current picture, and those it could not ask', async () => {
    // Camera 41 is at station 16 of group 1, and camera 116, at the Shimen Reservoir, at station 7 of group 21.
    agency(station => (station === '1/16' ? [picture('41', 1798326500)] : station === '21/7' ? null : []));
    const cams = await fetchTaiwanRiverCameras();
    expect(cams.map(c => c.id)).toEqual(['tw-river-41', 'tw-river-116']);
    expect(cams[0]).toEqual({
      id: 'tw-river-41', lat: 25.052798, lng: 121.582564, name: '淡水河 南港成美橋', city: 'Taipei', country: 'Taiwan',
      feed_url: '/api/cctv/taiwan-rivers?id=41', external_url: 'https://fhy.wra.gov.tw/fhyv2/monitor/cctv', source: 'Taiwan Water Resources Agency',
    });
  });

  it('redirects to the current picture, sharing one look for a minute', async () => {
    let stamp = 1798326500;
    const fetchMock = agency(() => [picture('41', stamp)]);
    const [a, b] = await Promise.all([ask('41'), ask('41')]);
    expect([a.status, a.headers.get('location'), b.headers.get('location')]).toEqual([302, picture('41', stamp), picture('41', stamp)]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    stamp += 60;
    vi.setSystemTime(NOW + LOOKUP_MS);
    expect((await ask('41')).headers.get('location')).toBe(picture('41', stamp));
  });

  it('asks a second time when the first goes unanswered', async () => {
    let asked = 0;
    const fetchMock = agency(() => (asked++ ? [picture('41', 1798326500)] : null));
    expect((await ask('41')).headers.get('location')).toBe(picture('41', 1798326500));
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('keeps the last picture while the agency does not answer, until it is out of date', async () => {
    let up = true;
    agency(() => (up ? [picture('41', 1798326500)] : null));
    expect((await ask('41')).status).toBe(302);
    up = false;
    vi.setSystemTime(NOW + LOOKUP_MS);
    expect((await ask('41')).status).toBe(302);
    vi.setSystemTime(1798326500_000 + STALE_MS);
    expect((await ask('41')).status).toBe(404);
  });

  it('asks nothing for an unknown camera', async () => {
    const fetchMock = agency(() => []);
    for (const id of ['', '999999', 'toString', '../1']) expect((await ask(id)).status).toBe(404);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
