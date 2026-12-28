import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearSourceCache } from '@/lib/sourceCache';
import { ESSEX_CAMERAS, fetchEssexCameras, jpegSize, STALE_MS } from './essex';

/** The first bytes of a JPEG of this size. */
function jpeg(width: number, height: number): Buffer {
  const b = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 17, 8, 0, 0, 0, 0, 3]);
  b.writeUInt16BE(height, 13);
  b.writeUInt16BE(width, 15);
  return b;
}

/** Answer each picture with what `picture` says about it; a camera it says nothing about has one. */
function stub(picture: (file: string) => { status?: number; age?: number; size?: [number, number] } | 'fail' | undefined) {
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    const said = picture(url.slice(url.lastIndexOf('/') + 1, -'.jpg'.length)) ?? {};
    if (said === 'fail') throw new Error('no answer');
    const { status = 206, age = 60_000, size = [1280, 720] } = said;
    return new Response(new Uint8Array(jpeg(...size)), { status, headers: { 'last-modified': new Date(Date.now() - age).toUTCString() } });
  }));
}

const shown = async () => new Set((await fetchEssexCameras()).map(c => c.id));

beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  clearSourceCache();
});

describe('Essex cameras', () => {
  it('are each in Essex, once, and credit the council', () => {
    expect(new Set(ESSEX_CAMERAS.map(c => c.id)).size).toBe(ESSEX_CAMERAS.length);
    for (const c of ESSEX_CAMERAS) {
      expect(c.lat > 51.5 && c.lat < 51.95 && c.lng > 0.1 && c.lng < 0.95, c.id).toBe(true);
      expect(c.source).toContain('© Essex County Council');
    }
  });

  it("reads a picture's size from its first bytes", () => {
    expect(jpegSize(jpeg(1280, 720))).toBe('1280x720');
    expect(jpegSize(Buffer.from('<html>'))).toBeNull();
    expect(jpegSize(Buffer.alloc(0))).toBeNull();
  });

  it('leaves out "not available" cards, stopped cameras and missing pictures', async () => {
    stub(f => ({ '10k01': { size: [704, 528] }, '10k02': { size: [703, 529] }, '10k03': { age: STALE_MS + 60_000 }, '10k04': { status: 404 } } as const)[f] as never);
    const ids = await shown();
    expect(ids.size).toBe(ESSEX_CAMERAS.length - 4);
    for (const f of ['10k01', '10k02', '10k03', '10k04']) expect(ids.has(`essex-${f}`)).toBe(false);
  });

  it('keeps a camera whose check fails, but shows none unchecked when they all do', async () => {
    stub(f => (f === '10k01' ? 'fail' : undefined));
    expect((await shown()).has('essex-10k01')).toBe(true);
    clearSourceCache();
    stub(() => 'fail');
    expect((await shown()).size).toBe(0);
  });
});
