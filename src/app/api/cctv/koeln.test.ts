import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearSourceCache } from '@/lib/sourceCache';
import { fetchKoelnCameras, KML_URL, koelnCameras } from './koeln';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  clearSourceCache();
});

const placemark = (name: string, n: string, coordinates: string, host = 'https://assets.koeln.de') => `
  <Placemark id="0">
    <name><![CDATA[${name}]]></name>
    <description><![CDATA[<img class="stp_cam_pic" src="${host}/stadtinfo/verkehr/webcams/live/verkehrscam-${n}.jpg?no_cache=202612060032" />]]></description>
    <Point><coordinates>${coordinates}</coordinates></Point>
  </Placemark>`;

const KML = `<kml><Document>${[
  placemark('Ebertplatz', '14', '6.95898,50.951'),
  placemark('Neumarkt', '02', '6.946232,50.93589'),
  placemark('Neumarkt again', '02', '6.946232,50.93589'),
  placemark('Elsewhere', '30', '13.4,52.5'),
  placemark('Other host', '31', '6.95,50.94', 'https://elsewhere.example'),
].join('')}</Document></kml>`;

describe('Köln traffic cameras', () => {
  it('reads each camera once, at its place, with its picture', () => {
    expect(koelnCameras(KML)).toEqual([
      {
        id: 'koeln-14', lat: 50.951, lng: 6.95898, name: 'Ebertplatz', city: 'Köln', country: 'Germany',
        feed_url: 'https://assets.koeln.de/stadtinfo/verkehr/webcams/live/verkehrscam-14.jpg', source: 'Stadt Köln',
      },
      {
        id: 'koeln-02', lat: 50.93589, lng: 6.946232, name: 'Neumarkt', city: 'Köln', country: 'Germany',
        feed_url: 'https://assets.koeln.de/stadtinfo/verkehr/webcams/live/verkehrscam-02.jpg', source: 'Stadt Köln',
      },
    ]);
  });

  it('asks only for the KML, never the pictures', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const fetchMock = vi.fn(async (url: string | URL) => {
      expect(String(url)).toBe(KML_URL);
      return new Response(KML);
    });
    vi.stubGlobal('fetch', fetchMock);
    expect((await fetchKoelnCameras()).map(c => c.id)).toEqual(['koeln-14', 'koeln-02']);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
