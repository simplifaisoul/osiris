import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearSourceCache } from '@/lib/sourceCache';
import { fetchMacauCameras, LIST_URL, listedCameras, MACAU_STREAMS, macauCameras, PLACES } from './macau';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  clearSourceCache();
});

const item = (n: number, name: string) => `<table class="cam_item">
		<tr>
		<td width="57"><a class="cam_link" href="../realtime_core4.aspx?lang=tc&amp;cam_id=${n}"><img src="../images/cam_small/${n}.bmp"
		width="53" height="35" hspace="2" vspace="2" class="noborder" /></a></td>
		<td ><a class="cam_link" href="../realtime_core4.aspx?lang=tc&amp;cam_id=${n}"   style='font-size:14px;line-height:16px;' >${name}</a></td>
		</tr>
		</table>`;
const PAGE = [item(66, '提督馬路與高士德大馬路交界'), item(118, '提督馬路與高士德大馬路交界（向高士德大馬路方向）'), item(60, '北安圓形地'), item(129, '慕拉士大馬路')].join('\n');

describe('Macau traffic cameras', () => {
  it('reads the listed cameras and their names', () => {
    expect([...listedCameras(PAGE)]).toEqual([
      [66, '提督馬路與高士德大馬路交界'], [118, '提督馬路與高士德大馬路交界（向高士德大馬路方向）'], [60, '北安圓形地'], [129, '慕拉士大馬路'],
    ]);
  });

  it('places only the cameras it can, with one pin per spot', () => {
    const cams = macauCameras(listedCameras(PAGE));
    // 66 and 118 share a junction, so one of them is kept; 129 is not placed.
    expect(cams.map(c => c.id).sort()).toEqual(['macau-dsat-118', 'macau-dsat-60']);
    expect(cams.find(c => c.id === 'macau-dsat-60')).toEqual({
      id: 'macau-dsat-60', lat: PLACES[60][0], lng: PLACES[60][1], name: '北安圓形地', city: 'Taipa', country: 'Macau',
      stream_url: `https://streaming1.dsatmacau.com/traffic/${PLACES[60][2]}.m3u8`, stream_type: 'hls',
      external_url: 'https://www.dsat.gov.mo/dsat/realtime.aspx', source: 'DSAT Macau',
    });
  });

  it('names the streams it places, for other sources to leave to it', () => {
    expect(MACAU_STREAMS.size).toBe(Object.keys(PLACES).length);
    expect(MACAU_STREAMS.has(`https://streaming1.dsatmacau.com/traffic/${PLACES[60][2]}.m3u8`)).toBe(true);
  });

  it('keeps every place inside Macau and on a stream name', () => {
    for (const [lat, lng, stream] of Object.values(PLACES)) {
      expect(lat).toBeGreaterThan(22.1);
      expect(lat).toBeLessThan(22.22);
      expect(lng).toBeGreaterThan(113.52);
      expect(lng).toBeLessThan(113.6);
      expect(stream).toMatch(/^[a-z]\d{4}$/);
    }
  });

  it('loads the page, and reports a page with no list', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const fetchMock = vi.fn(async () => new Response(PAGE));
    vi.stubGlobal('fetch', fetchMock);
    expect((await fetchMacauCameras()).length).toBe(2);
    expect(String((fetchMock.mock.calls[0] as unknown[])[0])).toBe(LIST_URL);
    clearSourceCache();
    vi.stubGlobal('fetch', vi.fn(async () => new Response('<html></html>')));
    expect(await fetchMacauCameras()).toEqual([]);
    expect(String(warn.mock.calls[0]?.[1])).toContain('no list');
  });
});
