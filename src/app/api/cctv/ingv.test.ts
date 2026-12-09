import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearSourceCache } from '@/lib/sourceCache';
import { CHANNELS, embeddedVideo, fetchIngvCameras } from './ingv';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  clearSourceCache();
});

const page = (id: string) => `<html><body><iframe width="560" height="315" sandbox="allow-same-origin allow-scripts allow-popups"
  src="https://garr.tv/videos/embed/${id}" frameborder="0" allowfullscreen></iframe></body></html>`;
const ETNA = 'c6c70a03-e711-4eed-9835-1d02f5a5ec58';

describe('INGV volcano channels', () => {
  it('reads the embedded GARR.tv video', () => {
    expect(embeddedVideo(page(ETNA))).toBe(ETNA);
    expect(embeddedVideo('<iframe src="https://elsewhere.example/videos/embed/x">')).toBeNull();
  });

  it('turns each channel page into a live HLS camera, and skips a page without a video', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.stubGlobal('fetch', vi.fn(async (url: string | URL) => new Response(String(url) === CHANNELS[0].page ? page(ETNA) : '<html></html>')));
    expect(await fetchIngvCameras()).toEqual([{
      id: 'ingv-etna', lat: CHANNELS[0].lat, lng: CHANNELS[0].lng, name: 'Etna — INGV live channel', city: 'Etna', country: 'Italy',
      stream_url: `https://garr.tv/static/streaming-playlists/hls/${ETNA}/master.m3u8`, stream_type: 'hls',
      external_url: CHANNELS[0].page, source: 'INGV Osservatorio Etneo',
    }]);
  });
});
