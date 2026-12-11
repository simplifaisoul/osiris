import { describe, expect, it } from 'vitest';
import { mapTflJamCams } from './tfl';
import { previewMedia } from '@/lib/camera-preview';
import sample from './__fixtures__/tfl-jamcam.sample.json';

/* The fixture is three records cut from TfL's live /Place/Type/JamCam
   response (11 Dec 2026): two cameras TfL marks available, one it marks not. */

describe('mapTflJamCams', () => {
  const cams = mapTflJamCams(sample);

  it('plays the MP4 clip and keeps the still as the picture', () => {
    const cam = cams.find(c => c.id === 'tfl-JamCams_00002.00865')!;
    expect(cam.stream_type).toBe('mp4');
    expect(cam.stream_url).toBe('https://s3-eu-west-1.amazonaws.com/jamcams.tfl.gov.uk/00002.00865.mp4');
    expect(cam.feed_url).toBe('https://s3-eu-west-1.amazonaws.com/jamcams.tfl.gov.uk/00002.00865.jpg');
    expect(cam.lng).toBeTypeOf('number');
  });

  it('leaves off cameras TfL marks unavailable', () => {
    expect(cams.map(c => c.id)).not.toContain('tfl-JamCams_00001.04653');
    expect(cams).toHaveLength(2);
  });

  it('gives map tiles a video, not a still', () => {
    expect(previewMedia(cams[0])?.kind).toBe('mp4');
  });

  it('falls back to the bucket URLs when TfL omits them', () => {
    const [cam] = mapTflJamCams([{ id: 'JamCams_00001.00001', lat: 51.5, lon: -0.1, additionalProperties: [] }]);
    expect(cam.stream_url).toMatch(/00001\.00001\.mp4$/);
    expect(cam.feed_url).toMatch(/00001\.00001\.jpg$/);
  });

  it('survives a malformed response', () => {
    expect(mapTflJamCams(null)).toEqual([]);
    expect(mapTflJamCams([{ id: 'x' }, null])).toEqual([]);
  });
});
