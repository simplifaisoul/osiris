/**
 * OSIRIS, 3D flights: the plain maths and parsing behind the /flights3d page.
 * No browser or three.js here, so it can be tested on its own.
 */

export interface Place { name: string; lat: number; lng: number }

export const PLACES: Place[] = [
  { name: 'New York', lat: 40.64, lng: -73.78 },
  { name: 'London', lat: 51.47, lng: -0.45 },
  { name: 'Dubai', lat: 25.25, lng: 55.36 },
  { name: 'Tokyo', lat: 35.55, lng: 139.78 },
  { name: 'Los Angeles', lat: 33.94, lng: -118.41 },
  { name: 'Singapore', lat: 1.36, lng: 103.99 },
];

export const KNOT = 0.514444;

/** One aircraft as the page needs it. `at` is when the position was received (ms, performance.now()). */
export interface Fix {
  id: string;
  callsign: string;
  type: string;
  heli: boolean;
  lat: number;
  lng: number;
  /** Metres. */
  alt: number;
  /** Degrees clockwise from north. */
  heading: number;
  speedMs: number;
  kts: number | null;
  at: number;
}

/** Metres east and north of a centre, on a flat plane (fine within a few hundred km). */
export function enu(lat0: number, lng0: number, lat: number, lng: number): { x: number; n: number } {
  let dl = lng - lng0;
  if (dl > 180) dl -= 360;
  else if (dl < -180) dl += 360;
  return { x: dl * Math.cos((lat0 * Math.PI) / 180) * 111_320, n: (lat - lat0) * 110_540 };
}

/** The airborne aircraft in an /api/flights payload. */
export function readFixes(payload: unknown, at: number): Fix[] {
  const out: Fix[] = [];
  if (!payload || typeof payload !== 'object') return out;
  const j = payload as Record<string, unknown>;
  for (const key of ['commercial_flights', 'private_flights', 'private_jets', 'military_flights']) {
    const list = j[key];
    if (!Array.isArray(list)) continue;
    for (const raw of list) {
      if (!raw || typeof raw !== 'object') continue;
      const f = raw as Record<string, unknown>;
      if (typeof f.lat !== 'number' || typeof f.lng !== 'number' || f.grounded === true) continue;
      const callsign = typeof f.callsign === 'string' ? f.callsign : '';
      const id = typeof f.icao24 === 'string' && f.icao24 ? f.icao24 : callsign;
      if (!id) continue;
      const kts = typeof f.speed_knots === 'number' ? f.speed_knots : null;
      out.push({
        id,
        callsign: callsign || id,
        type: typeof f.model === 'string' ? f.model : '',
        heli: f.aircraft_category === 'heli',
        lat: f.lat,
        lng: f.lng,
        alt: typeof f.alt === 'number' ? f.alt : 0,
        heading: typeof f.heading === 'number' ? f.heading : 0,
        speedMs: (kts ?? 0) * KNOT,
        kts,
        at,
      });
    }
  }
  return out;
}

/** The middle of the busiest 1.5-degree patch of sky, or null when nowhere has a few aircraft. */
export function busiest(fixes: Fix[]): Place | null {
  const cells = new Map<string, Fix[]>();
  for (const f of fixes) {
    const key = `${Math.floor(f.lat / 1.5)},${Math.floor(f.lng / 1.5)}`;
    const cell = cells.get(key);
    if (cell) cell.push(f);
    else cells.set(key, [f]);
  }
  let best: Fix[] = [];
  for (const cell of cells.values()) if (cell.length > best.length) best = cell;
  if (best.length < 3) return null;
  const lat = best.reduce((s, f) => s + f.lat, 0) / best.length;
  const lng = best.reduce((s, f) => s + f.lng, 0) / best.length;
  return { name: 'Busiest area', lat, lng };
}

/**
 * The yaw (radians about three.js's Y axis) that turns a model whose nose
 * points toward -X so it flies toward `heading` (degrees clockwise from north)
 * in a scene where +X is east and -Z is north.
 */
export function yawFor(heading: number, flip = false): number {
  return -(heading * Math.PI) / 180 - Math.PI / 2 + (flip ? Math.PI : 0);
}

export interface TypeEntry { name: string; length: number }

/** The model and real length for an ICAO type, from the fleet's types.json. */
export function modelFor(
  type: string,
  heli: boolean,
  table: { aircraft: Record<string, [string, number]>; helicopters: Record<string, [string, number]> },
): { heli: boolean; name: string; length: number } {
  const t = type.toUpperCase();
  const isHeli = heli || Object.prototype.hasOwnProperty.call(table.helicopters, t);
  const hit = isHeli ? table.helicopters[t] : table.aircraft[t];
  if (Array.isArray(hit) && typeof hit[0] === 'string' && typeof hit[1] === 'number') {
    return { heli: isHeli, name: hit[0], length: hit[1] };
  }
  return isHeli ? { heli: true, name: 'generic_heli', length: 11 } : { heli: false, name: 'generic_plane', length: 36 };
}
