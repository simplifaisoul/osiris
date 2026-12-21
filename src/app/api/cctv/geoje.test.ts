import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearSourceCache } from '@/lib/sourceCache';
import { fetchGeojeCameras, LIST_URL, mapGeojeCamera, type GeojeCameraRow } from './geoje';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  clearSourceCache();
});

const streamOf = (name: string) => `https://637bef0325205.streamlock.net/live/${name}.stream/playlist.m3u8`;

/** A camera as the city's list publishes it. */
const geoje = (id: string, stream: string, extra: Partial<GeojeCameraRow> = {}): GeojeCameraRow => ({
  cctvId: id,
  cctvNm: '거제면 귀목정',
  cctvUrl: streamOf(stream),
  xPos: 128.5819564,
  yPos: 34.86278339,
  ...extra,
});

describe('Geoje cameras', () => {
  it("plays the city's live stream at its place", () => {
    expect(mapGeojeCamera(geoje('CTV-048', 'cctv33'))).toEqual({
      id: 'geoje-ctv-048',
      lat: 34.862783,
      lng: 128.581956,
      name: '거제면 귀목정',
      city: 'Geoje',
      country: 'South Korea',
      stream_url: streamOf('cctv33'),
      stream_type: 'hls',
      source: 'Geoje City',
    });
  });

  it('leaves out other hosts, odd ids and misplaced rows', () => {
    // The bridge company's cameras, and another customer of the same streaming service.
    expect(mapGeojeCamera(geoje('CTV-311', 'x', { cctvUrl: 'https://www.gklink.com/realtraffic/1/playlist.m3u8' }))).toBeNull();
    expect(mapGeojeCamera(geoje('CTV-048', 'x', { cctvUrl: 'https://53c7d208964cd.streamlock.net/live/cctv33.stream/playlist.m3u8' }))).toBeNull();
    expect(mapGeojeCamera(geoje('CTV 48', 'cctv33'))).toBeNull();
    expect(mapGeojeCamera(geoje('CTV-048', 'cctv33', { xPos: 0, yPos: 0 }))).toBeNull();
    expect(mapGeojeCamera(geoje('CTV-048', 'cctv33', { xPos: null, yPos: null }))).toBeNull();
  });

  it('keeps the cameras whose playlist answers, once each', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.stubGlobal('fetch', vi.fn(async (url: string | URL) => {
      if (String(url) === LIST_URL) {
        return Response.json({ resultList: [geoje('CTV-048', 'cctv33'), geoje('CTV-048', 'cctv33'), geoje('CTV-015', 'cctv39')] });
      }
      return String(url) === streamOf('cctv33') ? new Response('#EXTM3U') : new Response('', { status: 404 });
    }));
    expect((await fetchGeojeCameras()).map(c => c.id)).toEqual(['geoje-ctv-048']);
  });
});
