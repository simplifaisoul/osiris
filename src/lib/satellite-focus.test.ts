import { describe, expect, it } from 'vitest';
import { MercatorCoordinate } from 'maplibre-gl';
import { circleRadiusKm, dashCount, destination, focusFill, focusLines, headingDeg, LINE_STRIDE, orbitTrack, TRACK_STEPS } from './satellite-focus';
import { orbitAt, type OrbitElements } from './satellite-motion';

// An ISS-like orbit, a polar one and a geostationary one.
const ISS: OrbitElements = [15.5, 0.0005, 51.64, 120, 80, 200];
const POLAR: OrbitElements = [15.2, 0.001, 97.5, 40, 90, 10];
const GEO: OrbitElements = [1.00274, 0.0001, 0.02, 90, 0, 30];
const T = Date.UTC(2026, 11, 31);
const metres = (km: number) => km * 1000;

const lngLat = (x: number, y: number) => { const p = new MercatorCoordinate(x, y).toLngLat(); return { lng: p.lng, lat: p.lat }; };
const apartKm = (a: { lng: number; lat: number }, b: { lng: number; lat: number }) => {
  const r = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lng - a.lng) * r) / 2) ** 2;
  return 2 * 6371.0088 * Math.asin(Math.sqrt(h));
};
/** The segments of `lines`, as arrays of their floats. */
const segments = (lines: Float32Array) => Array.from({ length: lines.length / LINE_STRIDE }, (_, k) => lines.slice(k * LINE_STRIDE, (k + 1) * LINE_STRIDE));
const dashed = (s: Float32Array) => s[7] > 0;

describe('the circle', () => {
  it('is the ground the card shows at 1x: a 60° lens low down, the whole visible Earth from geostationary height', () => {
    expect(circleRadiusKm(514)).toBeGreaterThan(290);
    expect(circleRadiusKm(514)).toBeLessThan(320);
    expect(circleRadiusKm(35786) / 111.19).toBeCloseTo(81.3, 0);
  });

  it('runs at one distance all the way round, closes, and lies on the ground', () => {
    for (const at of [{ lng: 139, lat: 39.5, altKm: 514 }, { lng: 179.5, lat: -10, altKm: 700 }, { lng: 20, lat: 88, altKm: 600 }]) {
      const ring = segments(focusLines(at, 30, 4, metres)).filter(dashed);
      for (const s of ring) {
        expect(s[2]).toBe(0);
        expect(Math.abs(apartKm(at, lngLat(s[0], s[1])) - circleRadiusKm(at.altKm))).toBeLessThan(1);
      }
      expect(Math.abs(ring[0][0] - ring.at(-1)![3])).toBeLessThan(1e-6);
      // A whole number of dashes, or the last one would be cut short.
      expect(Number.isInteger(ring.at(-1)![7])).toBe(true);
    }
  });

  it('is filled to its edge and no further', () => {
    for (const altKm of [514, 20200, 35786]) {
      const at = { lng: 10, lat: 5, altKm };
      const fill = focusFill(at);
      let far = 0;
      for (let i = 0; i < fill.length; i += 2) far = Math.max(far, apartKm(at, lngLat(fill[i], fill[i + 1])));
      expect(far / circleRadiusKm(altKm)).toBeCloseTo(1, 3);
      expect(fill.every(Number.isFinite)).toBe(true);
    }
  });

  it('keeps its dashes about the same length on screen at every zoom', () => {
    for (let zoom = 2; zoom <= 7; zoom += 0.5) {
      const px = (2 * Math.PI * 306 * 512 * 2 ** zoom) / (40075 * Math.cos((40 * Math.PI) / 180)) / dashCount(306, 40, zoom);
      expect(px).toBeLessThan(13);
      if (zoom >= 3) expect(px).toBeGreaterThan(6);
    }
  });
});

describe('the lines down to it', () => {
  it('leave the satellite, at its drawn height, and end on the circle', () => {
    const at = { lng: 139, lat: 39.5, altKm: 514 };
    const rays = segments(focusLines(at, 30, 4, metres)).filter(s => !dashed(s));
    const starts = rays.filter(s => s[2] === 514_000), ends = rays.filter(s => s[5] === 0);
    expect(starts).toHaveLength(4);
    expect(ends).toHaveLength(4);
    for (const s of starts) expect(apartKm(at, lngLat(s[0], s[1]))).toBeLessThan(0.1);
    for (const s of ends) expect(Math.abs(apartKm(at, lngLat(s[3], s[4])) - circleRadiusKm(514))).toBeLessThan(1);
    // The first points the way it is travelling.
    const ahead = destination(at, 30, circleRadiusKm(514));
    expect(apartKm(ahead, lngLat(ends[0][3], ends[0][4]))).toBeLessThan(1);
  });
});

describe('headingDeg', () => {
  it('is the direction the satellite moves in, and north for one that holds its station', () => {
    for (const orbit of [ISS, POLAR]) {
      const a = orbitAt(orbit, T, T), b = orbitAt(orbit, T, T + 30_000);
      const ahead = destination(a, headingDeg(orbit, T, T), apartKm(a, b));
      expect(apartKm(ahead, b)).toBeLessThan(5);
    }
    expect(headingDeg(GEO, T, T)).toBe(0);
    expect(headingDeg(undefined, T, T)).toBe(0);
  });
});

describe('orbitTrack', () => {
  it('passes through the satellite now and a minute from now', () => {
    for (const orbit of [ISS, POLAR, GEO]) {
      const track = segments(orbitTrack(orbit, T, T, metres));
      expect(track).toHaveLength(TRACK_STEPS);
      for (const later of [0, 60_000]) {
        const at = orbitAt(orbit, T, T + later);
        const nearest = Math.min(...track.map(s => apartKm(at, lngLat(s[0], s[1]))));
        expect(nearest).toBeLessThan(35); // half a step along it
      }
    }
  });
});
