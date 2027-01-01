import { describe, expect, it } from 'vitest';
import { propagateTLE, propagateWithOrbit } from './orbit';
import { orbitAt, redrawDelay } from './satellite-motion';

/** Real TLEs of 30 Dec 2026, one per kind of orbit. */
const TLES: Record<string, [string, string]> = {
  'ISS (low, inclined)': [
    '1 25544U 98067A   26364.53800415  .00009054  00000+0  16600-3 0  9990',
    '2 25544  51.6326  48.2203 0006411 184.6044 175.4887 15.50065009602192',
  ],
  'NOAA 20 (over the poles)': [
    '1 43013U 17073A   26364.58525762  .00000047  00000+0  42904-4 0  9993',
    '2 43013  98.7409 302.2306 0001883  75.1508 284.9877 14.19556995472330',
  ],
  'NAVSTAR 77 (medium)': [
    '1 43873U 18109A   26364.63133681 -.00000049  00000+0  00000+0 0  9998',
    '2 43873  55.8160  84.4416 0042202 199.1572 288.2687  2.00568436 59013',
  ],
  'GOES 18 (geostationary)': [
    '1 51850U 22021A   26364.52558278  .00000103  00000+0  00000+0 0  9991',
    '2 51850   0.0801  96.3586 0000415 254.1874 160.6168  1.00271688  8568',
  ],
};
const EPOCH = Date.UTC(2026, 11, 31, 4, 0, 0);

function groundKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = Math.PI / 180;
  const h = Math.sin(((a.lat - b.lat) * rad) / 2) ** 2
    + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((a.lng - b.lng) * rad) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}

describe('orbitAt', () => {
  for (const [name, [line1, line2]] of Object.entries(TLES)) {
    it(`keeps ${name} where SGP4 has it, for four hours`, () => {
      const { orbit } = propagateWithOrbit(line1, line2, new Date(EPOCH))!;
      for (let minutes = 0; minutes <= 240; minutes += 7) {
        const ms = EPOCH + minutes * 60_000;
        const want = propagateTLE(line1, line2, new Date(ms))!;
        const got = orbitAt(orbit, EPOCH, ms);
        expect(groundKm(got, want), `ground, minute ${minutes}`).toBeLessThan(25);
        expect(Math.abs(got.altKm - want.altKm), `height, minute ${minutes}`).toBeLessThan(25);
      }
    });
  }

  it('solves an orbit as stretched as the catalogue has', () => {
    // Perigee and apogee of e = 0.85: a (1 -/+ e) less Earth's radius.
    const day = 86_400_000;
    const at = (m: number) => orbitAt([1, 0.85, 30, 0, 0, m], day, day).altKm;
    expect(at(0)).toBeCloseTo(42_241 * 0.15 - 6378, -2);
    expect(at(180)).toBeCloseTo(42_241 * 1.85 - 6378, -2);
    for (let m = 0; m < 180; m += 5) expect(at(m + 5), `climbing at ${m}`).toBeGreaterThan(at(m));
  });
});

describe('redrawDelay', () => {
  it('redraws slowly over the globe and faster zoomed in, within limits', () => {
    expect(redrawDelay(0)).toBe(1000);
    expect(redrawDelay(2)).toBeGreaterThan(redrawDelay(4));
    expect(redrawDelay(7)).toBe(33);
  });
});
