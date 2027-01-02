import { describe, it, expect } from 'vitest';
import { displayElevation, nearestPick, packOrbits, packVertices, parseColor, type SatPoint } from './satellite-layer';

const sat = (o: Partial<SatPoint> = {}): SatPoint =>
  ({ lng: 0, lat: 0, altKm: 400, color: 0x00e5ff, size: 1, ...o });

describe('displayElevation', () => {
  it('keeps the ordering of the orbital regimes', () => {
    // The compression must never reorder them: a GEO bird drawn below the ISS
    // would be worse than drawing everything on the ground.
    const leo = displayElevation(400);
    const meo = displayElevation(20200);
    const geo = displayElevation(35786);
    expect(leo).toBeLessThan(meo);
    expect(meo).toBeLessThan(geo);
  });

  it('compresses, so GEO stays on screen beside LEO', () => {
    // True to scale GEO is ~89x the ISS altitude, which cannot share a
    // viewport with the ground. Compressed it is single digits.
    const ratio = displayElevation(35786) / displayElevation(400);
    expect(35786 / 400).toBeGreaterThan(80);
    expect(ratio).toBeGreaterThan(2);
    expect(ratio).toBeLessThan(20);
  });

  it('lifts LEO clear of the surface rather than collapsing it', () => {
    // 400 km is 6% of an Earth radius; undisplaced it reads as ground clutter.
    expect(displayElevation(400)).toBeGreaterThan(400_000);
  });

  it('scales with the exaggeration control', () => {
    expect(displayElevation(400, 2)).toBeCloseTo(displayElevation(400, 1) * 2, 6);
    expect(displayElevation(400, 0)).toBe(0);
  });

  it('is safe on junk input', () => {
    expect(displayElevation(0)).toBe(0);
    expect(displayElevation(-100)).toBe(0);
    expect(displayElevation(NaN)).toBe(0);
    expect(displayElevation(Infinity)).toBe(0);
  });
});

describe('parseColor', () => {
  it('reads the catalogue hex colours', () => {
    expect(parseColor('#FF3D3D')).toBe(0xff3d3d);
    expect(parseColor('00E676')).toBe(0x00e676);
    expect(parseColor('#ffd700')).toBe(0xffd700);
  });

  it('falls back rather than producing NaN, which would blank the point', () => {
    expect(parseColor(undefined)).toBe(0x00e5ff);
    expect(parseColor('')).toBe(0x00e5ff);
    expect(parseColor('red')).toBe(0x00e5ff);
    expect(parseColor('#ff')).toBe(0x00e5ff);
  });
});

describe('packVertices', () => {
  it('lays out 7 floats per satellite', () => {
    expect(packVertices([sat(), sat(), sat()])).toHaveLength(21);
    expect(packVertices([])).toHaveLength(0);
  });

  it('puts mercator xy in [0,1] for the whole globe', () => {
    const v = packVertices([
      sat({ lng: -180, lat: 85 }),
      sat({ lng: 180, lat: -85 }),
      sat({ lng: 0, lat: 0 }),
    ]);
    for (let i = 0; i < 3; i++) {
      expect(v[i * 7]).toBeGreaterThanOrEqual(0);
      expect(v[i * 7]).toBeLessThanOrEqual(1);
      expect(v[i * 7 + 1]).toBeGreaterThanOrEqual(0);
      expect(v[i * 7 + 1]).toBeLessThanOrEqual(1);
    }
    // Null Island is the middle of the mercator square.
    expect(v[14]).toBeCloseTo(0.5, 6);
    expect(v[15]).toBeCloseTo(0.5, 6);
  });

  it('writes elevation in metres, matching the shader contract', () => {
    const v = packVertices([sat({ altKm: 400 })]);
    expect(v[2] / displayElevation(400)).toBeCloseTo(1, 5);
  });

  it('unpacks colour channels to 0..1 in RGB order', () => {
    const v = packVertices([sat({ color: 0xff8000 })]);
    expect(v[3]).toBeCloseTo(1, 5);
    expect(v[4]).toBeCloseTo(128 / 255, 5);
    expect(v[5]).toBeCloseTo(0, 5);
  });

  it('keeps each satellite in its own slot', () => {
    // An off-by-one in the stride puts every satellite at its neighbour's
    // altitude, which looks plausible and is entirely wrong.
    const v = packVertices([
      sat({ altKm: 400, color: 0xff0000, size: 1 }),
      sat({ altKm: 35786, color: 0x00ff00, size: 2 }),
    ]);
    // Relative comparison: these are float32, which holds ~7 significant
    // digits, so an absolute tolerance at 1e6 magnitude is unmeetable.
    expect(v[2] / displayElevation(400)).toBeCloseTo(1, 5);
    expect(v[6]).toBe(1);
    expect(v[9] / displayElevation(35786)).toBeCloseTo(1, 5);
    expect(v[13]).toBe(2);
    expect(v[10]).toBeCloseTo(0, 5);
    expect(v[11]).toBeCloseTo(1, 5);
  });
});

describe('packOrbits', () => {
  it('lays out 6 floats per satellite, in radians', () => {
    const v = packOrbits([sat(), sat({ orbit: [1440, 0.5, 90, 180, 270, 45] })]);
    expect(v).toHaveLength(12);
    [2 * Math.PI, 0.5, Math.PI / 2, Math.PI, 1.5 * Math.PI, Math.PI / 4].forEach((want, k) => expect(v[6 + k]).toBeCloseTo(want, 5));
  });

  it('leaves a satellite without an orbit at zero mean motion, which the shader reads as fixed', () => {
    expect(packOrbits([sat()])[0]).toBe(0);
  });
});

describe('nearestPick', () => {
  /** A square readback with satellites at (column, row), numbered as the pick pass writes them. */
  const square = (size: number, marks: [x: number, y: number, index: number][]) => {
    const rgba = new Uint8Array(size * size * 4);
    for (const [x, y, index] of marks) {
      const id = index + 1;
      rgba.set([id & 255, (id >> 8) & 255, (id >> 16) & 255, 255], (y * size + x) * 4);
    }
    return rgba;
  };

  it('takes the satellite nearest the middle', () => {
    expect(nearestPick(square(11, [[1, 5, 7], [7, 5, 18_900]]), 11)).toBe(18_900);
  });

  it('finds nothing in an empty square, or past the reach in its corners', () => {
    expect(nearestPick(square(11, []), 11)).toBeNull();
    expect(nearestPick(square(11, [[0, 0, 3]]), 11)).toBeNull();
  });

  it('reads the one pixel under a mouse', () => {
    expect(nearestPick(square(1, [[0, 0, 0]]), 1)).toBe(0);
  });
});
