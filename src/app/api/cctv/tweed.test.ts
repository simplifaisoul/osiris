import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearSourceCache } from '@/lib/sourceCache';
import { CAMERAS, fetchTweedCameras, readFrame, resetTweedLookups, SITE } from './tweed';
import { GET } from './tweed/route';

/* 4:20 pm on 29 December 2026 in Tweed, when the clocks are at UTC+11. */
const NOW = Date.UTC(2026, 11, 29, 5, 20);
const page = (id: string, stamp = '20261229161424306') =>
  `<img id="LatestImageViewer1_imgLatest" class="img-responsive" src="/ImageProxy.ashx?container=${id}&amp;blob=Cam_F7_${stamp}_TIMING.jpg" />`;
const picture = (id: string) => `${SITE}/ImageProxy.ashx?container=${id}&blob=Cam_F7_20261229161424306_TIMING.jpg`;
const ask = (id: string) => GET(new Request(`https://osiris.example/api/cctv/tweed?id=${id}`));

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  resetTweedLookups();
  clearSourceCache();
});

describe('Tweed flood cameras', () => {
  it('reads a camera’s picture and its time, and nothing that is not its own', () => {
    expect(readFrame('oaksave', page('oaksave'))).toEqual({ url: picture('oaksave'), at: Date.UTC(2026, 11, 29, 6, 14) });
    expect(readFrame('oaksave', page('bilambil'))).toBeNull();
    expect(readFrame('oaksave', '<img src="/logo.png">')).toBeNull();
  });

  it('lists the current cameras, keeping one whose page fails', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      const id = url.split('/').pop()!;
      if (id === 'bilambil') throw new Error('no answer');
      return new Response(id === 'oaksave' ? page(id, '20261229101424306') : id === 'fingalroad' ? '' : page(id));
    }));
    const ids = (await fetchTweedCameras()).map(c => c.id);
    expect(ids).toHaveLength(Object.keys(CAMERAS).length - 2);
    expect(ids).toContain('tweed-bilambil');
  });

  it('sends the browser to the current picture, with one look at the page', async () => {
    const fetchMock = vi.fn(async () => new Response(page('oaksave')));
    vi.stubGlobal('fetch', fetchMock);
    const [first, second] = [await ask('oaksave'), await ask('oaksave')];
    expect([first.status, first.headers.get('location'), first.headers.get('cache-control')]).toEqual([302, picture('oaksave'), 'no-store']);
    expect(second.status).toBe(302);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('answers 404 for a stopped or unknown camera, and when the council does not answer', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (url.endsWith('bilambil')) throw new Error('no answer');
      return new Response(page('oaksave', '20261228161424306'));
    }));
    for (const id of ['oaksave', 'bilambil', 'constructor', '../x', '']) expect((await ask(id)).status).toBe(404);
  });
});
