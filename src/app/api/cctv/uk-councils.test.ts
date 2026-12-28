import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearSourceCache } from '@/lib/sourceCache';
import { fetchCumbriaCameras, mapStation, PAGE as CUMBRIA_PAGE, readStations } from './cumbria';
import { fetchEileanSiarCameras } from './eilean-siar';
import { fetchNorthYorkshireCameras, NORTH_YORKSHIRE_CAMERAS } from './north-yorkshire';

const HOUR = 60 * 60_000;
const head = (age = 60_000, status = 200) => new Response(null, { status, headers: { 'last-modified': new Date(Date.now() - age).toUTCString() } });

function jpeg(width: number, height: number): Uint8Array<ArrayBuffer> {
  return new Uint8Array([0xff, 0xd8, 0xff, 0xc0, 0, 17, 8, height >> 8, height & 255, width >> 8, width & 255, 3]);
}

beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  clearSourceCache();
});

describe('Cumbria cameras', () => {
  const station = { id: '364', name: 'A686 Hartside', lat: 54.769985, lng: -2.5502 };

  it('maps a station of the page', () => {
    const [read] = readStations('<div data-stations=\'[{"id":"364","name":"A686\\u0020Hartside","lat":54.769985,"lng": -2.5502}]\'>');
    expect(read).toEqual(station);
    expect(mapStation(read)).toMatchObject({
      id: 'cumbria-364', name: 'A686 Hartside', lat: 54.769985, lng: -2.5502,
      feed_url: 'https://www.cumberland.gov.uk/sites/default/files/weather/vaisalacamera364_0.jpg',
    });
  });

  it("moves Ayside off Torver, leaves Settle to North Yorkshire, and refuses what it cannot place", () => {
    expect(mapStation({ id: '8451', name: 'A590 Ayside', lat: 54.3338888889, lng: -3.1125 })?.lat).toBeCloseTo(54.246, 3);
    for (const bad of [{ id: '108' }, { id: '../x' }, { name: ' ' }, { lat: 0 }, { lat: undefined }]) expect(mapStation({ ...station, ...bad })).toBeNull();
  });

  it('leaves out stopped cameras and missing pictures', async () => {
    const page = `<div data-stations='${JSON.stringify([station, { ...station, id: '1' }, { ...station, id: '2' }])}'>`;
    vi.stubGlobal('fetch', vi.fn(async (url: string) =>
      (url === CUMBRIA_PAGE ? new Response(page) : url.endsWith('1_0.jpg') ? head(4 * HOUR) : url.endsWith('2_0.jpg') ? head(0, 404) : head())));
    expect((await fetchCumbriaCameras()).map(c => c.id)).toEqual(['cumbria-364']);
  });
});

describe('North Yorkshire cameras', () => {
  it('leaves out cameras with an error or the "No Images!" card, and keeps one whose check fails', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (url.endsWith('/32')) return new Response(null, { status: 503 });
      if (url.endsWith('/115')) return new Response(jpeg(320, 240));
      if (url.endsWith('/116')) throw new Error('no answer');
      return new Response(jpeg(640, 480));
    }));
    const ids = (await fetchNorthYorkshireCameras()).map(c => c.id);
    expect(ids).toHaveLength(NORTH_YORKSHIRE_CAMERAS.length - 2);
    expect(ids).not.toContain('northyorks-32');
    expect(ids).not.toContain('northyorks-115');
    expect(ids).toContain('northyorks-116');
  });
});

describe('Western Isles cameras', () => {
  it('reads the live streams from their pages, and leaves out a page without one', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) =>
      (url.endsWith('.jpg') ? head() : new Response(url.includes('baleshare') ? '<iframe src="https://www.youtube.com/embed/MK_utwivXDY?si=x">' : '<p>Out of order</p>'))));
    const cams = await fetchEileanSiarCameras();
    expect(cams.map(c => c.id)).toEqual(['eilean-siar-baleshare', 'eilean-siar-castlebay1', 'eilean-siar-clisham1', 'eilean-siar-drimore1']);
    expect(cams[0]).toMatchObject({ stream_type: 'iframe', stream_url: expect.stringContaining('/embed/MK_utwivXDY?') });
  });
});
