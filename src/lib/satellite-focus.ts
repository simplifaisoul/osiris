import { MercatorCoordinate } from 'maplibre-gl';
import { orbitAt, type OrbitElements } from './satellite-motion';
import { baseFovDeg, footprintKm } from './satellite-view';

/**
 * OSIRIS — what is drawn around the selected satellite
 *
 * A dashed circle on the ground, four lines from the satellite down to it, and
 * the orbit it is on. The circle is the ground in the picture on the
 * satellite's card at 1x: a 60° lens from a low orbit, the whole visible Earth
 * from a high one (satellite-view.ts). It is not the reach of the satellite's
 * own instruments, which the catalogue does not carry.
 *
 * Only the geometry is made here, as flat arrays in the terms the satellite
 * layer draws in: mercator x, y and display elevation in metres.
 */

export interface GroundPoint { lng: number; lat: number }
/** The elevation a height in km is drawn at, metres: displayElevation() at the layer's exaggeration. */
type Elevation = (altKm: number) => number;

const RAD = Math.PI / 180;
const EARTH_RADIUS_KM = 6371.0088;

/** Floats per line segment: both ends (x, y, elevation), the dash count at each, width in px, opacity. */
export const LINE_STRIDE = 10;
const RING_STEPS = 128;
const FILL_STEPS = 64;
/** Along each of the four lines: they curve for a high orbit, and the part behind the planet is hidden. */
const RAY_STEPS = 40;
export const TRACK_STEPS = 720;

/** The point `km` from `from` along a bearing. */
export function destination(from: GroundPoint, bearingDeg: number, km: number): GroundPoint {
  const d = km / EARTH_RADIUS_KM;
  const lat = from.lat * RAD, b = bearingDeg * RAD;
  const s = Math.sin(lat) * Math.cos(d) + Math.cos(lat) * Math.sin(d) * Math.cos(b);
  const lng = from.lng * RAD + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(lat), Math.cos(d) - Math.sin(lat) * s);
  return { lng: ((((lng / RAD + 180) % 360) + 360) % 360) - 180, lat: Math.asin(Math.min(1, Math.max(-1, s))) / RAD };
}

/** The circle's radius along the ground, km, for a satellite at a height. */
export const circleRadiusKm = (altKm: number) => footprintKm(altKm, baseFovDeg(altKm)) / 2;

/** Which way a satellite is travelling over the ground; north for one that holds its station. */
export function headingDeg(orbit: OrbitElements | undefined, epochMs: number, ms: number): number {
  if (!orbit) return 0;
  const a = orbitAt(orbit, epochMs, ms), b = orbitAt(orbit, epochMs, ms + 10_000);
  const dLng = (b.lng - a.lng) * RAD, la = a.lat * RAD, lb = b.lat * RAD;
  const y = Math.sin(dLng) * Math.cos(lb);
  const x = Math.cos(la) * Math.sin(lb) - Math.sin(la) * Math.cos(lb) * Math.cos(dLng);
  return Math.hypot(x, y) * EARTH_RADIUS_KM < 1 ? 0 : Math.atan2(y, x) / RAD;
}

const mercator = (p: GroundPoint): [number, number] => {
  // Mercator has no poles.
  const m = MercatorCoordinate.fromLngLat({ lng: p.lng, lat: Math.min(89.9, Math.max(-89.9, p.lat)) });
  return [m.x, m.y];
};

/**
 * How many dashes go round the circle. It only doubles or halves, so they
 * neither crawl as the satellite moves nor change length by much on screen.
 */
export function dashCount(radiusKm: number, latDeg: number, zoom: number): number {
  const pxPerKm = (512 * 2 ** zoom) / (40075 * Math.max(0.1, Math.cos(latDeg * RAD)));
  const around = 2 * Math.PI * Math.sin(Math.min(radiusKm / EARTH_RADIUS_KM, Math.PI / 2)) * EARTH_RADIUS_KM;
  return 2 ** Math.min(9, Math.max(4, Math.round(Math.log2((around * pxPerKm) / 9))));
}

/** The dashed circle and the four lines down to it, ahead, behind and to each side. */
export function focusLines(at: GroundPoint & { altKm: number }, heading: number, zoom: number, elevation: Elevation): Float32Array<ArrayBuffer> {
  const radius = circleRadiusKm(at.altKm);
  const out = new Float32Array((RING_STEPS + 4 * RAY_STEPS) * LINE_STRIDE);
  let o = 0;
  const line = (from: number[], to: number[], dashes: [number, number], width: number, opacity: number) => {
    out.set([...from, ...to, ...dashes, width, opacity], o);
    o += LINE_STRIDE;
  };
  const top = elevation(at.altKm);
  for (let r = 0; r < 4; r++) {
    // Down and outward together: straight for a low orbit, and over the curve of the Earth for a high one.
    const point = (k: number) => [...mercator(destination(at, heading + r * 90, (radius * k) / RAY_STEPS)), top * (1 - k / RAY_STEPS)];
    for (let k = 0; k < RAY_STEPS; k++) line(point(k), point(k + 1), [0, 0], 1, 0.75);
  }
  const dashes = dashCount(radius, at.lat, zoom);
  const ring = Array.from({ length: RING_STEPS + 1 }, (_, k) => [...mercator(destination(at, heading + (k * 360) / RING_STEPS, radius)), 0]);
  for (let k = 0; k < RING_STEPS; k++) {
    line(ring[k], ring[k + 1], [(k * dashes) / RING_STEPS, ((k + 1) * dashes) / RING_STEPS], 1.6, 0.95);
  }
  return out;
}

/** The ground inside the circle as triangles (x, y per corner), in rings so a wide one follows the Earth's curve. */
export function focusFill(at: GroundPoint & { altKm: number }): Float32Array<ArrayBuffer> {
  const radius = circleRadiusKm(at.altKm);
  const rings = Math.ceil(radius / 900);
  const grid = Array.from({ length: rings + 1 }, (_, r) =>
    Array.from({ length: FILL_STEPS + 1 }, (_, k) => mercator(destination(at, (k * 360) / FILL_STEPS, (radius * r) / rings))));
  const out: number[] = [];
  for (let r = 0; r < rings; r++) {
    for (let k = 0; k < FILL_STEPS; k++) {
      const [a, b, c, d] = [grid[r][k], grid[r + 1][k], grid[r + 1][k + 1], grid[r][k + 1]];
      out.push(...a, ...b, ...c);
      if (r > 0) out.push(...a, ...c, ...d);
    }
  }
  return new Float32Array(out);
}

/** One whole orbit, half behind the satellite and half ahead, fading with distance from it. */
export function orbitTrack(orbit: OrbitElements, epochMs: number, ms: number, elevation: Elevation): Float32Array<ArrayBuffer> {
  const period = 86_400_000 / orbit[0];
  const points = Array.from({ length: TRACK_STEPS + 1 }, (_, k) => {
    const p = orbitAt(orbit, epochMs, ms + period * (k / TRACK_STEPS - 0.5));
    return [...mercator(p), elevation(p.altKm)];
  });
  const out = new Float32Array(TRACK_STEPS * LINE_STRIDE);
  for (let k = 0; k < TRACK_STEPS; k++) {
    const away = Math.abs(k / TRACK_STEPS - 0.5) * 2;
    out.set([...points[k], ...points[k + 1], 0, 0, 1.8, 0.9 - 0.6 * away], k * LINE_STRIDE);
  }
  return out;
}
