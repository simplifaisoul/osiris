import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cachedSource, clearSourceCache } from '@/lib/sourceCache';
import { fetchTaiwanCameras, THB_URL } from './taiwan';

const LIST = [{ id: 'CCTV-22-0010-185-001', stakenumber: '台1線185K+485', gisx: '120.5', gisy: '24.1', html: 'https://cctv-ss02.thb.gov.tw/T1-185K+485' }];

/** Answer each request for the bureau's list in turn: a list, or an error to fail with. */
function bureau(...answers: (unknown[] | Error)[]) {
  const fetchMock = vi.fn(async (url: string) => {
    expect(url).toBe(THB_URL);
    const a = answers.shift();
    if (!a || a instanceof Error) throw a ?? new Error('asked too often');
    return Response.json(a);
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}
const stalled = () => new DOMException('The operation was aborted due to timeout', 'TimeoutError');

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  clearSourceCache();
});

describe('Taiwan highway cameras', () => {
  it('asks again when a download stalls', async () => {
    const fetchMock = bureau(stalled(), stalled(), LIST);
    const cams = await fetchTaiwanCameras();
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(cams.filter(c => c.source === 'THB Highway Bureau').map(c => c.id)).toEqual(['tw-thb-cctv-22-0010-185-001']);
  });

  it('fails when no try gets the list, or the list is empty, rather than answering without it', async () => {
    bureau(stalled(), stalled(), stalled());
    await expect(fetchTaiwanCameras()).rejects.toThrow(/timeout/);
    bureau([], [], []);
    await expect(fetchTaiwanCameras()).rejects.toThrow(/no cameras/);
  });

  it('so the cache keeps the last full list through an outage', async () => {
    const cached = cachedSource('cctv:taiwan', fetchTaiwanCameras, 1000);
    bureau(LIST);
    const full = await cached();
    vi.setSystemTime(Date.now() + 2000);
    bureau(stalled(), stalled(), stalled());
    expect(await cached()).toEqual(full);
    expect(full.some(c => c.source === 'THB Highway Bureau')).toBe(true);
  });
});
