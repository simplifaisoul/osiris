import { describe, expect, it } from 'vitest';
import { mapTflJamCams } from './tfl';
import { previewMedia } from '@/lib/camera-preview';
import { sourceOf } from '@/lib/vision/source';
import { stillOf } from '@/lib/vision/frames';

const BUCKET = 'https://s3-eu-west-1.amazonaws.com/jamcams.tfl.gov.uk';

/** Shaped like TfL's /Place/Type/JamCam records (11 Dec 2026), trimmed to the fields read. */
const jamCam = (id: string, available: string, lat = 51.6, lon = -0.016) => ({
  id: `JamCams_${id}`,
  commonName: 'A406 Billet Upass E',
  lat,
  lon,
  additionalProperties: [
    { key: 'available', value: available },
    { key: 'imageUrl', value: `${BUCKET}/${id}.jpg` },
    { key: 'videoUrl', value: `${BUCKET}/${id}.mp4` },
    { key: 'view', value: 'West' },
  ],
});

describe('mapTflJamCams', () => {
  it('plays the clip and keeps the still as the picture', () => {
    const [cam] = mapTflJamCams([jamCam('00002.00865', 'true')]);
    expect(cam).toMatchObject({
      id: 'tfl-JamCams_00002.00865',
      lat: 51.6,
      lng: -0.016,
      city: 'London',
      source: 'TfL',
      stream_type: 'mp4',
      stream_url: `${BUCKET}/00002.00865.mp4`,
      feed_url: `${BUCKET}/00002.00865.jpg`,
    });
    expect(previewMedia(cam)).toEqual({ kind: 'mp4', url: `${BUCKET}/00002.00865.mp4` });
  });

  it('keeps cameras TfL flags unavailable, since some of them are live', () => {
    expect(mapTflJamCams([jamCam('00001.02151', 'true'), jamCam('00001.04653', 'false')])).toHaveLength(2);
  });

  it('can still analyse a camera from its still while the clip plays', () => {
    const [cam] = mapTflJamCams([jamCam('00002.00865', 'true')]);
    expect(sourceOf(cam)).toBe('still');
    expect(stillOf(cam)).toBe(`${BUCKET}/00002.00865.jpg`);
  });

  it('stays a still camera when TfL lists no clip', () => {
    const [cam] = mapTflJamCams([{ id: 'JamCams_1', lat: 51.5, lon: -0.1, commonName: 'London' }]);
    expect(cam.feed_url).toBe(`${BUCKET}/1.jpg`);
    expect(cam).not.toHaveProperty('stream_type');
  });

  it('skips records without a place and survives a malformed response', () => {
    expect(mapTflJamCams([{ id: 'JamCams_2' }, null, jamCam('3', 'true', 0, 0)])).toEqual([]);
    expect(mapTflJamCams(null)).toEqual([]);
  });
});
