import { expect, it } from 'vitest';
import { mexicoState, municipalityAt } from './mexico-municipality';

const square = [[-101, 25], [-100, 25], [-100, 26], [-101, 26], [-101, 25]];
const hole = square.map(([x, y]) => [(x - 100.5) / 2, (y + 25.5) / 2]);
const properties = { cvegeo: '19039', nomgeo: 'Monterrey', pob_total: '1142994' };
const state = {
  metadatos: { Fuente_informacion_estadistica: 'INEGI. Censo de Población y Vivienda, 2020',
    Fuente_informacion_vectorial: 'INEGI. Marco Geoestadístico, diciembre de 2025' },
  features: [{ properties, geometry: { type: 'MultiPolygon' as const, coordinates: [[square, hole]] } }],
};

it('uses INEGI codes including states where GeoNames numbering differs', () => {
  expect(mexicoState('Chiapas')).toBe('07');
  expect(mexicoState('Nuevo León')).toBe('19');
  expect(mexicoState('Mexico City')).toBe('09');
  expect(mexicoState('Unknown')).toBeUndefined();
});

it('checks polygon containment, excludes holes and retains census attribution', () => {
  expect(municipalityAt(state, 25.9, -100.1)).toMatchObject({
    code: '19039', name: 'Monterrey', population: 1142994, census: state.metadatos.Fuente_informacion_estadistica,
  });
  expect(municipalityAt(state, 25.5, -100.5)).toBeNull();
  expect(municipalityAt(state, 26.1, -100.1)).toBeNull();
  expect(municipalityAt({ features: [] }, 25.9, -100.1)).toBeNull();
});

it('handles single polygons and withholds missing or unattributed census figures', () => {
  const feature = { properties, geometry: { type: 'Polygon' as const, coordinates: [square] } };
  expect(municipalityAt({ features: [feature] }, 25.5, -100.5)).toMatchObject({ name: 'Monterrey', population: null });
  expect(municipalityAt({ ...state, features: [{
    ...feature, properties: { ...properties, pob_total: 'N/D' },
  }] }, 25.5, -100.5)?.population).toBeNull();
});

it('does not pass malformed provider fields to the dossier', () => {
  const invalid = { ...properties, nomgeo: { label: 'Monterrey' } };
  const features = [{ ...state.features[0], properties: invalid }];
  expect(municipalityAt({ ...state, features }, 25.9, -100.1)).toBeNull();
});
