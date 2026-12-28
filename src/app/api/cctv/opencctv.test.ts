import { describe, it, expect } from 'vitest';
import { mapRecord, streamKind, sample, idsInBox, TURKEY_BOX, type OpenCctvRecord } from './opencctv';
import { RIVER_CAMERAS } from './taiwan-rivers.generated';

/** A representative row from /api/cameras/batch. */
const sampleRow: OpenCctvRecord = {
  id: 'seoul-its-1234',
  name: 'Gangnam-daero',
  city: 'Seoul',
  country: 'KR',
  lat: 37.4979,
  lng: 127.0276,
  feed_url: 'https://cctvsec.ktict.co.kr/1234/stream.m3u8',
  feed_type: 'm3u8',
  source: 'seoul-its',
  active: 1,
};

describe('streamKind', () => {
  it('translates the feed types OSIRIS can play', () => {
    expect(streamKind('m3u8')).toBe('hls');
    expect(streamKind('mjpeg')).toBe('mjpeg');
    expect(streamKind('image')).toBe('jpg');
    expect(streamKind('iframe')).toBe('iframe');
  });

  it('rejects anything it does not recognise', () => {
    expect(streamKind('rtsp')).toBeNull();
    expect(streamKind(null)).toBeNull();
    expect(streamKind('')).toBeNull();
  });
});

describe('mapRecord', () => {
  it('maps an HLS camera to a stream', () => {
    expect(mapRecord(sampleRow)).toEqual({
      id: 'occ-seoul-its-1234',
      lat: 37.4979,
      lng: 127.0276,
      name: 'Gangnam-daero',
      city: 'Seoul',
      country: 'KR',
      stream_url: 'https://cctvsec.ktict.co.kr/1234/stream.m3u8',
      stream_type: 'hls',
      source: 'OpenCCTV / seoul-its',
    });
  });

  it('puts a still on feed_url rather than stream_url', () => {
    const cam = mapRecord({ ...sampleRow, feed_type: 'image', feed_url: 'https://x.jp/cam1.jpg' });
    expect(cam?.feed_url).toBe('https://x.jp/cam1.jpg');
    expect(cam?.stream_url).toBeUndefined();
    expect(cam?.stream_type).toBeUndefined();
  });

  it('drops a still whose URL a cache-buster would break', () => {
    // The tile appends ?_t= on every refresh, so this one would break on sight.
    expect(mapRecord({
      ...sampleRow, feed_type: 'image', cache_buster_breaks_url: true,
    })).toBeNull();
  });

  it('keeps a stream even when a cache-buster would break it', () => {
    // Streams are never re-pointed, so the flag does not apply to them.
    expect(mapRecord({ ...sampleRow, cache_buster_breaks_url: true })).not.toBeNull();
  });

  it('drops inactive, feedless, coordinateless and unplayable rows', () => {
    expect(mapRecord({ ...sampleRow, active: 0 })).toBeNull();
    expect(mapRecord({ ...sampleRow, feed_url: null })).toBeNull();
    expect(mapRecord({ ...sampleRow, lat: undefined })).toBeNull();
    expect(mapRecord({ ...sampleRow, feed_type: 'rtsp' })).toBeNull();
    expect(mapRecord({ ...sampleRow, id: undefined })).toBeNull();
  });

  it('serves a still through the proxy when the browser cannot load it directly', () => {
    // Plain http: an https page blocks it as mixed content.
    const cam = mapRecord({
      ...sampleRow,
      feed_type: 'image',
      feed_url: 'http://infobanjirjps.selangor.gov.my/InfoBanjir.WebAdmin/CCTV_Image/14.jpg',
    });
    expect(cam?.feed_url).toBe('/api/cctv/proxy?url=http%3A%2F%2Finfobanjirjps.selangor.gov.my%2FInfoBanjir.WebAdmin%2FCCTV_Image%2F14.jpg');
    // Everything else is loaded straight from the source.
    expect(mapRecord({ ...sampleRow, feed_type: 'image', feed_url: 'https://cam.example/1.jpg' })?.feed_url).toBe('https://cam.example/1.jpg');
  });

  it('drops a camera pointed at its operator’s "offline" placeholder', () => {
    expect(mapRecord({
      ...sampleRow,
      feed_type: 'image',
      feed_url: 'https://c5.fgies.com/sd-klp/offCam/KLP-03.jpg',
    })).toBeNull();
  });

  it('drops a camera whose feed is one of OpenCCTV’s own link schemes', () => {
    expect(mapRecord({ ...sampleRow, id: 'singapore-4712', feed_type: 'image', feed_url: 'singapore://4712' })).toBeNull();
    expect(mapRecord({ ...sampleRow, id: 'jma-volcam-20301', feed_type: 'image', feed_url: 'jma-volcam://20301' })).toBeNull();
    expect(mapRecord({ ...sampleRow, feed_type: 'iframe', feed_url: 'ipcamlive://mypefkosmainbeach' })).toBeNull();
  });

  it('leaves Via Lietuva cameras to lithuania.ts, so none lands twice', () => {
    expect(mapRecord({
      ...sampleRow,
      id: 'eismoinfo-1072',
      feed_type: 'image',
      feed_url: 'https://eismoinfo.lt/eismoinfo-backend/image-provider/camera/last?id=1072',
    })).toBeNull();
  });

  it('leaves MLIT’s road cameras and the Seoul, Daegu, Semarang, Chungju, Ansan, Yogyakarta, Busan, Geoje, Sejong and Magelang streams to their own modules', () => {
    for (const feed_url of [
      'https://www.road-info-prvs.mlit.go.jp/roadinfo/img/doro_gazo/pc/{timestamp}/8110700105.jpeg',
      'https://topiscctv1.eseoul.go.kr/edge13/ch11.stream/playlist.m3u8',
      'https://carcctv.daegu.go.kr/live2/_definst_/ch101.stream/playlist.m3u8',
      'https://livepantau.semarangkota.go.id/b770f0ca-ad57-4e83-9298-e1786c58207a/index.m3u8',
      'https://its.chungju.go.kr:4443/live/cctv01.stream/playlist.m3u8',
      'https://its.ansan.go.kr:50004/live/1070_FHD.stream/playlist.m3u8',
      'https://cctvjss.jogjakota.go.id/atcs/ATCS_apmd.stream/playlist.m3u8',
      'https://its-stream4.busan.go.kr:8443/rtplive/cctv_103.stream/playlist.m3u8',
      'https://637bef0325205.streamlock.net/live/cctv30.stream/playlist.m3u8',
      'https://sejongn2.kr/weblive/live/20221118000000002006/index.m3u8',
      'https://dev.cctv.magelangkota.go.id/memfs/7df59214-0e5b-40df-b467-75a7857b0159.m3u8',
    ]) expect(mapRecord({ ...sampleRow, feed_type: feed_url.endsWith('.m3u8') ? 'hls' : 'image', feed_url })).toBeNull();
  });

  it('leaves twipcam’s small copies of Taiwan’s river cameras to taiwan-rivers.ts, and keeps the ones it does not have', () => {
    const [, lat, lng] = RIVER_CAMERAS[69];
    const copy = { ...sampleRow, id: 'twipcam-wra-002808', lat, lng, feed_type: 'image', feed_url: 'https://c01.twipcam.com/cam/snapshot/wra-002808.jpg' };
    expect(mapRecord(copy)).toBeNull();
    expect(mapRecord({ ...copy, lat: lat + 0.01 })?.id).toBe('occ-twipcam-wra-002808');
    expect(mapRecord({ ...copy, id: 'twipcam-t1-185k-485' })?.id).toBe('occ-twipcam-t1-185k-485');
  });

  it('falls back through name, city, then a placeholder', () => {
    expect(mapRecord({ ...sampleRow, name: null })?.name).toBe('Seoul');
    expect(mapRecord({ ...sampleRow, name: null, city: null })?.name).toBe('Camera');
  });

  it('names the upstream operator in the source', () => {
    expect(mapRecord({ ...sampleRow, source: null })?.source).toBe('OpenCCTV');
  });
});

describe('sample', () => {
  it('returns everything when under the cap', () => {
    expect(sample([1, 2, 3], 10)).toEqual([1, 2, 3]);
  });

  it('thins to the cap', () => {
    expect(sample(Array.from({ length: 1000 }, (_, i) => i), 100)).toHaveLength(100);
  });

  it('spreads across the list rather than taking a prefix', () => {
    // The index is grouped by operator, so a prefix would be one city.
    const picked = sample(Array.from({ length: 100 }, (_, i) => i), 10);
    expect(picked[0]).toBe(0);
    expect(picked[picked.length - 1]).toBeGreaterThan(80);
  });
});

describe('idsInBox', () => {
  const index = {
    ids: ['konya', 'balikesir', 'tbilisi', 'tehran', 'seoul'],
    lats: [37.87, 39.65, 41.72, 35.69, 37.50],
    lngs: [32.48, 27.88, 44.79, 51.39, 127.03],
  };
  const westAsia = { minLat: 5, maxLat: 56, minLng: 25, maxLng: 92 };

  it('gives Turkey every camera in its box', () => {
    expect(idsInBox(index, TURKEY_BOX)).toEqual(['konya', 'balikesir', 'tbilisi']);
  });

  it('leaves the Turkey box out of West Asia, so no camera is sent twice', () => {
    expect(idsInBox(index, westAsia, TURKEY_BOX)).toEqual(['tehran']);
  });

  it('copes with a missing index', () => {
    expect(idsInBox(undefined, TURKEY_BOX)).toEqual([]);
  });
});
