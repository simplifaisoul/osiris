import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearSourceCache } from '@/lib/sourceCache';
import { fetchNorthEastCameras, LIST_URL, listPictures, MAP_URL, mapPoints, northEastCameras, STALE_MS } from './northeast';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  clearSourceCache();
});

const PICS = '/sites/default/files/images/cameras';
const row = (node: number, file: string) =>
  `<div class="views-field views-field-field-image"><div class="field-content">  <a href="/node/${node}"><img loading="lazy" src="${PICS}/${file}?v=1795720502" width="640" height="480" alt="CCTV image" />\n</a>`;

/** The list page: a Gateshead camera, a Durham one, a Vaisala one, a numbered weather one and a Tyne Tunnel junction. */
const LIST = [
  row(700, 'GH_A1114B1.jpg'),
  row(644, 'dutmc_11.jpg'),
  row(801, 'VAISALACCTV58.jpg'),
  row(802, 'METCCTV00003.jpg'),
  row(803, 'NT_A187C1.jpg'),
].join('\n');

const point = (id: number, title: string, lat = 54.95, lon = -1.6) => ({ type: 'point', lat, lon, entity_id: String(id), tooltip: { value: title } });
const settings = (features: object[]) =>
  `<script type="application/json" data-drupal-selector="drupal-settings-json">${JSON.stringify({ leaflet: { 'leaflet-view-map-page-1': { features } } })}</script>`;
const MAP = settings([
  point(700, 'Gateshead - A1114 Clockmill Road / Team Street', 54.958142, -1.594013),
  point(644, "A167 Cock O' the North Rbt, Durham", 54.753087680233, -1.5904928592016),
  point(801, 'Durham - A689 Addison Road / B1286'),
  point(802, 'Gateshead - Clayton Terrace Road / Garesfield'),
  point(803, 'North Tyneside - A187 (East Howdon Bypass) / A19 Tyne Tunnel'),
  point(999, 'Newcastle - no picture'),
]);

describe('North East England cameras', () => {
  it('pairs each listed picture with its point, leaving out other owners', () => {
    expect(northEastCameras(listPictures(LIST), mapPoints(MAP))).toEqual([
      {
        id: 'netraffic-700', lat: 54.958142, lng: -1.594013,
        name: 'A1114 Clockmill Road / Team Street', city: 'Gateshead', country: 'United Kingdom',
        feed_url: `https://www.netrafficcams.co.uk${PICS}/GH_A1114B1.jpg`, source: 'Tyne and Wear UTMC',
      },
      {
        id: 'netraffic-644', lat: 54.753088, lng: -1.590493,
        name: "A167 Cock O' the North Rbt, Durham", city: 'Durham', country: 'United Kingdom',
        feed_url: `https://www.netrafficcams.co.uk${PICS}/dutmc_11.jpg`, source: 'Tyne and Wear UTMC',
      },
    ]);
  });

  it('leaves out misplaced points and pictures off the camera folder', () => {
    expect(northEastCameras(listPictures(LIST), mapPoints(settings([point(700, 'Gateshead - A1', 0, 0)])))).toEqual([]);
    expect(listPictures('<a href="/node/5"><img src="/elsewhere/x.jpg"').size).toBe(0);
    expect(mapPoints('<html></html>')).toEqual([]);
  });

  it('leaves out cameras whose picture has stopped', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.stubGlobal('fetch', vi.fn(async (url: string | URL, init?: RequestInit) => {
      if (String(url) === LIST_URL) return new Response(LIST);
      if (String(url) === MAP_URL) return new Response(MAP);
      expect(init?.method).toBe('HEAD');
      const age = String(url).endsWith('/dutmc_11.jpg') ? STALE_MS + 1000 : 60_000;
      return new Response(null, { headers: { 'last-modified': new Date(Date.now() - age).toUTCString() } });
    }));
    expect((await fetchNorthEastCameras()).map(c => c.id)).toEqual(['netraffic-700']);
  });
});
