/**
 * OSIRIS — Temperature field maths.
 *
 * The data is a coarse, regular lat/lng grid of 2 m air temperatures. A map tile
 * is painted by reading the grid straight at each pixel (bilinear, wrapping at
 * the antimeridian) and colouring it, so the field is smooth at any zoom and
 * needs no intermediate image, land mask or reprojection step.
 *
 * Pure functions only: the route fetches the data, this file turns it into pixels.
 */

/** Degrees between grid points: the grid of the GFS file the route downloads. */
export const GRID_STEP = 1;
/** The grid, and the field, stop at this latitude either side of the equator. */
export const LAT_MAX = 80;
export const TILE = 256;

export type Rgb = [number, number, number];

/** °C → colour. Cold blues and violets, a pale middle, then oranges to dark red. */
export const RAMP: ReadonlyArray<readonly [number, Rgb]> = [
  [-40, [58, 12, 120]],
  [-25, [48, 60, 170]],
  [-10, [40, 130, 220]],
  [0, [120, 200, 240]],
  [10, [150, 225, 170]],
  [18, [250, 245, 200]],
  [25, [250, 200, 90]],
  [32, [240, 120, 40]],
  [40, [200, 30, 30]],
  [48, [120, 0, 30]],
];

/** The ramp's colour at a temperature; beyond either end, the end colour. */
export function colorAt(t: number): Rgb {
  if (t <= RAMP[0][0]) return [...RAMP[0][1]];
  const last = RAMP[RAMP.length - 1];
  if (t >= last[0]) return [...last[1]];
  for (let i = 1; i < RAMP.length; i++) {
    const [t1, c1] = RAMP[i];
    if (t > t1) continue;
    const [t0, c0] = RAMP[i - 1];
    const f = (t - t0) / (t1 - t0);
    return [0, 1, 2].map(k => Math.round(c0[k] + (c1[k] - c0[k]) * f)) as Rgb;
  }
  return [...last[1]];
}

export function gridDims(step = GRID_STEP): { rows: number; cols: number } {
  return { rows: Math.floor((2 * LAT_MAX) / step) + 1, cols: Math.round(360 / step) };
}

/** Grid points in row-major order: south to north, then west to east from −180°. */
export function gridPoints(step = GRID_STEP): { lat: number; lng: number }[] {
  const { rows, cols } = gridDims(step);
  const out: { lat: number; lng: number }[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) out.push({ lat: -LAT_MAX + r * step, lng: -180 + c * step });
  }
  return out;
}

/**
 * A global GFS 2 m temperature field (kelvin, rows north to south from 90°,
 * columns eastward from 0°) as the °C grid sample() reads: south to north from
 * −LAT_MAX, west to east from −180°.
 */
export function gridFromGfs(field: { ni: number; nj: number; la1: number; lo1: number; values: ArrayLike<number> }): Float32Array {
  const { rows, cols } = gridDims();
  const { ni, nj, la1, lo1, values } = field;
  if (ni !== cols || nj !== 180 / GRID_STEP + 1 || la1 !== 90 || lo1 !== 0 || values.length !== ni * nj) {
    throw new Error('Unexpected GFS grid');
  }
  const out = new Float32Array(rows * cols);
  for (let r = 0; r < rows; r++) {
    const north = Math.round((90 - (-LAT_MAX + r * GRID_STEP)) / GRID_STEP);
    for (let c = 0; c < cols; c++) out[r * cols + c] = values[north * ni + ((c + cols / 2) % cols)] - 273.15;
  }
  return out;
}

/**
 * The field at a point: bilinear between the four surrounding grid values,
 * wrapping in longitude. Missing (NaN) corners are left out and the rest
 * re-weighted; NaN if none of the four is known or the point is past ±LAT_MAX.
 */
export function sample(values: ArrayLike<number>, lat: number, lng: number, step = GRID_STEP): number {
  const { rows, cols } = gridDims(step);
  if (!(lat >= -LAT_MAX && lat <= LAT_MAX)) return NaN;
  const fy = (lat + LAT_MAX) / step;
  const y0 = Math.min(rows - 2, Math.floor(fy));
  const ty = fy - y0;
  const fx = ((((lng + 180) / step) % cols) + cols) % cols;
  const x0 = Math.floor(fx) % cols;
  const x1 = (x0 + 1) % cols;
  const tx = fx - Math.floor(fx);

  const corners: [number, number][] = [
    [values[y0 * cols + x0], (1 - tx) * (1 - ty)],
    [values[y0 * cols + x1], tx * (1 - ty)],
    [values[(y0 + 1) * cols + x0], (1 - tx) * ty],
    [values[(y0 + 1) * cols + x1], tx * ty],
  ];
  let sum = 0;
  let weight = 0;
  for (const [v, w] of corners) {
    if (Number.isFinite(v) && w > 0) { sum += v * w; weight += w; }
  }
  return weight > 0 ? sum / weight : NaN;
}

/** Latitude (°) of a Web-Mercator tile row, `fy` being the row in tile units. */
export function mercatorLat(fy: number, z: number): number {
  const n = 2 ** z;
  return (Math.atan(Math.sinh(Math.PI * (1 - (2 * fy) / n))) * 180) / Math.PI;
}

/** One 256 px Web-Mercator tile as RGBA bytes. Pixels with no data are transparent. */
export function renderTileRGBA(values: ArrayLike<number>, z: number, x: number, y: number, step = GRID_STEP): Uint8Array {
  const n = 2 ** z;
  const out = new Uint8Array(TILE * TILE * 4);
  for (let py = 0; py < TILE; py++) {
    const lat = mercatorLat(y + (py + 0.5) / TILE, z);
    // Fade out over the last few degrees so the field doesn't end in a hard line.
    const edge = Math.min(1, Math.max(0, (LAT_MAX - Math.abs(lat)) / 4));
    if (edge <= 0) continue;
    for (let px = 0; px < TILE; px++) {
      const lng = ((x + (px + 0.5) / TILE) / n) * 360 - 180;
      const t = sample(values, lat, lng, step);
      if (!Number.isFinite(t)) continue;
      const [r, g, b] = colorAt(t);
      const i = (py * TILE + px) * 4;
      out[i] = r;
      out[i + 1] = g;
      out[i + 2] = b;
      out[i + 3] = Math.round(255 * edge);
    }
  }
  return out;
}
