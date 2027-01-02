import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { POST, resetCorrioSignalingForTests } from './route';

const TURN_LINK = '<turn:turn1.example:3478?transport=udp>; rel="ice-server"; username="u"; credential="c", <turns:turn1.example:5349?transport=tcp>; rel="ice-server"; username="u"; credential="c"';
const SESSION_ID = 'SDUydL5I7R4wXa6y2ILWW_2W90pYYtoZ';
const OFFER = 'v=0\r\no=- 1 1 IN IP4 127.0.0.1\r\ns=-\r\n';
const ANSWER = 'v=0\r\no=- 2 2 IN IP4 127.0.0.1\r\ns=-\r\n';

function request(body: Record<string, unknown>) {
  return new NextRequest('http://localhost/api/cctv/corrio', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  resetCorrioSignalingForTests();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('COR.Rio signalling relay', () => {
  it('starts a session with the padded apiId and forwards the ICE Link header', async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({ sessionId: SESSION_ID }, { headers: { Link: TURN_LINK } }));
    vi.stubGlobal('fetch', fetchMock);

    const res = await POST(request({ action: 'start', apiId: '44' }));

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ sessionId: SESSION_ID });
    expect(res.headers.get('x-ice-link')).toBe(TURN_LINK);
    expect(res.headers.get('cache-control')).toContain('no-store');
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://appcor.cor-rio.work/api/camera/player/session/start/000044/');
    expect(init.method).toBe('POST');
    expect(init.headers).toMatchObject({
      Origin: 'https://appcor.cor-rio.work',
      Referer: 'https://appcor.cor-rio.work/',
      'Content-Type': 'application/json',
    });
    expect(init.body).toBe('{}');
  });

  it('rejects a malformed apiId without calling COR.Rio', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const res = await POST(request({ action: 'start', apiId: '../../etc/passwd' }));

    expect(res.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('keeps its own sliding session budget before COR.Rio rate-limits the deployment', async () => {
    const fetchMock = vi.fn().mockImplementation(async () => Response.json({ sessionId: SESSION_ID }));
    vi.stubGlobal('fetch', fetchMock);

    for (let i = 0; i < 8; i++) {
      expect((await POST(request({ action: 'start', apiId: '44' }))).status).toBe(200);
    }
    const blocked = await POST(request({ action: 'start', apiId: '44' }));

    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers.get('retry-after'))).toBeGreaterThan(0);
    expect(fetchMock).toHaveBeenCalledTimes(8);
  });

  it('pauses after an upstream 429 instead of hammering COR.Rio', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('', { status: 429 }));
    vi.stubGlobal('fetch', fetchMock);

    const first = await POST(request({ action: 'start', apiId: '44' }));
    const second = await POST(request({ action: 'start', apiId: '44' }));

    expect(first.status).toBe(429);
    expect((await first.json()).upstream).toBe(true);
    expect(second.status).toBe(429);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('carries the WHEP offer and returns the SDP answer with the ICE Link header', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(ANSWER, {
      status: 200,
      headers: { 'Content-Type': 'application/sdp', Link: TURN_LINK },
    }));
    vi.stubGlobal('fetch', fetchMock);

    const res = await POST(request({ action: 'whep', sessionId: SESSION_ID, sdpOffer: OFFER }));

    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('application/sdp');
    expect(res.headers.get('x-ice-link')).toBe(TURN_LINK);
    expect(await res.text()).toBe(ANSWER);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://appcor.cor-rio.work/api/camera/player/whep/');
    expect(init.headers).toMatchObject({ 'X-Camera-Session': SESSION_ID, 'Content-Type': 'application/sdp' });
    expect(init.body).toBe(OFFER);
  });

  it('flags an unattended camera from the WHEP error body', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('source of path c123 has timed out', { status: 404 })));

    const res = await POST(request({ action: 'whep', sessionId: SESSION_ID, sdpOffer: OFFER }));

    expect(res.status).toBe(404);
    expect(await res.json()).toMatchObject({ offline: true, codec: false });
  });

  it('rejects an offer that is not SDP and a malformed sessionId', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    expect((await POST(request({ action: 'whep', sessionId: SESSION_ID, sdpOffer: 'GET / HTTP/1.1' }))).status).toBe(400);
    expect((await POST(request({ action: 'heartbeat', sessionId: 'bad id!' }))).status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('relays heartbeat and stop and treats an expired session as gone', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response('', { status: 200 }))
      .mockResolvedValueOnce(new Response('', { status: 404 }))
      .mockResolvedValueOnce(new Response('', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const alive = await POST(request({ action: 'heartbeat', sessionId: SESSION_ID }));
    const expired = await POST(request({ action: 'heartbeat', sessionId: SESSION_ID }));
    const stopped = await POST(request({ action: 'stop', sessionId: SESSION_ID }));

    expect(alive.status).toBe(200);
    expect(await alive.json()).toEqual({ ok: true });
    expect(expired.status).toBe(404);
    expect(stopped.status).toBe(200);
    expect(fetchMock.mock.calls.map(c => c[0])).toEqual([
      'https://appcor.cor-rio.work/api/camera/player/session/heartbeat/',
      'https://appcor.cor-rio.work/api/camera/player/session/heartbeat/',
      'https://appcor.cor-rio.work/api/camera/player/session/stop/',
    ]);
  });
});
