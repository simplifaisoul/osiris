import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearSourceCache } from '@/lib/sourceCache';
import { fetchMagelangCameras, locationsOf, MAP_URL, mapMagelangCamera, type MagelangLocation } from './magelang';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  clearSourceCache();
});

const streamOf = (uuid: string, host = 'dev.cctv.magelangkota.go.id') => `https://${host}/memfs/${uuid}.m3u8`;
const A = '54f6ec38-e985-4186-addb-fa471f1c9d56';
const B = '77b482bb-6ec7-4653-b12f-8b240079f797';

/** A map point as the city's page publishes it. */
const magelang = (id: number, uuid: string, extra: Partial<MagelangLocation> = {}): MagelangLocation => ({
  id,
  name: 'CCTV-Simpang Gotong Royong Utara',
  latitude: '-7.49355810',
  longitude: '110.22295480',
  monitor: { hls_link: streamOf(uuid), private: false },
  ...extra,
});

/** The map page, its points in the map element's attribute as the city writes them. */
const page = (rows: MagelangLocation[]) =>
  `<div id="map" class="h-full w-full" data-locations='${JSON.stringify(rows).replace(/\//g, '\\/')}'></div>`;

describe('Magelang cameras', () => {
  it("reads the map's points and plays a public camera at its place", () => {
    const rows = locationsOf(page([magelang(4, A)]));
    expect(rows).toHaveLength(1);
    expect(mapMagelangCamera(rows![0])).toEqual({
      id: 'magelang-4',
      lat: -7.493558,
      lng: 110.222955,
      name: 'Simpang Gotong Royong Utara',
      city: 'Magelang',
      country: 'Indonesia',
      stream_url: streamOf(A),
      stream_type: 'hls',
      source: 'Pemerintah Kota Magelang',
    });
    expect(locationsOf('<div id="map"></div>')).toBeNull();
    expect(locationsOf(`<div data-locations='[{"id":'></div>`)).toBeNull();
  });

  it('leaves out private cameras, servers a browser cannot play from and misplaced points', () => {
    expect(mapMagelangCamera(magelang(4, A, { monitor: { hls_link: streamOf(A), private: true } }))).toBeNull();
    expect(mapMagelangCamera(magelang(4, A, { monitor: null }))).toBeNull();
    expect(mapMagelangCamera(magelang(4, A, { monitor: { hls_link: streamOf(A, 'restreamer.magelangkota.go.id'), private: false } }))).toBeNull();
    expect(mapMagelangCamera(magelang(4, A, { latitude: '0', longitude: '0' }))).toBeNull();
    expect(mapMagelangCamera(magelang(4, A, { id: 'x' }))).toBeNull();
  });

  it('keeps the cameras whose playlist answers, one per stream', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.stubGlobal('fetch', vi.fn(async (url: string | URL) => {
      if (String(url) === MAP_URL) return new Response(page([magelang(4, A), magelang(5, A), magelang(6, B)]));
      return String(url) === streamOf(A) ? new Response('#EXTM3U') : new Response('', { status: 404 });
    }));
    expect((await fetchMagelangCameras()).map(c => c.id)).toEqual(['magelang-4']);
  });
});
