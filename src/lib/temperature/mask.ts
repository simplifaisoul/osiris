import { loadLand, type LandPoly } from './land';

/**
 * OSIRIS — land/ocean raster mask.
 *
 * Rasterizes the 50 m Natural Earth land polygons into a W×H bitmask (1 = land,
 * 0 = ocean), so the temperature fields can be clipped exactly at the coastline: sea
 * and land are separate gradients with no cross-coast blending.
 *
 * Scanline fill: each raster row is intersected with the polygon edges once and the
 * spans between crossings are filled (even-odd, so holes such as lakes stay open).
 * That costs rows × edges rather than pixels × edges, which is what makes a
 * 1440×640 mask a fraction of a second instead of many seconds.
 */

const cache = new Map<string, Promise<Uint8Array>>();

function build(polys: LandPoly[], w: number, h: number, latTop: number, latBot: number, rowLat?: Float64Array): Uint8Array {
  const mask = new Uint8Array(w * h);
  const xs: number[] = [];

  for (let y = 0; y < h; y++) {
    const lat = rowLat ? rowLat[y] : latTop - ((y + 0.5) / h) * (latTop - latBot);
    const row = y * w;
    for (const poly of polys) {
      if (lat < poly.minY || lat > poly.maxY) continue;
      xs.length = 0;
      for (const ring of poly.rings) {
        for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
          const yi = ring[i][1];
          const yj = ring[j][1];
          if (yi > lat === yj > lat) continue;
          xs.push(ring[i][0] + ((lat - yi) * (ring[j][0] - ring[i][0])) / (yj - yi));
        }
      }
      if (xs.length < 2) continue;
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        // Pixels whose centre lies in [xs[k], xs[k+1]).
        let c0 = Math.ceil(((xs[k] + 180) / 360) * w - 0.5);
        let c1 = Math.ceil(((xs[k + 1] + 180) / 360) * w - 0.5) - 1;
        if (c0 < 0) c0 = 0;
        if (c1 > w - 1) c1 = w - 1;
        for (let x = c0; x <= c1; x++) mask[row + x] = 1;
      }
    }
  }
  return mask;
}

/**
 * Build (or reuse) a W×H land bitmask spanning lng [-180,180), lat [latTop,latBot].
 * Pass `rowLat` to place rows at explicit latitudes (e.g. mercator-spaced).
 */
export function landMask(w: number, h: number, latTop: number, latBot: number, rowLat?: Float64Array): Promise<Uint8Array> {
  const key = `${w}x${h}@${latTop},${latBot}${rowLat ? ':merc' : ''}`;
  let p = cache.get(key);
  if (!p) {
    p = loadLand('50m').then((polys) => build(polys, w, h, latTop, latBot, rowLat));
    cache.set(key, p);
    p.catch(() => cache.delete(key));
  }
  return p;
}
