import { afterEach, describe, expect, it, vi } from 'vitest';
import { CORRIO_API, CORRIO_SOURCE, CORRIO_USER_AGENT, fetchCorrioCameras, parseCorrioCameras } from './corrio';

const row = (overrides: Record<string, unknown> = {}) => ({
  apiId: '44',
  cameraId: 192837,
  nome: 'RUA JARDIM BOTÂNICO X RUA PACHECO LEÃO',
  lat: -22.96639,
  lon: -43.219492,
  ...overrides,
});

describe('COR.Rio camera inventory', () => {
  it('maps a COR.Rio row to an OSIRIS WebRTC camera', () => {
    expect(parseCorrioCameras([row()])).toEqual([{
      id: 'corrio-000044',
      lat: -22.96639,
      lng: -43.219492,
      name: 'RUA JARDIM BOTÂNICO X RUA PACHECO LEÃO',
      city: 'Rio de Janeiro',
      country: 'Brazil',
      stream_type: 'webrtc',
      stream_url: 'corrio:000044',
      source: CORRIO_SOURCE,
    }]);
  });

  it('accepts the wrapped payload and numeric or unpadded ids', () => {
    const cameras = parseCorrioCameras({ cameras: [row({ apiId: 44, lat: '-22.96639', lon: '-43.219492', nome: '  Rua   A  ' })] });
    expect(cameras).toHaveLength(1);
    expect(cameras[0].id).toBe('corrio-000044');
    expect(cameras[0].name).toBe('Rua A');
    expect(cameras[0].lat).toBe(-22.96639);
  });

  it('drops duplicates, nameless rows, bad coordinates and rows outside Rio', () => {
    const cameras = parseCorrioCameras([
      row({ apiId: '44', nome: 'First' }),
      row({ apiId: '000044', nome: 'Duplicate' }),
      row({ apiId: '45', nome: '   ' }),
      row({ apiId: '46', lat: 'not-a-number' }),
      row({ apiId: '47', lat: 23.55, lon: 46.63 }), // São Paulo is not COR.Rio
      row({ apiId: '../../etc', nome: 'Bad id' }),
      row({ apiId: '48', nome: 'Second' }),
    ]);
    expect(cameras.map(c => [c.id, c.name])).toEqual([
      ['corrio-000044', 'First'],
      ['corrio-000048', 'Second'],
    ]);
  });

  it('returns nothing for a payload that is not an inventory', () => {
    expect(parseCorrioCameras(null)).toEqual([]);
    expect(parseCorrioCameras({ error: 'down' })).toEqual([]);
    expect(parseCorrioCameras('nope')).toEqual([]);
  });
});

describe('fetchCorrioCameras', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('asks COR.Rio for the full inventory with the app headers', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const fetchMock = vi.fn().mockResolvedValue(Response.json([row()]));
    vi.stubGlobal('fetch', fetchMock);

    const cameras = await fetchCorrioCameras();

    expect(cameras).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`${CORRIO_API}/api/cameras/?limit=0`);
    expect(init.method ?? 'GET').toBe('GET');
    expect(init.headers).toMatchObject({
      Accept: 'application/json',
      'User-Agent': CORRIO_USER_AGENT,
      Origin: CORRIO_API,
      Referer: `${CORRIO_API}/`,
    });
  });

  it('throws on an upstream error so the cache keeps the last good list', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 503 })));
    await expect(fetchCorrioCameras()).rejects.toThrow('COR.Rio HTTP 503');
  });

  it('throws when the upstream answers with no usable cameras', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json([])));
    await expect(fetchCorrioCameras()).rejects.toThrow('COR.Rio: no cameras');
  });
});
