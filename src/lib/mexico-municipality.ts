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
  metadatos?: { Fuente_informacion_estadistica: string; Fuente_informacion_vectorial: string };
  features: {
    properties: { cvegeo: string; nomgeo: string; pob_total: string };
    geometry: { type: string; coordinates: number[][][][] };
  }[];
}

export function municipalityAt(state: State, lat: number, lng: number) {
  for (const { properties, geometry } of state.features) {
    if (geometry?.type !== 'MultiPolygon') continue;
    const contains = (ring: number[][]) => pointInPolygon(lng, lat, ring);
    if (!geometry.coordinates.some(([outer, ...holes]) => outer && contains(outer) && !holes.some(contains))) continue;
    return {
      code: properties.cvegeo, name: properties.nomgeo,
      population: /^\d+$/.test(properties.pob_total) ? Number(properties.pob_total) : null,
      census: state.metadatos?.Fuente_informacion_estadistica,
      boundaries: state.metadatos?.Fuente_informacion_vectorial,
    };
  }
  return null;
}

// State geometries are large. Share concurrent requests and retain only two
// states in memory. Only the selected municipality's attributes go to the client.
const recent = new Map<string, { until: number; data: Promise<State> }>();

export async function mexicoMunicipality(region: string, lat: number, lng: number) {
  const code = mexicoState(region);
  if (!code) return null;
  let hit = recent.get(code);
  if (!hit || hit.until < Date.now()) {
    const data = fetch('https://gaia.inegi.org.mx/wscatgeo/v2/geo/mgem/' + code, {
      signal: AbortSignal.timeout(5000),
    }).then(async res => {
      if (!res.ok) throw new Error('INEGI unavailable');
      const state: State = await res.json();
      if (!Array.isArray(state?.features)) throw new Error('Missing municipal boundaries');
      return state;
    });
    hit = { data, until: Date.now() + 86400000 };
    recent.delete(code);
    recent.set(code, hit);
    if (recent.size > 2) recent.delete(recent.keys().next().value!);
  }
  try {
    return municipalityAt(await hit.data, lat, lng);
  } catch {
    if (recent.get(code) === hit) recent.delete(code);
    return null;
  }
}
