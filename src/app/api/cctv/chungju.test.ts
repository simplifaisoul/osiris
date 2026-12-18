import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearSourceCache } from '@/lib/sourceCache';
import { fetchChungjuCameras, LIST_URL, mapChungjuCamera, type ChungjuCameraRow } from './chungju';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  clearSourceCache();
});

const streamOf = (n: string) => `https://its.chungju.go.kr:4443/live/${n}.stream/playlist.m3u8`;

/** A camera as getCctvCtlr publishes it. */
const chungju = (n: string, extra: Partial<ChungjuCameraRow> = {}): ChungjuCameraRow => ({
  Y_CRDN: 36.972395,
  X_CRDN: 127.933238,
  ISTL_LCTN_NM: '01.제1로터리',
  STRM_HTTP_ADDR: streamOf(n),
  DEL_YN: 'N',
  ...extra,
});

describe('Chungju cameras', () => {
  it("plays the city's live stream, named without the map's number", () => {
    expect(mapChungjuCamera(chungju('cctv01'))).toEqual({
      id: 'chungju-cctv01',
      lat: 36.972395,
      lng: 127.933238,
      name: '제1로터리',
      city: 'Chungju',
      country: 'South Korea',
      stream_url: streamOf('cctv01'),
      stream_type: 'hls',
      source: 'Chungju City',
    });
  });

  it('leaves out deleted rows, other hosts and misplaced rows', () => {
    expect(mapChungjuCamera(chungju('cctv01', { DEL_YN: 'Y' }))).toBeNull();
    expect(mapChungjuCamera(chungju('cctv01', { STRM_HTTP_ADDR: 'rtmp://211.236.106.5:1935/live/cctv01.stream' }))).toBeNull();
    expect(mapChungjuCamera(chungju('cctv01', { STRM_HTTP_ADDR: 'https://elsewhere.example/live/cctv01.stream/playlist.m3u8' }))).toBeNull();
    expect(mapChungjuCamera(chungju('cctv01', { X_CRDN: 0, Y_CRDN: 0 }))).toBeNull();
    expect(mapChungjuCamera(chungju('cctv01', { X_CRDN: null, Y_CRDN: null }))).toBeNull();
  });

  it('keeps the cameras whose playlist answers, once each', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const fetchMock = vi.fn(async (url: string | URL) => {
      if (String(url) === LIST_URL) return Response.json([chungju('cctv01'), chungju('cctv01'), chungju('cctv21')]);
      return String(url) === streamOf('cctv01') ? new Response('#EXTM3U') : new Response('', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);
    expect((await fetchChungjuCameras()).map(c => c.id)).toEqual(['chungju-cctv01']);
    expect(fetchMock).toHaveBeenCalledWith(LIST_URL, expect.objectContaining({ method: 'POST' }));
  });
});
