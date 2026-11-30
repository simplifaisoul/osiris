import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearSourceCache } from '@/lib/sourceCache';
import { fetchUsgsVolcanoCameras, mapAshcam, STALE_MS, type AshcamWebcam } from './usgs-volcanoes';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  clearSourceCache();
});

const NOW = Date.parse('2026-11-30T10:15:00Z');

/** A camera as Ashcam lists it. */
const ashcam = (webcamCode: string, extra: Partial<AshcamWebcam> = {}): AshcamWebcam => ({
  webcamCode,
  webcamName: 'Akutan [AKS, 720 ft]',
  latitude: 54.11047,
  longitude: -165.6969,
  vName: 'Akutan',
  faaInd: 'N',
  hasImages: 'Y',
  lastImageTimestamp: NOW / 1000 - 900,
  currentImageUrl: `https://volcview.wr.usgs.gov/ashcam-api/images/webcams/${webcamCode}/current.jpg`,
  ...extra,
});

describe('USGS volcano cameras', () => {
  it('maps a camera to its current picture', () => {
    expect(mapAshcam(ashcam('akutan_aksd'), NOW)).toEqual({
      id: 'usgs-volcano-akutan_aksd',
      lat: 54.11047,
      lng: -165.6969,
      name: 'Akutan [AKS, 720 ft]',
      city: 'Akutan',
      country: 'US',
      feed_url: 'https://volcview.wr.usgs.gov/ashcam-api/images/webcams/akutan_aksd/current.jpg',
      source: 'USGS Ashcam',
    });
  });

  it('names the volcano when the camera does not, and the FAA when it is theirs', () => {
    expect(mapAshcam(ashcam('hood', { webcamName: 'CVO Hood (Palmer)', vName: 'Mount Hood' }), NOW)?.name).toBe('Mount Hood: CVO Hood (Palmer)');
    const faa = mapAshcam(ashcam('sitka-S', { webcamName: 'Sitka - S', vName: null, faaInd: 'Y' }), NOW);
    expect(faa).toMatchObject({ name: 'Sitka - S', city: 'Alaska', source: 'USGS Ashcam / FAA' });
  });

  it('leaves out stopped cameras, other hosts, odd codes and rows with no place', () => {
    expect(mapAshcam(ashcam('a'), NOW + STALE_MS)).toBeNull();
    expect(mapAshcam(ashcam('a', { lastImageTimestamp: null }), NOW)).toBeNull();
    expect(mapAshcam(ashcam('a', { hasImages: 'N' }), NOW)).toBeNull();
    expect(mapAshcam(ashcam('a', { currentImageUrl: 'https://elsewhere.example/current.jpg' }), NOW)).toBeNull();
    expect(mapAshcam(ashcam('a', { currentImageUrl: 'http://volcview.wr.usgs.gov/ashcam-api/images/webcams/a/current.jpg' }), NOW)).toBeNull();
    expect(mapAshcam(ashcam('../a'), NOW)).toBeNull();
    expect(mapAshcam(ashcam('a', { latitude: null }), NOW)).toBeNull();
    expect(mapAshcam(ashcam('a', { latitude: 0, longitude: 0 }), NOW)).toBeNull();
  });

  it('shows one camera per spot, the one that looks at a volcano', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const now = { lastImageTimestamp: Date.now() / 1000 };
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ webcams: [ashcam('a-N', { ...now, vName: null }), ashcam('a-E', now), ashcam('a-S', now), ashcam('b', { ...now, latitude: 55, vName: null })] })));
    expect((await fetchUsgsVolcanoCameras()).map(c => c.id)).toEqual(['usgs-volcano-a-E', 'usgs-volcano-b']);
  });
});
