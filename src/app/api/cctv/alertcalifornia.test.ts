import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearSourceCache } from '@/lib/sourceCache';
import { fetchAlertCaliforniaCameras, LIST_URL, mapAlertCaliforniaCamera, STALE_S, type AlertCaliforniaFeature } from './alertcalifornia';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  clearSourceCache();
});

const NOW_S = 1_800_000_000;

/** A camera as the network's list publishes it. */
const cam = (id: string, extra: NonNullable<AlertCaliforniaFeature['properties']> = {}, coordinates = [-118.620451, 34.122602, 534]): AlertCaliforniaFeature => ({
  geometry: { coordinates },
  properties: { id, name: 'Africa Lookout 1', state: 'CA', county: 'losangeles', last_frame_ts: NOW_S - 30, ...extra },
});

describe('ALERTCalifornia cameras', () => {
  it('maps a camera to its latest frame', () => {
    expect(mapAlertCaliforniaCamera(cam('africalookout-cam01'), NOW_S)).toEqual({
      id: 'alertca-africalookout-cam01',
      lat: 34.122602,
      lng: -118.620451,
      name: 'Africa Lookout 1',
      city: 'Los Angeles County',
      country: 'US',
      feed_url: 'https://cameras.alertcalifornia.org/public-camera-data/africalookout-cam01/latest-frame.jpg',
      source: 'ALERTCalifornia | UC San Diego',
    });
    expect(mapAlertCaliforniaCamera(cam('x-cam01', { county: 'ElDorado' }), NOW_S)?.city).toBe('El Dorado County');
    expect(mapAlertCaliforniaCamera(cam('x-cam01', { county: 'unknown' }), NOW_S)?.city).toBe('California');
  });

  it('leaves out silent, out-of-state, misplaced and oddly named cameras', () => {
    expect(mapAlertCaliforniaCamera(cam('a-cam01', { last_frame_ts: NOW_S - STALE_S - 1 }), NOW_S)).toBeNull();
    expect(mapAlertCaliforniaCamera(cam('a-cam01', { last_frame_ts: null }), NOW_S)).toBeNull();
    expect(mapAlertCaliforniaCamera(cam('a-cam01', { state: 'WY' }, [-110.32, 42.33]), NOW_S)).toBeNull();
    expect(mapAlertCaliforniaCamera(cam('a-cam01', {}, [0, 0]), NOW_S)).toBeNull();
    expect(mapAlertCaliforniaCamera(cam('../a'), NOW_S)).toBeNull();
  });

  it('keeps one camera per mast, with one request to the network', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(Date, 'now').mockReturnValue(NOW_S * 1000);
    const fetchMock = vi.fn(async (url: string | URL) => {
      expect(String(url)).toBe(LIST_URL);
      return Response.json({ features: [cam('b-cam02'), cam('b-cam01'), cam('c-cam01', {}, [-120.5, 38.1])] });
    });
    vi.stubGlobal('fetch', fetchMock);
    expect((await fetchAlertCaliforniaCameras()).map(c => c.id).sort()).toEqual(['alertca-b-cam01', 'alertca-c-cam01']);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
