import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearSourceCache } from '@/lib/sourceCache';
import { fetchJecheonCameras, fetchYeosuCameras, JECHEON, mapItcousCamera, YEOSU } from './itcous';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  clearSourceCache();
});

/** Cameras as the two cities' lists publish them. */
const yeosu = { CCTV_NM: '11호광장', X_CRDN: 127.695696, Y_CRDN: 34.76897, HTTPADDR: 'https://itsstream.yeosu.go.kr:443/live/camera15.stream/playlist.m3u8' };
const yeosuRoad = { CCTV_NM: '산곡터널(국도17호선)', X_CRDN: 127.62, Y_CRDN: 34.88, HTTPADDR: 'https://its.yeosu.go.kr/stream/310.stream/playlist.m3u8' };
const jecheon = { CCTV_NM: '명동교차로', X_CRDN: 128.2097024, Y_CRDN: 37.1363453, HTTPADDR: 'https://its.jecheon.go.kr:8080/live/cctv007_02.stream/playlist.m3u8' };

describe('Yeosu and Jecheon cameras', () => {
  it("plays each city's live streams at their places", () => {
    expect(mapItcousCamera(yeosu, YEOSU)).toEqual({
      id: 'yeosu-camera15',
      lat: 34.76897,
      lng: 127.695696,
      name: '11호광장',
      city: 'Yeosu',
      country: 'South Korea',
      stream_url: yeosu.HTTPADDR,
      stream_type: 'hls',
      source: 'Yeosu City',
    });
    expect(mapItcousCamera(yeosuRoad, YEOSU)?.id).toBe('yeosu-310');
    expect(mapItcousCamera(jecheon, JECHEON)).toMatchObject({ id: 'jecheon-cctv007_02', lat: 37.136345, lng: 128.209702, source: 'Jecheon City' });
  });

  it('leaves out other hosts and misplaced rows', () => {
    expect(mapItcousCamera(jecheon, YEOSU)).toBeNull();
    expect(mapItcousCamera({ ...yeosu, HTTPADDR: 'https://elsewhere.example/live/camera15.stream/playlist.m3u8' }, YEOSU)).toBeNull();
    expect(mapItcousCamera({ ...yeosu, X_CRDN: 0, Y_CRDN: 0 }, YEOSU)).toBeNull();
    expect(mapItcousCamera({ ...yeosu, X_CRDN: null, Y_CRDN: null }, YEOSU)).toBeNull();
  });

  it('reads both shapes of list and keeps the cameras whose playlist answers, once each', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.stubGlobal('fetch', vi.fn(async (url: string | URL) => {
      if (String(url) === YEOSU.listUrl) return Response.json({ status: 'SUCCESS', data: { resultList: [yeosu, yeosu, yeosuRoad] } });
      if (String(url) === JECHEON.listUrl) return Response.json({ resultList: [jecheon] });
      return String(url) === yeosuRoad.HTTPADDR ? new Response('', { status: 404 }) : new Response('#EXTM3U');
    }));
    expect((await fetchYeosuCameras()).map(c => c.id)).toEqual(['yeosu-camera15']);
    expect((await fetchJecheonCameras()).map(c => c.id)).toEqual(['jecheon-cctv007_02']);
  });
});
