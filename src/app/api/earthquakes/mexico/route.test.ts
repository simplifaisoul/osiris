import { afterEach, describe, expect, it, vi } from 'vitest';

const html = (rows: string) => `<script>var epiDataPre = [];var epiData1d = [${rows}];
var epiData2d = [];
var epiData3d = [];</script>`;
const row = (time: string) => `["${time.slice(0, 10)}","${time.slice(11, 19)}","14.605","-92.375","16.8","4.4","25 km al SUROESTE de  CD HIDALGO, CHIS"]`;

/** The route caches at module level, so each test gets a fresh copy. */
async function load(fetcher: ReturnType<typeof vi.fn>) {
  vi.resetModules();
  vi.stubGlobal('fetch', fetcher);
  return (await import('./route')).GET;
}
const page = (body: string, status = 200) => async () => new Response(body, { status });

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('/api/earthquakes/mexico', () => {
  it('reads SSN once for every request in the cache window, including concurrent ones', async () => {
    vi.useFakeTimers({ now: Date.parse('2026-12-13T10:00:00Z') });
    const fetcher = vi.fn(page(html(row('2026-12-13T09:42:02'))));
    const GET = await load(fetcher);
    const [a, b] = await Promise.all([GET(), GET()]);
    const c = await GET();
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher).toHaveBeenCalledWith('http://www.ssn.unam.mx/sismicidad/ultimos-utc/', expect.anything());
    for (const res of [a, b, c]) expect((await res.json()).earthquakes).toHaveLength(1);
    expect(c.headers.get('Cache-Control')).toBe('public, max-age=120');
  });

  it('keeps the last list when SSN fails, and drops quakes as they pass a day old', async () => {
    vi.useFakeTimers({ now: Date.parse('2026-12-13T10:00:00Z') });
    const fetcher = vi.fn(page(html(row('2026-12-13T09:42:02'))))
      .mockImplementationOnce(page(html(row('2026-12-13T09:42:02'))))
      .mockImplementation(page('Service Unavailable', 503));
    const GET = await load(fetcher);
    expect((await (await GET()).json()).earthquakes).toHaveLength(1);

    vi.advanceTimersByTime(4 * 60_000);
    expect((await (await GET()).json()).earthquakes).toHaveLength(1);
    expect(fetcher).toHaveBeenCalledTimes(2);

    vi.setSystemTime(Date.parse('2026-12-14T09:43:00Z'));
    expect((await (await GET()).json()).earthquakes).toEqual([]);
  });

  it('answers an empty list when SSN has never answered', async () => {
    vi.useFakeTimers({ now: Date.parse('2026-12-13T10:00:00Z') });
    const GET = await load(vi.fn(async () => { throw new Error('timeout'); }));
    const res = await GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ earthquakes: [] });
  });
});
