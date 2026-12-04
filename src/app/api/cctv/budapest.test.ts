import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearSourceCache } from '@/lib/sourceCache';
import { fetchBudapestCameras, fetchBudapestPicture, mapBudapestCamera, workingCameras, type BudapestCameraRow } from './budapest';
import { clearBudapestPictureCache, GET } from './budapest/picture/route';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  clearSourceCache();
  clearBudapestPictureCache();
});

/** A camera as /ikszr/list answers it. */
const row = (id: string, extra: Partial<BudapestCameraRow> = {}): BudapestCameraRow => ({
  external_id: id,
  location_description: 'Bocskai út - Fehérvári út  (Petőfi híd felé)',
  latitude: '47.475161',
  longitude: '19.046598',
  is_active: true,
  status: 'active',
  last_data: '2026-12-04 06:07:05',
  ...extra,
});

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
const pictureAnswer = (image: string) => Response.json({ success: true, message: '', data: { image, createdAt: '2026-12-04 05:08:27' } });

describe('Budapest cameras', () => {
  it('maps a camera to its picture route', () => {
    expect(mapBudapestCamera(row('10121'))).toEqual({
      id: 'bp-kozut-10121',
      lat: 47.475161,
      lng: 19.046598,
      name: 'Bocskai út - Fehérvári út (Petőfi híd felé)',
      city: 'Budapest',
      country: 'Hungary',
      feed_url: '/api/cctv/budapest/picture?id=10121',
      source: 'Budapest Közút',
    });
  });

  it('leaves out inactive cameras, odd ids and misplaced rows', () => {
    expect(mapBudapestCamera(row('1', { status: 'inactive' }))).toBeNull();
    expect(mapBudapestCamera(row('1', { is_active: false }))).toBeNull();
    expect(mapBudapestCamera(row('1/../2'))).toBeNull();
    expect(mapBudapestCamera(row('1', { latitude: '0', longitude: '0' }))).toBeNull();
    expect(mapBudapestCamera(row('1', { latitude: null }))).toBeNull();
  });

  it('keeps cameras that sent a picture lately, one per junction', () => {
    const cams = workingCameras([
      row('1'),
      row('2'), // same junction as 1
      row('3', { latitude: '47.5', last_data: '2026-12-04 05:30:00' }),
      row('4', { latitude: '47.51', last_data: '2026-12-04 04:00:00' }), // two hours behind the newest
    ]);
    expect(cams.map(c => c.id)).toEqual(['bp-kozut-1', 'bp-kozut-3']);
  });

  it('pages through the list', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const pages: number[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string | URL, init?: RequestInit) => {
      expect(String(url)).toBe('https://kozutfigyelo-back.budapestkozut.hu/api/ikszr/list');
      const { page } = JSON.parse(String(init?.body));
      pages.push(page);
      const docs = page === 1 ? [row('1')] : [row('2', { latitude: '47.5' })];
      return Response.json({ success: true, data: { docs, pages: 2, page } });
    }));
    expect((await fetchBudapestCameras()).map(c => c.id)).toEqual(['bp-kozut-1', 'bp-kozut-2']);
    expect(pages).toEqual([1, 2]);
  });

  it('decodes a picture, and answers none for anything but a JPEG', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => pictureAnswer(JPEG.toString('base64'))));
    expect(await fetchBudapestPicture('10450')).toEqual(JPEG);
    vi.stubGlobal('fetch', vi.fn(async () => pictureAnswer(Buffer.from('<html>').toString('base64'))));
    expect(await fetchBudapestPicture('10450')).toBeNull();
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ success: false, message: 'not found', data: {} })));
    expect(await fetchBudapestPicture('10450')).toBeNull();
  });

  it('serves the picture and asks Budapest Közút once a minute', async () => {
    const fetchMock = vi.fn(async () => pictureAnswer(JPEG.toString('base64')));
    vi.stubGlobal('fetch', fetchMock);
    const first = await GET(new Request('http://localhost/api/cctv/budapest/picture?id=10450'));
    expect(first.status).toBe(200);
    expect(first.headers.get('content-type')).toBe('image/jpeg');
    expect(Buffer.from(await first.arrayBuffer())).toEqual(JPEG);
    await GET(new Request('http://localhost/api/cctv/budapest/picture?id=10450'));
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('refuses odd ids and says when a camera is down', async () => {
    expect((await GET(new Request('http://localhost/api/cctv/budapest/picture?id=../x'))).status).toBe(400);
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 502 })));
    expect((await GET(new Request('http://localhost/api/cctv/budapest/picture?id=1'))).status).toBe(404);
  });
});
