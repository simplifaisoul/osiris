import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearSourceCache } from '@/lib/sourceCache';
import { CAMERAS_URL, fetchNorthDakotaCameras, mapNdSite, type NdSite } from './north-dakota';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  clearSourceCache();
});

const picture = (name: string) => `https://www.dot.nd.gov/travel-info/cameras/${name}.jpg`;

/** A site as cameras.json publishes it. */
const site = (ObjectID: number, cameras: NonNullable<NdSite['properties']>['Cameras'] = [
  { Description: 'Ray - Pavement (US 2 MP 51.3) - NDDOT', FullPath: picture('US2RP51Raypavement'), Direction: 'Pavement' },
  { Description: 'Ray - West (US 2 MP 51.3) - NDDOT', FullPath: ` ${picture('US2RP51Raywest')}`, Direction: 'West' },
]): NdSite => ({
  geometry: { coordinates: [-103.21688, 48.34177] },
  properties: { ObjectID, Region: 'Williston Area', Cameras: cameras },
});

describe('North Dakota cameras', () => {
  it('maps a site to one pin with its first view along the road', () => {
    expect(mapNdSite(site(1))).toEqual({
      id: 'nddot-1',
      lat: 48.34177,
      lng: -103.21688,
      name: 'Ray - West (US 2 MP 51.3)',
      city: 'Williston, North Dakota',
      country: 'US',
      feed_url: 'https://www.dot.nd.gov/travel-info/cameras/US2RP51Raywest.jpg',
      source: 'NDDOT',
    });
  });

  it('shows the pavement when that is all a site has', () => {
    expect(mapNdSite(site(2, [{ Description: 'Ray - Pavement', FullPath: picture('p'), Direction: 'Pavement' }]))?.feed_url).toBe(picture('p'));
  });

  it('leaves out other hosts, broken links, sites with no views and misplaced rows', () => {
    expect(mapNdSite(site(1, [{ Description: 'x', FullPath: 'https://elsewhere.example/a.jpg', Direction: 'West' }]))).toBeNull();
    expect(mapNdSite(site(1, [{ Description: 'x', FullPath: 'https://www.dot.nd.gov/travel-info/camerasND13RP308VeronaEast.jpg', Direction: 'East' }]))).toBeNull();
    expect(mapNdSite(site(1, []))).toBeNull();
    expect(mapNdSite({ ...site(1), geometry: { coordinates: [0, 0] } })).toBeNull();
  });

  it('lists each site once and leaves out stopped ones', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const old = site(2, [{ Description: 'Tappen - West', FullPath: picture('old'), Direction: 'West' }]);
    vi.stubGlobal('fetch', vi.fn(async (url: string | URL) => {
      if (String(url) === CAMERAS_URL) return Response.json({ features: [site(1), site(1), old] });
      const age = String(url) === picture('old') ? 24 * 3600_000 : 60_000;
      return new Response(null, { headers: { 'last-modified': new Date(Date.now() - age).toUTCString() } });
    }));
    expect((await fetchNorthDakotaCameras()).map(c => c.id)).toEqual(['nddot-1']);
  });
});
