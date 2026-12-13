import { describe, expect, it } from 'vitest';
import { launchFeatures, radioFeatures } from './explore';

describe('launchFeatures', () => {
  it('puts each launch on its pad', () => {
    const [f] = launchFeatures({ results: [{ name: 'A', net: '2026-01-01T00:00:00Z', pad: { latitude: 28.5, longitude: -80.6, name: 'LC-39A' } }] }, true);
    expect(f.geometry.coordinates).toEqual([-80.6, 28.5]);
    expect(f.properties.when).toBe('upcoming');
  });

  it('skips launches with no pad position', () => {
    expect(launchFeatures({ results: [{ name: 'A', pad: { latitude: null, longitude: null } }] }, true)).toHaveLength(0);
    expect(launchFeatures(null, false)).toHaveLength(0);
  });
});

describe('radioFeatures', () => {
  const station = { geo_long: 77.2, geo_lat: 28.6, url_resolved: 'https://a.test/live', hls: 0, name: 'A' };

  it('keeps stations an https page can play', () => {
    expect(radioFeatures([station])).toHaveLength(1);
  });

  it('drops plain http, HLS and unplaced stations', () => {
    expect(radioFeatures([{ ...station, url_resolved: 'http://a.test' }, { ...station, hls: 1 }, { ...station, geo_lat: null }])).toHaveLength(0);
  });
});
