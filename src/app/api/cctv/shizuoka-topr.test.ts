import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearSourceCache } from '@/lib/sourceCache';
import { CARDS, fetchShizuokaCameras, shizuokaCameras, STALE_MS } from './shizuoka';
import { fetchToprCameras, toprCameras } from './topr';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  clearSourceCache();
});

/** Answer each picture as posted `age(url)` ms ago, as a card of that many bytes, or as gone. */
function stubPictures(answer: (url: string) => { age?: number; bytes?: number } | 'gone') {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.stubGlobal('fetch', vi.fn(async (url: string | URL) => {
    const a = answer(String(url));
    if (a === 'gone') return new Response(null, { status: 404 });
    return new Response(null, { headers: {
      'last-modified': new Date(Date.now() - (a.age ?? 60_000)).toUTCString(), 'content-length': String(a.bytes ?? 90_000),
    } });
  }));
}

describe('camera tables', () => {
  it.each([
    ['Shizuoka', shizuokaCameras(), [34.7, 35.45, 138.2, 139.1], /^https:\/\/www\.cbr\.mlit\.go\.jp\/[\w/-]+\.jpg$/],
    ['the Tatras', toprCameras(), [49.17, 49.3, 19.7, 20.1], /^https:\/\/pogoda\.topr\.pl\/download\/current\/\w+\.jpeg$/],
  ] as const)('keeps every camera in %s in its place, with its own id and picture', (_, cams, [south, north, west, east], picture) => {
    expect(new Set(cams.map(c => c.id)).size).toBe(cams.length);
    expect(new Set(cams.map(c => c.feed_url)).size).toBe(cams.length);
    for (const c of cams) {
      expect(c.lat > south && c.lat < north && c.lng > west && c.lng < east, c.id).toBe(true);
      expect(c.feed_url).toMatch(picture);
      expect(c.external_url).toMatch(/^https:\/\//);
    }
  });
});

describe('Shizuoka cameras', () => {
  it("maps a camera to its office's picture and page", () => {
    expect(shizuokaCameras().find(c => c.id === 'jp-shizuoka-fuji-00032')).toEqual({
      id: 'jp-shizuoka-fuji-00032', lat: 35.332788, lng: 138.803408, name: 'Mount Fuji from Tarobo', city: 'Gotemba', country: 'Japan',
      feed_url: 'https://www.cbr.mlit.go.jp/fujisabo/camera/images/00032.jpg',
      external_url: 'https://www.cbr.mlit.go.jp/fujisabo/camera/camera.html', source: 'MLIT Fuji Sabo Office',
    });
  });

  it('leaves out a camera that has stopped, is gone or shows the off-the-air card', async () => {
    const [card] = CARDS;
    stubPictures(url => {
      if (url.endsWith('/151.jpg')) return { bytes: card };
      if (url.endsWith('/00050.jpg')) return { age: STALE_MS + 60_000 };
      return url.endsWith('/fuji-hara.jpg') ? 'gone' : {};
    });
    const shown = new Set((await fetchShizuokaCameras()).map(c => c.id));
    expect(shizuokaCameras().map(c => c.id).filter(id => !shown.has(id)))
      .toEqual(['jp-shizuoka-fuji-00050', 'jp-shizuoka-river-fuji-hara', 'jp-shizuoka-numazu-151']);
  });
});

describe('Tatra cameras', () => {
  it('shows one current camera per mountain hut, and none when all have stopped', async () => {
    stubPictures(url => (url.endsWith('/momn.jpeg') ? 'gone' : {}));
    expect((await fetchToprCameras()).map(c => c.id)).toEqual(['topr-dch2', 'topr-hala', 'topr-kwgr', 'topr-mors', 'topr-psdb']);
    clearSourceCache();
    stubPictures(() => ({ age: 5 * 60 * 60_000 }));
    expect(await fetchToprCameras()).toEqual([]);
  });
});
