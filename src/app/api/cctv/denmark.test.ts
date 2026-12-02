import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearSourceCache } from '@/lib/sourceCache';
import { DENMARK_LIVE, DENMARK_STILLS, fetchDenmarkCameras } from './denmark';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  clearSourceCache();
});

describe('Danish cameras', () => {
  const all = [...DENMARK_LIVE, ...DENMARK_STILLS];

  it('has each camera once, in Denmark, with its operator and page', () => {
    expect(new Set(all.map(c => c.id)).size).toBe(all.length);
    expect(new Set(all.map(c => `${c.lat},${c.lng}`)).size).toBe(all.length);
    for (const c of all) {
      expect(c.lat).toBeGreaterThan(54.5);
      expect(c.lat).toBeLessThan(57.8);
      expect(c.lng).toBeGreaterThan(8);
      expect(c.lng).toBeLessThan(12.9);
      expect(c.source).not.toBe('');
      expect(c.external_url).toMatch(/^https:\/\//);
    }
  });

  it('loads everything over https, from a named host and without a login', () => {
    for (const c of all) {
      const url = new URL((c.stream_url ?? c.feed_url)!);
      expect(url.protocol).toBe('https:');
      expect(url.hostname).not.toMatch(/^[\d.]+$/);
      expect(url.username + url.password + url.search).not.toMatch(/pwd|pass|usr|token/i);
    }
  });

  it('plays the live ones in their operators\' own players', () => {
    for (const c of DENMARK_LIVE) {
      expect(c.stream_type).toBe('iframe');
      expect(c.stream_url).toMatch(/^https:\/\/(www\.ipcamlive\.com\/player\/|www\.youtube\.com\/embed\/|v\.angelcam\.com\/iframe)/);
    }
    expect(DENMARK_STILLS.find(c => c.id === 'dk-juelsminde-3')?.external_url)
      .toBe('https://juelsmindehavn.dk/webcams/webcam-3-%C3%B8sthavn-1.aspx');
  });

  it('leaves out a still that has stopped, and asks only the server that dates its pictures', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const fetchMock = vi.fn(async (url: string | URL) => {
      const age = String(url).includes('sandbjergmarina') ? 24 * 3600_000 : 60_000;
      return new Response(null, { headers: { 'last-modified': new Date(Date.now() - age).toUTCString() } });
    });
    vi.stubGlobal('fetch', fetchMock);
    const ids = (await fetchDenmarkCameras()).map(c => c.id);
    expect(ids).toHaveLength(all.length - 1);
    expect(ids).not.toContain('dk-juelsminde-8');
    expect(ids).toContain('dk-skagen-havn');
    expect(fetchMock.mock.calls.every(([u]) => String(u).startsWith('https://juelsmindehavn.dk/'))).toBe(true);
  });
});
