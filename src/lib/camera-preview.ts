/**
 * OSIRIS — what a camera can show inside a map preview tile.
 *
 * The tiles started out as JPEG snapshots only. That left Quebec 511 — 675
 * cameras, every one of them an MP4 clip — and the 75 HLS webcams as bare dots
 * at every zoom, which reads as "no camera here" rather than "this one needs a
 * player". Both play in a `<video>`, so both can have a tile.
 *
 * Kept out of the component so the rules are testable without a map.
 */

export type PreviewKind = 'jpg' | 'mjpeg' | 'mp4' | 'hls';

/** Fields of a camera record this module reads. */
export interface PreviewSource {
  stream_type?: string;
  feed_url?: string;
  stream_url?: string;
}

/** Kinds that need a `<video>` rather than an `<img>`. */
export const VIDEO_KINDS: ReadonlySet<PreviewKind> = new Set<PreviewKind>(['mp4', 'hls']);

/**
 * The URL a tile should render, and how.
 *
 * `null` means the camera stays a dot: either it is an embed (a YouTube or
 * operator page — eight of those in iframes over the map is a different
 * feature with a far worse frame budget) or the record has no usable URL for
 * the kind it claims to be.
 */
export function previewMedia(cam: PreviewSource): { kind: PreviewKind; url: string } | null {
  /* Absent stream_type means a snapshot feed, the same default the full viewer
     uses. */
  const declared = (cam.stream_type ?? 'jpg').toLowerCase();

  if (declared === 'mp4' || declared === 'hls') {
    const url = cam.stream_url?.trim();
    return url ? { kind: declared, url } : null;
  }

  if (declared === 'mjpeg') {
    /* A single response that never ends, so it is an <img> like a snapshot —
       but it must not be cache-busted, or every refresh restarts the stream. */
    const url = cam.stream_url?.trim();
    return url ? { kind: 'mjpeg', url } : null;
  }

  if (declared === 'jpg') {
    const url = cam.feed_url?.trim() || cam.stream_url?.trim();
    return url ? { kind: 'jpg', url } : null;
  }

  // iframe, and anything unrecognised.
  return null;
}

/**
 * Operators whose pictures change on a known, slow schedule, in ms by host.
 * Asking more often than this only costs them traffic: City of Austin posts a
 * new picture every 5 minutes and asked us to match it (issue 583).
 */
const PICTURE_PERIODS: Readonly<Record<string, number>> = {
  'cctv.austinmobility.io': 5 * 60_000,
};

/** How often the operator behind a picture link posts a new one, or undefined when that is not known. */
export function picturePeriod(url: string): number | undefined {
  try {
    return PICTURE_PERIODS[new URL(url).hostname];
  } catch {
    return undefined; // one of OSIRIS's own relative links
  }
}

/**
 * Cache-buster: snapshot feeds are one URL that returns a new frame each time.
 * Where the operator's schedule is known the link changes only once per period,
 * so opening the same camera again is answered by the browser's cache.
 */
export function freshen(url: string): string {
  const period = picturePeriod(url);
  const t = period ? Math.floor(Date.now() / period) : Date.now();
  return `${url}${url.includes('?') ? '&' : '?'}_t=${t}`;
}

/**
 * How often a tile should re-request, in ms — or 0 for the kinds that keep
 * themselves current.
 *
 * A snapshot is one still frame, so it has to be re-fetched to look live. MP4
 * clips are short and loop, so they go stale too, but re-pointing a `<video>`
 * restarts playback: doing that on the snapshot cadence would make every clip
 * stutter every 15 seconds, so they refresh far less often. HLS and MJPEG are
 * continuous streams and must never be re-pointed. A snapshot whose operator
 * posts on a known schedule is asked for on that schedule.
 */
export function refreshInterval(kind: PreviewKind, url = ''): number {
  if (kind === 'jpg') return picturePeriod(url) ?? 15000;
  if (kind === 'mp4') return 60000;
  return 0;
}

/**
 * Runs `refresh` every `every` ms while the page is on screen, for the operators
 * in PICTURE_PERIODS; every other camera keeps a plain timer. A hidden tab asks
 * for nothing; coming back to it refreshes at once if one was missed. Returns
 * the function that stops it.
 */
export function refreshWhileVisible(refresh: () => void, every: number): () => void {
  let last = Date.now();
  const run = () => {
    if (document.hidden) return;
    last = Date.now();
    refresh();
  };
  const onVisibility = () => { if (Date.now() - last >= every) run(); };
  const timer = setInterval(run, every);
  document.addEventListener('visibilitychange', onVisibility);
  return () => {
    clearInterval(timer);
    document.removeEventListener('visibilitychange', onVisibility);
  };
}
