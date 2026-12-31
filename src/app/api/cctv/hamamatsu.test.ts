import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearSourceCache } from '@/lib/sourceCache';
import { cameraName, currentPictures, fetchHamamatsuCameras, LAYER, LOOKUP_MS, resetHamamatsuLookup, STALE_PICTURES, type HamamatsuRow } from './hamamatsu';
import { GET } from './hamamatsu/route';

const NOW = 1798521900_000;
const NEWEST = 29_519_946;
const row = (id: number, picture = NEWEST - id): HamamatsuRow => ({
  attributes: { OBJECTID: id, NAME: '谷口前橋（新川浄化水路）　カメラの向き：北東', PIC_URL: `${LAYER}/${id}/attachments/${picture}` },
  geometry: { x: 137.737930298, y: 34.737380981 },
});

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  resetHamamatsuLookup();
  clearSourceCache();
});

/** Answer as the layer does. `sizes` are the pictures' bytes, by row number. */
function city(rows: HamamatsuRow[], sizes: Record<number, number> = {}, edited = NOW - 60_000) {
  const fetchMock = vi.fn(async (url: string) => {
    if (url.includes('/queryAttachments')) {
      return Response.json({ attachmentGroups: rows.map(r => ({
        attachmentInfos: [{ id: Number(r.attributes.PIC_URL!.split('/').pop()), size: sizes[r.attributes.OBJECTID] ?? 90_000 }],
      })) });
    }
    return Response.json(url.includes('/query?') ? { features: rows } : { editingInfo: { dataLastEditDate: edited } });
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

const ask = (id: string) => GET(new Request(`https://osiris.example/api/cctv/hamamatsu?id=${id}`));

describe('Hamamatsu cameras', () => {
  it('names a camera by its place and the way it faces', () => {
    expect(cameraName('東若林水門\r\n（堀留川上流）　カメラの向き：東')).toBe('東若林水門（堀留川上流）, looking east');
    expect(cameraName('（国）257号（三方原地下道）')).toBe('（国）257号（三方原地下道）');
  });

  it('takes no picture that is long behind the newest, or another row’s', () => {
    const other = { ...row(3), attributes: { ...row(3).attributes, PIC_URL: `${LAYER}/4/attachments/${NEWEST}` } };
    expect([...currentPictures([row(1), row(2, NEWEST - STALE_PICTURES - 100), other, row(7), row(49)])]).toEqual([['1', NEWEST - 1]]);
  });

  it('lists the cameras that have a picture', async () => {
    city([row(1), row(2), row(3), row(4), row(5, 14_672_130)], { 2: 26_629, 3: 0, 4: 222 });
    const cams = await fetchHamamatsuCameras();
    expect(cams).toHaveLength(1);
    expect(cams[0]).toMatchObject({ id: 'hamamatsu-1', lat: 34.737381, lng: 137.73793, city: 'Hamamatsu', feed_url: '/api/cctv/hamamatsu?id=1' });
  });

  it('lists none once the layer has stopped', async () => {
    city([row(1)], {}, NOW - 4 * 60 * 60_000);
    expect(await fetchHamamatsuCameras()).toEqual([]);
  });

  it('sends the browser to the current picture, and looks again once a look is old', async () => {
    city([row(1)]);
    expect((await ask('1')).headers.get('location')).toBe(`${LAYER}/1/attachments/${NEWEST - 1}`);
    city([row(1, NEWEST + 50)]);
    expect((await ask('1')).headers.get('location')).toBe(`${LAYER}/1/attachments/${NEWEST - 1}`);
    vi.setSystemTime(NOW + LOOKUP_MS);
    const res = await ask('1');
    expect([res.status, res.headers.get('location'), res.headers.get('cache-control')]).toEqual([302, `${LAYER}/1/attachments/${NEWEST + 50}`, 'no-store']);
  });

  it('answers 404 for an unknown camera, and when the layer does not answer', async () => {
    city([row(1)]);
    for (const id of ['2', '0', '1x', '']) expect((await ask(id)).status).toBe(404);
    resetHamamatsuLookup();
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('no answer'); }));
    expect((await ask('1')).status).toBe(404);
  });
});
