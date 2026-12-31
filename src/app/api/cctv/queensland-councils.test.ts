import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearSourceCache } from '@/lib/sourceCache';
import { resetBrisbaneLookup } from './brisbane-floods';
import { fetchQueenslandCouncilCameras, LIST_URL, mapSite, type CouncilRow } from './queensland-councils';

const HOUR = 60 * 60_000;
const S3 = 'https://public.disasterwatch-iotp.com.au/prospectpublicimages/';
const ENVAULT = 'https://www.envault.com.au/api?contentUrl=';
const head = (age = 60_000) => new Response(null, { headers: { 'last-modified': new Date(Date.now() - age).toUTCString() } });
const jpeg = (width: number, height: number) =>
  new Uint8Array([0xff, 0xd8, 0xff, 0xc0, 0, 17, 8, height >> 8, height & 255, width >> 8, width & 255, 3]);

const row = (id: string, pictures: string[], more: Record<string, unknown> = {}, at = { x: 145.5, y: -17 }): CouncilRow => ({
  attributes: {
    GlobalID_2: id, Location_Name: ' Mill  Creek ', Local_Government_Name: 'Cairns Regional',
    ...Object.fromEntries(pictures.map((p, i) => [`Image_Url${i ? i + 1 : ''}`, p])), ...more,
  },
  geometry: at,
});

beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  clearSourceCache();
  resetBrisbaneLookup();
});

describe('Queensland council cameras', () => {
  it('maps each view of a site', () => {
    const views = mapSite(row('a', [`${S3}1/One.jpeg`, `${S3}2/Two.jpeg`]));
    expect(views.map(v => v.id)).toEqual(['qld-council-a-1', 'qld-council-a-2']);
    expect(views[0]).toMatchObject({ name: 'Mill Creek', city: 'Cairns', country: 'Australia', lat: -17, lng: 145.5, feed_url: `${S3}1/One.jpeg` });
  });

  it('reads the HTML codes in a name', () => {
    expect(mapSite(row('a', [`${S3}1/a.jpeg`], { Location_Name: 'Ferry St &amp; Main Channel&nbsp;' }))[0].name).toBe('Ferry St & Main Channel');
  });

  it('leaves out links with a password, that expire or are for personal use, copies, and rows it cannot place', () => {
    for (const url of [
      'https://camera.spectur.net/x?deviceId=1&password=y', 'https://ims-s3-upload.s3-ap-southeast-2.amazonaws.com/live/a.jpg?Signature=x',
      'https://weathercams.airservicesaustralia.com/a.jpg', 'https://cameras.qldtraffic.qld.gov.au/a.jpg',
      'https://eservices.somerset.qld.gov.au/floodcamimages/a.jpg', 'https://images.frasercoast.qld.gov.au/a.jpg', 'http://www.envault.com.au/api?contentUrl=1',
      'https://direct.ftp-images.qteq.com/img/a.jpg',
    ]) expect(mapSite(row('a', [url]))).toEqual([]);
    expect(mapSite(row('', [`${S3}1/a.jpeg`]))).toEqual([]);
    expect(mapSite(row('231ad727-d129-4f5f-8454-7850501869c6', [`${S3}1/a.jpeg`]))).toEqual([]);
    expect(mapSite(row('a', [`${S3}1/a.jpeg`], {}, { x: 0, y: 0 }))).toEqual([]);
  });

  it('shows a site’s first current view, and leaves out stopped cameras, "Photo Not Available" and the state’s cameras', async () => {
    const at = (n: number) => ({ x: 145 + n / 10, y: -17 });
    const features = [
      row('two-views', [`${S3}1/old.jpeg`, `${S3}2/new.jpeg`, `${S3}3/new.jpeg`], {}, at(1)),
      row('stopped', [`${S3}4/old.jpeg`], {}, at(2)),
      row('photo', [`${ENVAULT}photo`], {}, at(3)),
      row('card', [`${ENVAULT}card`], {}, at(4)),
      row('drawn-card', [`${ENVAULT}drawn`], {}, at(4.5)),
      row('page', [`${ENVAULT}page`], {}, at(5)),
      row('no-answer', [`${ENVAULT}down`], {}, at(6)),
      row('states', [`${S3}5/new.jpeg`], {}, at(7)),
    ];
    const state = { features: [{ geometry: { type: 'Point', coordinates: [145.7001, -17] }, properties: { id: 1, image_url: 'https://cameras.qldtraffic.qld.gov.au/a.jpg' } }] };
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (url === LIST_URL) return Response.json({ features });
      if (url.includes('qldtraffic')) return url.endsWith('geojson') ? Response.json(state) : head();
      if (url.endsWith('photo')) return new Response(jpeg(2560, 1480));
      if (url.endsWith('card')) return new Response(jpeg(1200, 900));
      if (url.endsWith('drawn')) return new Response(new Uint8Array([...jpeg(1280, 760), ...Buffer.from('f4' + '0a28a280'.repeat(350), 'hex')]));
      if (url.endsWith('page')) return new Response('<html>');
      if (url.startsWith(S3)) return head(url.includes('old') ? 4 * HOUR : 60_000);
      throw new Error('no answer');
    }));
    const cams = await fetchQueenslandCouncilCameras();
    expect(cams.map(c => c.id).sort()).toEqual(['qld-council-no-answer-1', 'qld-council-photo-1', 'qld-council-two-views-2']);
  });
});
