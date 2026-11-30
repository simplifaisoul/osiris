import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearSourceCache } from '@/lib/sourceCache';
import { CAMERAS_URL, fetchLawrenceCameras, mapLawrenceCamera, type LawrenceCameraFeature } from './lawrence';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  clearSourceCache();
});

/** A camera as the city's layer publishes it. */
const lawrence = (FacilityID: string, file = 'GEN_6th%20&%20Congressional', extra: Partial<LawrenceCameraFeature> = {}): LawrenceCameraFeature => ({
  attributes: { FacilityID, Hyperlink: `https://assets.lawrenceks.gov/gis/traffic/${file}.jpeg` },
  geometry: { x: -95.29645, y: 38.97178 },
  ...extra,
});

describe('Lawrence cameras', () => {
  it("names a camera by the crossing in its picture's file name", () => {
    expect(mapLawrenceCamera(lawrence('DE-1000'))).toEqual({
      id: 'lawrence-DE-1000',
      lat: 38.97178,
      lng: -95.29645,
      name: '6th & Congressional',
      city: 'Lawrence, Kansas',
      country: 'US',
      feed_url: 'https://assets.lawrenceks.gov/gis/traffic/GEN_6th%20&%20Congressional.jpeg',
      source: 'City of Lawrence, KS',
    });
    expect(mapLawrenceCamera(lawrence('DE-1', 'GEN_15th & Iowa'))?.feed_url).toBe('https://assets.lawrenceks.gov/gis/traffic/GEN_15th%20&%20Iowa.jpeg');
  });

  it('leaves out other hosts, odd ids and misplaced rows', () => {
    expect(mapLawrenceCamera({ ...lawrence('A'), attributes: { FacilityID: 'A', Hyperlink: 'https://elsewhere.example/gis/traffic/a.jpeg' } })).toBeNull();
    expect(mapLawrenceCamera(lawrence('A', '../../x'))).toBeNull();
    expect(mapLawrenceCamera(lawrence(''))).toBeNull();
    expect(mapLawrenceCamera(lawrence('A', 'GEN_a', { geometry: { x: 0, y: 0 } }))).toBeNull();
  });

  it('lists each camera once and leaves out stopped ones', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.stubGlobal('fetch', vi.fn(async (url: string | URL) => {
      const u = String(url);
      if (u === CAMERAS_URL) return Response.json({ features: [lawrence('A'), lawrence('A'), lawrence('B', 'GEN_Old')] });
      const age = u.includes('GEN_Old') ? 24 * 3600_000 : 60_000;
      return new Response(null, { headers: { 'last-modified': new Date(Date.now() - age).toUTCString() } });
    }));
    expect((await fetchLawrenceCameras()).map(c => c.id)).toEqual(['lawrence-A']);
  });
});
