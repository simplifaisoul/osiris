import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/**
 * OSIRIS — land polygons for the temperature layer.
 *
 * Used to (a) tag grid points as land or ocean and (b) clip the colour field exactly
 * at the coastline. The polygons are Natural Earth "land". They are read from
 * `public/data/land-<res>.json` when that file exists, otherwise from a copy cached
 * under the cache dir, otherwise downloaded once from Natural Earth and cached.
 * Dropping `land-110m.json` / `land-50m.json` into `public/data/` avoids the download.
 */

export type LandRes = '110m' | '50m';

const NE = 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson';
const REMOTE: Record<LandRes, string> = {
  '110m': `${NE}/ne_110m_land.geojson`,
  '50m': `${NE}/ne_50m_land.geojson`,
};

/** Serverless hosts have a read-only project dir; their temp dir is the one place to write. */
export const CACHE_DIR = process.env.VERCEL ? path.join(os.tmpdir(), 'osiris-cache') : path.join(process.cwd(), '.cache');

type Ring = number[][];
export type LandPoly = { rings: Ring[]; minX: number; minY: number; maxX: number; maxY: number };

type LandGeoJSON = { features?: { geometry?: { type?: string; coordinates?: unknown } | null }[] };

const loaded = new Map<LandRes, Promise<LandPoly[]>>();

async function readJson(file: string): Promise<LandGeoJSON | null> {
  try {
    return JSON.parse(await fs.readFile(file, 'utf8')) as LandGeoJSON;
  } catch {
    return null;
  }
}

async function loadGeoJSON(res: LandRes): Promise<LandGeoJSON> {
  const bundled = path.join(process.cwd(), 'public', 'data', `land-${res}.json`);
  const cached = path.join(CACHE_DIR, `land-${res}.json`);
  for (const file of [bundled, cached]) {
    const fc = await readJson(file);
    if (fc?.features?.length) return fc;
  }
  const r = await fetch(REMOTE[res], { signal: AbortSignal.timeout(45_000) });
  if (!r.ok) throw new Error(`land-${res}: ${r.status}`);
  const text = await r.text();
  const fc = JSON.parse(text) as LandGeoJSON;
  if (!fc?.features?.length) throw new Error(`land-${res}: empty`);
  try {
    await fs.mkdir(CACHE_DIR, { recursive: true });
    await fs.writeFile(cached, text, 'utf8');
  } catch {
    /* best-effort cache */
  }
  return fc;
}

function toPolys(fc: LandGeoJSON): LandPoly[] {
  const polys: LandPoly[] = [];
  for (const f of fc.features ?? []) {
    const g = f.geometry;
    if (!g) continue;
    const groups =
      g.type === 'MultiPolygon' ? (g.coordinates as Ring[][]) : g.type === 'Polygon' ? [g.coordinates as Ring[]] : [];
    for (const rings of groups) {
      if (!rings?.length || !rings[0]?.length) continue;
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const [x, y] of rings[0]) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
      polys.push({ rings, minX, minY, maxX, maxY });
    }
  }
  return polys;
}

/** Land polygons at a resolution, loaded once per process. */
export function loadLand(res: LandRes): Promise<LandPoly[]> {
  let p = loaded.get(res);
  if (!p) {
    p = loadGeoJSON(res).then(toPolys);
    loaded.set(res, p);
    // A failed load must not be remembered, or the layer stays broken until restart.
    p.catch(() => loaded.delete(res));
  }
  return p;
}

function inRing(x: number, y: number, ring: Ring): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0], yi = ring[i][1];
    const xj = ring[j][0], yj = ring[j][1];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Is this point on land? Outer ring in, no hole around it. */
export function isLand(lng: number, lat: number, polys: LandPoly[]): boolean {
  for (const p of polys) {
    if (lng < p.minX || lng > p.maxX || lat < p.minY || lat > p.maxY) continue;
    if (!inRing(lng, lat, p.rings[0])) continue;
    let inHole = false;
    for (let h = 1; h < p.rings.length; h++) {
      if (inRing(lng, lat, p.rings[h])) {
        inHole = true;
        break;
      }
    }
    if (!inHole) return true;
  }
  return false;
}
