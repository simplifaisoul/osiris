import { describe, expect, it } from 'vitest';
import { GRID_STEP, LAT_MAX, TILE, colorAt, gridDims, gridFromGfs, gridPoints, renderTileRGBA, sample } from './temperature-field';

const { rows, cols } = gridDims();
const filled = (v: number) => new Float32Array(rows * cols).fill(v);

describe('colorAt', () => {
  it('clamps beyond either end of the ramp', () => {
    expect(colorAt(-100)).toEqual(colorAt(-40));
    expect(colorAt(100)).toEqual(colorAt(48));
  });
  it('is exact on a stop and between neighbours in between', () => {
    expect(colorAt(0)).toEqual([120, 200, 240]);
    const [r] = colorAt(5);
    expect(r).toBeGreaterThan(120);
    expect(r).toBeLessThan(150);
  });
});

describe('grid', () => {
  it('has one point per cell, south-west first', () => {
    const pts = gridPoints();
    expect(pts).toHaveLength(rows * cols);
    expect(pts[0]).toEqual({ lat: -LAT_MAX, lng: -180 });
    expect(pts[cols]).toEqual({ lat: -LAT_MAX + GRID_STEP, lng: -180 });
  });
});

describe('gridFromGfs', () => {
  it('flips south to north, starts at −180° and converts kelvin to °C', () => {
    const ni = 360, nj = 181;
    const values = new Float32Array(ni * nj).fill(273.15);
    values[(90 - 10) * ni + 270] = 293.15; // 10°N, 90°W
    const grid = gridFromGfs({ ni, nj, la1: 90, lo1: 0, values });
    expect(grid).toHaveLength(rows * cols);
    expect(sample(grid, 10, -90)).toBeCloseTo(20, 3);
    expect(sample(grid, -10, -90)).toBeCloseTo(0, 3);
  });
});

describe('sample', () => {
  it('returns the grid value on a grid point and a flat field everywhere', () => {
    const v = filled(12);
    expect(sample(v, 0, 0)).toBeCloseTo(12);
    expect(sample(v, 33.3, -121.7)).toBeCloseTo(12);
  });
  it('wraps across the antimeridian', () => {
    const v = new Float32Array(rows * cols);
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) v[r * cols + c] = c === 0 ? 10 : c === cols - 1 ? 20 : 0;
    // Halfway between the last column and the first (−180°) is 15.
    expect(sample(v, 0, 180 - GRID_STEP / 2)).toBeCloseTo(15);
  });
  it('is NaN beyond the polar cut-off and when nothing is known', () => {
    expect(sample(filled(5), 81, 0)).toBeNaN();
    expect(sample(filled(NaN), 0, 0)).toBeNaN();
  });
  it('re-weights around a missing corner', () => {
    const v = filled(8);
    v[(rows >> 1) * cols] = NaN;
    expect(sample(v, 0.5, -178)).toBeCloseTo(8);
  });
});

describe('renderTileRGBA', () => {
  it('fills a tile where there is data, opaque at the equator', () => {
    const px = renderTileRGBA(filled(20), 0, 0, 0);
    expect(px).toHaveLength(TILE * TILE * 4);
    const mid = ((TILE >> 1) * TILE + (TILE >> 1)) * 4;
    expect(px[mid + 3]).toBe(255);
  });
  it('is transparent with no data, and near the poles', () => {
    expect(renderTileRGBA(filled(NaN), 0, 0, 0).every(b => b === 0)).toBe(true);
    const top = renderTileRGBA(filled(20), 0, 0, 0);
    expect(top[3]).toBe(0);
  });
});
