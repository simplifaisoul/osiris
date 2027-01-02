import { expect, it } from 'vitest';
import { GET } from './route';

const liveIt = process.env.RUN_LIVE_TESTS === '1' ? it : it.skip;

liveIt.each([
  [25.67, -100.31, '19039', 'Monterrey'],
  [19.43, -99.13, '09015', 'Cuauhtémoc'],
] as const)('identifies the INEGI municipality at %s, %s', async (lat, lng, code, name) => {
  const response = await GET(new Request(`https://example.org/api/region-dossier?municipality=1&lat=${lat}&lng=${lng}`));
  expect(response.status).toBe(200);
  const { municipality } = await response.json();
  expect(municipality).toMatchObject({ code, name });
  expect(municipality.population).toBeGreaterThan(0);
  expect(municipality.census).toMatch(/\d{4}/);
  expect(municipality.boundaries).toMatch(/\d{4}/);
});
