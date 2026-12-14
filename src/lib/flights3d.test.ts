import { describe, expect, it } from 'vitest';
import { busiest, enu, modelFor, readFixes, yawFor } from './flights3d';

/** Turn a nose that points toward -X about the Y axis, the way three.js does. */
const noseAfter = (yaw: number) => ({
  x: -Math.cos(yaw),
  z: Math.sin(yaw),
});

describe('3D flights maths', () => {
  it('points the nose along the heading (north is -Z, east is +X)', () => {
    for (const [h, x, z] of [[0, 0, -1], [90, 1, 0], [180, 0, 1], [270, -1, 0]] as const) {
      const n = noseAfter(yawFor(h));
      expect(n.x).toBeCloseTo(x);
      expect(n.z).toBeCloseTo(z);
    }
  });

  it('measures metres east and north, across the date line too', () => {
    const north = enu(40, -74, 41, -74);
    expect(north.x).toBeCloseTo(0);
    expect(north.n).toBeCloseTo(110_540);
    expect(enu(0, 179.5, 0, -179.5).x).toBeCloseTo(111_320);
  });

  it('reads airborne aircraft and skips grounded or broken ones', () => {
    const fixes = readFixes({
      commercial_flights: [
        { icao24: 'a1', callsign: 'AAL1', lat: 1, lng: 2, alt: 1000, heading: 90, speed_knots: 100, model: 'B738' },
        { icao24: 'a2', lat: 1, lng: 2, grounded: true },
        { lat: 'x' },
      ],
      private_jets: 'bad',
    }, 5);
    expect(fixes).toHaveLength(1);
    expect(fixes[0].id).toBe('a1');
    expect(fixes[0].speedMs).toBeCloseTo(51.4444, 3);
    expect(readFixes(null, 0)).toEqual([]);
  });

  it('finds the busiest patch of sky, and none when it is quiet', () => {
    const base = readFixes({ commercial_flights: [{ icao24: 'a', callsign: 'A', lat: 40.1, lng: -73.5 }] }, 0)[0];
    const crowd = Array.from({ length: 5 }, (_, i) => ({ ...base, id: `p${i}`, lat: 40.1 + i * 0.1 }));
    const found = busiest([...crowd, { ...base, id: 'far', lat: -30, lng: 100 }]);
    expect(found?.lat).toBeCloseTo(40.3, 0);
    expect(busiest([base])).toBeNull();
  });

  it('chooses a model by ICAO type, with generic fallbacks', () => {
    const table = {
      aircraft: { B738: ['b738', 39.47] as [string, number] },
      helicopters: { R44: ['r44', 9.07] as [string, number] },
    };
    expect(modelFor('b738', false, table).name).toBe('b738');
    expect(modelFor('R44', false, table).heli).toBe(true);
    expect(modelFor('ZZZZ', false, table).name).toBe('generic_plane');
    expect(modelFor('constructor', false, table).name).toBe('generic_plane');
  });
});
