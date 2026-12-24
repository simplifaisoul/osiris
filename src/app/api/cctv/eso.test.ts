import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearSourceCache } from '@/lib/sourceCache';
import { fetchEsoCameras, PARANAL, PICTURE, STALE_MS } from './eso';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  clearSourceCache();
});

const modifiedAgo = (ms: number) => vi.fn(async (url: string | URL) => {
  expect(String(url)).toBe(PICTURE);
  return new Response(null, { headers: { 'last-modified': new Date(Date.now() - ms).toUTCString() } });
});

describe("ESO's Paranal webcam", () => {
  it('stands on the VLT platform', () => {
    expect(PARANAL.lat).toBeCloseTo(-24.627, 2);
    expect(PARANAL.lng).toBeCloseTo(-70.404, 2);
    expect(PARANAL.feed_url).toBe(PICTURE);
  });

  it('shows the webcam while its picture is current', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.stubGlobal('fetch', modifiedAgo(40 * 60_000));
    expect((await fetchEsoCameras()).map(c => c.id)).toEqual(['eso-paranal']);
  });

  it('leaves it out while it rests at night', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.stubGlobal('fetch', modifiedAgo(STALE_MS + 60_000));
    expect(await fetchEsoCameras()).toEqual([]);
  });
});
