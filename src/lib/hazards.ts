/**
 * AEGIS MARTIN — pure helpers for the cyclone, airspace and lightning layers.
 * The routes under /api/hazards fetch; this file checks and reshapes.
 */

export type Feature = {
  type: 'Feature';
  geometry: { type: string; coordinates: unknown };
  properties: Record<string, string | number>;
};
export type Collection = { type: 'FeatureCollection'; features: Feature[] };

type Raw = { geometry?: { type?: unknown; coordinates?: unknown } | null; properties?: Record<string, unknown> | null };

const list = (body: unknown): Raw[] => {
  const features = (body as { features?: unknown } | null)?.features;
  return Array.isArray(features) ? (features as Raw[]) : [];
};
const str = (v: unknown, max = 200): string => (typeof v === 'string' ? v.slice(0, max) : typeof v === 'number' ? String(v) : '');

export interface Storm { id: string; name: string; alert: string; severity: string; geometryUrl: string }

/** Storms GDACS still marks as current, from its event search. */
export function currentStorms(body: unknown): Storm[] {
  const out: Storm[] = [];
  for (const { properties: p } of list(body)) {
    if (!p || str(p.eventtype) !== 'TC' || str(p.iscurrent).toLowerCase() !== 'true') continue;
    const id = str(p.eventid, 12);
    const episode = str(p.episodeid, 12);
    if (!/^\d+$/.test(id) || !/^\d+$/.test(episode) || out.some(s => s.id === id)) continue;
    out.push({
      id,
      name: str(p.name) || str(p.eventname) || 'Tropical cyclone',
      alert: str(p.alertlevel, 12),
      severity: str((p.severitydata as { severitytext?: unknown } | undefined)?.severitytext),
      // Built here from checked ids, so a response can't point the server elsewhere.
      geometryUrl: `https://www.gdacs.org/gdacsapi/api/polygons/getgeometry?eventtype=TC&eventid=${id}&episodeid=${episode}`,
    });
  }
  return out;
}

/** A storm's track line, forecast cone and positions from GDACS geometry. */
export function stormFeatures(storm: Storm, body: unknown): Feature[] {
  const out: Feature[] = [];
  for (const { geometry: g, properties: p } of list(body)) {
    const cls = str(p?.Class);
    const kind = cls.startsWith('Poly_Cones') ? 'cone'
      : cls.startsWith('Line_Line') ? 'track'
      : /^Point_\d+$/.test(cls) ? 'position'
      : null;
    if (!kind || !g || typeof g.type !== 'string' || !g.coordinates) continue;
    out.push({
      type: 'Feature',
      geometry: { type: g.type, coordinates: g.coordinates },
      properties: {
        kind, name: storm.name, alert: storm.alert, severity: storm.severity,
        time: kind === 'position' ? str(p?.trackdate) : '',
      },
    });
  }
  return out;
}

const altitude = (value: unknown, unit: unknown, code: unknown): string => {
  const v = str(value, 12);
  if (!v || Number(v) <= -9000) return 'unlimited';
  if (v === '0') return 'surface';
  return [str(unit, 4) === 'FL' ? `FL${v}` : `${v} ${str(unit, 6)}`, str(code, 6)].filter(Boolean).join(' ').trim();
};

/** FAA prohibited (P) and restricted (R) airspace, trimmed to what the popup shows. */
export function airspaceFeatures(body: unknown): Feature[] {
  const out: Feature[] = [];
  for (const { geometry: g, properties: p } of list(body)) {
    if (!p || !g || (g.type !== 'Polygon' && g.type !== 'MultiPolygon') || !g.coordinates) continue;
    const kind = str(p.TYPE_CODE, 2);
    if (kind !== 'P' && kind !== 'R') continue;
    out.push({
      type: 'Feature',
      geometry: { type: g.type, coordinates: g.coordinates },
      properties: {
        kind,
        name: str(p.NAME) || 'Unnamed zone',
        floor: altitude(p.LOWER_VAL, p.LOWER_UOM, p.LOWER_CODE),
        ceiling: altitude(p.UPPER_VAL, p.UPPER_UOM, p.UPPER_CODE),
        times: str(p.TIMESOFUSE),
      },
    });
  }
  return out;
}

const HALF_WORLD = 20037508.342789244;

/** A tile's Web-Mercator bounding box from the query, or null if it isn't one. */
export function parseBbox(raw: string | null): string | null {
  const parts = (raw ?? '').split(',');
  if (parts.length !== 4 || parts.some(p => !/^-?\d+(\.\d+)?$/.test(p))) return null;
  const [w, s, e, n] = parts.map(Number);
  if ([w, s, e, n].some(v => Math.abs(v) > HALF_WORLD + 1) || w >= e || s >= n) return null;
  return [w, s, e, n].join(',');
}
