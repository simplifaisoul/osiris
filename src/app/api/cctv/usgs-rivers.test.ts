import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearSourceCache } from '@/lib/sourceCache';
import { fetchUsgsRiverCameras, mapNimsCamera, STALE_MS, type NimsCamera } from './usgs-rivers';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  clearSourceCache();
});

const NOW = Date.parse('2026-11-30T10:15:00Z');

/** A camera as /nims/v0/cameras lists it. */
const nims = (camId: string, extra: Partial<NimsCamera> = {}): NimsCamera => ({
  camId,
  camName: 'Lick Creek near Woodside',
  camDesc: 'Lick Creek near Woodside, IL',
  lat: '39.71553889',
  lng: '-89.7024444',
  stateAbrv: 'IL',
  newestImageDT: '2026-11-30T10:00:02.000Z',
  hideCam: false,
  ...extra,
});

describe('USGS river cameras', () => {
  it('maps a camera to its newest picture', () => {
    expect(mapNimsCamera(nims('IL_Lick_Creek_near_Woodside'), NOW)).toEqual({
      id: 'usgs-nims-IL_Lick_Creek_near_Woodside',
      lat: 39.715539,
      lng: -89.702444,
      name: 'Lick Creek near Woodside',
      city: 'IL',
      country: 'US',
      feed_url: 'https://usgs-nims-images.s3.amazonaws.com/overlay/IL_Lick_Creek_near_Woodside/IL_Lick_Creek_near_Woodside_newest.jpg',
      source: 'USGS river camera',
    });
  });

  it('leaves out hidden cameras, ones not posting now, odd ids and misplaced rows', () => {
    expect(mapNimsCamera(nims('A', { hideCam: true }), NOW)).toBeNull();
    expect(mapNimsCamera(nims('A'), NOW + STALE_MS)).toBeNull();
    expect(mapNimsCamera(nims('A', { newestImageDT: null }), NOW)).toBeNull();
    expect(mapNimsCamera(nims('../A'), NOW)).toBeNull();
    expect(mapNimsCamera(nims('A', { lat: '', lng: '' }), NOW)).toBeNull();
    expect(mapNimsCamera(nims('A', { lat: '0', lng: '0' }), NOW)).toBeNull();
    expect(mapNimsCamera(nims('A', { lat: '39.7', lng: '89.7' }), NOW)).toBeNull();
  });

  it('shows one camera per spot', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const now = { newestImageDT: new Date().toISOString() };
    vi.stubGlobal('fetch', vi.fn(async () => Response.json([nims('old', { newestImageDT: '2025-01-01T00:00:00Z' }), nims('A', now), nims('A2', now), nims('B', { ...now, lat: '40.1' })])));
    expect((await fetchUsgsRiverCameras()).map(c => c.id)).toEqual(['usgs-nims-A', 'usgs-nims-B']);
  });
});
