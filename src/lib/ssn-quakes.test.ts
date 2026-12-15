import { describe, expect, it } from 'vitest';
import { addSsnQuakes, readSsnPage, ssnCredit, ssnPlace } from './ssn-quakes';

const NOW = Date.parse('2026-12-13T07:00:00Z');

/** The page's script arrays as SSN writes them, trimmed to a few rows. */
const page = (pre: string, d1: string, d2: string, d3 = '[]') => `<html><script>
var epiDataPre = ${pre};var epiData1d = ${d1};
var epiData2d = ${d2};
var epiData3d = ${d3};
var total2 = epiData1d.length + epiData2d.length + epiDataPre.length;
</script></html>`;

const TONALA = '["2026-12-12","7:59:19","15.629","-94.285","4.5","4.8","76 km al SUROESTE de  TONALA, CHIS"]';
const SALINA = '["2026-12-13","5:07:36","15.446","-94.702","17.1","4.1","97 km al SURESTE de  SALINA CRUZ, OAX"]';
const SMALL = '["2026-12-12","21:27:34","22.999","-109.747","13.4","1.7","8 km al SUROESTE de  SAN JOSE DEL CABO, BCS"]';
const OLD = '["2026-12-11","7:13:12","17.371","-94.496","144.7","4.4","69 km al SUR de  MINATITLAN, VER"]';

describe('readSsnPage', () => {
  it('reads the located quakes of M2.5 or more from the last day, in UTC, newest first', () => {
    const quakes = readSsnPage(page('[]', `[${SALINA}]`, `[${SMALL},${TONALA}]`, `[${OLD}]`), NOW);
    expect(quakes).toEqual([
      { id: expect.any(String), source: 'SSN', lat: 15.446, lng: -94.702, depth: 17.1, magnitude: 4.1,
        place: '97 km SE of Salina Cruz, OAX', time: Date.parse('2026-12-13T05:07:36Z') },
      { id: expect.any(String), source: 'SSN', lat: 15.629, lng: -94.285, depth: 4.5, magnitude: 4.8,
        place: '76 km SW of Tonala, CHIS', time: Date.parse('2026-12-12T07:59:19Z') },
    ]);
  });

  it('leaves out the automatic preliminary reports', () => {
    expect(readSsnPage(page(`[${SALINA}]`, '[]', '[]'), NOW)).toEqual([]);
  });

  it('skips malformed rows and keeps the rest', () => {
    const bad = [
      '["2026-12-13","6:42","14.6","-92.3","16.8","4.4","X"]',
      '["2026-12-13","6:00:00","","-92.3","16.8","4.4","X"]',
      '["2026-12-13","6:00:00","14.6","-92.3","16.8","PRELIMINAR","X"]',
      '["2026-12-13","6:00:00","14.6","-92.3","-3","4.4","X"]',
      '["2026-12-13","6:00:00","14.6","-92.3","16.8","4.4",""]',
      '["2026-12-13","11:00:00","14.6","-92.3","16.8","4.4","in the future"]',
      '"not a row"',
      'null',
    ];
    expect(readSsnPage(page('[]', `[${bad.join(',')},${SALINA}]`, '[]'), NOW)).toHaveLength(1);
  });

  it('counts a row listed twice once, and survives a list that does not parse', () => {
    const html = page('[]', `[${SALINA},${SALINA}]`, '[["broken",]]', '[]');
    expect(readSsnPage(html, NOW)).toHaveLength(1);
    expect(readSsnPage('<html>no lists</html>', NOW)).toEqual([]);
  });
});

describe('ssnPlace', () => {
  it('writes the distance and bearing as USGS does', () => {
    expect(ssnPlace('8 km al SUROESTE de  SAN JOSE DEL CABO, BCS')).toBe('8 km SW of San Jose del Cabo, BCS');
    expect(ssnPlace('43 km al NORESTE de  MATIAS ROMERO, OAX')).toBe('43 km NE of Matias Romero, OAX');
    expect(ssnPlace('6 km al NORTE de  JUCHITAN DE ZARAGOZA, OAX')).toBe('6 km N of Juchitan de Zaragoza, OAX');
  });

  it('keeps any other wording as SSN wrote it, spaces tidied', () => {
    expect(ssnPlace('  GOLFO DE  CALIFORNIA ')).toBe('GOLFO DE CALIFORNIA');
    expect(ssnPlace('10 km al CENTRO de  X, Y')).toBe('10 km al CENTRO de X, Y');
  });
});

describe('addSsnQuakes', () => {
  const [salina] = readSsnPage(page('[]', `[${SALINA}]`, '[]'), NOW);
  const [tonala] = readSsnPage(page('[]', '[]', `[${TONALA}]`), NOW);

  it('drops an SSN quake USGS already lists, even with a different magnitude', () => {
    // us7000u5th: USGS placed the Tonalá quake 1.9 s later and 33.5 km away.
    const usgs = [{ id: 'us7000u5th', time: tonala.time + 1900, lat: 15.835, lng: -94.057, magnitude: 4.8 }];
    // ci41589152: 8 km apart, M2.5 at USGS against M3.5 at SSN.
    const baja = { ...tonala, lat: 31.516, lng: -115.764, magnitude: 3.5, time: tonala.time + 3_600_000 };
    const ci = { id: 'ci41589152', time: baja.time + 100, lat: 31.476, lng: -115.69, magnitude: 2.5 };
    expect(addSsnQuakes([...usgs, ci], [tonala, baja, salina])).toEqual([...usgs, ci, salina]);
  });

  it('keeps a quake close in time but far away, or close by but later', () => {
    const usgs = [{ time: tonala.time, lat: 19.4, lng: -99.1 }, { time: salina.time + 60_000, lat: salina.lat, lng: salina.lng }];
    expect(addSsnQuakes(usgs, [tonala, salina])).toEqual([...usgs, tonala, salina]);
  });

  it('hands back the USGS list itself when SSN adds nothing', () => {
    const usgs = [{ time: 1, lat: 0, lng: 0 }];
    expect(addSsnQuakes(usgs, [])).toBe(usgs);
  });
});

it('cites SSN the way its terms ask', () => {
  expect(ssnCredit(2026)).toBe('SSN (2026): Universidad Nacional Autónoma de México, Instituto de Geofísica, Servicio Sismológico Nacional, México. http://www.ssn.unam.mx');
});
