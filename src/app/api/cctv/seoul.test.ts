import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearSourceCache } from '@/lib/sourceCache';
import { fetchSeoulCameras, LIST_URL, mapTopisCamera, type TopisCameraRow } from './seoul';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  clearSourceCache();
});

/** A camera as TOPIS lists it. */
const topis = (camId: string, extra: Partial<TopisCameraRow> = {}): TopisCameraRow => ({
  camId,
  camName: ' (남산)경리단길',
  lat: 37.538197,
  lng: 126.986663,
  ...extra,
});

describe('Seoul cameras', () => {
  it('maps a camera to the route that finds its live stream', () => {
    expect(mapTopisCamera(topis('113'))).toEqual({
      id: 'seoul-113',
      lat: 37.538197,
      lng: 126.986663,
      name: '(남산)경리단길',
      city: 'Seoul',
      country: 'South Korea',
      stream_url: '/api/cctv/stream?src=seoul&cam=113',
      stream_type: 'hls',
      source: 'Seoul TOPIS',
    });
  });

  it('leaves out odd ids and misplaced rows', () => {
    expect(mapTopisCamera(topis('113&cam=1'))).toBeNull();
    expect(mapTopisCamera(topis('113', { camId: null }))).toBeNull();
    expect(mapTopisCamera(topis('113', { lat: 0, lng: 0 }))).toBeNull();
    expect(mapTopisCamera(topis('113', { lat: null }))).toBeNull();
  });

  it('lists each camera once', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const fetchMock = vi.fn(async () => Response.json({ rows: [topis('1'), topis('1'), topis('2')], TotalRows: 3 }));
    vi.stubGlobal('fetch', fetchMock);
    expect((await fetchSeoulCameras()).map(c => c.id)).toEqual(['seoul-1', 'seoul-2']);
    expect(fetchMock).toHaveBeenCalledWith(LIST_URL, expect.objectContaining({ method: 'POST' }));
  });
});
