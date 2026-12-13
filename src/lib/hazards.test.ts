import { describe, expect, it } from 'vitest';
import { airspaceFeatures, currentStorms, parseBbox, stormFeatures } from './hazards';

const event = (over: object) => ({ properties: { eventtype: 'TC', iscurrent: 'true', eventid: 1, episodeid: 2, name: 'Test', ...over } });

describe('currentStorms', () => {
  it('keeps only current cyclones with numeric ids, once each', () => {
    const storms = currentStorms({ features: [event({}), event({}), event({ eventid: 3, iscurrent: 'false' }), event({ eventid: '4&x=1' })] });
    expect(storms.map(s => s.id)).toEqual(['1']);
    expect(storms[0].geometryUrl).toContain('eventid=1&episodeid=2');
  });
});

describe('stormFeatures', () => {
  it('keeps cone, track and positions and drops the rest', () => {
    const f = (Class: string) => ({ geometry: { type: 'Point', coordinates: [0, 0] }, properties: { Class } });
    const [storm] = currentStorms({ features: [event({})] });
    const out = stormFeatures(storm, { features: ['Poly_Cones', 'Line_Line_0', 'Point_1', 'Point_Centroid', 'Poly_Green'].map(f) });
    expect(out.map(x => x.properties.kind)).toEqual(['cone', 'track', 'position']);
  });
});

describe('airspaceFeatures', () => {
  it('keeps prohibited and restricted polygons', () => {
    const f = (TYPE_CODE: string) => ({ geometry: { type: 'Polygon', coordinates: [[]] }, properties: { TYPE_CODE, NAME: 'P-1', LOWER_VAL: '0', UPPER_VAL: '180', UPPER_UOM: 'FL' } });
    const out = airspaceFeatures({ features: [f('P'), f('MOA')] });
    expect(out).toHaveLength(1);
    expect(out[0].properties).toMatchObject({ floor: 'surface', ceiling: 'FL180' });
  });
});

describe('parseBbox', () => {
  it('accepts a tile box and refuses anything else', () => {
    expect(parseBbox('-10,-10,10,10')).toBe('-10,-10,10,10');
    expect(parseBbox('10,0,-10,5')).toBeNull();
    expect(parseBbox('0,0,1,1&layers=x')).toBeNull();
    expect(parseBbox(null)).toBeNull();
  });
});
