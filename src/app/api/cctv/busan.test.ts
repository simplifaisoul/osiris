import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearSourceCache } from '@/lib/sourceCache';
import { fetchBusanCameras, LIST_URL, mapBusanCamera, type BusanCameraRow } from './busan';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  clearSourceCache();
});

const streamOf = (n: number) => `https://its-stream4.busan.go.kr:8443/rtplive/cctv_${n}.stream/playlist.m3u8`;

/** A camera as the city's list publishes it. */
const busan = (n: number, extra: Partial<BusanCameraRow> = {}): BusanCameraRow => ({
  cctvId: `CTV${String(n).padStart(7, '0')}`,
  instlPos: '광안리해변',
  lat: 35.153142,
  lot: 129.118688,
  hlsAddr: streamOf(n),
  ...extra,
});

describe('Busan cameras', () => {
  it("plays the city's live stream at its point", () => {
    expect(mapBusanCamera(busan(103))).toEqual({
      id: 'busan-ctv0000103',
      lat: 35.153142,
      lng: 129.118688,
      name: '광안리해변',
      city: 'Busan',
      country: 'South Korea',
      stream_url: streamOf(103),
      stream_type: 'hls',
      source: 'Busan City',
    });
  });

  it('leaves out other hosts, odd ids and misplaced rows', () => {
    expect(mapBusanCamera(busan(103, { hlsAddr: 'http://its-stream4.busan.go.kr:8443/rtplive/cctv_103.stream/playlist.m3u8' }))).toBeNull();
    expect(mapBusanCamera(busan(103, { hlsAddr: 'https://elsewhere.example/rtplive/cctv_103.stream/playlist.m3u8' }))).toBeNull();
    expect(mapBusanCamera(busan(103, { cctvId: '../103' }))).toBeNull();
    expect(mapBusanCamera(busan(103, { lat: 0, lot: 0 }))).toBeNull();
    expect(mapBusanCamera(busan(103, { lat: null, lot: null }))).toBeNull();
  });

  it('keeps the cameras whose playlist answers, once each', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const fetchMock = vi.fn(async (url: string | URL) => {
      if (String(url) === LIST_URL) return Response.json([busan(103), busan(103), busan(734)]);
      return String(url) === streamOf(103) ? new Response('#EXTM3U') : new Response('', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);
    expect((await fetchBusanCameras()).map(c => c.id)).toEqual(['busan-ctv0000103']);
  });
});
