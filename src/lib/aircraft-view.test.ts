import { describe, it, expect } from 'vitest';
import {
  approachPose, blendPlans, CHASE_SCALE_MAX, CHASE_SCALE_MIN, chasePlan, clampLookPitch, cockpitPlan, dragLook, earthEdgeY, easeLook,
  flightPathDeg, lerpAngleDeg, LOOK_REST, lookKeyStep, lookReadout, nearbyContacts, planAltM, planCamera, poseAt, skyBackdrop,
  skyStrength, stepLook, VIEW_FOV_DEG, trafficTime, viewSky, wheelChaseScale, wrapLookYaw, yawForHeading,
  type AircraftPose, type AircraftViewState, type TrafficItem,
} from './aircraft-view';

const state = (over: Partial<AircraftViewState> = {}): AircraftViewState => ({
  icao24: '4bc88a', callsign: 'TEST1', lng: 10, lat: 50, altM: 10_000, trackDeg: 90, gsKt: 450,
  vertRateFpm: 0, onGround: false, typeCode: 'A20N', helicopter: false, live: true, receivedAt: 1000, ...over,
});
const pose = (over: Partial<AircraftPose> = {}): AircraftPose => ({ lng: 10, lat: 50, altM: 10_000, headingDeg: 90, ...over });

/** Metres per pixel at a zoom and latitude, as MapLibre has it. */
const mPerPx = (zoom: number, lat: number) => (40_075_016.686 * Math.cos((lat * Math.PI) / 180)) / (512 * 2 ** zoom);
const metresBetween = (a: { lng: number; lat: number }, b: { lng: number; lat: number }) => {
  const k = (Math.PI / 180) * 6_371_008.8;
  return Math.hypot((a.lng - b.lng) * k * Math.cos((a.lat * Math.PI) / 180), (a.lat - b.lat) * k);
};

describe('poseAt', () => {
  it('carries the aircraft on along its track', () => {
    const p = poseAt(state(), 1000 + 4000);
    // 450 kt for 4 s is 926 m east.
    expect(metresBetween(p, { lng: 10, lat: 50 })).toBeGreaterThan(900);
    expect(metresBetween(p, { lng: 10, lat: 50 })).toBeLessThan(950);
    expect(p.lng).toBeGreaterThan(10);
  });

  it('holds still after a long wait rather than guessing', () => {
    const a = poseAt(state(), 1000 + 8000);
    const b = poseAt(state(), 1000 + 60_000);
    expect(b.lng).toBeCloseTo(a.lng, 9);
  });

  it('climbs by the reported rate and never goes below the ground', () => {
    expect(poseAt(state({ vertRateFpm: 1200 }), 1000 + 5000).altM).toBeGreaterThan(10_000);
    expect(poseAt(state({ altM: 20, vertRateFpm: -3000 }), 1000 + 5000).altM).toBe(0);
  });

  it('does not move an aircraft on the ground', () => {
    const p = poseAt(state({ onGround: true, altM: 0 }), 1000 + 5000);
    expect(p.lng).toBe(10);
    expect(p.altM).toBe(0);
  });
});

describe('flightPathDeg', () => {
  it('is level when cruising and positive in a climb', () => {
    expect(flightPathDeg(state())).toBe(0);
    expect(flightPathDeg(state({ vertRateFpm: 2000 }))).toBeGreaterThan(2);
    expect(flightPathDeg(state({ vertRateFpm: -2000 }))).toBeLessThan(-2);
  });
  it('ignores slow speeds and the ground', () => {
    expect(flightPathDeg(state({ gsKt: 10, vertRateFpm: 2000 }))).toBe(0);
    expect(flightPathDeg(state({ onGround: true, vertRateFpm: 2000 }))).toBe(0);
  });
});

describe('planCamera', () => {
  it('puts MapLibre\'s camera at the requested height and ground distance', () => {
    const plan = planCamera({ lng: 10, lat: 50, altM: 3000, bearingDeg: 90, pitchDeg: 70, viewportH: 800 });
    // The camera sits 1.5 viewport heights from the centre, along the view direction.
    const dist = 1.5 * 800 * mPerPx(plan.zoom, 50);
    expect(dist * Math.cos((70 * Math.PI) / 180)).toBeCloseTo(3000, -1);
    expect(metresBetween(plan.center, { lng: 10, lat: 50 })).toBeCloseTo(dist * Math.sin((70 * Math.PI) / 180), -1);
    expect(plan.center.lng).toBeGreaterThan(10);
    expect(plan.bearing).toBe(90);
  });

  it('zooms out as the camera goes up', () => {
    const low = planCamera({ lng: 0, lat: 0, altM: 500, bearingDeg: 0, pitchDeg: 60, viewportH: 800 });
    const high = planCamera({ lng: 0, lat: 0, altM: 5000, bearingDeg: 0, pitchDeg: 60, viewportH: 800 });
    expect(low.zoom).toBeGreaterThan(high.zoom);
  });

  it('never tilts past the map\'s limit or zooms outside its range', () => {
    const p = planCamera({ lng: 0, lat: 0, altM: 1, bearingDeg: 725, pitchDeg: 120, viewportH: 800 });
    expect(p.pitch).toBe(85);
    expect(p.bearing).toBe(5);
    expect(p.zoom).toBeLessThanOrEqual(22);
  });
});

describe('cockpitPlan', () => {
  it('looks along the heading, a little below the horizon, from the aircraft', () => {
    const plan = cockpitPlan(pose(), 0, 800);
    expect(plan.bearing).toBe(90);
    expect(plan.pitch).toBeCloseTo(83, 5);
    // The camera is at the aircraft: the centre is ahead by altitude × tan(pitch).
    const cam = 1.5 * 800 * mPerPx(plan.zoom, 50);
    expect(cam * Math.cos((83 * Math.PI) / 180)).toBeCloseTo(10_003, -2);
  });

  it('tilts up in a climb and down in a descent', () => {
    expect(cockpitPlan(pose(), 8, 800).pitch).toBeGreaterThan(cockpitPlan(pose(), 0, 800).pitch);
    expect(cockpitPlan(pose(), -8, 800).pitch).toBeLessThan(cockpitPlan(pose(), 0, 800).pitch);
  });
});

describe('chasePlan', () => {
  it('looks at the aircraft from behind and above', () => {
    const plan = chasePlan(pose(), 376, 800);
    expect(plan.bearing).toBe(90);
    const cam = 1.5 * 800 * mPerPx(plan.zoom, 50);
    const altitude = cam * Math.cos((plan.pitch * Math.PI) / 180);
    expect(altitude).toBeGreaterThan(10_000);
    // The view axis meets the aircraft's height at the aircraft: back and up are in the ratio of the tilt.
    const back = 3 * 376;
    const up = altitude - 10_000;
    expect(Math.atan2(up, back)).toBeCloseTo((90 - plan.pitch) * (Math.PI / 180), 2);
  });

  it('keeps clear of the near clipping plane for a small aircraft high up', () => {
    const plan = chasePlan(pose({ altM: 12_000 }), 83, 800);
    const cam = 1.5 * 800 * mPerPx(plan.zoom, 50);
    const altitude = cam * Math.cos((plan.pitch * Math.PI) / 180);
    const back = (altitude - 12_000) / Math.tan((90 - plan.pitch) * (Math.PI / 180));
    expect(Math.hypot(back, altitude - 12_000)).toBeGreaterThan(0.07 * 12_000 * 0.99);
  });
});

describe('smoothing', () => {
  it('takes the shorter way round a compass', () => {
    expect(lerpAngleDeg(350, 10, 0.5)).toBeCloseTo(360, 6);
    expect(lerpAngleDeg(10, 350, 0.5)).toBeCloseTo(0, 6);
  });

  it('starts at the target, then closes on it without overshooting', () => {
    const target = pose({ lng: 10.01 });
    expect(approachPose(null, target, 0.016)).toBe(target);
    const next = approachPose(pose(), target, 0.1);
    expect(next.lng).toBeGreaterThan(10);
    expect(next.lng).toBeLessThan(10.01);
    expect(approachPose(pose(), target, 100).lng).toBeCloseTo(10.01, 6);
  });

  it('turns through north rather than the long way', () => {
    const next = approachPose(pose({ headingDeg: 350 }), pose({ headingDeg: 10 }), 100);
    expect(next.headingDeg).toBeCloseTo(10, 4);
  });

  it('blends two cameras end to end', () => {
    const a = { center: { lng: 0, lat: 0 }, zoom: 2, bearing: 350, pitch: 0 };
    const b = { center: { lng: 10, lat: 20 }, zoom: 12, bearing: 10, pitch: 80 };
    expect(blendPlans(a, b, 0)).toEqual({ ...a, bearing: 350 });
    expect(blendPlans(a, b, 1).zoom).toBe(12);
    expect(blendPlans(a, b, 0.5).bearing).toBeCloseTo(0, 6);
  });
});

describe('yawForHeading', () => {
  // three.js: rotation.y = θ takes the nose (+X) to (cos θ, 0, −sin θ), in a frame of east, up, south.
  const nose = (headingDeg: number) => {
    const t = yawForHeading(headingDeg);
    return { east: Math.cos(t), north: Math.sin(t) };
  };
  it('points the nose along the compass', () => {
    expect(nose(0).north).toBeCloseTo(1, 9);
    expect(nose(90).east).toBeCloseTo(1, 9);
    expect(nose(180).north).toBeCloseTo(-1, 9);
    expect(nose(270).east).toBeCloseTo(-1, 9);
  });
});

describe('looking around', () => {
  it('turns on the arrow keys, by 5° or by 45° with Shift', () => {
    expect(lookKeyStep('ArrowLeft')).toEqual({ axis: 'yaw', sign: -1, stepDeg: 5 });
    expect(lookKeyStep('ArrowUp', true)).toEqual({ axis: 'pitch', sign: 1, stepDeg: 45 });
    expect(lookKeyStep('a')).toBe(null);
  });

  it('steps along a grid of whole steps and wraps yaw', () => {
    let l = { yawDeg: 0, pitchDeg: 0 };
    l = stepLook(l, lookKeyStep('ArrowRight')!);
    expect(l.yawDeg).toBe(5);
    l = stepLook({ yawDeg: 177, pitchDeg: 0 }, lookKeyStep('ArrowRight')!);
    expect(l.yawDeg).toBe(180);
    l = stepLook(l, lookKeyStep('ArrowRight')!);
    expect(l.yawDeg).toBe(-175);
    expect(stepLook({ yawDeg: 3, pitchDeg: 0 }, lookKeyStep('ArrowLeft')!).yawDeg).toBe(0);
  });

  it('cannot look above the map\'s limit or past straight down', () => {
    expect(stepLook({ yawDeg: 0, pitchDeg: 5 }, lookKeyStep('ArrowUp')!).pitchDeg).toBe(5);
    expect(clampLookPitch(-500)).toBe(-80);
    expect(wrapLookYaw(540)).toBe(180);
    expect(wrapLookYaw(NaN)).toBe(0);
  });

  it('eases toward the target the shorter way and lands on it', () => {
    const mid = easeLook({ yawDeg: 170, pitchDeg: 0 }, { yawDeg: -170, pitchDeg: 0 }, 60);
    // Through 180°, not the long way round through 0°.
    const moved = wrapLookYaw(mid.yawDeg - 170);
    expect(moved).toBeGreaterThan(0);
    expect(moved).toBeLessThan(20);
    expect(easeLook({ yawDeg: 0, pitchDeg: 0 }, { yawDeg: 45, pitchDeg: -10 }, 5000)).toEqual({ yawDeg: 45, pitchDeg: -10 });
    expect(easeLook({ yawDeg: 0, pitchDeg: 0 }, { yawDeg: 45, pitchDeg: 0 }, 16, true).yawDeg).toBe(45);
  });

  it('words the readout, and says nothing at rest', () => {
    expect(lookReadout({ yawDeg: 0, pitchDeg: 0 })).toBe(null);
    expect(lookReadout({ yawDeg: -45, pitchDeg: -10 })).toBe('LEFT 45° · DOWN 10°');
    expect(lookReadout({ yawDeg: 180, pitchDeg: 0 })).toBe('BEHIND');
  });

  it('turns the cockpit view without moving the camera from the aircraft', () => {
    const rest = cockpitPlan(pose(), 0, 800);
    const left = cockpitPlan(pose(), 0, 800, 0, { yawDeg: -90, pitchDeg: -20 });
    expect(left.bearing).toBe(0);
    expect(rest.bearing).toBe(90);
    expect(left.pitch).toBeLessThan(rest.pitch);
    // The camera is at the aircraft in both: altitude of the camera is the same.
    const alt = (p: { zoom: number; pitch: number }) => 1.5 * 800 * mPerPx(p.zoom, 50) * Math.cos((p.pitch * Math.PI) / 180);
    expect(alt(left)).toBeCloseTo(alt(rest), -1);
  });

  it('swings the 3D camera round the aircraft and keeps looking at it', () => {
    const front = chasePlan(pose(), 376, 800, 0, { yawDeg: 180, pitchDeg: 0 });
    expect(front.bearing).toBe(270);
    // Facing back at the aircraft from ahead: the view's centre lies behind the camera's ground point, i.e. west.
    expect(front.center.lng).toBeLessThan(10.2);
    const low = chasePlan(pose(), 376, 800, 0, { yawDeg: 0, pitchDeg: 5 });
    const rest = chasePlan(pose(), 376, 800);
    expect(low.pitch).toBeGreaterThan(rest.pitch);
  });
});

describe('dragging to look', () => {
  it('turns the view against the drag, a field of view per screen height', () => {
    const look = dragLook(LOOK_REST, 100, 0, 800);
    expect(look.yawDeg).toBeCloseTo(-100 * (VIEW_FOV_DEG / 800), 6);
    expect(dragLook(LOOK_REST, 0, -800, 800).pitchDeg).toBeLessThan(0);
  });

  it('wraps yaw and keeps pitch inside its limits', () => {
    expect(dragLook({ yawDeg: 170, pitchDeg: 0 }, -400, 0, 400).yawDeg).toBeLessThan(0);
    expect(dragLook(LOOK_REST, 0, 10_000, 400).pitchDeg).toBe(5);
    expect(dragLook(LOOK_REST, 0, -10_000, 400).pitchDeg).toBe(-80);
  });
});

describe('the 3D camera distance', () => {
  it('moves back on a wheel down and in on a wheel up, within limits', () => {
    expect(wheelChaseScale(1, 100)).toBeGreaterThan(1);
    expect(wheelChaseScale(1, -100)).toBeLessThan(1);
    expect(wheelChaseScale(CHASE_SCALE_MAX, 10_000)).toBe(CHASE_SCALE_MAX);
    expect(wheelChaseScale(CHASE_SCALE_MIN, -10_000)).toBe(CHASE_SCALE_MIN);
  });

  it('puts the camera further back for a larger scale, never inside the clip distance', () => {
    const near = chasePlan(pose(), 400, 800, 0, LOOK_REST, 1);
    const far = chasePlan(pose(), 400, 800, 0, LOOK_REST, 3);
    expect(far.zoom).toBeLessThan(near.zoom);
    const tiny = chasePlan(pose({ altM: 12_000 }), 20, 800, 0, LOOK_REST, 0.1);
    const floor = chasePlan(pose({ altM: 12_000 }), 20, 800, 0, LOOK_REST, 1);
    expect(tiny.zoom).toBeCloseTo(floor.zoom, 6);
  });
});

describe('the sky in the views', () => {
  const lum = (hex: string) => parseInt(hex.slice(1, 3), 16) + parseInt(hex.slice(3, 5), 16) + parseInt(hex.slice(5, 7), 16);
  it('is near black at night, blue by day, amber on the horizon at sunset', () => {
    const night = viewSky(-0.5), dusk = viewSky(0), day = viewSky(0.8);
    expect(lum(night['sky-color'])).toBeLessThan(lum(dusk['sky-color']));
    expect(lum(dusk['sky-color'])).toBeLessThan(lum(day['sky-color']));
    const [r, , b] = [1, 3, 5].map(i => parseInt(dusk['horizon-color'].slice(i, i + 2), 16));
    expect(r).toBeGreaterThan(b);
    expect(day['sky-color']).toMatch(/^#[0-9a-f]{6}$/);
  });

  it('changes smoothly through sunrise', () => {
    const a = lum(viewSky(-0.01)['horizon-color']), b = lum(viewSky(0.01)['horizon-color']);
    expect(Math.abs(a - b)).toBeLessThan(30);
  });
});

describe('nearby contacts', () => {
  const plane = (icao24: string, lng: number, lat: number, alt = 9000, extra: Partial<TrafficItem> = {}): TrafficItem =>
    ({ icao24, callsign: `CS${icao24} `, lng, lat, alt, heading: 0, speed_knots: 0, ...extra });
  const NOW = 1_000_000;

  it('lists the airborne aircraft around, nearest first, each once and never itself', () => {
    const list = nearbyContacts([{ list: [
      plane('self', 10, 50), plane('far', 10, 51), plane('near', 10.1, 50), plane('near', 10.1, 50),
      plane('ground', 10.05, 50, 0), plane('parked', 10.05, 50, 300, { grounded: true }),
    ], at: NOW }], { icao24: 'SELF', lng: 10, lat: 50 }, NOW);
    expect(list.map(c => c.id)).toEqual(['near', 'far']);
    expect(list[0].callsign).toBe('CSNEAR');
    expect(list[0].distM).toBeGreaterThan(7000);
    expect(list[0].distM).toBeLessThan(7300);
  });

  it('leaves out what is too far and keeps to the limit', () => {
    const many = Array.from({ length: 40 }, (_, i) => plane(`p${i}`, 10 + i * 0.01, 50));
    expect(nearbyContacts([{ list: many, at: NOW }], { icao24: 'x', lng: 10, lat: 50 }, NOW, 150_000, 5)).toHaveLength(5);
    expect(nearbyContacts([{ list: [plane('away', 14, 50)], at: NOW }], { icao24: 'x', lng: 10, lat: 50 }, NOW)).toHaveLength(0);
  });

  it('moves an old position on along its track', () => {
    // 450 kt due north for 60 s is about 13.9 km.
    const [c] = nearbyContacts([{ list: [plane('n', 10, 50, 9000, { heading: 0, speed_knots: 450 })], at: NOW - 60_000 }], { icao24: 'x', lng: 10, lat: 50 }, NOW);
    expect(c.lat).toBeGreaterThan(50.12);
    expect(c.distM).toBeGreaterThan(13_500);
    expect(c.distM).toBeLessThan(14_300);
  });
});

describe('traffic time', () => {
  it('stamps a list once, less the age the feed reports', () => {
    const list: TrafficItem[] = [];
    expect(trafficTime(list, 120, 1_000_000)).toBe(880_000);
    expect(trafficTime(list, 0, 5_000_000)).toBe(880_000);
    expect(trafficTime([], null, 2_000_000)).toBe(2_000_000);
  });
});

describe('sky behind the globe', () => {
  it('works the camera height back out of a plan', () => {
    const plan = planCamera({ lng: 135, lat: 35, altM: 11_600, bearingDeg: 257, pitchDeg: 83, viewportH: 827 });
    // planCamera scales by the aircraft's latitude, this by the centre's ahead of it: within half a percent.
    expect(Math.abs(planAltM(plan, 827) / 11_600 - 1)).toBeLessThan(0.005);
  });

  it('puts the Earth\'s edge below level by the dip for the height', () => {
    // From 11.6 km the edge is about 3.45° down: looking that far down puts it mid-screen.
    expect(earthEdgeY(11_600, 3.45, 800)).toBeCloseTo(400, 0);
    // Looking 7° down, it sits above the middle, by the tangent of the difference.
    const f = 400 / Math.tan((VIEW_FOV_DEG / 2) * Math.PI / 180);
    expect(earthEdgeY(11_600, 7, 800)).toBeCloseTo(400 - f * Math.tan(3.55 * Math.PI / 180), 0);
    // Near the ground the edge is nearly level: 10 m up it is a tenth of a degree down.
    expect(earthEdgeY(10, 0, 800)).toBeGreaterThan(400);
    expect(earthEdgeY(10, 0, 800)).toBeLessThan(403);
  });

  it('shows the sky in the air and none from space', () => {
    expect(skyStrength(11_000)).toBe(1);
    expect(skyStrength(40_000)).toBeCloseTo(0.5);
    expect(skyStrength(500_000)).toBe(0);
  });

  it('blends the horizon colour at the edge into the sky colour above', () => {
    const sky = viewSky(0.8);
    const css = skyBackdrop(sky, 300, 800);
    expect(css.startsWith('linear-gradient(to bottom, ')).toBe(true);
    expect(css).toContain(`${sky['sky-color']} 60.0px`); // 0.6 × half the height above the edge
    expect(css).toContain(`${sky['horizon-color']} 300.0px`);
    // From space it is all the page's black.
    expect(skyBackdrop(sky, 300, 800, 0).match(/#[0-9a-f]{6}/g)).toEqual(['#04040a', '#04040a', '#04040a', '#04040a']);
  });
});
