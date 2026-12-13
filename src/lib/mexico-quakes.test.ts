import { afterEach, describe, expect, it, vi } from 'vitest';
import { mergeQuakes, readSsn, showSsn, watchSsn, SSN_URL } from './mexico-quakes';

const now = Date.parse('2026-12-13T00:00:00Z');
const row = {
  origen_utc: '2026-12-12T07:59:19.000Z', visto_en: '2026-12-12T08:22:14.000Z',
  magnitud: 4.8, lat: 15.629, lon: -94.285, profundidad_km: 4.5, lugar: 'TONALA, CHIS',
};
const parse = (...sismos: unknown[]) => readSsn({ sismos }, now);

describe('SSN map supplement', () => {
  it('requires a regional view intersecting Mexico, including wrapped longitudes', () => {
    expect(showSsn(2, [-160, -30, 50, 68])).toBe(false);
    expect(showSsn(8, [-101, 25, -100, 26])).toBe(true);
    expect(showSsn(8, [259, 25, 260, 26])).toBe(true);
    expect(showSsn(8, [139, 35, 140, 36])).toBe(false);
  });

  it('reads UTC origin and relay times and validates the M2.5+ trailing day', () => {
    expect(parse(row)[0]).toMatchObject({ source: 'SSN', lng: row.lon, magnitude: 4.8,
      time: Date.parse(row.origen_utc), seen: Date.parse(row.visto_en) });
    expect(parse({ ...row, magnitud: 2.5 })).toHaveLength(1);
    expect(parse(null, ...[
      { magnitud: null }, { magnitud: 2.4 }, { lugar: 'Preliminar: Chiapas' },
      { profundidad_km: -12 }, { lat: 0 }, { lon: 200 }, { origen_utc: 'bad' },
      { origen_utc: '2026-12-12T07:59:19' }, { origen_utc: '2026-12-11T23:59:59Z' },
      { origen_utc: '2026-12-13T00:01:00Z' }, { visto_en: '2026-12-12T00:00:00Z' },
    ].map(change => ({ ...row, ...change })))).toEqual([]);
  });

  it('uses the latest observed solution and drops conflicting simultaneous revisions in either order', () => {
    const updated = { ...row, magnitud: 4.7, visto_en: '2026-12-12T08:27:00Z' };
    expect(parse(updated, row)).toEqual(parse(row, updated));
    expect(parse(updated, row)[0].magnitude).toBe(4.7);
    const conflict = { ...row, profundidad_km: 20.5 };
    expect(parse(row, conflict)).toEqual([]);
    expect(parse(conflict, row)).toEqual([]);
    expect(parse(row, row)).toEqual(parse(row));
  });

  it('keeps USGS detail, distinct aftershocks and the original global array untouched', () => {
    const us = { id: 'us1', lat: 15.835, lng: -94.057, depth: 81.9, magnitude: 4.8,
      time: Date.parse(row.origen_utc) + 1000, detail: 'event' };
    const after = { ...row, origen_utc: '2026-12-12T08:01:00Z' };
    const distant = { ...row, origen_utc: '2026-12-12T07:59:21Z', lon: -105 };
    const global = [us];
    const merged = mergeQuakes(global, parse(row, after, distant), now);
    expect(merged).toEqual([us, ...parse(after, distant)]);
    expect(global).toEqual([us]);
    expect(mergeQuakes([], parse(row), now)).toHaveLength(1);
    expect(mergeQuakes(global, parse(row), now + 86400000)).toEqual(global);
  });
});

describe('regional polling', () => {
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('ignores a late response after leaving the region, even after re-entry', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(now);
    let finish!: (response: Response) => void;
    const pending = new Promise<Response>(resolve => { finish = resolve; });
    vi.stubGlobal('fetch', vi.fn().mockReturnValueOnce(pending)
      .mockResolvedValueOnce(Response.json({ sismos: [] })));
    const update = vi.fn();
    let within = true;
    const watcher = watchSsn(() => within, update);
    within = false;
    await watcher.refresh();
    within = true;
    await watcher.refresh();
    finish(Response.json({ sismos: [row] }));
    await vi.advanceTimersByTimeAsync(0);
    expect(update).toHaveBeenLastCalledWith([]);
    watcher.dispose();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('fetches once on entry, ignores camera movements inside the area and clears on exit or failure', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(now);
    const fetcher = vi.fn().mockResolvedValueOnce(Response.json({ sismos: [row] }))
      .mockResolvedValueOnce(new Response(null, { status: 503 }));
    vi.stubGlobal('fetch', fetcher);
    const update = vi.fn();
    let within = false;
    const watcher = watchSsn(() => within, update);
    expect(fetcher).not.toHaveBeenCalled();
    within = true;
    watcher.refresh();
    watcher.refresh();
    await vi.advanceTimersByTimeAsync(0);
    expect(fetcher).toHaveBeenCalledExactlyOnceWith(SSN_URL, expect.objectContaining({ referrerPolicy: 'no-referrer' }));
    expect(update).toHaveBeenLastCalledWith(parse(row));
    await vi.advanceTimersByTimeAsync(900000);
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(update).toHaveBeenLastCalledWith([]);
    within = false;
    watcher.refresh();
    await vi.advanceTimersByTimeAsync(900000);
    expect(fetcher).toHaveBeenCalledTimes(2);
    watcher.dispose();
    expect(vi.getTimerCount()).toBe(0);
  });
});
