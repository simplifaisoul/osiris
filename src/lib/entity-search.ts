/**
 * OSIRIS — find an aircraft or satellite on the map
 *
 * The aircraft and satellite cards carry a small search box. It looks through
 * what the map is showing: every aircraft of the flight layers that are on
 * (all of them, not only the sample of airliners the map draws) and the
 * satellites of the satellite layers that are on. OsirisMap publishes those
 * lists as they change; the search keys are built the first time someone
 * searches after that, so a refresh costs nothing while nobody is looking.
 */

export type AircraftGroup = 'commercial' | 'private' | 'jets' | 'military';

/** A flight as the flights feed has it; `alt` is metres. */
export interface FlightRecord {
  icao24?: string;
  callsign?: string;
  registration?: string;
  model?: string;
  lat: number;
  lng: number;
  alt?: number;
  heading?: number;
  speed_knots?: number;
  squawk?: string;
  grounded?: boolean;
  aircraft_category?: string;
}

/** A satellite as the catalogue has it; `alt` is kilometres. */
export interface SatelliteRecord {
  name: string;
  lat: number;
  lng: number;
  alt: number;
  noradId?: string;
  category?: string;
  mission?: string;
  color?: string;
}

export type EntityHit =
  | { kind: 'aircraft'; group: AircraftGroup; record: FlightRecord; label: string; detail: string }
  | { kind: 'satellite'; record: SatelliteRecord; label: string; detail: string };

interface Entry {
  hit: EntityHit;
  /** Normalised search keys, the name first. */
  keys: string[];
}

export interface FlightSet {
  group: AircraftGroup;
  list: readonly FlightRecord[];
}

const GROUP_LABEL: Record<AircraftGroup, string> = {
  commercial: 'COMMERCIAL',
  private: 'PRIVATE',
  jets: 'PRIVATE JET',
  military: 'MILITARY',
};

const CATEGORY_LABEL: Record<string, string> = {
  comms: 'COMMS',
  military: 'MILITARY',
  navigation: 'NAVIGATION',
  earth_obs: 'EARTH OBS',
  science: 'SCIENCE',
};

/** Lower case, letters and digits only: "Starlink 35508" finds STARLINK-35508. */
export const normalise = (s: unknown): string => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');

/** A field's text, without the feeds' stand-ins for nothing ("N/A", "Unknown"), which would otherwise match half the sky. */
const text = (s: unknown): string => {
  const t = typeof s === 'string' ? s.trim() : '';
  return /^(n\/?a|unknown|none|null|-+|—)$/i.test(t) ? '' : t;
};

/** The search entries for the flights and satellites on the map. */
export function buildIndex(flights: readonly FlightSet[], satellites: readonly SatelliteRecord[]): Entry[] {
  const out: Entry[] = [];
  const seen = new Set<string>();
  for (const { group, list } of flights) {
    for (const r of list) {
      const hex = text(r.icao24).toLowerCase();
      if (!hex || seen.has(hex) || !Number.isFinite(r.lat) || !Number.isFinite(r.lng)) continue;
      seen.add(hex);
      const callsign = text(r.callsign);
      const reg = text(r.registration);
      const model = text(r.model);
      out.push({
        hit: {
          kind: 'aircraft', group, record: r,
          label: callsign || reg || hex.toUpperCase(),
          detail: [GROUP_LABEL[group], reg, model].filter(Boolean).join(' · '),
        },
        keys: [callsign, reg, hex, model].map(normalise).filter(Boolean),
      });
    }
  }
  for (const r of satellites) {
    if (!text(r.name) || !Number.isFinite(r.lat) || !Number.isFinite(r.lng)) continue;
    const norad = text(r.noradId);
    out.push({
      hit: {
        kind: 'satellite', record: r,
        label: text(r.name),
        detail: [CATEGORY_LABEL[r.category ?? ''] ?? '', norad && `NORAD ${norad}`].filter(Boolean).join(' · '),
      },
      keys: [r.name, norad, r.mission].map(normalise).filter(Boolean),
    });
  }
  return out;
}

/**
 * How well an entry matches: an exact name first, then a name that starts
 * with the query, then one that contains it; each a step behind when it is
 * another key (registration, hex, NORAD number, type) that matches. Null when
 * nothing does.
 */
function score(keys: readonly string[], q: string): number | null {
  let best: number | null = null;
  keys.forEach((k, i) => {
    const how = k === q ? 0 : k.startsWith(q) ? 2 : k.includes(q) ? 4 : null;
    if (how === null) return;
    const s = how + (i === 0 ? 0 : 1);
    if (best === null || s < best) best = s;
  });
  return best;
}

/** The best `limit` matches for `query`, best first. */
export function rankEntities(index: readonly Entry[], query: string, limit = 8): EntityHit[] {
  const q = normalise(query);
  if (!q) return [];
  const found: Array<{ s: number; e: Entry }> = [];
  for (const e of index) {
    const s = score(e.keys, q);
    if (s !== null) found.push({ s, e });
  }
  found.sort((a, b) => a.s - b.s || a.e.hit.label.length - b.e.hit.label.length || a.e.hit.label.localeCompare(b.e.hit.label));
  return found.slice(0, limit).map(f => f.e.hit);
}

/** The height to show beside a result: a flight level, or kilometres for a satellite. */
export function heightText(hit: EntityHit): string {
  if (hit.kind === 'satellite') return Number.isFinite(hit.record.alt) ? `${Math.round(hit.record.alt).toLocaleString('en-US')} KM` : '';
  if (hit.record.grounded) return 'GND';
  const m = hit.record.alt;
  if (typeof m !== 'number' || !Number.isFinite(m)) return '';
  return `FL${String(Math.max(0, Math.round(m / 0.3048 / 100))).padStart(3, '0')}`;
}

// ── What the map is showing, as OsirisMap last published it ────────────────

let flightSets: readonly FlightSet[] = [];
let satelliteRows: readonly SatelliteRecord[] = [];
let index: Entry[] | null = null;
const listeners = new Set<() => void>();
let counts = { aircraft: 0, satellites: 0 };

/** OsirisMap: the flights and satellites now on the map (either may be left out to keep what it was). */
export function publishSearchable(next: { flights?: readonly FlightSet[]; satellites?: readonly SatelliteRecord[] }): void {
  if (next.flights) flightSets = next.flights;
  if (next.satellites) satelliteRows = next.satellites;
  index = null;
  const aircraft = flightSets.reduce((n, s) => n + s.list.length, 0);
  if (aircraft !== counts.aircraft || satelliteRows.length !== counts.satellites) {
    counts = { aircraft, satellites: satelliteRows.length };
    listeners.forEach(l => l());
  }
}

/** How many aircraft and satellites the search covers, for its placeholder. */
export const getSearchCounts = () => counts;
export function subscribeSearchCounts(fn: () => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

/** The best matches on the map for `query`. */
export function searchEntities(query: string, limit = 8): EntityHit[] {
  if (!normalise(query)) return [];
  index ??= buildIndex(flightSets, satelliteRows);
  return rankEntities(index, query, limit);
}
