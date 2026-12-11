/**
 * OSIRIS — Transport for London JamCams.
 *
 * TfL publishes two files per camera in the same S3 bucket: a still JPEG and a
 * ~10 second H.264 MP4 clip, both replaced every few minutes. The clip is the
 * closest thing to live footage TfL offers, so it is what the viewer plays;
 * the still stays as feed_url, which the map tiles and the viewer use as the
 * picture shown before (or instead of) the video.
 *
 * TfL also flags cameras it has switched off with `available: "false"`. Those
 * serve a stale or placeholder frame, so they are left off the map rather than
 * shown as working cameras.
 */

const JAMCAM_BUCKET = 'https://s3-eu-west-1.amazonaws.com/jamcams.tfl.gov.uk';

interface TflProperty { key?: string; value?: string }
interface TflJamCam {
  id?: string;
  commonName?: string;
  lat?: number;
  lon?: number;
  additionalProperties?: TflProperty[];
}

export interface TflCamera {
  id: string;
  lat: number;
  lng: number;
  name: string;
  city: string;
  country: string;
  feed_url: string;
  stream_url?: string;
  stream_type?: 'mp4';
  source: 'TfL';
}

function prop(cam: TflJamCam, key: string): string | undefined {
  const v = cam.additionalProperties?.find(p => p.key === key)?.value;
  return typeof v === 'string' && v.trim() ? v.trim() : undefined;
}

/** Turn TfL's /Place/Type/JamCam response into OSIRIS camera records. */
export function mapTflJamCams(data: unknown): TflCamera[] {
  if (!Array.isArray(data)) return [];
  const out: TflCamera[] = [];
  for (const cam of data as TflJamCam[]) {
    if (!cam || typeof cam.lat !== 'number' || typeof cam.lon !== 'number') continue;
    if (!cam.lat || !cam.lon) continue;
    if (prop(cam, 'available') === 'false') continue;

    const camId = cam.id?.replace('JamCams_', '') || '';
    const image = prop(cam, 'imageUrl') || (camId ? `${JAMCAM_BUCKET}/${camId}.jpg` : undefined);
    const video = prop(cam, 'videoUrl') || (camId ? `${JAMCAM_BUCKET}/${camId}.mp4` : undefined);
    if (!image && !video) continue;

    out.push({
      id: `tfl-${cam.id}`,
      lat: cam.lat,
      lng: cam.lon,
      name: cam.commonName || 'London JamCam',
      city: 'London',
      country: 'UK',
      feed_url: image || '',
      ...(video ? { stream_url: video, stream_type: 'mp4' as const } : {}),
      source: 'TfL',
    });
  }
  return out;
}
