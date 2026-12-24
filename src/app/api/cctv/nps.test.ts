import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearSourceCache } from '@/lib/sourceCache';
import { fetchNpsCameras, LIST_URL, mapNpsCamera, parseImageDate, PICTURES, STALE_MS, WEBCAMS } from './nps';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  clearSourceCache();
});

const NOW = Date.UTC(2026, 11, 24, 3, 0);

describe('NPS air quality webcams', () => {
  it("reads the list's local times", () => {
    expect(parseImageDate('12/23/2026 07:45 PM MST')).toBe(Date.UTC(2026, 11, 24, 2, 45));
    expect(parseImageDate('12/23/2026 12:15 AM EST')).toBe(Date.UTC(2026, 11, 23, 5, 15));
    expect(parseImageDate('12/23/2026 12:30 PM HST')).toBe(Date.UTC(2026, 11, 23, 22, 30));
    expect(parseImageDate('12/23/2026 07:45 PM XYZ')).toBeNull();
    expect(parseImageDate(undefined)).toBeNull();
  });

  it('maps a park to its 4K picture, its place and its NPS page', () => {
    expect(mapNpsCamera({ abbr: 'grca', name: 'Grand Canyon National Park', imagedate: '12/23/2026 07:45 PM MST' }, NOW)).toEqual({
      id: 'nps-grca', lat: WEBCAMS.grca[0], lng: WEBCAMS.grca[1], name: 'Yavapai Point, looking northwest',
      city: 'Grand Canyon National Park', country: 'US', feed_url: `${PICTURES}grcalarge.jpg`,
      external_url: 'https://www.nps.gov/subjects/air/webcams.htm?site=grca', source: 'National Park Service',
    });
    // The park, without the webcam's place the list adds to it.
    expect(mapNpsCamera({ abbr: 'grsm', name: 'Great Smoky Mountains National Park, Look Rock', imagedate: '12/23/2026 09:45 PM EST' }, NOW)?.city)
      .toBe('Great Smoky Mountains National Park');
  });

  it('leaves out a park OSIRIS cannot place, an old picture and an unreadable time', () => {
    expect(mapNpsCamera({ abbr: 'jotr', name: 'Joshua Tree National Park', imagedate: '12/23/2026 07:00 PM PST' }, NOW)).toBeNull();
    expect(mapNpsCamera({ abbr: 'constructor', imagedate: '12/23/2026 07:00 PM PST' }, NOW)).toBeNull();
    expect(mapNpsCamera({ abbr: 'grca', imagedate: '12/23/2026 03:00 PM MST' }, NOW)).toBeNull();
    expect(mapNpsCamera({ abbr: 'grca', imagedate: 'soon' }, NOW)).toBeNull();
    expect(NOW - parseImageDate('12/23/2026 03:00 PM MST')!).toBeGreaterThan(STALE_MS);
  });

  it('reads the list despite its byte order mark', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
    vi.stubGlobal('fetch', vi.fn(async (url: string | URL) => {
      expect(String(url)).toBe(LIST_URL);
      return new Response('\uFEFF' + JSON.stringify({ parks: [
        { abbr: 'acad', name: 'Acadia National Park', imagedate: '12/23/2026 10:00 PM EST' },
        { abbr: 'mora', name: 'Mount Rainier National Park', imagedate: '12/23/2026 07:00 PM PST' },
      ] }));
    }));
    try {
      expect((await fetchNpsCameras()).map(c => c.id)).toEqual(['nps-acad']);
    } finally {
      vi.useRealTimers();
    }
  });
});
