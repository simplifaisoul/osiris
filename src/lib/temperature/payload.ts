import { promises as fs } from 'node:fs';
import path from 'node:path';
import { buildGrid, chunk, classifyPoints, type ClassifiedPoint } from './grid';
import { CACHE_DIR, loadLand } from './land';

/**
 * OSIRIS — Global temperature grid.
 *
 * Ocean sea-surface temperature + land 2 m air temperature from Open-Meteo (free,
 * no API key) as one cached GeoJSON point grid. Served from a local file while it is
 * fresh, rebuilt when it is not, and the stale file is used if a rebuild comes back
 * empty. Concurrent callers share a single rebuild.
 *
 * Open-Meteo's free tier is for non-commercial use; see docs/temperature-layer.md.
 */

const GRID_STEP_DEFAULT = 5; // degrees
const TTL_MS = 6 * 60 * 60 * 1000;
const BATCH = 100; // coords per Open-Meteo request
const CONCURRENCY = 6;
const FETCH_TIMEOUT = 15_000;

export type TempFeature = {
  type: 'Feature';
  geometry: { type: 'Point'; coordinates: [number, number] };
  properties: { temp: number; kind: 'ocean' | 'land' };
};

export type TempPayload = {
  type: 'FeatureCollection';
  features: TempFeature[];
  meta: {
    step: number;
    count: number;
    tempMin: number | null;
    tempMax: number | null;
    generatedAt: string;
    cached: boolean;
  };
};

function cacheFile(step: number): string {
  return path.join(CACHE_DIR, `temperature-grid-${step}.json`);
}

async function readCache(step: number): Promise<TempPayload | null> {
  try {
    const payload = JSON.parse(await fs.readFile(cacheFile(step), 'utf8')) as TempPayload;
    const age = Date.now() - new Date(payload.meta.generatedAt).getTime();
    return age < TTL_MS ? { ...payload, meta: { ...payload.meta, cached: true } } : null;
  } catch {
    return null;
  }
}

async function writeCache(step: number, payload: TempPayload): Promise<void> {
  try {
    await fs.mkdir(CACHE_DIR, { recursive: true });
    await fs.writeFile(cacheFile(step), JSON.stringify(payload), 'utf8');
  } catch {
    /* best-effort: still serve the freshly-fetched payload */
  }
}

type OmResult = { current?: Record<string, number | null> };

/** One batch of coordinates from an Open-Meteo endpoint; a temperature per input, null where missing. */
async function fetchBatch(baseUrl: string, field: string, pts: ClassifiedPoint[]): Promise<(number | null)[]> {
  const lat = pts.map((p) => p.lat).join(',');
  const lng = pts.map((p) => p.lng).join(',');
  const res = await fetch(`${baseUrl}?latitude=${lat}&longitude=${lng}&current=${field}`, {
    signal: AbortSignal.timeout(FETCH_TIMEOUT),
  });
  if (!res.ok) throw new Error(`Open-Meteo ${res.status}`);
  const json = (await res.json()) as OmResult | OmResult[];
  const arr = Array.isArray(json) ? json : [json];
  return pts.map((_, i) => {
    const v = arr[i]?.current?.[field];
    return typeof v === 'number' && Number.isFinite(v) ? v : null;
  });
}

/** Run async tasks with bounded concurrency. */
async function pool<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

async function fetchTemps(points: ClassifiedPoint[], baseUrl: string, field: string): Promise<TempFeature[]> {
  const batchResults = await pool(chunk(points, BATCH), CONCURRENCY, async (batch) => {
    try {
      const temps = await fetchBatch(baseUrl, field, batch);
      return batch.map((p, i) => ({ p, temp: temps[i] }));
    } catch {
      return batch.map((p) => ({ p, temp: null as number | null }));
    }
  });

  const features: TempFeature[] = [];
  for (const batch of batchResults) {
    for (const { p, temp } of batch) {
      if (temp === null) continue;
      features.push({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [p.lng, p.lat] },
        properties: { temp, kind: p.kind },
      });
    }
  }
  return features;
}

async function build(step: number): Promise<TempPayload> {
  const land = await loadLand('110m');
  const classified = classifyPoints(buildGrid(step), land);
  const landPts = classified.filter((p) => p.kind === 'land');
  const oceanPts = classified.filter((p) => p.kind === 'ocean');

  const [landFeatures, oceanFeatures] = await Promise.all([
    fetchTemps(landPts, 'https://api.open-meteo.com/v1/forecast', 'temperature_2m'),
    fetchTemps(oceanPts, 'https://marine-api.open-meteo.com/v1/marine', 'sea_surface_temperature'),
  ]);

  const features = [...landFeatures, ...oceanFeatures];
  const temps = features.map((f) => f.properties.temp);
  return {
    type: 'FeatureCollection',
    features,
    meta: {
      step,
      count: features.length,
      tempMin: temps.length ? Math.min(...temps) : null,
      tempMax: temps.length ? Math.max(...temps) : null,
      generatedAt: new Date().toISOString(),
      cached: false,
    },
  };
}

/** Grid step from a query value: 1–20 degrees, else the default. */
export function clampStep(raw: string | null): number {
  const n = Number(raw);
  return Number.isFinite(n) && n >= 1 && n <= 20 ? n : GRID_STEP_DEFAULT;
}

const inflight = new Map<number, Promise<TempPayload>>();

async function load(step: number): Promise<TempPayload> {
  const cached = await readCache(step);
  if (cached) return cached;

  const payload = await build(step);
  if (payload.features.length > 0) {
    await writeCache(step, payload);
    return payload;
  }
  try {
    const stale = JSON.parse(await fs.readFile(cacheFile(step), 'utf8')) as TempPayload;
    return { ...stale, meta: { ...stale.meta, cached: true } };
  } catch {
    return payload; // nothing cached and nothing fetched: the (empty) payload
  }
}

/** Cache-first temperature grid. Shared by the grid route and the smooth-field renderer. */
export function getTemperaturePayload(step: number): Promise<TempPayload> {
  let p = inflight.get(step);
  if (!p) {
    p = load(step).finally(() => inflight.delete(step));
    inflight.set(step, p);
  }
  return p;
}
