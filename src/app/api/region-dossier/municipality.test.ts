import { afterEach, expect, it, vi } from 'vitest';
import { GET } from './route';

vi.mock('@/lib/httpJson', () => ({ httpJson: async () => ({}), OSIRIS_UA: 'test' }));

afterEach(() => { vi.unstubAllGlobals(); });

const lookup = (lat: number, lng: number) =>
  GET(new Request(`https://example.org/api/region-dossier?municipality=1&lat=${lat}&lng=${lng}`));

it('does not contact any provider for a non-Mexican municipality request', async () => {
  const fetcher = vi.fn(async () => new Response(null, { status: 503 }));
  vi.stubGlobal('fetch', fetcher);
  expect((await lookup(35.681, 139.691)).status).toBe(200);
  expect(fetcher).not.toHaveBeenCalled();
});

it('shares a state download between clicks and returns only the containing municipality', async () => {
  const ring = [[-101, 25], [-100, 25], [-100, 26], [-101, 26], [-101, 25]];
  const fetcher = vi.fn(async () => Response.json({
    metadatos: { Fuente_informacion_estadistica: 'INEGI. Censo de Población y Vivienda, 2020' },
    features: [{
      properties: { cvegeo: '19039', nomgeo: 'Monterrey', pob_total: '1142994' },
      geometry: { type: 'MultiPolygon', coordinates: [[ring]] },
    }],
  }));
  vi.stubGlobal('fetch', fetcher);
  const responses = await Promise.all([lookup(25.67, -100.31), lookup(25.68, -100.32)]);
  expect(fetcher).toHaveBeenCalledExactlyOnceWith('https://gaia.inegi.org.mx/wscatgeo/v2/geo/mgem/19', expect.anything());
  for (const res of responses) {
    const data = await res.json();
    expect(data).toEqual({ municipality: { code: '19039', name: 'Monterrey', population: 1142994,
      census: 'INEGI. Censo de Población y Vivienda, 2020' } });
  }
});

it('keeps ordinary Mexican dossiers independent of INEGI', async () => {
  const fetcher = vi.fn(async () => new Response(null, { status: 503 }));
  vi.stubGlobal('fetch', fetcher);
  const res = await GET(new Request('https://example.org/api/region-dossier?lat=19.43&lng=-99.13'));
  expect((await res.json()).location.country_code).toBe('MX');
  expect(fetcher).not.toHaveBeenCalledWith(expect.stringContaining('inegi.org.mx'), expect.anything());
});

it('reports a provider outage and backs off on immediate retries', async () => {
  const fetcher = vi.fn(async () => new Response(null, { status: 503 }));
  vi.stubGlobal('fetch', fetcher);
  expect((await lookup(17.06, -96.72)).status).toBe(503);
  expect((await lookup(17.06, -96.72)).status).toBe(503);
  expect(fetcher).toHaveBeenCalledTimes(1);
});
