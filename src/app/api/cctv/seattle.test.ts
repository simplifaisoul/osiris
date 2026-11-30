import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearSourceCache } from '@/lib/sourceCache';
import { CAMERAS_URL, fetchSeattleCameras, mapSdotCamera, type SdotCameraFeature } from './seattle';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  clearSourceCache();
});

const streamOf = (name: string) => `https://61e0c5d388c2e.streamlock.net/live/${name}.stream/playlist.m3u8`;

/** A camera as the Travelers layer publishes it. */
const sdot = (asset: string, stream: string | null = streamOf('3_Stewart_NS'), x = -122.3386, y = 47.6113): SdotCameraFeature => ({
  attributes: { ASSET_ID: asset, CAMERA_NAME: '3rd Ave  & Stewart St (NS)', STREAM_URL: stream },
  geometry: { x, y },
});

describe('Seattle cameras', () => {
  it("plays the city's live stream", () => {
    expect(mapSdotCamera(sdot('CMR-0042'))).toEqual({
      id: 'sdot-CMR-0042',
      lat: 47.6113,
      lng: -122.3386,
      name: '3rd Ave & Stewart St (NS)',
      city: 'Seattle',
      country: 'US',
      stream_url: 'https://61e0c5d388c2e.streamlock.net/live/3_Stewart_NS.stream/playlist.m3u8',
      stream_type: 'hls',
      source: 'SDOT Seattle',
    });
  });

  it("leaves out WSDOT's rows, other hosts and misplaced rows", () => {
    expect(mapSdotCamera(sdot('CMR-1', null))).toBeNull();
    expect(mapSdotCamera(sdot('CMR-1', 'https://elsewhere.example/live/a.stream/playlist.m3u8'))).toBeNull();
    expect(mapSdotCamera(sdot('CMR-1', streamOf('../a')))).toBeNull();
    expect(mapSdotCamera(sdot('CMR-1', streamOf('a'), 0, 0))).toBeNull();
    expect(mapSdotCamera(sdot('../1'))).toBeNull();
  });

  it('keeps the cameras whose playlist answers, once each', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.stubGlobal('fetch', vi.fn(async (url: string | URL) => {
      const u = String(url);
      if (u === CAMERAS_URL) return Response.json({ features: [sdot('A', streamOf('a')), sdot('A', streamOf('a')), sdot('B', streamOf('b')), sdot('C', streamOf('c')), sdot('D', streamOf('d'))] });
      if (u === streamOf('b')) return new Response('not found', { status: 404 });
      if (u === streamOf('c')) throw new Error('timed out');
      if (u === streamOf('d')) return new Response('<html>offline</html>');
      return new Response('#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1\nchunklist.m3u8');
    }));
    expect((await fetchSeattleCameras()).map(c => c.id)).toEqual(['sdot-A']);
  });
});
