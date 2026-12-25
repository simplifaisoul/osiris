import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearSourceCache } from '@/lib/sourceCache';
import {
  currentFrameUrl, fetchJapanParkCameras, LIST_URL, listedCameras, LOOKUP_MS, newestFrame, PAGE_URL, resetJapanParkLookups, STALE_MS,
} from './japan-parks';
import { GET } from './japan-parks/route';

/** 11:10 in Japan. */
const NOW = Date.UTC(2026, 11, 25, 2, 10);

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
  vi.spyOn(console, 'log').mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  resetJapanParkLookups();
  clearSourceCache();
});

const row = (camera_no: number, camera_name: string, lat: string, lon: string, state: object = {}) =>
  ({ camera_no, camera_name, stop: 0, operated: 0, lat, lon, ...state });

const list = (cameras: object) => `
<script type="application/json" id="area_list">[{"area_no":3,"area_name":"Kanto"},{"area_no":5,"area_name":"Kansai"}]</script>
<script type="application/json" id="camera_list">${JSON.stringify(cameras)}</script>`;

const LIST = list({
  3: [
    row(43, 'Mt. Fuji as viewed from  Lake Tanukiko', '35.340687', '138.553228'),
    row(48, 'Owakudani Valley in Hakone', '35.24', '139.02', { stop: 1 }),
    row(82, 'Sainokawara Park', '36.62', '138.59', { operated: 1 }),
    row(107, 'Lake Mashuko', '43.556137', '144.507272'),
  ],
  5: [
    row(123, 'Kyoto Gyoen National Garden[Ministry of Environment]', '35.017960', '135.762296'),
    row(57, 'Tsushima Leopard Cat（Fukuoka City Zoological Garden）', '33.572621', '130.390695'),
    row(999, 'Nowhere', '0', '0'),
  ],
});

/** A camera's page, with its newest picture taken at `stamp`, Japan's time. */
const cameraPage = (id: number, stamp: string) =>
  `<img src="./camera_img/${id}_c/image/${stamp.slice(0, 4)}/${stamp.slice(4, 6)}/${stamp.slice(6, 8)}/NCS${stamp}.jpg">`;
const pictureOf = (id: number, stamp: string) =>
  `https://www.sizenken.biodic.go.jp/camera_img/${id}_c/image/2026/12/25/NCS${stamp}.jpg`;

/** Answer the list and each camera's page. */
function institute(pages: Record<string, string>) {
  const fetchMock = vi.fn(async (url: string | URL) => {
    const u = String(url);
    if (u === LIST_URL) return new Response(LIST);
    const page = pages[u.slice(PAGE_URL.length)];
    return page === undefined ? new Response('', { status: 502 }) : new Response(page);
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

const ask = (id: string) => GET(new Request(`https://osiris.example/api/cctv/japan-parks?id=${id}`));

describe("Japan's national park cameras", () => {
  it('reads the working cameras, leaving out stopped, retired, misplaced and third-party ones', () => {
    expect(listedCameras(LIST)).toEqual([
      { number: 43, name: 'Mt. Fuji as viewed from Lake Tanukiko', area: 'Kanto', lat: 35.340687, lng: 138.553228 },
      { number: 123, name: 'Kyoto Gyoen National Garden', area: 'Kansai', lat: 35.01796, lng: 135.762296 },
      { number: 57, name: 'Tsushima Leopard Cat (Fukuoka City Zoological Garden)', area: 'Kansai', lat: 33.572621, lng: 130.390695 },
    ]);
    expect(listedCameras('<html></html>')).toEqual([]);
  });

  it("reads a picture's time from either style of file name, in Japan's time", () => {
    expect(newestFrame(cameraPage(43, '20261225110004000')))
      .toEqual({ url: pictureOf(43, '20261225110004000'), at: Date.UTC(2026, 11, 25, 2, 0) });
    expect(newestFrame(cameraPage(123, '2026122510000100'))?.at).toBe(Date.UTC(2026, 11, 25, 1, 0));
    expect(newestFrame('<img src="https://elsewhere.example/camera_img/43_c/x.jpg">')).toBeNull();
  });

  it('shows the cameras with a current picture', async () => {
    institute({ 43: cameraPage(43, '20261225110004000'), 123: cameraPage(123, '20261225080000000') });
    expect(await fetchJapanParkCameras()).toEqual([{
      id: 'jp-park-43', lat: 35.340687, lng: 138.553228, name: 'Mt. Fuji as viewed from Lake Tanukiko', city: 'Kanto',
      country: 'Japan', feed_url: '/api/cctv/japan-parks?id=43', external_url: `${PAGE_URL}43`, source: 'Ministry of the Environment, Japan',
    }]);
  });

  it('redirects to the current picture, sharing one look at the page', async () => {
    const fetchMock = institute({ 43: cameraPage(43, '20261225110004000') });
    const [first] = await Promise.all([ask('43'), ask('43')]);
    expect(first.status).toBe(302);
    expect(first.headers.get('location')).toBe(pictureOf(43, '20261225110004000'));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    vi.setSystemTime(NOW + LOOKUP_MS);
    await ask('43');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('answers 404 once the newest picture is out of date, and never asks for other ids', async () => {
    const fetchMock = institute({ 43: cameraPage(43, '20261225110004000') });
    expect((await ask('43')).status).toBe(302);
    vi.setSystemTime(Date.UTC(2026, 11, 25, 2, 0) + STALE_MS);
    expect((await ask('43')).status).toBe(404);
    fetchMock.mockClear();
    expect(await currentFrameUrl('107')).toBeNull();
    expect(await currentFrameUrl('../43')).toBeNull();
    expect(await currentFrameUrl('')).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('keeps the last picture while the site does not answer', async () => {
    const pages: Record<string, string> = { 43: cameraPage(43, '20261225110004000') };
    institute(pages);
    expect(await currentFrameUrl('43')).toBe(pictureOf(43, '20261225110004000'));
    delete pages['43'];
    vi.setSystemTime(NOW + LOOKUP_MS);
    expect(await currentFrameUrl('43')).toBe(pictureOf(43, '20261225110004000'));
  });
});
