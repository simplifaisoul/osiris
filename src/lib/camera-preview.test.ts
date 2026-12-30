import { afterEach, describe, it, expect, vi } from 'vitest';
import { freshen, previewMedia, refreshInterval, refreshWhileVisible, VIDEO_KINDS, type PreviewKind } from './camera-preview';

describe('previewMedia', () => {
  it('treats a missing stream_type as a snapshot, like the full viewer', () => {
    expect(previewMedia({ feed_url: 'https://x/cam.jpg' })).toEqual({ kind: 'jpg', url: 'https://x/cam.jpg' });
  });

  it('gives Quebec 511 cameras a tile', () => {
    // 675 of these, and every one of them was a bare dot at every zoom.
    const qc = { stream_type: 'mp4', stream_url: 'https://www.quebec511.info/Carte/Fenetres/camera.ashx?id=4057&format=mp4' };
    expect(previewMedia(qc)).toEqual({ kind: 'mp4', url: qc.stream_url });
  });

  it('gives HLS webcams a tile', () => {
    const hls = { stream_type: 'hls', stream_url: 'https://ls.example/live/x.m3u8' };
    expect(previewMedia(hls)).toEqual({ kind: 'hls', url: hls.stream_url });
  });

  it('reads MJPEG off stream_url', () => {
    expect(previewMedia({ stream_type: 'mjpeg', stream_url: 'https://x/stream' }))
      .toEqual({ kind: 'mjpeg', url: 'https://x/stream' });
  });

  it('leaves embeds as dots', () => {
    // Eight YouTube players over the map is a different feature.
    expect(previewMedia({ stream_type: 'iframe', stream_url: 'https://youtube.com/embed/x' })).toBeNull();
  });

  it('leaves WebRTC streams as dots, so the map opens no media sessions by itself', () => {
    expect(previewMedia({ stream_type: 'webrtc', stream_url: 'corrio:000044' })).toBeNull();
  });

  it('leaves a kind it does not know as a dot', () => {
    expect(previewMedia({ stream_type: 'rtsp', stream_url: 'rtsp://x/1' })).toBeNull();
  });

  it('refuses a camera whose URL for its own kind is missing or blank', () => {
    expect(previewMedia({ stream_type: 'mp4' })).toBeNull();
    expect(previewMedia({ stream_type: 'mp4', feed_url: 'https://x/cam.jpg' })).toBeNull();
    expect(previewMedia({ stream_type: 'hls', stream_url: '   ' })).toBeNull();
    expect(previewMedia({})).toBeNull();
  });

  it('falls back to stream_url for a snapshot that only carries one', () => {
    expect(previewMedia({ stream_type: 'jpg', stream_url: 'https://x/snap.jpg' }))
      .toEqual({ kind: 'jpg', url: 'https://x/snap.jpg' });
  });

  it('is not confused by the case a source writes its type in', () => {
    expect(previewMedia({ stream_type: 'MP4', stream_url: 'https://x/c.mp4' })?.kind).toBe('mp4');
    expect(previewMedia({ stream_type: 'HLS', stream_url: 'https://x/c.m3u8' })?.kind).toBe('hls');
  });
});

describe('refreshInterval', () => {
  it('re-requests snapshots often enough to look live', () => {
    expect(refreshInterval('jpg')).toBe(15000);
  });

  it('re-points MP4 clips far less often, because that restarts playback', () => {
    expect(refreshInterval('mp4')).toBeGreaterThan(refreshInterval('jpg'));
  });

  it('never re-points a continuous stream', () => {
    // Re-pointing an HLS or MJPEG source tears down a stream that is already live.
    expect(refreshInterval('hls')).toBe(0);
    expect(refreshInterval('mjpeg')).toBe(0);
  });
});

describe('City of Austin pictures, posted every 5 minutes', () => {
  const austin = 'https://cctv.austinmobility.io/image/200.jpg';
  const FIVE_MIN = 300_000;
  afterEach(() => { vi.useRealTimers(); });

  it('are asked for every 5 minutes, not at the snapshot rate', () => {
    expect(refreshInterval('jpg', austin)).toBe(FIVE_MIN);
    expect(refreshInterval('jpg', 'https://x/cam.jpg')).toBe(15000);
    expect(refreshInterval('jpg', '/api/cctv/singapore?id=1')).toBe(15000);
  });

  it('keep one link for each 5 minutes, so the browser cache answers', () => {
    vi.useFakeTimers({ now: 1000 * FIVE_MIN });
    expect(freshen(austin)).toBe(`${austin}?_t=1000`);
    vi.setSystemTime(1001 * FIVE_MIN - 1);
    expect(freshen(austin)).toBe(`${austin}?_t=1000`);
    vi.setSystemTime(1001 * FIVE_MIN);
    expect(freshen(austin)).toBe(`${austin}?_t=1001`);
  });

  it('leave every other camera with a new link each time', () => {
    vi.useFakeTimers({ now: 5 });
    expect(freshen('https://x/cam.jpg')).toBe('https://x/cam.jpg?_t=5');
    expect(freshen('/api/cctv/singapore?id=1')).toBe('/api/cctv/singapore?id=1&_t=5');
  });
});

describe('refreshWhileVisible', () => {
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('stops while the tab is hidden, and catches up once when it is shown again', () => {
    vi.useFakeTimers();
    const page = Object.assign(new EventTarget(), { hidden: false });
    vi.stubGlobal('document', page);
    const show = (visible: boolean) => { page.hidden = !visible; page.dispatchEvent(new Event('visibilitychange')); };
    const refresh = vi.fn();
    const stop = refreshWhileVisible(refresh, 5000);

    vi.advanceTimersByTime(10_000);
    expect(refresh).toHaveBeenCalledTimes(2);
    show(false);
    vi.advanceTimersByTime(60_000);
    expect(refresh).toHaveBeenCalledTimes(2);
    show(true);
    expect(refresh).toHaveBeenCalledTimes(3);
    // A quick look away misses nothing, so it asks for nothing.
    show(false);
    show(true);
    expect(refresh).toHaveBeenCalledTimes(3);

    stop();
    vi.advanceTimersByTime(60_000);
    show(false);
    show(true);
    expect(refresh).toHaveBeenCalledTimes(3);
  });
});

describe('VIDEO_KINDS', () => {
  it('is exactly the kinds that need a video element', () => {
    const kinds: PreviewKind[] = ['jpg', 'mjpeg', 'mp4', 'hls'];
    expect(kinds.filter(k => VIDEO_KINDS.has(k))).toEqual(['mp4', 'hls']);
  });
});
