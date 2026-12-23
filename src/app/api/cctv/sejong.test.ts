import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearSourceCache } from '@/lib/sourceCache';
import { broadcastOf, fetchSejongCameras, LIST_URL, mapSejongCamera, streamOf, type SejongCameraRow } from './sejong';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  clearSourceCache();
});

const pageOf = (id: string) => `https://smart.sejong.go.kr/vod/a/${id}`;

/** A camera as the city's list publishes it. */
const sejong = (id: string, extra: Partial<SejongCameraRow> = {}): SejongCameraRow => ({
  cctvNm: '너비뜰교차로',
  cctvPctrUrl: pageOf(id),
  cctvLoctLttd: '36.500024',
  cctvLoctLgtd: '127.240151',
  ...extra,
});

/** The parts of a player page that matter. */
const player = (seq: string, camera = 'rtsp:\\/\\/192.0.2.10:554\\/video1') =>
  `<script>\n\tvar liveStreamUrl = "http:\\/\\/192.0.2.20:1936\\/weblive";\n\tvar lbSeq = "${seq}";\n\tvar lcUrl = "${camera}";\n</script>`;

describe('Sejong cameras', () => {
  it('reads the camera from the list and its broadcast number from its player page', () => {
    expect(mapSejongCamera(sejong('CTV12003'))).toEqual({
      page: pageOf('CTV12003'),
      cam: {
        id: 'sejong-ctv12003',
        lat: 36.500024,
        lng: 127.240151,
        name: '너비뜰교차로',
        city: 'Sejong',
        country: 'South Korea',
        stream_type: 'hls',
        source: 'Sejong City',
      },
    });
    expect(broadcastOf(player('20220727000000000020'))).toBe('20220727000000000020');
    expect(streamOf('20220727000000000020')).toBe('https://smart.sejong.go.kr/weblive/live/20220727000000000020/index.m3u8');
  });

  it('leaves out other pages, misplaced rows and drone broadcasts', () => {
    expect(mapSejongCamera(sejong('CTV12003', { cctvPctrUrl: 'https://example.com/vod/a/CTV12003' }))).toBeNull();
    expect(mapSejongCamera(sejong('CTV12003', { cctvPctrUrl: 'https://smart.sejong.go.kr/vod/c/CTV12003' }))).toBeNull();
    expect(mapSejongCamera(sejong('../x'))).toBeNull();
    expect(mapSejongCamera(sejong('CTV12003', { cctvLoctLttd: '0', cctvLoctLgtd: '0' }))).toBeNull();
    expect(mapSejongCamera(sejong('CTV12003', { cctvLoctLttd: null }))).toBeNull();
    expect(broadcastOf(player('20220727000000000020', 'https:\\/\\/drone.example\\/media\\/1'))).toBeNull();
    expect(broadcastOf('<html></html>')).toBeNull();
  });

  it('keeps the cameras whose stream plays, in list order, and remembers a number when its page fails', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    let pagesUp = true;
    const fetchMock = vi.fn(async (url: string | URL, init?: RequestInit) => {
      const u = String(url);
      if (u === LIST_URL) {
        expect(init?.method).toBe('POST');
        expect(new Headers(init?.headers).get('sjn-request-verb')).toBe('find');
        return Response.json([sejong('CTV12003'), sejong('CTV12003'), sejong('CCTV42001'), sejong('CTV12002')]);
      }
      if (u === pageOf('CTV12003')) return pagesUp ? new Response(player('111111111111')) : new Response('', { status: 500 });
      if (u === pageOf('CCTV42001')) return new Response(player('222222222222'));
      if (u === pageOf('CTV12002')) return new Response(player('333333333333'));
      return [streamOf('111111111111'), streamOf('222222222222')].includes(u) ? new Response('#EXTM3U') : new Response('', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);
    const first = await fetchSejongCameras();
    expect(first.map(c => [c.id, c.stream_url])).toEqual([
      ['sejong-ctv12003', streamOf('111111111111')],
      ['sejong-cctv42001', streamOf('222222222222')],
    ]);

    clearSourceCache();
    pagesUp = false;
    expect((await fetchSejongCameras()).map(c => c.id)).toEqual(['sejong-ctv12003', 'sejong-cctv42001']);
  });
});
