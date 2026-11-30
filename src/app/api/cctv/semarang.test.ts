import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearSourceCache } from '@/lib/sourceCache';
import { fetchSemarangCameras, mapSemarangSite, PAGE_URL, readSites, type SemarangSite } from './semarang';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  clearSourceCache();
});

const A = '5bded4cd-36f7-4b11-88c1-ea0433912a91';
const B = '376e2e28-1eab-430a-a825-43e85b4f8f98';
const streamOf = (id: string) => `https://livepantau.semarangkota.go.id/${id}/index.m3u8`;

/** A site as the page's array has it. */
const site = (...ids: string[]): SemarangSite => ({
  owner_name: 'KYAI SALEH',
  lat: '-6.986660206981591',
  lng: '110.41393529540247',
  links: ids.map(id => ({ name: 'KYAI  SALEH', url: streamOf(id) })),
});

/** The page, with the array as Laravel writes it: slashes escaped. */
const page = (...sites: SemarangSite[]) =>
  `<script>\n        // CCTV data\n        var cctvs = ${JSON.stringify(sites).replace(/\//g, '\\/')};\n        var other = [1];\n</script>`;

describe('Semarang cameras', () => {
  it("plays the city's live stream", () => {
    expect(mapSemarangSite(site(A))).toEqual([{
      id: `semarang-${A}`,
      lat: -6.98666,
      lng: 110.413935,
      name: 'KYAI SALEH',
      city: 'Semarang',
      country: 'Indonesia',
      stream_url: streamOf(A),
      stream_type: 'hls',
      source: 'Pemerintah Kota Semarang',
    }]);
  });

  it('reads the list out of the page, and says when there is none', () => {
    expect(readSites(page(site(A), site(B))).map(s => s.links?.[0].url)).toEqual([streamOf(A), streamOf(B)]);
    expect(() => readSites('<html></html>')).toThrow(/no camera list/);
  });

  it('leaves out other hosts and misplaced sites', () => {
    expect(mapSemarangSite({ ...site(A), links: [{ name: 'x', url: 'https://elsewhere.example/index.m3u8' }] })).toEqual([]);
    expect(mapSemarangSite({ ...site(A), lat: '', lng: '' })).toEqual([]);
    expect(mapSemarangSite({ ...site(A), lat: '6.98', lng: '110.41' })).toEqual([]);
  });

  it('keeps the cameras whose playlist answers, once each', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.stubGlobal('fetch', vi.fn(async (url: string | URL) => {
      if (String(url) === PAGE_URL) return new Response(page(site(A, B), site(A)));
      return String(url) === streamOf(A) ? new Response('#EXTM3U') : new Response('404 page not found', { status: 404 });
    }));
    expect((await fetchSemarangCameras()).map(c => c.id)).toEqual([`semarang-${A}`]);
  });
});
