import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchSpainCameras } from './spain';

afterEach(() => {
  vi.unstubAllGlobals();
});

const row = (id: number, latitud: string, longitud: string) => ({
  id, latitud, longitud, carretera: 'A-7', pk: '355.43', sentido: '+', provincia: 46, imagen: `https://infocar.dgt.es/etraffic/data/camaras/${id}.jpg`,
});

describe('DGT cameras', () => {
  it('puts a lost minus sign back and leaves out points outside Spain', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ camaras: [
      row(1, '39.4699', '-0.3763'), // Valencia, as listed
      row(2, '-39.33855556', '-0.43011944'), // listed 39° S
      row(3, '3.45681', '-0.36675'), // a digit dropped: no way to tell where
    ] })));
    const dgt = (await fetchSpainCameras()).filter(c => c.source === 'DGT');
    expect(dgt.map(c => [c.id, c.lat, c.lng])).toEqual([
      ['dgt-1', 39.4699, -0.3763],
      ['dgt-2', 39.33855556, -0.43011944],
    ]);
  });
});
