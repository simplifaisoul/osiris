import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearSourceCache } from '@/lib/sourceCache';
import { cameraName, CAMERAS_URL, currentLoopUrl, fetchAndorraCameras, LOOP_MS, mapAndorraCamera, type AndorraCameraRow } from './andorra';
import { GET } from './andorra/route';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  clearSourceCache();
});

/** A camera as /api/v1/cameras lists it. */
const andorra = (id: number, extra: Partial<AndorraCameraRow> = {}): AndorraCameraRow => ({
  id,
  title: 'CG2 / PK 18+350 (Soldeu Nord) / 1.854 metres',
  lat: '42.57448271525459',
  lng: '1.673145648232662',
  url_gif: 'https://imgs.mobilitat.ad/prod/Soldeu.gif?t=20261130111152',
  ...extra,
});

describe('Andorra cameras', () => {
  it('names a camera by its road and place, without the altitude', () => {
    expect(cameraName('CG5 / pk 1+450 (Arinsal-Mas Ribafeta) 1445 metres')).toBe('CG5 / pk 1+450 (Arinsal-Mas Ribafeta)');
    expect(cameraName('CG3 / PK 0+320 (Rotonda Dama de Gel) / 1.022 metres')).toBe('CG3 / PK 0+320 (Rotonda Dama de Gel)');
    expect(cameraName('Túnel de les Dos Valires')).toBe('Túnel de les Dos Valires');
    expect(cameraName(null)).toBe('');
  });

  it('maps a camera to its loop, which is left to run', () => {
    expect(mapAndorraCamera(andorra(47))).toEqual({
      id: 'andorra-47',
      lat: 42.574483,
      lng: 1.673146,
      name: 'CG2 / PK 18+350 (Soldeu Nord)',
      city: 'Andorra',
      country: 'Andorra',
      stream_url: '/api/cctv/andorra?img=Soldeu.gif',
      stream_type: 'mjpeg',
      source: "Mobilitat, Govern d'Andorra",
    });
  });

  it('leaves out other hosts and misplaced rows', () => {
    expect(mapAndorraCamera(andorra(1, { url_gif: 'https://elsewhere.example/prod/Soldeu.gif' }))).toBeNull();
    expect(mapAndorraCamera(andorra(1, { url_gif: 'https://imgs.mobilitat.ad/prod/../x.gif' }))).toBeNull();
    expect(mapAndorraCamera(andorra(1, { lat: '', lng: '' }))).toBeNull();
    expect(mapAndorraCamera(andorra(1, { lat: '1.6', lng: '42.5' }))).toBeNull();
    expect(mapAndorraCamera(andorra(1, { id: null }))).toBeNull();
  });

  it('sends everyone to one copy of a loop for five minutes, and nowhere else', async () => {
    const t = 1000 * LOOP_MS;
    expect(currentLoopUrl('Soldeu.gif', t)).toBe('https://imgs.mobilitat.ad/prod/Soldeu.gif?t=1000');
    expect(currentLoopUrl('Soldeu.gif', t + LOOP_MS - 1)).toBe('https://imgs.mobilitat.ad/prod/Soldeu.gif?t=1000');
    expect(currentLoopUrl('Soldeu.gif', t + LOOP_MS)).toBe('https://imgs.mobilitat.ad/prod/Soldeu.gif?t=1001');
    expect(currentLoopUrl('../x.gif')).toBeNull();
    expect(currentLoopUrl('https://elsewhere.example/x.gif')).toBeNull();

    const res = await GET(new Request('http://localhost/api/cctv/andorra?img=Soldeu.gif'));
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toMatch(/^https:\/\/imgs\.mobilitat\.ad\/prod\/Soldeu\.gif\?t=\d+$/);
    expect((await GET(new Request('http://localhost/api/cctv/andorra?img=..%2Fx.gif'))).status).toBe(400);
  });

  it('lists each camera once and leaves out stopped ones', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.stubGlobal('fetch', vi.fn(async (url: string | URL) => {
      if (String(url) === CAMERAS_URL) {
        return Response.json({ success: true, result: [andorra(1), andorra(1), andorra(2, { url_gif: 'https://imgs.mobilitat.ad/prod/Old.gif?t=1' })] });
      }
      const age = String(url).includes('/Old.gif') ? 24 * 3600_000 : 60_000;
      return new Response(null, { headers: { 'last-modified': new Date(Date.now() - age).toUTCString() } });
    }));
    expect((await fetchAndorraCameras()).map(c => c.id)).toEqual(['andorra-1']);
  });
});
