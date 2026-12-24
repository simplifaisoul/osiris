import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearSourceCache } from '@/lib/sourceCache';
import { fetchMeteoSwissCameras, LIST_URL, lv95ToWgs84, mapMeteoSwissCamera, PICTURES, STALE_MS, takenAt, type MeteoSwissFeature } from './meteoswiss';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  clearSourceCache();
});

const camera = (n: number) => n.toString(16).padStart(32, '0');

/** A station as MeteoSwiss's open data publishes it. */
const station = (id: string, cam: string, east = 2685112.53, north = 1248096.55, name = 'Zürich / Fluntern'): MeteoSwissFeature => ({
  id,
  geometry: { coordinates: [east, north] },
  properties: {
    station_name: name,
    description: `<table><tr><td><a target="_blank" href="https://www.meteoswiss.admin.ch/x.html#station=${id}">Information</a></td></tr><tr><td colspan="2"><img src="https://backend.roundshot.com/cams/${cam}/thumbnail" alt="Webcam" height="70" /></td></tr></table>`,
  },
});

/** Where Roundshot redirects a camera's picture address for a panorama taken at `at`. */
const fileFor = (at: number) => {
  const d = new Date(at).toISOString();
  const day = d.slice(0, 10), time = d.slice(11, 19).replace(/:/g, '-');
  return `https://storage2.roundshot.com/5f5a/${day}/${time}/${day}-${time}_half.jpg`;
};

describe('MeteoSwiss weather cameras', () => {
  it('converts the Swiss grid to latitude and longitude', () => {
    // Zürich / Fluntern, at 47.3779 N, 8.5657 E.
    const [lat, lng] = lv95ToWgs84(2685112.53, 1248096.55);
    expect(lat).toBeCloseTo(47.3779, 3);
    expect(lng).toBeCloseTo(8.5657, 3);
  });

  it("maps a station to its camera's newest panorama and its MeteoSwiss page", () => {
    const cam = mapMeteoSwissCamera(station('SMA', camera(1)));
    expect(cam).toMatchObject({
      id: 'meteoswiss-sma',
      name: 'Zürich / Fluntern panorama',
      city: 'Zürich / Fluntern',
      country: 'Switzerland',
      feed_url: `${PICTURES}${camera(1)}/half`,
      source: 'MeteoSwiss',
    });
    expect(cam?.external_url).toMatch(/meteoswiss\.admin\.ch\/.*station=SMA$/);
  });

  it('leaves out a station with no camera, a malformed id or a place outside Switzerland', () => {
    expect(mapMeteoSwissCamera({ ...station('SMA', camera(1)), properties: { station_name: 'X', description: '<td>no picture</td>' } })).toBeNull();
    expect(mapMeteoSwissCamera(station('sma"><', camera(1)))).toBeNull();
    expect(mapMeteoSwissCamera(station('FAR', camera(1), 2_900_000, 1_400_000))).toBeNull();
  });

  it('reads when a panorama was taken from the address Roundshot redirects to', () => {
    expect(takenAt('https://storage2.roundshot.com/5f5a/2026-12-24/03-50-00/2026-12-24-03-50-00_half.jpg')).toBe(Date.UTC(2026, 11, 24, 3, 50));
    expect(takenAt('https://storage2.roundshot.com/elsewhere.jpg')).toBeNull();
  });

  it('leaves out a camera whose newest panorama is old, without following the redirect', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const now = Date.now();
    const fetchMock = vi.fn(async (url: string | URL, init?: RequestInit) => {
      if (String(url) === LIST_URL) {
        return Response.json({ features: [station('SMA', camera(1)), station('GUE', camera(2), 2690128.49, 1167536.62, 'Gütsch, Andermatt'), station('CHD', camera(3), 2577039.59, 1147655.08, "Château-d'Oex")] });
      }
      expect(init?.redirect).toBe('manual');
      const age = String(url).includes(camera(2)) ? STALE_MS + 60_000 : 6 * 60_000;
      return new Response(null, { status: 302, headers: { location: fileFor(now - age) } });
    });
    vi.stubGlobal('fetch', fetchMock);
    const ids = (await fetchMeteoSwissCameras()).map(c => c.id);
    expect(ids).toEqual(['meteoswiss-sma', 'meteoswiss-chd']);
    expect(fetchMock.mock.calls.every(([url]) => !String(url).includes('storage2'))).toBe(true);
  });
});
