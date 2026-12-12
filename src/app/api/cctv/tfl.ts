/**
 * OSIRIS — Transport for London JamCams (~900).
 *
 * TfL publishes two files per camera, replaced together every few minutes: a
 * still JPEG and a ~10 second H.264 clip of the same moment. The clip is what
 * the viewer plays; the still stays as feed_url, the picture shown while the
 * clip loads and the frame that ANALYZE and WATCH read (the clip is on TfL's
 * own host, so the page cannot read its pixels).
 *
 * TfL's `available: "false"` flag is not used to drop cameras: on 11 Dec 2026
 * two of five flagged cameras sampled were showing a live picture.
 */

const JAMCAM_BUCKET = 'https://s3-eu-west-1.amazonaws.com/jamcams.tfl.gov.uk';

interface TflJamCam {
  id?: string;
  commonName?: string;
  lat?: number;
  lon?: number;
  additionalProperties?: { key?: string; value?: string }[];
}

const prop = (cam: TflJamCam, key: string) => cam.additionalProperties?.find(p => p.key === key)?.value || undefined;

/** TfL's /Place/Type/JamCam response as OSIRIS camera records. */
export function mapTflJamCams(data: unknown) {
  if (!Array.isArray(data)) return [];
  return (data as (TflJamCam | null)[]).flatMap(cam => {
    if (!cam?.lat || !cam.lon) return [];
    const camId = cam.id?.replace('JamCams_', '') || '';
    const video = prop(cam, 'videoUrl');
    return [{
      id: `tfl-${cam.id}`, lat: cam.lat, lng: cam.lon,
      name: cam.commonName || 'London JamCam', city: 'London', country: 'UK',
      feed_url: prop(cam, 'imageUrl') || `${JAMCAM_BUCKET}/${camId}.jpg`,
      // No clip listed: the camera stays a still rather than pointing at a file that may not exist.
      ...(video ? { stream_url: video, stream_type: 'mp4' as const } : {}),
      source: 'TfL',
    }];
  });
}
