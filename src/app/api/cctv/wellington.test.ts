import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearSourceCache } from '@/lib/sourceCache';
import { CAMERAS, fetchWellingtonCameras, LOOKUP_MS, newestFrames, PAGE_URL, resetWellingtonLookup, STALE_MS } from './wellington';
import { GET } from './wellington/route';

const NOW = 1798314600_000;
const picture = (id: string, stamp: number) => `https://www.gw.govt.nz/assets/_webcam-captures-60/${stamp}/snap_${id}-${stamp}.jpg`;
const page = (stamp: number, ids = ['c4', 'c3', 'c2']) =>
  ids.map(id => `<figure class="webcam-capture"><img src="${picture(id, stamp)}?" alt=" webcam location" /></figure>`).join('');

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
  vi.spyOn(console, 'log').mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  resetWellingtonLookup();
  clearSourceCache();
});

/** Answer the council's page with whatever `html` returns, or fail when it is null. */
function council(html: () => string | null) {
  const fetchMock = vi.fn(async () => {
    const body = html();
    return body === null ? new Response('', { status: 503 }) : new Response(body);
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

const ask = (id: string) => GET(new Request(`https://osiris.example/api/cctv/wellington?id=${id}`));

describe('Wellington Harbour cameras', () => {
  it('reads each picture and its time from the page', () => {
    const frames = newestFrames(page(1798314303));
    expect([...frames.keys()].sort()).toEqual(Object.keys(CAMERAS));
    expect(frames.get('c4')).toEqual({ url: picture('c4', 1798314303), at: 1798314303_000 });
    expect(newestFrames('<img src="https://elsewhere.example/assets/_webcam-captures-60/1/snap_c4-1798314303.jpg">').size).toBe(0);
  });

  it('shows the cameras with a current picture', async () => {
    council(() => page(1798314303, ['c2', 'c4']));
    const cams = await fetchWellingtonCameras();
    expect(cams.map(c => c.id)).toEqual(['wellington-c2', 'wellington-c4']);
    expect(cams[0]).toEqual({
      id: 'wellington-c2', lat: -41.329796, lng: 174.829031, name: 'Beacon Hill, looking northeast', city: 'Wellington',
      country: 'New Zealand', feed_url: '/api/cctv/wellington?id=c2', external_url: PAGE_URL, source: 'Greater Wellington Regional Council',
    });
  });

  it('redirects to the current picture, sharing one look at the page between the cameras', async () => {
    let stamp = 1798314303;
    const fetchMock = council(() => page(stamp));
    const [c2, c3] = await Promise.all([ask('c2'), ask('c3')]);
    expect([c2.status, c2.headers.get('location'), c3.headers.get('location')]).toEqual([302, picture('c2', stamp), picture('c3', stamp)]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    stamp += 300;
    vi.setSystemTime(NOW + LOOKUP_MS);
    expect((await ask('c2')).headers.get('location')).toBe(picture('c2', stamp));
  });

  it('keeps the last picture while the page does not answer, until it is out of date', async () => {
    let up = true;
    council(() => (up ? page(1798314303) : null));
    expect((await ask('c2')).status).toBe(302);
    up = false;
    vi.setSystemTime(NOW + LOOKUP_MS);
    expect((await ask('c2')).status).toBe(302);
    vi.setSystemTime(1798314303_000 + STALE_MS);
    expect((await ask('c2')).status).toBe(404);
  });

  it('asks nothing for an unknown camera', async () => {
    const fetchMock = council(() => page(1798314303));
    for (const id of ['c1', '', 'toString']) expect((await ask(id)).status).toBe(404);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
