import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearSourceCache } from '@/lib/sourceCache';
import { fetchDaeguCameras, LIST_URL, mapDaeguCamera, streamUrl, type DaeguCameraRow } from './daegu';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  clearSourceCache();
});

/** A camera as getCCTVList publishes it. */
const daegu = (cctv: number, extra: Partial<DaeguCameraRow> = {}): DaeguCameraRow => ({
  facTypCd: '04',
  facNm: '월드컵네거리',
  useYn: 'Y',
  coordX: 128.6807,
  coordY: 35.8299,
  cctv,
  ...extra,
});

describe('Daegu cameras', () => {
  it('finds which application carries a channel', () => {
    expect([1, 75, 76, 150, 151, 255, 256, 300].map(n => streamUrl(n)?.match(/\/live(\d)\//)?.[1])).toEqual(['1', '1', '2', '2', '3', '3', '4', '4']);
    expect(streamUrl(0)).toBeNull();
    expect(streamUrl(301)).toBeNull();
    expect(streamUrl(NaN)).toBeNull();
  });

  it("plays the city's live stream", () => {
    expect(mapDaeguCamera(daegu(101))).toEqual({
      id: 'daegu-101',
      lat: 35.8299,
      lng: 128.6807,
      name: '월드컵네거리',
      city: 'Daegu',
      country: 'South Korea',
      stream_url: 'https://carcctv.daegu.go.kr/live2/_definst_/ch101.stream/playlist.m3u8',
      stream_type: 'hls',
      source: 'Daegu Metropolitan City',
    });
  });

  it('leaves out other facilities, ones not in use and misplaced rows', () => {
    expect(mapDaeguCamera(daegu(1, { facTypCd: '05' }))).toBeNull();
    expect(mapDaeguCamera(daegu(1, { useYn: 'N' }))).toBeNull();
    expect(mapDaeguCamera(daegu(1, { coordX: 0, coordY: 0 }))).toBeNull();
    expect(mapDaeguCamera(daegu(1, { cctv: null }))).toBeNull();
  });

  it('asks for the cameras and lists each once', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const fetchMock = vi.fn(async () => Response.json({ result: [daegu(1), daegu(1), daegu(2)] }));
    vi.stubGlobal('fetch', fetchMock);
    expect((await fetchDaeguCameras()).map(c => c.id)).toEqual(['daegu-1', 'daegu-2']);
    expect(fetchMock).toHaveBeenCalledWith(LIST_URL, expect.objectContaining({ method: 'POST', body: 'fac_typ_cd=04' }));
  });
});
