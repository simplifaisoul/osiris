import { haversine } from './geo';
import { bboxIntersects, inBBox, viewBBox, type BBox } from './transit';

export const SSN_URL = 'https://api.datosmexico.org/api/v1/sismos/recientes?limit=100';
const REGION: BBox = [-119, 12, -86, 33]; // Mexico and nearby offshore epicentres.
const DAY = 86400000;

export function showSsn(zoom: number, bounds: BBox) {
  return zoom >= 5 && bboxIntersects(viewBBox(...bounds), REGION);
}

interface Origin { time: number; lat: number; lng: number; magnitude: number }
export interface SsnQuake extends Origin {
  id: string;
  source: 'SSN';
  depth: number;
  place: string;
  seen: number;
}

const utc = (value: unknown) => typeof value === 'string' && value.endsWith('Z') ? Date.parse(value) : NaN;

export function readSsn(data: unknown, now = Date.now()): SsnQuake[] {
  if (!data || typeof data !== 'object' || !('sismos' in data) || !Array.isArray(data.sismos)) return [];
  const latest = new Map<number, SsnQuake>();
  const ambiguous = new Set<number>();
  for (const row of data.sismos) {
    if (!row) continue;
    const time = utc(row.origen_utc), seen = utc(row.visto_en);
    const { lat, lon: lng, magnitud: magnitude, profundidad_km: depth, lugar: place } = row;
    if (![time, seen, lat, lng, magnitude, depth].every(Number.isFinite) ||
        time < now - DAY || seen < time || seen > now || !inBBox(lng, lat, REGION) ||
        magnitude < 0 || magnitude > 10 || depth < 0 || depth > 800 ||
        typeof place !== 'string' || !place.trim() || /^preliminar/i.test(place.trim())) continue;

    // The relay has no event ID. Prefer the most recently observed solution
    // for an origin second. Withhold conflicting ties instead of guessing.
    const previous = latest.get(time);
    if (previous && previous.seen >= seen) {
      if (previous.seen === seen && (previous.magnitude !== magnitude || previous.depth !== depth ||
          previous.lat !== lat || previous.lng !== lng || previous.place !== place.trim())) ambiguous.add(time);
      continue;
    }
    ambiguous.delete(time);
    latest.set(time, { id: 'ssn-' + time, source: 'SSN', lat, lng, magnitude, depth, time, seen, place: place.trim() });
  }
  return [...latest.values()].filter(q => q.magnitude >= 2.5 && !ambiguous.has(q.time));
}

// Map only. Preserve USGS order and detail links, even when the relay fails.
// The two agencies' locations can differ by tens of km for the same origin.
export function mergeQuakes<T extends Origin>(global: T[], local: SsnQuake[], now = Date.now()) {
  const extra = local.filter(q => q.time >= now - DAY && !global.some(p =>
    Math.abs(p.time - q.time) <= 15000 && Math.abs(p.magnitude - q.magnitude) <= 0.8 &&
    haversine([p.lng, p.lat], [q.lng, q.lat]) <= 60));
  return [...global, ...extra];
}

// The browser reads the same public URL for every view. No coordinates are
// sent to the relay. A late response cannot repopulate a disabled layer.
export function watchSsn(inView: () => boolean, update: (rows: SsnQuake[]) => void) {
  let request: AbortController | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const refresh = async () => {
    if (!inView()) {
      if (request || timer) update([]);
      dispose();
      return;
    }
    if (request || timer) return;
    const controller = new AbortController();
    request = controller;
    const timeout = setTimeout(() => controller.abort(), 5000);
    let rows: SsnQuake[] = [];
    try {
      const res = await fetch(SSN_URL, { signal: controller.signal, referrerPolicy: 'no-referrer' });
      if (res.ok) rows = readSsn(await res.json());
    } catch { /* An unavailable regional feed leaves the global markers intact. */ }
    finally { clearTimeout(timeout); }
    if (request !== controller) return;
    request = undefined;
    update(rows);
    timer = setTimeout(() => { timer = undefined; void refresh(); }, 900000);
  };
  function dispose() {
    request?.abort();
    request = undefined;
    clearTimeout(timer);
    timer = undefined;
  }
  void refresh();
  return { refresh, dispose };
}
