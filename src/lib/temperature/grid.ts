import { isLand, type LandPoly } from './land';

/**
 * OSIRIS — Temperature layer: pure grid + classification helpers.
 * No I/O, so they can be unit-tested without network or filesystem.
 */

export interface GridPoint {
  lat: number;
  lng: number;
}

export type Kind = 'ocean' | 'land';

export interface ClassifiedPoint extends GridPoint {
  kind: Kind;
}

/** Latitude bound: poles excluded (no meaningful SST, sparse land data). */
export const LAT_LIMIT = 80;

/**
 * Build a global lat/lng grid at `step` degrees.
 * lat spans [-LAT_LIMIT, +LAT_LIMIT]; lng spans [-180, 180).
 */
export function buildGrid(step: number): GridPoint[] {
  if (!(step > 0)) throw new Error(`grid step must be > 0, got ${step}`);
  const points: GridPoint[] = [];
  for (let lat = -LAT_LIMIT; lat <= LAT_LIMIT + 1e-9; lat += step) {
    for (let lng = -180; lng < 180 - 1e-9; lng += step) {
      points.push({ lat: round(lat), lng: round(lng) });
    }
  }
  return points;
}

/** Tag each point as land or ocean. */
export function classifyPoints(points: GridPoint[], land: LandPoly[]): ClassifiedPoint[] {
  return points.map((p) => ({ ...p, kind: isLand(p.lng, p.lat, land) ? 'land' : 'ocean' }));
}

/** Split an array into chunks of at most `size`. */
export function chunk<T>(arr: T[], size: number): T[][] {
  if (size <= 0) throw new Error('chunk size must be > 0');
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

function round(n: number): number {
  return Math.round(n * 1000) / 1000;
}
