import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  BUREAUS, cameraId, checkCards, currentFrame, currentFrameUrl, fetchJapanRoadCameras, japanTime, LOOKUP_MS, readBureauPage,
  resetJapanRoadLookups, STALE_MS, type RoadCameraRow,
} from './japan-roads';
import { GET } from './japan-roads/route';
import { stillOf } from '@/lib/vision/frames';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
  resetJapanRoadLookups();
});

const NOW = Date.parse('2026-11-30T10:20:00Z');

/** A camera as a bureau's page lists it; its newest picture is ten minutes old. */
const row = (id: string, extra: Partial<RoadCameraRow> = {}): RoadCameraRow => ({
  doro_gazo_joho_kanri_id: id,
  gis_point: ['140.3044444', '40.2058333'],
  teikyo_rosen_mei: 'Ｅ７秋田自動車道',
  kansoku_chiten_mei: '蟹沢大橋',
  cities_name: '北秋田市',
  fileList: [
    { get_datetime: '2026-11-30 19:10:00', kiki_jotai_cd: 1, file: `20261130191000/s_${id}.jpg` },
    { get_datetime: '2026-11-30 18:55:00', kiki_jotai_cd: 1, file: `20261130185500/s_${id}.jpg` },
  ],
  ...extra,
});

/** A bureau's picture page, with its list in the hidden field as the site writes it. */
const page = (...rows: RoadCameraRow[]) =>
  `<html><input type="hidden" id="pageType" value="1"><input type="hidden" id="kokudoJson"    value='${JSON.stringify({ '10007&E7': rows.map(r => ({ R_10007: r })) })}'></html>`;

/** Serve `bodies` by bureau; any other bureau's page is empty. A picture's size is `sizes` by camera, or an ordinary one. */
function serve(bodies: Record<string, string>, sizes: Record<string, number> = {}) {
  const fetchMock = vi.fn(async (url: string | URL) => {
    const bureau = String(url).match(/pcImage_(\d\d)_1/)?.[1];
    if (bureau) return new Response(bodies[bureau] ?? page());
    return new Response(null, { headers: { 'content-length': String(sizes[String(url).match(/(\w+)\.jpe?g$/)![1]] ?? 51234) } });
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe('Japanese national road cameras', () => {
  it('accepts only ids of the site’s own shape, from one of its bureaus', () => {
    expect(cameraId('82C05612')).toBe('82C05612');
    expect(cameraId('811C200101')).toBe('811C200101');
    expect(cameraId('99C05612')).toBeNull();
    expect(cameraId('82C05612/../x')).toBeNull();
    expect(cameraId(82)).toBeNull();
  });

  it('reads Japan time', () => {
    expect(japanTime('2026-11-30 19:10:00')).toBe(Date.parse('2026-11-30T10:10:00Z'));
    expect(japanTime('')).toBeNaN();
  });

  it('takes the newest picture, full size, with ordinary letters in the road name', () => {
    expect(currentFrame(row('82C05612'), NOW)).toEqual({
      id: '82C05612',
      lat: 40.205833,
      lng: 140.304444,
      road: 'E7秋田自動車道',
      place: '蟹沢大橋',
      city: '北秋田市',
      image: 'https://www.road-info-prvs.mlit.go.jp/roadinfo/img/doro_gazo/pc/20261130191000/82C05612.jpg',
    });
  });

  it('leaves out stopped cameras, missing pictures, another camera’s picture and misplaced rows', () => {
    expect(currentFrame(row('82C05612'), NOW + STALE_MS)).toBeNull();
    expect(currentFrame(row('82C05612', { fileList: [{ get_datetime: '', kiki_jotai_cd: '', file: 's_no_data.jpeg' }] }), NOW)).toBeNull();
    expect(currentFrame(row('82C05612', { fileList: [{ get_datetime: '2026-11-30 19:10:00', kiki_jotai_cd: 2, file: '20261130191000/s_82C05612.jpg' }] }), NOW)).toBeNull();
    expect(currentFrame(row('82C05612', { fileList: [{ get_datetime: '2026-11-30 19:10:00', kiki_jotai_cd: 1, file: '20261130191000/s_82C05613.jpg' }] }), NOW)).toBeNull();
    expect(currentFrame(row('82C05612', { fileList: [{ get_datetime: '2026-11-30 19:10:00', kiki_jotai_cd: 1, file: '../s_82C05612.jpg' }] }), NOW)).toBeNull();
    expect(currentFrame(row('82C05612', { gis_point: ['0', '0'] }), NOW)).toBeNull();
    expect(currentFrame(row('82C05612', { gis_point: null }), NOW)).toBeNull();
  });

  it('reads the list out of a page, and says when a page has none', () => {
    expect(readBureauPage(page(row('82C05612'), row('82C05613'))).map(r => r.doro_gazo_joho_kanri_id)).toEqual(['82C05612', '82C05613']);
    expect(() => readBureauPage('<html></html>')).toThrow(/no camera list/);
  });

  it('lists every bureau’s cameras with a feed that names the camera, and keeps going when a bureau fails', async () => {
    vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const fetchMock = serve({ 81: 'Request rejected', 82: page(row('82C05612')), 90: page(row('90C00001')) });
    const cams = await fetchJapanRoadCameras();
    expect(fetchMock.mock.calls.filter(([url]) => String(url).includes('pcImage_'))).toHaveLength(BUREAUS.length);
    expect(cams.map(c => c.id).sort()).toEqual(['jp-road-82C05612', 'jp-road-90C00001']);
    expect(cams.find(c => c.id === 'jp-road-82C05612')).toEqual({
      id: 'jp-road-82C05612',
      lat: 40.205833,
      lng: 140.304444,
      name: 'E7秋田自動車道 蟹沢大橋',
      city: '北秋田市',
      country: 'Japan',
      feed_url: '/api/cctv/japan-roads?id=82C05612',
      source: 'MLIT road-info',
    });
    // The detector reads stills, so it must accept the looked-up feed.
    expect(stillOf(cams[0] as unknown as Record<string, unknown>)).toMatch(/^\/api\/cctv\/japan-roads\?id=/);
  });

  it('leaves out cameras whose picture is a stand-in card, once the sizes are known', async () => {
    vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
    vi.spyOn(console, 'log').mockImplementation(() => {});
    serve({ 89: page(row('89C02111'), row('89C00872')) }, { '89C02111': 90221 });
    const ids = async () => (await fetchJapanRoadCameras()).map(c => c.id);
    expect(await ids()).toEqual(['jp-road-89C02111', 'jp-road-89C00872']);
    await checkCards([row('89C02111'), row('89C00872')].map(r => currentFrame(r, NOW)!));
    expect(await ids()).toEqual(['jp-road-89C00872']);
  });

  it('throws when no bureau answers, so the region keeps its last good list', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 503 })));
    await expect(fetchJapanRoadCameras()).rejects.toThrow(/no bureau/);
  });

  it('redirects to the current picture, reading only that camera’s bureau, once per five minutes', async () => {
    vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
    const fetchMock = serve({ 82: page(row('82C05612')) });
    const res = await GET(new Request('http://localhost/api/cctv/japan-roads?id=82C05612'));
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toBe('https://www.road-info-prvs.mlit.go.jp/roadinfo/img/doro_gazo/pc/20261130191000/82C05612.jpg');
    await currentFrameUrl('82C05612');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    vi.setSystemTime(NOW + LOOKUP_MS + 1);
    await currentFrameUrl('82C05612');
    expect(fetchMock).toHaveBeenCalledTimes(2);

    expect((await GET(new Request('http://localhost/api/cctv/japan-roads?id=82C99999'))).status).toBe(404);
    expect((await GET(new Request('http://localhost/api/cctv/japan-roads?id=../etc'))).status).toBe(404);
  });

  it('keeps the last links when a lookup fails, until they are too old', async () => {
    vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    serve({ 82: page(row('82C05612')) });
    const url = await currentFrameUrl('82C05612');
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 503 })));
    vi.setSystemTime(NOW + LOOKUP_MS + 1);
    expect(await currentFrameUrl('82C05612')).toBe(url);
    vi.setSystemTime(NOW + STALE_MS + 1);
    expect(await currentFrameUrl('82C05612')).toBeNull();
  });
});
