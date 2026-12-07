import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearSourceCache } from '@/lib/sourceCache';
import { fetchCroatiaCameras, LIST_URL, mapCroatiaCamera, STALE_MS, type HacCamera } from './croatia';

const asfinag = vi.hoisted(() => ({ cams: [] as Array<{ id: string; lat: number; lng: number }> }));
vi.mock('./asfinag', () => ({ fetchAsfinagCameras: vi.fn(async () => asfinag.cams) }));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  clearSourceCache();
});

const HAC = 'https://cro3-tmp.hac.hr/cameras/e92289ed-6418-4fb6-9484-685d1a5165b3.jpg';
const row = (id: string, extra: Partial<HacCamera> = {}): HacCamera => ({
  Id: id, Latitude: 45.75065994262695, Longitude: 15.885680198669434, ImageUrl: HAC,
  Titles: [{ lang: 'hr', value: 'Lučko' }], ...extra,
});

describe('Croatia motorway cameras', () => {
  it('maps a HAC camera to its picture', () => {
    expect(mapCroatiaCamera(row('CAMERA:A1:BOS:154004'))).toEqual({
      id: 'hr-camera-a1-bos-154004', lat: 45.75066, lng: 15.88568, name: 'Lučko', city: 'Lučko', country: 'Croatia',
      feed_url: HAC, source: 'Hrvatske autoceste',
    });
  });

  it('credits Bina-Istra for its own pictures', () => {
    const cam = mapCroatiaCamera(row('25100241666368', { ImageUrl: 'https://kamere.binaistra.com/CCTV04_Cvor_Buje.jpg', Latitude: 45.39, Longitude: 13.66 }));
    expect(cam).toMatchObject({ id: 'hr-25100241666368', source: 'Bina-Istra' });
  });

  it("leaves out HAK's copies, other hosts and misplaced cameras", () => {
    expect(mapCroatiaCamera(row('1167', { ImageUrl: 'https://www.hak.hr/info/kamere/983.jpg' }))).toBeNull();
    expect(mapCroatiaCamera(row('CAMERA/../x'))).toBeNull();
    expect(mapCroatiaCamera(row('1', { ImageUrl: 'https://elsewhere.example/cameras/x.jpg' }))).toBeNull();
    expect(mapCroatiaCamera(row('1', { ImageUrl: 'https://kamere.binaistra.com/../x.jpg' }))).toBeNull();
    expect(mapCroatiaCamera(row('1', { Latitude: 48.2, Longitude: 16.37 }))).toBeNull(); // Vienna
  });

  it("leaves out stopped pictures and ASFINAG's spots, and gives a shared spot one pin", async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    asfinag.cams = [{ id: 'asfinag-HAK-806', lat: 45.2002, lng: 15.6001 }]; // about 25 m from the Ogulin camera
    const other = 'https://cro3-tmp.hac.hr/cameras/8eced52f-1806-450d-b8ee-0f588f929988.jpg';
    const stale = 'https://cro3-tmp.hac.hr/cameras/660bd0a6-234a-462c-a41f-9d2e781646af.jpg';
    vi.stubGlobal('fetch', vi.fn(async (url: string | URL) => {
      if (String(url) === LIST_URL) {
        return Response.json([
          row('CAMERA:A1:LUC:1'), row('CAMERA:A1:LUC:2', { ImageUrl: other }), // same spot
          row('CAMERA:A1:KAR:3', { ImageUrl: stale, Latitude: 45.5, Longitude: 15.5, Titles: [{ lang: 'hr', value: 'Karlovac' }] }),
          row('CAMERA:A1:OGU:4', { Latitude: 45.2, Longitude: 15.6, Titles: [{ lang: 'hr', value: 'Ogulin' }] }),
        ]);
      }
      const age = String(url) === stale ? STALE_MS + 1000 : 60_000;
      return new Response(null, { headers: { 'last-modified': new Date(Date.now() - age).toUTCString() } });
    }));
    expect((await fetchCroatiaCameras()).map(c => c.id)).toEqual(['hr-camera-a1-luc-1']);
  });
});
