import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearSourceCache } from '@/lib/sourceCache';
import { fetchAsanCameras, LIST_URL, mapAsanCamera, type AsanCameraRow } from './asan';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  clearSourceCache();
});

const streamOf = (name: string) => `https://strm1its.asan.go.kr/live/${name}.stream/playlist.m3u8`;

/** A camera as the city's list publishes it. */
const asan = (id: string, stream: string, extra: Partial<AsanCameraRow> = {}): AsanCameraRow => ({
  cctvId: id,
  installLocation: '배방교차로(아산시 교통정보센터)',
  latitude: 36.77723,
  longitude: 127.05374,
  hlsAddr: streamOf(stream),
  ...extra,
});

describe('Asan cameras', () => {
  it("plays the city's live stream, named without its operator", () => {
    expect(mapAsanCamera(asan('CTV000020', 'CCTV_002'))).toEqual({
      id: 'asan-ctv000020',
      lat: 36.77723,
      lng: 127.05374,
      name: '배방교차로',
      city: 'Asan',
      country: 'South Korea',
      stream_url: streamOf('CCTV_002'),
      stream_type: 'hls',
      source: 'Asan City',
    });
  });

  it('leaves out other hosts, odd ids and misplaced rows', () => {
    expect(mapAsanCamera(asan('CTV000020', 'CCTV_002', { hlsAddr: 'rtmp://strm1its.asan.go.kr/live/CCTV_002.stream' }))).toBeNull();
    expect(mapAsanCamera(asan('CTV000020', 'CCTV_002', { hlsAddr: 'https://elsewhere.example/live/CCTV_002.stream/playlist.m3u8' }))).toBeNull();
    expect(mapAsanCamera(asan('CTV 20', 'CCTV_002'))).toBeNull();
    expect(mapAsanCamera(asan('CTV000020', 'CCTV_002', { latitude: 0, longitude: 0 }))).toBeNull();
    expect(mapAsanCamera(asan('CTV000020', 'CCTV_002', { latitude: null, longitude: null }))).toBeNull();
  });

  it('keeps the cameras whose playlist answers, once each', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const fetchMock = vi.fn(async (url: string | URL) => {
      if (String(url) === LIST_URL) {
        return Response.json({
          success: true,
          list: [asan('CTV000020', 'CCTV_002'), asan('CTV000020', 'CCTV_002'), asan('DCTV21001', 'DCCTV_21001')],
        });
      }
      return String(url) === streamOf('DCCTV_21001') ? new Response('#EXTM3U') : new Response('', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);
    expect((await fetchAsanCameras()).map(c => c.id)).toEqual(['asan-dctv21001']);
  });
});
