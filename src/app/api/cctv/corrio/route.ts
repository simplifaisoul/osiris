import { NextRequest, NextResponse } from 'next/server';
import { CORRIO_API, CORRIO_USER_AGENT } from '../corrio';

/**
 * OSIRIS — COR.Rio WebRTC signalling relay.
 *
 * COR.Rio's player API expects the caller to be its own app: it checks Origin
 * and answers without CORS headers, so a browser on OSIRIS cannot call it
 * directly. This route is the small server-side leg: it starts and stops a
 * camera's playback session, carries the SDP offer/answer through WHEP, and
 * passes heartbeats. Video never passes through here — once negotiated, the
 * media goes straight from COR.Rio's media servers to the viewer's browser.
 *
 * COR.Rio limits new sessions per IP, so starts share a sliding one-minute
 * budget and the relay backs off for five minutes when COR.Rio answers 429.
 * This is also why the map only opens a session on an explicit camera click.
 */

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

const MAX_SESSIONS_PER_MINUTE = Math.max(1, Number(process.env.CORRIO_SESSIONS_PER_MINUTE) || 8);
const RATE_LIMIT_PAUSE_MS = 5 * 60_000;
const START_TIMEOUT_MS = 15_000;
const WHEP_TIMEOUT_MS = 25_000;
const HEARTBEAT_TIMEOUT_MS = 5_000;
const STOP_TIMEOUT_MS = 5_000;
const MAX_SDP_BYTES = 100_000;

const sessionStarts: number[] = [];
let blockedUntil = 0;

/** Test seam: forget the session budget and any COR.Rio pause. */
export function resetCorrioSignalingForTests() {
  sessionStarts.length = 0;
  blockedUntil = 0;
}

const NO_STORE = { 'Cache-Control': 'no-store, max-age=0' };

function errorResponse(status: number, error: string, extra: Record<string, unknown> = {}) {
  return NextResponse.json({ error, ...extra }, { status, headers: NO_STORE });
}

/** Reserve one start slot; returns 0 when allowed, else seconds to wait. */
function reserveSessionStart(now = Date.now()): number {
  if (now < blockedUntil) return Math.max(1, Math.ceil((blockedUntil - now) / 1000));
  while (sessionStarts.length && now - sessionStarts[0] >= 60_000) sessionStarts.shift();
  if (sessionStarts.length >= MAX_SESSIONS_PER_MINUTE) {
    return Math.max(1, Math.ceil((sessionStarts[0] + 60_000 - now) / 1000));
  }
  sessionStarts.push(now);
  return 0;
}

function upstreamHeaders(extra: Record<string, string>): Record<string, string> {
  return {
    Accept: '*/*',
    'User-Agent': CORRIO_USER_AGENT,
    Origin: CORRIO_API,
    Referer: `${CORRIO_API}/`,
    ...extra,
  };
}

function sessionIdOf(body: Record<string, unknown>): string | null {
  const id = typeof body.sessionId === 'string' ? body.sessionId.trim() : '';
  return /^[A-Za-z0-9_-]{1,128}$/.test(id) ? id : null;
}

async function startSession(apiId: string) {
  const wait = reserveSessionStart();
  if (wait > 0) {
    return NextResponse.json(
      { error: 'Too many COR.Rio sessions opened recently.', retryAfterSeconds: wait },
      { status: 429, headers: { ...NO_STORE, 'Retry-After': String(wait) } },
    );
  }

  let upstream: Response;
  try {
    upstream = await fetch(`${CORRIO_API}/api/camera/player/session/start/${encodeURIComponent(apiId)}/`, {
      method: 'POST',
      headers: upstreamHeaders({ 'Content-Type': 'application/json', Accept: 'application/json' }),
      body: '{}',
      signal: AbortSignal.timeout(START_TIMEOUT_MS),
      cache: 'no-store',
    });
  } catch {
    return errorResponse(502, 'COR.Rio session start failed');
  }

  if (upstream.status === 429) {
    blockedUntil = Date.now() + RATE_LIMIT_PAUSE_MS;
    return errorResponse(429, 'COR.Rio temporarily rate-limited video sessions.', {
      retryAfterSeconds: Math.ceil(RATE_LIMIT_PAUSE_MS / 1000),
      upstream: true,
    });
  }
  if (!upstream.ok) return errorResponse(upstream.status === 404 ? 404 : 502, `COR.Rio session HTTP ${upstream.status}`);

  const payload = await upstream.json().catch(() => null) as { sessionId?: unknown } | null;
  const sessionId = typeof payload?.sessionId === 'string' ? payload.sessionId : '';
  if (!sessionId) return errorResponse(502, 'COR.Rio returned no session');

  const response = NextResponse.json({ sessionId }, { headers: NO_STORE });
  const link = upstream.headers.get('link');
  if (link) response.headers.set('X-Ice-Link', link);
  return response;
}

async function exchangeWhep(sessionId: string, sdpOffer: string) {
  let upstream: Response;
  try {
    upstream = await fetch(`${CORRIO_API}/api/camera/player/whep/`, {
      method: 'POST',
      headers: upstreamHeaders({
        'Content-Type': 'application/sdp',
        Accept: 'application/sdp',
        'X-Camera-Session': sessionId,
      }),
      body: sdpOffer,
      signal: AbortSignal.timeout(WHEP_TIMEOUT_MS),
      cache: 'no-store',
    });
  } catch {
    return errorResponse(502, 'COR.Rio WHEP request failed');
  }

  const body = await upstream.text();
  const link = upstream.headers.get('link');
  if (!upstream.ok) {
    // COR.Rio reports an unattended camera in its own words; turn that into
    // flags the player can show as "camera offline" instead of a generic error.
    return errorResponse(upstream.status >= 400 && upstream.status < 500 ? upstream.status : 502, 'COR.Rio media error', {
      offline: /source of path|timed out|no stream|not found/i.test(body),
      codec: /codec/i.test(body),
    });
  }
  if (!body.trim()) return errorResponse(502, 'COR.Rio returned an empty SDP answer');

  const response = new NextResponse(body, {
    status: 200,
    headers: {
      ...NO_STORE,
      'Content-Type': 'application/sdp; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
    },
  });
  if (link) response.headers.set('X-Ice-Link', link);
  return response;
}

async function heartbeat(sessionId: string) {
  try {
    const upstream = await fetch(`${CORRIO_API}/api/camera/player/session/heartbeat/`, {
      method: 'POST',
      headers: upstreamHeaders({ 'Content-Type': 'application/json', Accept: 'application/json' }),
      body: JSON.stringify({ sessionId }),
      signal: AbortSignal.timeout(HEARTBEAT_TIMEOUT_MS),
      cache: 'no-store',
    });
    if (upstream.ok) return NextResponse.json({ ok: true }, { headers: NO_STORE });
    const status = upstream.status === 403 || upstream.status === 404 || upstream.status === 410 ? upstream.status : 502;
    return NextResponse.json({ ok: false }, { status, headers: NO_STORE });
  } catch {
    return errorResponse(502, 'COR.Rio heartbeat failed');
  }
}

async function stopSession(sessionId: string) {
  try {
    await fetch(`${CORRIO_API}/api/camera/player/session/stop/`, {
      method: 'POST',
      headers: upstreamHeaders({ 'Content-Type': 'application/json', Accept: 'application/json' }),
      body: JSON.stringify({ sessionId }),
      signal: AbortSignal.timeout(STOP_TIMEOUT_MS),
      cache: 'no-store',
    });
  } catch {
    // The viewer is gone either way; COR.Rio expires abandoned sessions itself.
  }
  return NextResponse.json({ ok: true }, { headers: NO_STORE });
}

export async function POST(request: NextRequest) {
  let body: Record<string, unknown>;
  try {
    const parsed: unknown = await request.json();
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return errorResponse(400, 'Invalid JSON body');
    body = parsed as Record<string, unknown>;
  } catch {
    return errorResponse(400, 'Invalid JSON body');
  }

  const action = typeof body.action === 'string' ? body.action : '';

  if (action === 'start') {
    const raw = typeof body.apiId === 'string' || typeof body.apiId === 'number' ? String(body.apiId).trim() : '';
    if (!/^\d{1,10}$/.test(raw)) return errorResponse(400, 'Invalid apiId');
    return startSession(raw.padStart(6, '0'));
  }

  const sessionId = sessionIdOf(body);
  if (!sessionId) return errorResponse(400, 'Invalid sessionId');

  if (action === 'whep') {
    const sdpOffer = typeof body.sdpOffer === 'string' ? body.sdpOffer : '';
    if (!sdpOffer || sdpOffer.length > MAX_SDP_BYTES || !/^v=0\r?\n/.test(sdpOffer)) return errorResponse(400, 'Invalid SDP offer');
    return exchangeWhep(sessionId, sdpOffer);
  }
  if (action === 'heartbeat') return heartbeat(sessionId);
  if (action === 'stop') return stopSession(sessionId);

  return errorResponse(400, 'Unknown action');
}
