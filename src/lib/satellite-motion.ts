/**
 * OSIRIS — every satellite where it is now
 *
 * The catalogue reaches the page once per visit, so a satellite drawn at the
 * position it carries stays where it was when the page loaded. Each row
 * therefore also carries its orbit: SGP4's mean elements at the moment the
 * answer was built. From those and the clock the position at any later moment
 * follows, with no further requests: a Kepler orbit whose plane, perigee and
 * phase drift at the steady rate Earth's oblateness (J2) gives them.
 *
 * It is worked out in the vertex shader, one satellite per instance, so moving
 * nineteen thousand of them takes no time on the page's own thread. orbitAt()
 * is the same maths for the few places that need one satellite's position in
 * JavaScript, and it is what the tests hold against SGP4: about 10 km off,
 * steady for hours, which is where the satellite was a second or so earlier.
 * The card's figures still come from SGP4 on the server (satellite-live.ts).
 */

/**
 * SGP4 mean elements: [mean motion rev/day, eccentricity, inclination°,
 * right ascension of the ascending node°, argument of perigee°, mean anomaly°].
 */
export type OrbitElements = [number, number, number, number, number, number];

const TAU = 2 * Math.PI;
const RAD = Math.PI / 180;
// SGP4's own constants (WGS72), since the elements are SGP4's.
const RE_KM = 6378.135;
const J2 = 0.001082616;
/** sqrt(GM) in Earth radii^1.5 per minute. */
const XKE = 60 / Math.sqrt(RE_KM ** 3 / 398600.8);
/** Earth's flattening: geodetic latitude and height differ from the geocentric ones by it. */
const FLATTENING = 1 / 298.257;
/** Newton steps for Kepler's equation; enough at the catalogue's highest eccentricity (0.85). */
const KEPLER_STEPS = 6;

/** Earth's rotation angle (Greenwich mean sidereal time) at `ms`, radians in [0, 2π). */
export function earthAngle(ms: number): number {
  const days = ms / 86_400_000 - 10957.5; // since J2000
  const deg = 280.46061837 + 360.98564736629 * days;
  return (((deg % 360) + 360) % 360) * RAD;
}

/** Where a satellite is at `ms`, from its elements at `epochMs`. */
export function orbitAt(orbit: OrbitElements, epochMs: number, ms: number): { lng: number; lat: number; altKm: number } {
  const n = (orbit[0] * TAU) / 1440;
  const e = orbit[1];
  const [i, node0, perigee0, m0] = [orbit[2] * RAD, orbit[3] * RAD, orbit[4] * RAD, orbit[5] * RAD];
  const dt = (ms - epochMs) / 60_000;

  const a = (XKE / n) ** (2 / 3);
  const p = a * (1 - e * e);
  const b = Math.sqrt(1 - e * e);
  const c = Math.cos(i);
  const k = (0.75 * J2 * n) / (p * p);
  const node = node0 - 2 * k * c * dt;
  const perigee = perigee0 + k * (5 * c * c - 1) * dt;
  let m = (m0 + (n + k * b * (3 * c * c - 1)) * dt) % TAU;
  if (m > Math.PI) m -= TAU;
  else if (m < -Math.PI) m += TAU;

  let E = m + 0.85 * e * Math.sign(m);
  for (let s = 0; s < KEPLER_STEPS; s++) E -= (E - e * Math.sin(E) - m) / (1 - e * Math.cos(E));
  const r = a * (1 - e * Math.cos(E));
  const u = perigee + Math.atan2(b * Math.sin(E), Math.cos(E) - e);

  const phi = Math.asin(Math.sin(i) * Math.sin(u));
  const lambda = node + Math.atan2(c * Math.sin(u), Math.cos(u)) - earthAngle(ms);
  const s = Math.sin(phi);
  return {
    lng: ((((lambda / RAD + 180) % 360) + 360) % 360) - 180,
    lat: (phi + (FLATTENING * Math.sin(2 * phi)) / r) / RAD,
    altKm: RE_KM * (r - 1 + FLATTENING * s * s),
  };
}

/** The elements as the shader takes them: radians, and radians per minute. */
export function packOrbitElements(out: Float32Array, o: number, orbit: OrbitElements): void {
  out[o] = (orbit[0] * TAU) / 1440;
  out[o + 1] = orbit[1];
  for (let k = 2; k < 6; k++) out[o + k] = orbit[k] * RAD;
}

const float = (v: number) => v.toExponential(9);

/**
 * orbitAt() in GLSL. `shape` is mean motion, eccentricity and inclination;
 * `angles` is node, perigee and mean anomaly. Returns mercator x, y in [0, 1]
 * and height in km.
 */
export const ORBIT_GLSL = `
uniform float u_minutes;     // since the elements' epoch
uniform float u_earth_angle; // Greenwich sidereal angle now
vec3 orbitNow(vec3 shape, vec3 angles) {
  const float PI = 3.141592654;
  float n = shape.x, e = shape.y;
  float a = pow(${float(XKE)} / n, 2.0 / 3.0);
  float p = a * (1.0 - e * e);
  float b = sqrt(1.0 - e * e);
  float c = cos(shape.z);
  float k = ${float(0.75 * J2)} * n / (p * p);
  float node = angles.x - 2.0 * k * c * u_minutes;
  float perigee = angles.y + k * (5.0 * c * c - 1.0) * u_minutes;
  float m = mod(angles.z + (n + k * b * (3.0 * c * c - 1.0)) * u_minutes + PI, 2.0 * PI) - PI;

  float E = m + 0.85 * e * sign(m);
  for (int s = 0; s < ${KEPLER_STEPS}; s++) E -= (E - e * sin(E) - m) / (1.0 - e * cos(E));
  float r = a * (1.0 - e * cos(E));
  float u = perigee + atan(b * sin(E), cos(E) - e);

  float s = clamp(sin(shape.z) * sin(u), -1.0, 1.0);
  float phi = asin(s);
  float lambda = node + atan(c * sin(u), cos(u)) - u_earth_angle;
  phi += ${float(FLATTENING)} * sin(2.0 * phi) / r;
  // Mercator has no poles: a degree's thousandth short of them is close enough.
  phi = clamp(phi, -1.570779, 1.570779);
  return vec3(
    fract(lambda / (2.0 * PI) + 0.5),
    0.5 - log(tan(PI / 4.0 + phi / 2.0)) / (2.0 * PI),
    ${float(RE_KM)} * (r - 1.0 + ${float(FLATTENING)} * s * s));
}`;

/**
 * How long until the satellites are worth drawing again, ms.
 *
 * A redraw is the whole map's, so it is asked for only once the quickest
 * satellite has moved about a quarter of a pixel: twice a second or less over
 * the whole globe, up to thirty times zoomed in.
 */
export function redrawDelay(zoom: number): number {
  return Math.min(1000, Math.max(33, 2200 / 2 ** zoom));
}
