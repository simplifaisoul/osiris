import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearSourceCache } from '@/lib/sourceCache';
import { fetchYogyakartaCameras, LIST_URL, mapYogyakartaCamera, type YogyakartaCameraRow } from './yogyakarta';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  clearSourceCache();
});

const streamOf = (name: string) => `https://cctvjss.jogjakota.go.id/atcs/${name}.stream/playlist.m3u8`;

/** A camera as home/getdata publishes it. */
const jogja = (id: string, name: string, extra: Partial<YogyakartaCameraRow> = {}): YogyakartaCameraRow => ({
  cctv_id: id,
  cctv_title: 'Malioboro_Mall_Selatan',
  cctv_link: streamOf(name),
  cctv_latitude: '-7.791971853164589',
  cctv_longitude: '110.39164423942567',
  cctv_status: '0',
  ...extra,
});

describe('Yogyakarta cameras', () => {
  it("plays the city's live stream", () => {
    expect(mapYogyakartaCamera(jogja('1', 'ATCS_apmd'))).toEqual({
      id: 'yogyakarta-1',
      lat: -7.791972,
      lng: 110.391644,
      name: 'Malioboro Mall Selatan',
      city: 'Yogyakarta',
      country: 'Indonesia',
      stream_url: streamOf('ATCS_apmd'),
      stream_type: 'hls',
      source: 'Pemerintah Kota Yogyakarta',
    });
  });

  it('leaves out private cameras, cameras in maintenance, other hosts and misplaced rows', () => {
    expect(mapYogyakartaCamera(jogja('1', 'ATCS_apmd', { cctv_status: '1' }))).toBeNull();
    expect(mapYogyakartaCamera(jogja('1', 'ATCS_apmd', { cctv_status: '2' }))).toBeNull();
    expect(mapYogyakartaCamera(jogja('1', 'ATCS_apmd', { cctv_link: 'https://elsewhere.example/atcs/x.stream/playlist.m3u8' }))).toBeNull();
    expect(mapYogyakartaCamera(jogja('1', 'ATCS_apmd', { cctv_latitude: '7.79', cctv_longitude: '110.39' }))).toBeNull();
    expect(mapYogyakartaCamera(jogja('1', 'ATCS_apmd', { cctv_latitude: '', cctv_longitude: '' }))).toBeNull();
  });

  it("asks as the map's own script and keeps one playing stream per spot", async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const elsewhere = { cctv_latitude: '-7.8', cctv_longitude: '110.37' };
    const fetchMock = vi.fn(async (url: string | URL) => {
      if (String(url) === LIST_URL) {
        return Response.json([
          jogja('1', 'ATCS_apmd'),
          jogja('2', 'ATCS_apmd', elsewhere), // the same stream again
          jogja('3', 'ATCS_jlagran', elsewhere),
          jogja('4', 'ATCS_tugu'), // off
          jogja('5', 'ATCS_kmnol', elsewhere), // shares camera 3's spot
        ]);
      }
      return String(url) === streamOf('ATCS_tugu') ? new Response('', { status: 404 }) : new Response('#EXTM3U');
    });
    vi.stubGlobal('fetch', fetchMock);
    expect((await fetchYogyakartaCameras()).map(c => c.id)).toEqual(['yogyakarta-1', 'yogyakarta-3']);
    expect(fetchMock).toHaveBeenCalledWith(LIST_URL, expect.objectContaining({
      headers: expect.objectContaining({ 'X-Requested-With': 'XMLHttpRequest' }),
    }));
  });
});
