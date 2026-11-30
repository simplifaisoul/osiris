import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearSourceCache } from '@/lib/sourceCache';
import { CAMERAS_URL, fetchBeaufortCameras, mapBeaufortCamera, type BeaufortCameraRow } from './beaufort';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  clearSourceCache();
});

/** A camera as getCamerasJSON lists it. */
const beaufort = (cameraID: string, extra: Partial<BeaufortCameraRow> = {}): BeaufortCameraRow => ({
  cameraID,
  cameraDesc: 'Hwy 278 / University Pkwy',
  imageURL: 'jpeg09.jpg',
  Lat: '32.305998',
  Lon: '-80.972976',
  display: '1',
  ...extra,
});

describe('Beaufort County cameras', () => {
  it("maps a camera to the picture in the county's bucket", () => {
    expect(mapBeaufortCamera(beaufort('9'))).toEqual({
      id: 'beaufort-9',
      lat: 32.305998,
      lng: -80.972976,
      name: 'Hwy 278 / University Pkwy',
      city: 'Beaufort County, South Carolina',
      country: 'US',
      feed_url: 'https://s3.us-east-1.wasabisys.com/itms/jpeg09.jpg',
      source: 'Beaufort County, SC',
    });
  });

  it('leaves out cameras switched off, odd file names and misplaced rows', () => {
    expect(mapBeaufortCamera(beaufort('9', { display: '0' }))).toBeNull();
    expect(mapBeaufortCamera(beaufort('9', { imageURL: '../x.jpg' }))).toBeNull();
    expect(mapBeaufortCamera(beaufort('9', { imageURL: 'https://elsewhere.example/a.jpg' }))).toBeNull();
    expect(mapBeaufortCamera(beaufort('9', { Lat: '', Lon: '' }))).toBeNull();
    expect(mapBeaufortCamera(beaufort('x'))).toBeNull();
  });

  it('lists each camera once and leaves out stopped ones', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.stubGlobal('fetch', vi.fn(async (url: string | URL) => {
      const u = String(url);
      if (u === CAMERAS_URL) return Response.json({ cameras: [beaufort('1'), beaufort('1'), beaufort('2', { imageURL: 'jpeg54.jpg' })] });
      const age = u.endsWith('jpeg54.jpg') ? 24 * 3600_000 : 5_000;
      return new Response(null, { headers: { 'last-modified': new Date(Date.now() - age).toUTCString() } });
    }));
    expect((await fetchBeaufortCameras()).map(c => c.id)).toEqual(['beaufort-1']);
  });
});
