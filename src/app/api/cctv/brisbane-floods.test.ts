import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearSourceCache } from '@/lib/sourceCache';
import { fetchBrisbaneFloodCameras, floodCameras, LAYER, LOOKUP_MS, resetBrisbaneLookup, STALE_MS } from './brisbane-floods';
import { GET } from './brisbane-floods/route';

const NOW = 1798326600_000;
const row = (id: number, at = NOW - 60_000) => ({
  attributes: { OBJECTID: id, location_name: 'Blunder Rd  (Durack Common)', image_last_updated: at },
  geometry: { x: 152.98530903863673, y: -27.590353280093293 },
});
const group = (id: number, ...pictures: number[]) => ({ parentObjectId: id, attachmentInfos: pictures.map(p => ({ id: p, contentType: 'image/jpeg' })) });

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
  vi.spyOn(console, 'log').mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  resetBrisbaneLookup();
  clearSourceCache();
});

/** Answer the layer's two queries, or fail them, as ArcGIS does, with status 200. */
function council(answer: () => { rows: unknown[]; groups: unknown[] } | null) {
  const fetchMock = vi.fn(async (url: string) => {
    const a = answer();
    if (!a) return Response.json({ error: { code: 500 } });
    return Response.json(url.includes('queryAttachments') ? { attachmentGroups: a.groups } : { features: a.rows });
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

const ask = (id: string) => GET(new Request(`https://osiris.example/api/cctv/brisbane-floods?id=${id}`));

describe('Brisbane flood cameras', () => {
  it("pairs each camera with its newest picture, and leaves out one that has none", () => {
    const cams = floodCameras([row(1), row(2)], [group(1, 203337, 203352, 203322), group(2)]);
    expect([...cams]).toEqual([['1', {
      name: 'Blunder Rd (Durack Common)', lat: -27.590353, lng: 152.985309, url: `${LAYER}/1/attachments/203352`, at: NOW - 60_000,
    }]]);
  });

  it('shows the cameras with a current picture', async () => {
    council(() => ({ rows: [row(1), row(2, NOW - STALE_MS)], groups: [group(1, 7), group(2, 8)] }));
    expect(await fetchBrisbaneFloodCameras()).toEqual([{
      id: 'brisbane-flood-1', lat: -27.590353, lng: 152.985309, name: 'Blunder Rd (Durack Common)', city: 'Brisbane', country: 'Australia',
      feed_url: '/api/cctv/brisbane-floods?id=1', source: 'Brisbane City Council flood camera',
    }]);
  });

  it('redirects to the current picture, sharing one look between the cameras', async () => {
    let n = 100;
    const fetchMock = council(() => ({ rows: [row(1), row(2)], groups: [group(1, n), group(2, n + 1)] }));
    const [a, b] = await Promise.all([ask('1'), ask('2')]);
    expect([a.status, a.headers.get('location'), b.headers.get('location')]).toEqual([302, `${LAYER}/1/attachments/100`, `${LAYER}/2/attachments/101`]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    n = 200;
    vi.setSystemTime(NOW + LOOKUP_MS);
    expect((await ask('1')).headers.get('location')).toBe(`${LAYER}/1/attachments/200`);
  });

  it('asks for the picture list as it is now, not the answer the service keeps', async () => {
    const fetchMock = council(() => ({ rows: [row(1)], groups: [group(1, 7)] }));
    await ask('1');
    vi.setSystemTime(NOW + LOOKUP_MS);
    await ask('1');
    const lists = fetchMock.mock.calls.map(([url]) => url).filter(url => url.includes('queryAttachments'));
    expect(lists).toHaveLength(2);
    expect(new Set(lists).size).toBe(2);
  });

  it('keeps the last picture while the layer does not answer, until it is out of date', async () => {
    let up = true;
    council(() => (up ? { rows: [row(1)], groups: [group(1, 7)] } : null));
    expect((await ask('1')).status).toBe(302);
    up = false;
    vi.setSystemTime(NOW + LOOKUP_MS);
    expect((await ask('1')).status).toBe(302);
    vi.setSystemTime(NOW - 60_000 + STALE_MS);
    expect((await ask('1')).status).toBe(404);
  });

  it('asks nothing for an impossible number', async () => {
    const fetchMock = council(() => null);
    for (const id of ['', '0', '1x', '../1', '12345']) expect((await ask(id)).status).toBe(404);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
