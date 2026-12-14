import { invMercatorLat, LAT_BOT, LAT_TOP } from './render';

/**
 * OSIRIS — equirectangular → Web-Mercator world reprojection.
 *
 * The temperature fields are rendered equirectangular (rows uniform in latitude,
 * ±LAT_TOP°). MapLibre's globe places `image` sources ambiguously, which pushed such a
 * field about 17° poleward. Served instead as EPSG:3857 XYZ raster tiles it goes through
 * MapLibre's own projection path and registers with the basemap. This turns the
 * equirectangular raster into a full Web-Mercator world square, from which the tile route
 * crops power-of-two tiles.
 */

const PI = Math.PI;

/**
 * Reproject an equirectangular RGBA raster — lng [-180,180), lat [LAT_TOP..LAT_BOT]
 * uniform in latitude — into a full Web-Mercator world square (`size`×`size`, linear in
 * mercator-Y). Rows outside the source's latitude band stay transparent. Sampling is
 * bilinear, so the stretch towards the poles stays smooth and the coastline is anti-aliased.
 * (RGB under transparent pixels is valid colour, so the blend leaves no dark fringe.)
 */
export function equirectToMercatorWorld(src: Uint8Array, srcW: number, srcH: number, size: number): Buffer {
  const out = Buffer.alloc(size * size * 4); // zero-filled → transparent
  const latSpan = LAT_TOP - LAT_BOT;

  // Source columns are the same for every row.
  const x0 = new Int32Array(size);
  const x1 = new Int32Array(size);
  const fx = new Float32Array(size);
  for (let tx = 0; tx < size; tx++) {
    const sx = Math.min(srcW - 1, Math.max(0, ((tx + 0.5) / size) * srcW - 0.5));
    const i = Math.floor(sx);
    x0[tx] = i;
    x1[tx] = Math.min(srcW - 1, i + 1);
    fx[tx] = sx - i;
  }

  for (let ty = 0; ty < size; ty++) {
    const lat = invMercatorLat(PI - ((ty + 0.5) / size) * 2 * PI);
    if (lat > LAT_TOP || lat < LAT_BOT) continue; // beyond the source band → transparent
    const sy = Math.min(srcH - 1, Math.max(0, ((LAT_TOP - lat) / latSpan) * srcH - 0.5));
    const y0 = Math.floor(sy);
    const y1 = Math.min(srcH - 1, y0 + 1);
    const fy = sy - y0;
    const row0 = y0 * srcW * 4;
    const row1 = y1 * srcW * 4;
    const outRow = ty * size * 4;

    for (let tx = 0; tx < size; tx++) {
      const a = row0 + x0[tx] * 4;
      const b = row0 + x1[tx] * 4;
      const c = row1 + x0[tx] * 4;
      const d = row1 + x1[tx] * 4;
      const wx = fx[tx];
      const o = outRow + tx * 4;
      for (let k = 0; k < 4; k++) {
        const top = src[a + k] + (src[b + k] - src[a + k]) * wx;
        const bot = src[c + k] + (src[d + k] - src[c + k]) * wx;
        out[o + k] = Math.round(top + (bot - top) * fy);
      }
    }
  }
  return out;
}
