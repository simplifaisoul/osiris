import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearSourceCache } from '@/lib/sourceCache';
import { fetchNorwayCameras, LIST_URL, mapNorwayCamera, onePerSite, roadLabel, type NorwayCameraFeature } from './norway';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  clearSourceCache();
});

/** A camera as the WFS layer publishes it. */
const cam = (id: string, extra: NonNullable<NorwayCameraFeature['properties']> = {}, coordinates = [7.4533892, 62.0210542]): NorwayCameraFeature => ({
  geometry: { coordinates },
  properties: {
    CAMERA_ID: id,
    DESCRIPTION: 'Strynefjellet  Lægervatnet',
    ORIENTATION_DESCRIPTION: 'Stryn',
    STATUS_STILL_IMAGE_AVAILABILITY: 'videoOrImagesAvailable',
    STILL_IMAGE_URL: `https://kamera.atlas.vegvesen.no/api/images/${id}`,
    ROAD_NUMBER: 'R15',
    ...extra,
  },
});

describe('Norway cameras', () => {
  it('maps a camera to its current picture', () => {
    expect(mapNorwayCamera(cam('3000940_1'))).toEqual({
      id: 'no-svv-3000940_1',
      lat: 62.021054,
      lng: 7.453389,
      name: 'Strynefjellet Lægervatnet, towards Stryn',
      city: 'Rv 15',
      country: 'Norway',
      feed_url: 'https://kamera.atlas.vegvesen.no/api/images/3000940_1',
      source: 'Statens vegvesen',
    });
  });

  it('names a camera by its place alone when it looks towards the same place', () => {
    expect(mapNorwayCamera(cam('0523_1', { DESCRIPTION: 'Lom', ORIENTATION_DESCRIPTION: 'Lom' }))?.name).toBe('Lom');
  });

  it('writes roads the way Norwegian signs do', () => {
    expect(roadLabel('E6')).toBe('E6');
    expect(roadLabel('R15')).toBe('Rv 15');
    expect(roadLabel('F609')).toBe('Fv 609');
    expect(roadLabel('K1')).toBe('K1');
    expect(roadLabel(null)).toBe('');
  });

  it('leaves out faulty cameras, other picture hosts and misplaced rows', () => {
    expect(mapNorwayCamera(cam('1', { STATUS_STILL_IMAGE_AVAILABILITY: 'videoOrImagesUnavailableDueToCameraFault' }))).toBeNull();
    expect(mapNorwayCamera(cam('1', { STILL_IMAGE_URL: 'https://elsewhere.example/api/images/1' }))).toBeNull();
    expect(mapNorwayCamera(cam('1', { STILL_IMAGE_URL: 'http://kamera.atlas.vegvesen.no/api/images/1' }))).toBeNull();
    expect(mapNorwayCamera(cam('1/../2'))).toBeNull();
    expect(mapNorwayCamera(cam('1', {}, [0, 0]))).toBeNull();
    expect(mapNorwayCamera({ properties: cam('1').properties, geometry: null })).toBeNull();
  });

  it('keeps one camera per spot, the first by id', () => {
    const a = mapNorwayCamera(cam('5_2'))!;
    const b = mapNorwayCamera(cam('5_1'))!;
    const c = mapNorwayCamera(cam('6_1', {}, [10.7, 59.9]))!;
    expect(onePerSite([a, b, c]).map(x => x.id)).toEqual(['no-svv-5_1', 'no-svv-6_1']);
  });

  it('reads the layer and keeps the working cameras', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const fetchMock = vi.fn(async (url: string | URL) => {
      expect(String(url)).toBe(LIST_URL);
      return Response.json({ features: [cam('1_1'), cam('1_2'), cam('2_1', { STATUS_STILL_IMAGE_AVAILABILITY: 'videoOrImagesUnavailableDueToCameraFault' }, [10, 60])] });
    });
    vi.stubGlobal('fetch', fetchMock);
    expect((await fetchNorwayCameras()).map(c => c.id)).toEqual(['no-svv-1_1']);
  });
});
