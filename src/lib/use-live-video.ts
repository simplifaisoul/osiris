import { useEffect, useState } from 'react';
import { liveStreamChannelPage, YOUTUBE_ID } from './youtube';

/**
 * The video a `/embed/live_stream?channel=…` player should show: the channel's
 * current broadcast, looked up through /api/cctv/resolve.
 *
 * Returns undefined while the answer is pending, null when the link needs no
 * lookup or the lookup failed (play the link as given), or the video id.
 */
export function useLiveVideoId(url: string | null | undefined): string | null | undefined {
  const page = url ? liveStreamChannelPage(url) : null;
  const [answer, setAnswer] = useState<{ page: string; videoId: string | null } | null>(null);

  useEffect(() => {
    if (!page) return;
    let live = true;
    fetch(`/api/cctv/resolve?url=${encodeURIComponent(page)}`)
      .then(r => r.json())
      .then(d => {
        const id = d?.embeddable && typeof d.videoId === 'string' && YOUTUBE_ID.test(d.videoId) ? d.videoId : null;
        if (live) setAnswer({ page, videoId: id });
      })
      .catch(() => { if (live) setAnswer({ page, videoId: null }); });
    return () => { live = false; };
  }, [page]);

  if (!page) return null;
  return answer?.page === page ? answer.videoId : undefined;
}
