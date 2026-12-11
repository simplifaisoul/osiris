import { afterEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { GET, toGeoJson } from './route';
import { joinFaaAirportEvents } from '@/lib/faa-airport-status';

const get = (query: string) => GET(new NextRequest(`http://localhost/api/sources${query}`));

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('turning a JSON answer into points', () => {
  it('keeps a GeoJSON FeatureCollection as it is', () => {
    const out = toGeoJson({
      type: 'FeatureCollection',
      features: [{
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [2, 1] },
        properties: { name: 'One' },
      }],
    });
    expect(out?.features).toHaveLength(1);
    expect(out?.features[0].geometry).toEqual({ type: 'Point', coordinates: [2, 1] });
    expect(out?.features[0].properties).toEqual({ name: 'One' });
  });

  it('reads latitude and longitude in a flat array, including string numbers', () => {
    const out = toGeoJson([{ name: 'One', latitude: '51.5', longitude: '-0.12' }]);
    expect(out?.features).toHaveLength(1);
    expect(out?.features[0].geometry).toEqual({ type: 'Point', coordinates: [-0.12, 51.5] });
    expect(out?.features[0].properties.name).toBe('One');
  });

  it('finds a list under a wrapper and coordinates under location', () => {
    const out = toGeoJson({
      results: [{ category: 'theft', location: { latitude: '51.5', longitude: '-0.1' } }],
    });
    expect(out?.features).toHaveLength(1);
    expect(out?.features[0].geometry).toEqual({ type: 'Point', coordinates: [-0.1, 51.5] });
    expect(out?.features[0].properties.category).toBe('theft');
  });

  it('reads a lat/lng pair and a single object', () => {
    const out = toGeoJson({ name: 'A country', latlng: [51.5, -0.12] });
    expect(out?.features).toHaveLength(1);
    expect(out?.features[0].geometry).toEqual({ type: 'Point', coordinates: [-0.12, 51.5] });
  });

  it('reads a GeoJSON pair on an item that is not a Feature', () => {
    const out = toGeoJson([{ name: 'One', coordinates: [-0.12, 51.5] }]);
    expect(out?.features[0].geometry).toEqual({ type: 'Point', coordinates: [-0.12, 51.5] });
  });

  it('turns an aviation area of {lat, lon} vertices into a polygon', () => {
    const out = toGeoJson([{
      hazard: 'VA',
      geom: 'AREA',
      coords: [{ lat: 1, lon: 2 }, { lat: 1, lon: 3 }, { lat: 2, lon: 3 }, { lat: 1, lon: 2 }],
    }]);
    expect(out?.features[0].geometry).toEqual({
      type: 'Polygon',
      coordinates: [[[2, 1], [3, 1], [3, 2], [2, 1]]],
    });
    expect(out?.features[0].properties.hazard).toBe('VA');
  });

  it('keeps an aviation line open', () => {
    const out = toGeoJson([{
      geometryType: 'LINE',
      coords: [{ lat: '1', lon: '2' }, { lat: '2', lon: '3' }],
    }]);
    expect(out?.features[0].geometry).toEqual({
      type: 'LineString',
      coordinates: [[2, 1], [3, 2]],
    });
  });

  it('answers null when there are no points to draw', () => {
    expect(toGeoJson({ results: [{ name: 'no place' }] })).toBeNull();
    expect(toGeoJson('not JSON at all')).toBeNull();
    expect(toGeoJson(null)).toBeNull();
  });
});

describe('FAA airport events', () => {
  it('joins an event to the airport table for coordinates', () => {
    const out = toGeoJson(joinFaaAirportEvents([{
      airportId: 'EWR',
      groundDelay: { avgDelay: '45' },
      latitude: '0',
      longitude: '0',
    }]));
    expect(out?.features[0].geometry).toEqual({ type: 'Point', coordinates: [-74.1745, 40.6895] });
    expect(out?.features[0].properties.status).toBe('Ground delay · 45 min');
  });

  it('keeps the FAA position for an airport outside the table', () => {
    const out = toGeoJson(joinFaaAirportEvents([{
      airportId: 'ZZZ',
      freeForm: { text: 'Runway closed' },
      latitude: '10',
      longitude: '20',
    }]));
    expect(out?.features[0].geometry).toEqual({ type: 'Point', coordinates: [20, 10] });
    expect(out?.features[0].properties.notice).toBe('Runway closed');
  });

  it('leaves another list alone', () => {
    const list = [{ lat: 1, lon: 2 }];
    expect(joinFaaAirportEvents(list)).toBe(list);
  });
});

describe('GET /api/sources', () => {
  it('asks for a URL', async () => {
    const res = await get('');
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/url/i);
  });

  it('refuses an address that is not http or https', async () => {
    const res = await get(`?url=${encodeURIComponent('file:///etc/passwd')}`);
    expect(res.status).toBe(400);
  });

  it('refuses a private target without asking the network', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const res = await get(`?url=${encodeURIComponent('http://localhost/internal')}`);
    expect(res.status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('converts a JSON list from a public address', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json([
      { name: 'One', lat: 1, lng: 2 },
    ])));
    const res = await get(`?url=${encodeURIComponent('http://1.1.1.1/data.json')}`);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.count).toBe(1);
    expect(body.geojson.features[0].geometry).toEqual({ type: 'Point', coordinates: [2, 1] });
  });

  it('names an upstream failure and a non-JSON answer', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('no', { status: 503 })));
    expect((await get(`?url=${encodeURIComponent('http://1.1.1.1/a')}`)).status).toBe(502);

    vi.stubGlobal('fetch', vi.fn(async () => new Response('<html>not json</html>')));
    expect((await get(`?url=${encodeURIComponent('http://1.1.1.1/b')}`)).status).toBe(422);
  });

  it('refuses an answer with no points', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ results: [{ name: 'no place' }] })));
    const res = await get(`?url=${encodeURIComponent('http://1.1.1.1/c')}`);
    expect(res.status).toBe(422);
    expect((await res.json()).error).toMatch(/latitude/i);
  });
});
