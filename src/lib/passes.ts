/**
 * AEGIS MARTIN — when a satellite next rises over a place, and whether it can be seen.
 * Server only: satellite.js ships Node-aware WASM code, so it is kept out of the browser bundle.
 */
import { degreesToRadians, ecfToLookAngles, eciToEcf, gstime, propagate, twoline2satrec } from 'satellite.js';

export interface Pass {
  start: Date;
  end: Date;
  /** Highest point above the horizon, degrees, and the compass side it rises on. */
  maxElevation: number;
  from: string;
  /** Sunlit satellite over a dark sky at some point of the pass. */
  visible: boolean;
}

const RAD = Math.PI / 180;
const EARTH_KM = 6378.137;
const SIDES = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
export const compass = (deg: number) => SIDES[Math.round((((deg % 360) + 360) % 360) / 45) % 8];

/** Unit vector to the Sun in the inertial frame (good to about a degree). */
export function sunDirection(when: Date): { x: number; y: number; z: number } {
  const days = when.getTime() / 86_400_000 - 10957.5; // since 2000-01-01 12:00 UTC
  const anomaly = (357.529 + 0.98560028 * days) * RAD;
  const lambda = (280.459 + 0.98564736 * days + 1.915 * Math.sin(anomaly) + 0.02 * Math.sin(2 * anomaly)) * RAD;
  const tilt = (23.439 - 0.00000036 * days) * RAD;
  return { x: Math.cos(lambda), y: Math.cos(tilt) * Math.sin(lambda), z: Math.sin(tilt) * Math.sin(lambda) };
}

/** Passes above 10° in the next `hours`, soonest first. */
export function nextPasses(line1: string, line2: string, lat: number, lng: number, from = new Date(), hours = 48): Pass[] {
  const satrec = twoline2satrec(line1, line2);
  const observer = { latitude: degreesToRadians(lat), longitude: degreesToRadians(lng), height: 0 };
  const STEP = 20_000;
  const passes: Pass[] = [];
  let current: Pass | null = null;
  for (let t = from.getTime(); t <= from.getTime() + hours * 3_600_000; t += STEP) {
    const when = new Date(t);
    const eci = propagate(satrec, when)?.position;
    if (!eci || typeof eci === 'boolean') continue;
    const gmst = gstime(when);
    const look = ecfToLookAngles(observer, eciToEcf(eci, gmst));
    const elevation = look.elevation / RAD;
    if (elevation <= 0) {
      if (current && current.maxElevation >= 10) passes.push(current);
      current = null;
      continue;
    }
    current ??= { start: when, end: when, maxElevation: 0, from: compass(look.azimuth / RAD), visible: false };
    current.end = when;
    current.maxElevation = Math.max(current.maxElevation, Math.round(elevation));
    if (elevation >= 10 && !current.visible) {
      const sun = sunDirection(when);
      // The observer's zenith in the same frame: is the sky dark there?
      const theta = gmst + observer.longitude;
      const up = [Math.cos(observer.latitude) * Math.cos(theta), Math.cos(observer.latitude) * Math.sin(theta), Math.sin(observer.latitude)];
      const sunAltitude = Math.asin(up[0] * sun.x + up[1] * sun.y + up[2] * sun.z) / RAD;
      // Outside the Earth's shadow, taken as a cylinder behind it.
      const along = eci.x * sun.x + eci.y * sun.y + eci.z * sun.z;
      const off = Math.hypot(eci.x - along * sun.x, eci.y - along * sun.y, eci.z - along * sun.z);
      if (sunAltitude < -6 && (along > 0 || off > EARTH_KM)) current.visible = true;
    }
  }
  return passes;
}
