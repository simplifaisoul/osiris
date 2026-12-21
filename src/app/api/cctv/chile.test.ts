import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearSourceCache } from '@/lib/sourceCache';
import { stillOf } from '@/lib/vision/frames';
import {
  aerodromePositions, currentFrameUrl, fetchChileCameras, LIST_URL, listedCameras, LOOKUP_MS, MAP_URL, newestFrame, PAGE_URL, resetChileLookups, STALE_MS,
} from './chile';
import { GET } from './chile/route';

const NOW = Date.UTC(2026, 11, 21, 19, 10);

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
  vi.spyOn(console, 'log').mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  resetChileLookups();
  clearSourceCache();
});

/** One aerodrome of the camera list, as the DGAC's page writes it. */
const row = (code: string, name: string, town: string, cams: Array<[id: number, view: string, state?: string]>) => `
  <td headers="aerodromos"><div class="bloque td  ">
    <a href="/camara_ubicacion/show/designador/${code}" title="${name} (PUB) (${code})">${name} (PUB) (${code})</a>
    <div>${town}</div></div></td>
  ${cams.map(([id, view, state = 'operativa']) => `<td headers="camaras"><div class="camara_box ${state} ">
    <span class="estado">(<img src="/images/camara_${state}.gif" title="C&aacute;mara ${state}" />)</span>
    <a href="/camara/show/id/${id}" title="Ver c&aacute;mara ${view}">${view}</a></div></td>`).join('')}`;

const LIST = row('SCAR', 'Chacalluta', 'Arica', [[7, 'S-Oeste'], [8, 'Norte']])
  + row('SCFM', 'Capitán Fuentes  Martinez', 'Porvenir', [[100, 'Oeste'], [99, 'Este']])
  + row('SCRG', 'La Independencia', 'Rancagua', [[43, 'Norte', 'inoperativa']])
  + row('SCVM', 'Vi&ntilde;a', 'Vi&ntilde;a del Mar', [[50, 'Sur']]);

const marker = (code: string, lat: number, lng: number) =>
  `//var text = prepareText("Somewhere (PUB)","${code}",'${lat}', '${lng}', '1', "/uploads/");`;
const MAP = [marker('SCAR', -18.348611, -70.338611), marker('SCFM', -53.253611, -70.319167), marker('SCRG', -34.173611, -70.775556), marker('SCVM', -32.949167, -71.478611)].join('\n');

const pictureOf = (path: string) => `https://aipchile.dgac.gob.cl/camara/ftp/${path}`;
/** A camera's page: its pictures of the last hours, each with its time. */
const cameraPage = (...pictures: Array<[path: string, at: number]>) => pictures
  .map(([path, at]) => `imagenes[imagenes.length] = {'fecha':'${at / 1000}', 'imagen':'${path.startsWith('http') ? path : pictureOf(path)}'};`).join('\n');

const minutesAgo = (n: number) => NOW - n * 60_000;

/** Answer the list, the map, and each camera's page. */
function dgac(pages: Record<string, string>) {
  const fetchMock = vi.fn(async (url: string | URL) => {
    const u = String(url);
    if (u === LIST_URL) return new Response(LIST);
    if (u === MAP_URL) return new Response(MAP);
    const page = pages[u.slice(PAGE_URL.length)];
    return page === undefined ? new Response('', { status: 404 }) : new Response(page);
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe("Chile's aerodrome cameras", () => {
  it('reads the working cameras, each with the aerodrome above it', () => {
    expect(listedCameras(LIST)).toEqual([
      { number: '7', code: 'SCAR', aerodrome: 'Chacalluta', town: 'Arica', view: 'S-Oeste' },
      { number: '8', code: 'SCAR', aerodrome: 'Chacalluta', town: 'Arica', view: 'Norte' },
      { number: '100', code: 'SCFM', aerodrome: 'Capitán Fuentes Martinez', town: 'Porvenir', view: 'Oeste' },
      { number: '99', code: 'SCFM', aerodrome: 'Capitán Fuentes Martinez', town: 'Porvenir', view: 'Este' },
      { number: '50', code: 'SCVM', aerodrome: 'Viña', town: 'Viña del Mar', view: 'Sur' },
    ]);
  });

  it('reads every position, and none outside Chile', () => {
    const at = aerodromePositions(`${MAP}\n${marker('SCXX', 0, 0)}`);
    expect(at.get('SCAR')).toEqual({ lat: -18.348611, lng: -70.338611 });
    expect(at.has('SCXX')).toBe(false);
  });

  it('takes the newest picture, from the pictures folder only', () => {
    expect(newestFrame(cameraPage(['SCAR/S Oeste/b.jpg', minutesAgo(5)], ['SCAR/S Oeste/a.jpg', minutesAgo(15)])))
      .toEqual({ url: pictureOf('SCAR/S%20Oeste/b.jpg'), at: minutesAgo(5) });
    expect(newestFrame(cameraPage(['https://elsewhere.example/x.jpg', minutesAgo(5)]))).toBeNull();
    expect(newestFrame(cameraPage(['../../secret/x.jpg', minutesAgo(5)]))).toBeNull();
    expect(newestFrame('<html></html>')).toBeNull();
  });

  it('shows one current camera per aerodrome, the sharper one where that is known', async () => {
    dgac({
      7: cameraPage(['SCAR/S/a.jpg', minutesAgo(5)]),
      8: cameraPage(['SCAR/N/a.jpg', minutesAgo(5)]),
      100: cameraPage(['SCFM/O/a.jpg', minutesAgo(5)]),
      99: cameraPage(['SCFM/E/a.jpg', minutesAgo(5)]),
      50: cameraPage(['SCVM/S/a.jpg', NOW - STALE_MS]),
    });
    expect(await fetchChileCameras()).toEqual([
      {
        id: 'cl-dgac-7', lat: -18.348611, lng: -70.338611, name: 'Chacalluta aerodrome, towards the south-west',
        city: 'Arica', country: 'Chile', feed_url: '/api/cctv/chile?id=7', source: 'DGAC Chile',
      },
      {
        id: 'cl-dgac-99', lat: -53.253611, lng: -70.319167, name: 'Capitán Fuentes Martinez aerodrome, towards the east',
        city: 'Porvenir', country: 'Chile', feed_url: '/api/cctv/chile?id=99', source: 'DGAC Chile',
      },
    ]);
  });

  it('redirects to the current picture, sharing one look at the page', async () => {
    const fetchMock = dgac({ 7: cameraPage(['SCAR/S/a.jpg', minutesAgo(5)]) });
    const get = () => GET(new Request('https://osiris.example/api/cctv/chile?id=7'));
    const [first] = await Promise.all([get(), get()]);
    expect(first.status).toBe(302);
    expect(first.headers.get('location')).toBe(pictureOf('SCAR/S/a.jpg'));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    vi.setSystemTime(NOW + LOOKUP_MS);
    await get();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('answers 404 for a stopped camera, and for an id that is not a number without asking', async () => {
    const fetchMock = dgac({ 7: cameraPage(['SCAR/S/a.jpg', NOW - STALE_MS]) });
    expect((await GET(new Request('https://osiris.example/api/cctv/chile?id=7'))).status).toBe(404);
    expect(await currentFrameUrl('../7')).toBeNull();
    expect(await currentFrameUrl('')).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('looks again within the minute after a failed look', async () => {
    const pages: Record<string, string> = {};
    dgac(pages);
    expect(await currentFrameUrl('7')).toBeNull();
    pages['7'] = cameraPage(['SCAR/S/a.jpg', minutesAgo(5)]);
    vi.setSystemTime(NOW + 31_000);
    expect(await currentFrameUrl('7')).toBe(pictureOf('SCAR/S/a.jpg'));
  });

  it('keeps the last picture while the site does not answer, until it is out of date', async () => {
    const pages: Record<string, string> = { 7: cameraPage(['SCAR/S/a.jpg', minutesAgo(5)]) };
    dgac(pages);
    expect(await currentFrameUrl('7')).toBe(pictureOf('SCAR/S/a.jpg'));
    delete pages['7'];
    vi.setSystemTime(NOW + LOOKUP_MS);
    expect(await currentFrameUrl('7')).toBe(pictureOf('SCAR/S/a.jpg'));
    vi.setSystemTime(NOW + STALE_MS);
    expect(await currentFrameUrl('7')).toBeNull();
  });

  it('gives AI ANALYZE the picture behind the link', () => {
    expect(stillOf({ feed_url: '/api/cctv/chile?id=7' })).toBe('/api/cctv/chile?id=7');
  });
});
