/**
 * OSIRIS — browser player for COR.Rio cameras (Rio de Janeiro).
 *
 * COR.Rio cameras are WebRTC streams: the browser creates an offer, the
 * signalling relay (/api/cctv/corrio) carries it to COR.Rio's WHEP endpoint
 * and returns the answer. Media then flows directly from COR.Rio to this
 * browser. COR.Rio hands out TURN credentials in the WHEP Link header; the
 * first exchange discovers them over STUN and reconnects with them, and later
 * cameras reuse the cached credentials for a single session.
 *
 * Kept free of React so the identifier and Link-header parsing can be tested
 * without a browser.
 */

export interface CorrioIceServer {
  urls: string;
  username?: string;
  credential?: string;
}

export type CorrioStreamError = 'offline' | 'rate-limited' | 'unsupported' | 'failed' | 'expired';

export interface CorrioStreamHandlers {
  /** The first frame reached the <video>. */
  onPlaying?: () => void;
  /** The session ended; the viewer should show its error panel with Retry. */
  onError?: (reason: CorrioStreamError, retryAfterSeconds?: number) => void;
}

const DEFAULT_ICE: CorrioIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
];
const ICE_TTL_MS = 10 * 60_000;
let iceCache: { servers: CorrioIceServer[]; at: number } | null = null;

/** Test seam: drop the cached TURN credentials between cases. */
export function resetCorrioPlayerForTests() {
  iceCache = null;
}

/** The six-digit COR.Rio apiId of a camera this viewer can play, or null. */
export function corrioApiIdFromCamera(camera: { stream_type?: string; stream_url?: string } | null | undefined): string | null {
  if (!camera || (camera.stream_type || '').toLowerCase() !== 'webrtc') return null;
  const match = /^corrio:(\d{1,10})$/.exec((camera.stream_url || '').trim());
  return match ? match[1].padStart(6, '0') : null;
}

/**
 * ICE servers from a WHEP `Link` header, e.g.
 * `<turn:host:3478?transport=udp>; rel="ice-server"; username="u"; credential="c"`.
 * Only entries marked rel="ice-server" are used.
 */
export function parseCorrioIceServers(linkHeader: string | null | undefined): CorrioIceServer[] {
  if (!linkHeader) return [];
  const servers: CorrioIceServer[] = [];
  for (const part of linkHeader.split(/,(?=\s*<)/)) {
    const url = /<([^>]+)>/.exec(part);
    if (!url || !/rel\s*=\s*"ice-server"/i.test(part)) continue;
    const server: CorrioIceServer = { urls: url[1] };
    const username = /username\s*=\s*"([^"]+)"/i.exec(part);
    const credential = /credential\s*=\s*"([^"]+)"/i.exec(part);
    if (username) server.username = username[1];
    if (credential) server.credential = credential[1];
    servers.push(server);
  }
  return servers;
}

function usableIceServers(): CorrioIceServer[] | null {
  if (iceCache && Date.now() - iceCache.at < ICE_TTL_MS) return iceCache.servers;
  return null;
}

async function signalRequest(body: Record<string, unknown>, timeoutMs: number, controller: AbortController): Promise<Response> {
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch('/api/cctv/corrio', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      cache: 'no-store',
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Attach a COR.Rio camera to a <video> element and keep the session alive.
 * Returns the function that closes the peer connection, stops the heartbeat
 * and releases the COR.Rio session. Calling it more than once is harmless.
 */
export function connectCorrioStream(apiId: string, video: HTMLVideoElement, handlers: CorrioStreamHandlers = {}): () => void {
  let stopped = false;
  let generation = 0;
  let pc: RTCPeerConnection | null = null;
  let sessionId: string | null = null;
  let heartbeat: ReturnType<typeof setInterval> | undefined;
  let disconnectTimer: ReturnType<typeof setTimeout> | undefined;
  let firstFrameTimer: ReturnType<typeof setTimeout> | undefined;
  let activeAbort: AbortController | null = null;
  let misses = 0;
  let playing = false;

  const onPlaying = () => {
    if (stopped) return;
    playing = true;
    if (firstFrameTimer !== undefined) {
      clearTimeout(firstFrameTimer);
      firstFrameTimer = undefined;
    }
    handlers.onPlaying?.();
  };
  video.addEventListener('playing', onPlaying);

  const releaseSession = (id: string | null) => {
    if (!id) return;
    void fetch('/api/cctv/corrio', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'stop', sessionId: id }),
      cache: 'no-store',
      keepalive: true,
    }).catch(() => {});
  };

  const clearConnection = () => {
    generation++;
    playing = false;
    if (activeAbort) {
      activeAbort.abort();
      activeAbort = null;
    }
    if (heartbeat !== undefined) {
      clearInterval(heartbeat);
      heartbeat = undefined;
    }
    if (disconnectTimer !== undefined) {
      clearTimeout(disconnectTimer);
      disconnectTimer = undefined;
    }
    if (firstFrameTimer !== undefined) {
      clearTimeout(firstFrameTimer);
      firstFrameTimer = undefined;
    }
    if (pc) {
      pc.ontrack = null;
      pc.onconnectionstatechange = null;
      try { pc.close(); } catch { /* already closed */ }
      pc = null;
    }
    if (sessionId) {
      releaseSession(sessionId);
      sessionId = null;
    }
    try { video.srcObject = null; } catch { /* the element is gone */ }
  };

  const stop = () => {
    if (stopped) return;
    stopped = true;
    clearConnection();
    video.removeEventListener('playing', onPlaying);
  };

  const fail = (reason: CorrioStreamError, retryAfterSeconds?: number) => {
    if (stopped) return;
    clearConnection();
    handlers.onError?.(reason, retryAfterSeconds);
  };

  const connect = async (): Promise<void> => {
    if (stopped) return;
    clearConnection();
    const gen = generation;
    const current = () => !stopped && gen === generation;
    try {
      const startController = new AbortController();
      activeAbort = startController;
      const startRes = await signalRequest({ action: 'start', apiId }, 18_000, startController);
      if (!current()) return;
      if (!startRes.ok) {
        const info = await startRes.json().catch(() => null) as { retryAfterSeconds?: unknown } | null;
        if (startRes.status === 429) {
          return fail('rate-limited', typeof info?.retryAfterSeconds === 'number' ? info.retryAfterSeconds : undefined);
        }
        return fail('failed');
      }
      const startInfo = await startRes.json().catch(() => null) as { sessionId?: unknown } | null;
      const id = typeof startInfo?.sessionId === 'string' ? startInfo.sessionId : '';
      if (!id) return fail('failed');
      if (!current()) {
        releaseSession(id);
        return;
      }
      sessionId = id;

      const cached = usableIceServers();
      const usedDefaults = cached === null;
      const peer = new RTCPeerConnection({ bundlePolicy: 'max-bundle', iceServers: cached ?? DEFAULT_ICE });
      pc = peer;
      peer.addTransceiver('video', { direction: 'recvonly' });
      peer.addTransceiver('audio', { direction: 'recvonly' });
      peer.ontrack = (event) => {
        if (!current() || peer !== pc || event.track.kind !== 'video') return;
        video.srcObject = new MediaStream([event.track]);
        video.play().catch(() => {});
      };
      peer.onconnectionstatechange = () => {
        if (!current() || peer !== pc) return;
        const state = peer.connectionState;
        if (state === 'connected') {
          if (disconnectTimer !== undefined) {
            clearTimeout(disconnectTimer);
            disconnectTimer = undefined;
          }
        } else if (state === 'disconnected') {
          if (disconnectTimer === undefined) {
            disconnectTimer = setTimeout(() => {
              if (current() && peer.connectionState !== 'connected') fail('failed');
            }, 6_000);
          }
        } else if (state === 'failed') {
          fail('failed');
        }
      };

      await peer.setLocalDescription(await peer.createOffer());
      if (!current()) return;
      await new Promise<void>((resolve) => {
        if (peer.iceGatheringState === 'complete') {
          resolve();
          return;
        }
        const timer = setTimeout(resolve, 2_500);
        peer.addEventListener('icegatheringstatechange', () => {
          if (peer.iceGatheringState === 'complete') {
            clearTimeout(timer);
            resolve();
          }
        });
      });
      if (!current()) return;
      const sdpOffer = peer.localDescription?.sdp;
      if (!sdpOffer) return fail('failed');

      const whepController = new AbortController();
      activeAbort = whepController;
      const whepRes = await signalRequest({ action: 'whep', sessionId: id, sdpOffer }, 30_000, whepController);
      if (!current()) return;
      if (!whepRes.ok) {
        const detail = await whepRes.json().catch(() => null) as { offline?: unknown; codec?: unknown } | null;
        if (whepRes.status === 429) return fail('rate-limited');
        if (detail?.codec === true) return fail('unsupported');
        if (detail?.offline === true) return fail('offline');
        return fail('failed');
      }

      const discovered = parseCorrioIceServers(whepRes.headers.get('X-Ice-Link'));
      if (usedDefaults && discovered.length) {
        iceCache = { servers: discovered, at: Date.now() };
        clearConnection();
        return connect();
      }

      const answer = await whepRes.text();
      if (!current()) return;
      if (!answer.trim()) return fail('failed');
      await peer.setRemoteDescription({ type: 'answer', sdp: answer });
      if (!current()) return;

      misses = 0;
      heartbeat = setInterval(async () => {
        if (!current()) return;
        try {
          const res = await signalRequest({ action: 'heartbeat', sessionId: id }, 8_000, new AbortController());
          if (!current()) return;
          if (res.status === 403 || res.status === 404 || res.status === 410) return fail('expired');
          misses = res.ok ? 0 : misses + 1;
        } catch {
          if (!current()) return;
          misses++;
        }
        if (misses >= 3) fail('failed');
      }, 20_000);

      if (!playing) {
        firstFrameTimer = setTimeout(() => {
          if (current() && !playing) fail('failed');
        }, 20_000);
      }
    } catch (error) {
      if (!current()) return;
      const name = error && typeof error === 'object' && 'name' in error ? String((error as { name?: unknown }).name) : '';
      if (name === 'NotSupportedError') return fail('unsupported');
      fail('failed');
    }
  };

  void connect();
  return stop;
}
