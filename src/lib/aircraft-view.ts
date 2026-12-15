import { travel } from './aircraft-live';

/**
 * OSIRIS — flying with the selected aircraft
 *
 * The selected-aircraft card knows where its aircraft is each second. The 3D
 * and cockpit views need that position, but the card and the map controller
 * are separate components, so this module is the line between them: the card
 * publishes where the aircraft is, the controller reads it and moves the
 * camera, and the view mode (map, 3D, cockpit) lives here so the card's
 * buttons and the controller agree.
 *
 * It also holds the camera maths, which is pure and tested. MapLibre's camera
 * is described by a centre on the ground, a zoom, a bearing and a pitch, not
 * by "a point in the air looking this way", so placing the camera at a given
 * height means working out the centre and zoom that put it there.
 */

export type ViewMode = 'off' | 'chase' | 'cockpit';

/** What the card publishes about the aircraft, once a second. */
export interface AircraftViewState {
  icao24: string;
  callsign: string;
  lng: number;
  lat: number;
  /** Metres above sea level; 0 on the ground. */
  altM: number;
  trackDeg: number | null;
  gsKt: number | null;
  vertRateFpm: number | null;
  onGround: boolean;
  typeCode: string | null;
  helicopter: boolean;
  /** Whether the position comes from a live fix rather than the feed's snapshot. */
  live: boolean;
  /** performance.now() when this was published, so the position can be carried on from it. */
  receivedAt: number;
}

/** Where the aircraft is at an instant. */
export interface AircraftPose {
  lng: number;
  lat: number;
  altM: number;
  headingDeg: number;
}

/** A MapLibre camera: a ground point, a zoom, a bearing and a pitch (0 straight down, 90 the horizon). */
export interface CameraPlan {
  center: { lng: number; lat: number };
  zoom: number;
  bearing: number;
  pitch: number;
}

/**
 * How much larger than life the 3D model is drawn. A 40 m airliner seen from
 * a camera a kilometre away is a speck; at ten times its size it is a plane.
 */
export const MODEL_SCALE = 10;

const DEG = Math.PI / 180;
const KT_TO_MS = 1852 / 3600;
const FT_TO_M = 0.3048;
const EARTH_CIRCUMFERENCE_M = 40_075_016.686;
/** MapLibre's world is 512 px wide at zoom 0. */
const TILE_SIZE = 512;
/** MapLibre puts the camera 1.5 viewport heights from its centre point (a 36.87° field of view). */
const CAMERA_DISTANCE_PER_HEIGHT = 1.5;
/** The map is built with maxPitch 85, so the view never looks more level than 5° below the horizon. */
export const MAX_PITCH_DEG = 85;
const MIN_ZOOM = 1.5;
const MAX_ZOOM = 22;
const MIN_CAMERA_ALT_M = 3;
/** The pilot's eyes above the aircraft's reported position. */
const COCKPIT_EYE_M = 3;
/** How long a published position is carried on from before it is held. */
const MAX_CARRY_S = 8;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

// ── View mode ───────────────────────────────────────────────────────────────

let mode: ViewMode = 'off';
const modeListeners = new Set<() => void>();

export const getViewMode = (): ViewMode => mode;

export function subscribeViewMode(listener: () => void): () => void {
  modeListeners.add(listener);
  return () => { modeListeners.delete(listener); };
}

export function setViewMode(next: ViewMode): void {
  if (next === mode) return;
  mode = next;
  modeListeners.forEach(l => l());
}

// ── The aircraft's position ─────────────────────────────────────────────────
// Kept apart from the mode: the position changes every second, and anything
// that re-rendered on it while also publishing it would loop.

let latest: AircraftViewState | null = null;
const stateListeners = new Set<(s: AircraftViewState | null) => void>();

export const getAircraftView = (): AircraftViewState | null => latest;

export function subscribeAircraftView(listener: (s: AircraftViewState | null) => void): () => void {
  stateListeners.add(listener);
  return () => { stateListeners.delete(listener); };
}

/** The card's aircraft now; null when the card goes. */
export function publishAircraftView(next: Omit<AircraftViewState, 'receivedAt'> | null): void {
  latest = next ? { ...next, receivedAt: performance.now() } : null;
  stateListeners.forEach(l => l(latest));
}

// ── Maths ───────────────────────────────────────────────────────────────────

/** The aircraft at `nowMs` (performance.now() time), carried on from its last published position. */
export function poseAt(s: AircraftViewState, nowMs: number): AircraftPose {
  const dt = clamp((nowMs - s.receivedAt) / 1000, 0, MAX_CARRY_S);
  let { lat, lng } = s;
  if (!s.onGround && s.gsKt !== null && s.gsKt > 0 && s.trackDeg !== null) {
    ({ lat, lng } = travel(s.lat, s.lng, s.trackDeg, s.gsKt * KT_TO_MS * dt));
  }
  const climbMs = ((s.vertRateFpm ?? 0) * FT_TO_M) / 60;
  return {
    lng, lat,
    altM: s.onGround ? 0 : Math.max(0, s.altM + climbMs * dt),
    headingDeg: s.trackDeg ?? 0,
  };
}

/** The angle of the flight path above (+) or below (−) the horizon, degrees. */
export function flightPathDeg(s: AircraftViewState): number {
  if (s.onGround || s.gsKt === null || s.gsKt < 20 || s.vertRateFpm === null) return 0;
  const gs = s.gsKt * KT_TO_MS;
  const climb = (s.vertRateFpm * FT_TO_M) / 60;
  return clamp(Math.atan2(climb, gs) / DEG, -12, 12);
}

/**
 * The MapLibre camera that sits at (lng, lat), `altM` above sea level, looking
 * along `bearingDeg` at `pitchDeg` from straight down.
 *
 * MapLibre puts its camera `1.5 × viewport height` pixels from the ground
 * point it is centred on, along the view direction. So a camera at height A
 * with pitch p is A / cos(p) from its centre, and the centre lies A·tan(p)
 * ahead of it on the ground; the zoom is the one at which that distance in
 * metres is 1.5 viewport heights in pixels. `groundM` is the terrain under the
 * centre when terrain is on: MapLibre measures the camera from there.
 */
export function planCamera(o: {
  lng: number; lat: number; altM: number; bearingDeg: number; pitchDeg: number; viewportH: number; groundM?: number;
}): CameraPlan {
  const pitch = clamp(o.pitchDeg, 0, MAX_PITCH_DEG);
  const alt = Math.max(o.altM - (o.groundM ?? 0), MIN_CAMERA_ALT_M);
  const distM = alt / Math.cos(pitch * DEG);
  const distPx = CAMERA_DISTANCE_PER_HEIGHT * Math.max(o.viewportH, 200);
  const zoom = Math.log2((distPx * EARTH_CIRCUMFERENCE_M * Math.cos(o.lat * DEG)) / (TILE_SIZE * distM));
  return {
    center: travel(o.lat, o.lng, o.bearingDeg, distM * Math.sin(pitch * DEG)),
    zoom: clamp(zoom, MIN_ZOOM, MAX_ZOOM),
    bearing: ((o.bearingDeg % 360) + 360) % 360,
    pitch,
  };
}

/**
 * Cockpit: the camera at the aircraft, looking along its heading and a little
 * below the horizon. The feed has no pitch or roll, so the view is level, tilted
 * with the flight path: nose up in a climb, down in a descent.
 */
export function cockpitPlan(pose: AircraftPose, pathDeg: number, viewportH: number, groundM = 0): CameraPlan {
  const lookDown = clamp(7 - pathDeg, 1, 25);
  return planCamera({
    lng: pose.lng, lat: pose.lat, altM: pose.altM + COCKPIT_EYE_M,
    bearingDeg: pose.headingDeg, pitchDeg: 90 - lookDown, viewportH, groundM,
  });
}

/**
 * 3D: the camera behind and above the aircraft, looking at it. `lengthVisM` is
 * the model's drawn length; the camera keeps three lengths back, and at least
 * 7% of the altitude, since MapLibre clips anything nearer than about 4.5% of it.
 */
export function chasePlan(pose: AircraftPose, lengthVisM: number, viewportH: number, groundM = 0): CameraPlan {
  const back = Math.max(3 * lengthVisM, 0.07 * Math.max(pose.altM, 300));
  const up = Math.max(0.9 * lengthVisM, 0.3 * back);
  const cam = travel(pose.lat, pose.lng, pose.headingDeg + 180, back);
  const lookDown = Math.atan2(up, back) / DEG;
  return planCamera({
    lng: cam.lng, lat: cam.lat, altM: pose.altM + up,
    bearingDeg: pose.headingDeg, pitchDeg: 90 - lookDown, viewportH, groundM,
  });
}

// ── Smoothing and blending ──────────────────────────────────────────────────

/** How quickly the drawn aircraft closes on the published one, per second. */
const SMOOTH_RATE = 3;

const wrap180 = (deg: number) => ((((deg + 180) % 360) + 360) % 360) - 180;

/** `a` moved a fraction `t` of the way round to `b`, by the shorter way; degrees. */
export function lerpAngleDeg(a: number, b: number, t: number): number {
  return a + wrap180(b - a) * t;
}

/**
 * The drawn aircraft eased toward the published one. A live fix can land a few
 * hundred metres from where the aircraft was carried to; closing on it over a
 * third of a second or so keeps the camera from jerking.
 */
export function approachPose(from: AircraftPose | null, to: AircraftPose, dtS: number): AircraftPose {
  if (!from) return to;
  const k = 1 - Math.exp(-Math.max(0, dtS) * SMOOTH_RATE);
  return {
    lng: from.lng + wrap180(to.lng - from.lng) * k,
    lat: from.lat + (to.lat - from.lat) * k,
    altM: from.altM + (to.altM - from.altM) * k,
    headingDeg: ((lerpAngleDeg(from.headingDeg, to.headingDeg, k) % 360) + 360) % 360,
  };
}

/** A camera `t` (0..1) of the way from `a` to `b`, for flying in from wherever the map was. */
export function blendPlans(a: CameraPlan, b: CameraPlan, t: number): CameraPlan {
  return {
    center: {
      lng: a.center.lng + wrap180(b.center.lng - a.center.lng) * t,
      lat: a.center.lat + (b.center.lat - a.center.lat) * t,
    },
    zoom: a.zoom + (b.zoom - a.zoom) * t,
    bearing: ((lerpAngleDeg(a.bearing, b.bearing, t) % 360) + 360) % 360,
    pitch: a.pitch + (b.pitch - a.pitch) * t,
  };
}

/**
 * The rotation about the vertical that turns a model's nose (+X) onto
 * `headingDeg`, in the frame the 3D layer draws in: X east, Y up, Z south.
 * three.js's rotation.y of θ takes +X to (cos θ, 0, −sin θ).
 */
export const yawForHeading = (headingDeg: number): number => Math.PI / 2 - headingDeg * DEG;
