import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearSourceCache } from '@/lib/sourceCache';
import { DETAIL_URL, fetchAnsanCameras, LIST_URL, mapAnsanCamera, type AnsanDetailRow } from './ansan';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  clearSourceCache();
});

/** Streams are named after the camera's link port ("commPort"). */
const streamOf = (commPort: number) => `https://its.ansan.go.kr:50004/live/${commPort}_FHD.stream/playlist.m3u8`;

/** A camera's detail as selectCCTVDetail publishes it. */
const detail = (id: string, port: number, extra: Partial<AnsanDetailRow> = {}): AnsanDetailRow => ({
  cctvId: id,
  facLocation: '충효입구 삼거리',
  url: streamOf(port),
  wgs84X: 126.8292605134,
  wgs84Y: 37.3294118842,
  ...extra,
});

describe('Ansan cameras', () => {
  it("plays the city's live stream", () => {
    expect(mapAnsanCamera(detail('CC0003000', 1070))).toEqual({
      id: 'ansan-cc0003000',
      lat: 37.329412,
      lng: 126.829261,
      name: '충효입구 삼거리',
      city: 'Ansan',
      country: 'South Korea',
      stream_url: streamOf(1070),
      stream_type: 'hls',
      source: 'Ansan City',
    });
  });

  it('leaves out other hosts, odd ids and misplaced rows', () => {
    expect(mapAnsanCamera(detail('CC0003000', 1070, { url: 'https://elsewhere.example/live/1070_FHD.stream/playlist.m3u8' }))).toBeNull();
    expect(mapAnsanCamera(detail('CC0003000', 1070, { url: 'http://its.ansan.go.kr:50004/live/1070_FHD.stream/playlist.m3u8' }))).toBeNull();
    expect(mapAnsanCamera(detail('3000', 1070))).toBeNull();
    expect(mapAnsanCamera(detail('CC0003000', 1070, { wgs84X: 0, wgs84Y: 0 }))).toBeNull();
    expect(mapAnsanCamera(detail('CC0003000', 1070, { wgs84X: null, wgs84Y: null }))).toBeNull();
  });

  it("reads each camera's detail and keeps those whose playlist answers", async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const details: Record<string, AnsanDetailRow> = {
      CC0003000: detail('CC0003000', 1070),
      CC0013000: detail('CC0013000', 1130),
    };
    const fetchMock = vi.fn(async (url: string | URL, init?: RequestInit) => {
      if (String(url) === LIST_URL) {
        return Response.json({ rows: [{ facId: 'CC0003000' }, { facId: 'CC0013000' }, { facId: 'CC0003000' }, { facId: 'CC0099000' }] });
      }
      if (String(url) === DETAIL_URL) {
        const id = new URLSearchParams(String(init?.body)).get('sCctvId') ?? '';
        return Response.json({ rows: details[id] ? [details[id]] : [] });
      }
      return String(url) === streamOf(1070) ? new Response('#EXTM3U') : new Response('', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);
    expect((await fetchAnsanCameras()).map(c => c.id)).toEqual(['ansan-cc0003000']);
    expect(fetchMock.mock.calls.filter(([url]) => String(url) === DETAIL_URL)).toHaveLength(3);
  });
});
