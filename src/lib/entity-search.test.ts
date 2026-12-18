import { describe, it, expect, beforeEach } from 'vitest';
import {
  buildIndex, getSearchCounts, heightText, normalise, publishSearchable, rankEntities, searchEntities,
  type FlightRecord, type FlightSet, type SatelliteRecord,
} from './entity-search';

const flight = (over: Partial<FlightRecord> = {}): FlightRecord => ({ icao24: '86eaea', callsign: 'ANA216', registration: 'JA880A', model: 'B789', lat: 35.5, lng: 134.1, alt: 11_887, ...over });
const sat = (over: Partial<SatelliteRecord> = {}): SatelliteRecord => ({ name: 'STARLINK-35508', noradId: '65912', category: 'comms', lat: 35.6, lng: -109.7, alt: 465, ...over });

const labels = (hits: { label: string }[]) => hits.map(h => h.label);

describe('entity search', () => {
  const flights: FlightSet[] = [
    { group: 'commercial', list: [flight(), flight({ icao24: '8678e2', callsign: 'ANA255', registration: 'JA716A', model: 'B772' }), flight({ icao24: '840d6e', callsign: 'TOK504', registration: 'JA03QQ', model: 'AT46' })] },
    { group: 'military', list: [flight({ icao24: 'ae1234', callsign: 'RCH216', registration: '', model: 'C17' })] },
  ];
  const sats = [sat(), sat({ name: 'STARLINK-1007', noradId: '44713' }), sat({ name: 'ISS (ZARYA)', noradId: '25544', category: 'science' })];
  const index = buildIndex(flights, sats);

  it('ignores case, spaces and punctuation', () => {
    expect(normalise(' Starlink 35508 ')).toBe('starlink35508');
    expect(labels(rankEntities(index, 'starlink 35508'))).toEqual(['STARLINK-35508']);
  });

  it('puts an exact name first, then names starting with the query, then the rest', () => {
    expect(labels(rankEntities(index, 'ana216'))[0]).toBe('ANA216');
    // "216" starts nothing but is inside ANA216 and RCH216.
    expect(labels(rankEntities(index, '216')).sort()).toEqual(['ANA216', 'RCH216']);
    expect(labels(rankEntities(index, 'ana'))).toEqual(['ANA216', 'ANA255']);
  });

  it('finds aircraft by registration, hex or type, and satellites by NORAD number', () => {
    expect(labels(rankEntities(index, 'JA03QQ'))).toEqual(['TOK504']);
    expect(labels(rankEntities(index, '840d6e'))).toEqual(['TOK504']);
    expect(labels(rankEntities(index, 'AT46'))).toEqual(['TOK504']);
    expect(labels(rankEntities(index, '25544'))).toEqual(['ISS (ZARYA)']);
  });

  it('says what each result is', () => {
    const [plane] = rankEntities(index, 'RCH216');
    expect(plane).toMatchObject({ kind: 'aircraft', group: 'military', detail: 'MILITARY · C17' });
    const [iss] = rankEntities(index, 'iss');
    expect(iss).toMatchObject({ kind: 'satellite', detail: 'SCIENCE · NORAD 25544' });
  });

  it('keeps to the limit and answers nothing for an empty query', () => {
    expect(rankEntities(index, 'a', 2)).toHaveLength(2);
    expect(rankEntities(index, '  -- ')).toEqual([]);
  });

  it('leaves out the feeds\' stand-ins for a missing registration or type', () => {
    const blank = buildIndex([{ group: 'commercial', list: [flight({ icao24: 'a1b2c3', callsign: 'JBU988', registration: 'N/A', model: 'Unknown' })] }], []);
    expect(blank[0].hit.detail).toBe('COMMERCIAL');
    expect(rankEntities(blank, 'na')).toEqual([]);
    expect(rankEntities(blank, 'unknown')).toEqual([]);
  });

  it('lists an aircraft once when two feeds both carry it', () => {
    const twice = buildIndex([{ group: 'commercial', list: [flight()] }, { group: 'private', list: [flight({ icao24: '86EAEA' })] }], []);
    expect(twice).toHaveLength(1);
  });

  it('shows height as a flight level or kilometres', () => {
    expect(heightText(rankEntities(index, 'ANA216')[0])).toBe('FL390');
    expect(heightText({ kind: 'aircraft', group: 'private', record: flight({ alt: 600 }), label: '', detail: '' })).toBe('FL020');
    expect(heightText({ kind: 'aircraft', group: 'private', record: flight({ grounded: true }), label: '', detail: '' })).toBe('GND');
    expect(heightText(rankEntities(index, '65912')[0])).toBe('465 KM');
  });
});

describe('what the map publishes', () => {
  beforeEach(() => publishSearchable({ flights: [], satellites: [] }));

  it('searches the latest lists and counts them', () => {
    publishSearchable({ flights: [{ group: 'commercial', list: [flight()] }] });
    publishSearchable({ satellites: [sat()] });
    expect(getSearchCounts()).toEqual({ aircraft: 1, satellites: 1 });
    expect(labels(searchEntities('ana'))).toEqual(['ANA216']);
    // A layer turned off takes its entities out of the search.
    publishSearchable({ flights: [{ group: 'commercial', list: [] }] });
    expect(searchEntities('ana')).toEqual([]);
    expect(labels(searchEntities('starlink'))).toEqual(['STARLINK-35508']);
  });
});
