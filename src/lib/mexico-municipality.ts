import { pointInPolygon } from './aoi';

// GeoNames labels in places.json, in INEGI state-code order (the codes differ).
const states = [
  'Aguascalientes', 'Baja California', 'Baja California Sur', 'Campeche', 'Coahuila',
  'Colima', 'Chiapas', 'Chihuahua', 'Mexico City', 'Durango', 'Guanajuato', 'Guerrero',
  'Hidalgo', 'Jalisco', 'México', 'Michoacán', 'Morelos', 'Nayarit', 'Nuevo León',
  'Oaxaca', 'Puebla', 'Querétaro', 'Quintana Roo', 'San Luis Potosí', 'Sinaloa',
  'Sonora', 'Tabasco', 'Tamaulipas', 'Tlaxcala', 'Veracruz', 'Yucatán', 'Zacatecas',
];

export function mexicoState(region: string) {
  const code = states.indexOf(region) + 1;
  return code ? String(code).padStart(2, '0') : undefined;
}

interface State {
  metadatos?: { Fuente_informacion_estadistica?: unknown; Fuente_informacion_vectorial?: unknown };
  features: {
    properties: { cvegeo: unknown; nomgeo: unknown; pob_total: unknown };
    geometry: { type: 'MultiPolygon'; coordinates: number[][][][] } | { type: 'Polygon'; coordinates: number[][][] };
  }[];
}

function label(value: unknown) {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

export function municipalityAt(state: State, lat: number, lng: number) {
  const contains = (ring: number[][]) => pointInPolygon(lng, lat, ring);
  for (const { properties, geometry } of state.features) {
    if (geometry?.type !== 'Polygon' && geometry?.type !== 'MultiPolygon') continue;
    const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
    if (!polygons.some(([outer, ...holes]) => outer && contains(outer) && !holes.some(contains))) continue;
    const code = label(properties?.cvegeo);
    const name = label(properties?.nomgeo);
    if (!code || !/^\d{5}$/.test(code) || !name) continue;
    const census = label(state.metadatos?.Fuente_informacion_estadistica);
    const population = label(properties.pob_total);
    return {
      code, name,
      population: census && population && /^\d+$/.test(population) ? Number(population) : null,
      census, boundaries: label(state.metadatos?.Fuente_informacion_vectorial),
    };
  }
  return null;
}

export type Municipality = NonNullable<ReturnType<typeof municipalityAt>>;

// A state can exceed 10 MB. Keep at most two states, including downloads in
// progress. Share each read and back off for a minute after a failed request.
const recent = new Map<string, { until: number; data: Promise<State>; loading: boolean }>();
const retryAfter = new Map<string, number>();

async function readState(code: string): Promise<State> {
  const res = await fetch('https://gaia.inegi.org.mx/wscatgeo/v2/geo/mgem/' + code, {
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error('INEGI unavailable');
  const state: State = await res.json();
  if (!Array.isArray(state?.features) || !state.features.length) throw new Error('Missing municipal boundaries');
  return state;
}

export async function mexicoMunicipality(region: string, lat: number, lng: number) {
  const code = mexicoState(region);
  if (!code) return null;
  const now = Date.now();
  if ((retryAfter.get(code) ?? 0) > now) throw new Error('INEGI unavailable');
  let hit = recent.get(code);
  if (!hit || hit.until <= now) {
    recent.delete(code);
    if (recent.size >= 2) {
      const oldest = [...recent].find(([, entry]) => !entry.loading);
      if (!oldest) throw new Error('INEGI busy');
      recent.delete(oldest[0]);
    }
    hit = { data: readState(code), until: now + 86400000, loading: true };
    recent.set(code, hit);
  }
  try {
    return municipalityAt(await hit.data, lat, lng);
  } catch (error) {
    recent.delete(code);
    retryAfter.set(code, Date.now() + 60000);
    throw error;
  } finally {
    hit.loading = false;
  }
}
