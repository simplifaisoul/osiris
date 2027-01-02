import { describe, expect, it } from 'vitest';
import { POST as mcp } from '@/app/api/mcp/route';
import { MAX_BODY_BYTES, POST as ingest } from '@/app/api/sdk/ingest/route';
import { readBody } from './oi/service';
import { readCapped } from './read-capped';

const CHUNK = 16_384;

/** An upload of `total` bytes with no Content-Length, and how much of it was asked for. */
function upload(total: number, headers: Record<string, string> = {}) {
  const sent = { bytes: 0, cancelled: false };
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      const n = Math.min(CHUNK, total - sent.bytes);
      if (n <= 0) return controller.close();
      sent.bytes += n;
      controller.enqueue(new Uint8Array(n).fill(0x20));
    },
    cancel() { sent.cancelled = true; },
  });
  const req = new Request('http://localhost/api', { method: 'POST', headers, body, duplex: 'half' } as RequestInit);
  return { req, sent };
}

const post = (body: string) => new Request('http://localhost/api', { method: 'POST', body });

describe('readCapped', () => {
  it('returns a body of exactly the limit, and refuses one byte more', async () => {
    expect(await readCapped(post('a'.repeat(100)), 100)).toHaveLength(100);
    expect(await readCapped(post('a'.repeat(101)), 100)).toBeNull();
  });

  it('counts bytes, and keeps characters that are split between chunks', async () => {
    const bytes = new TextEncoder().encode('şehir 東京');
    const body = new ReadableStream<Uint8Array>({
      start(c) { for (const b of bytes) c.enqueue(new Uint8Array([b])); c.close(); },
    });
    const req = new Request('http://localhost/api', { method: 'POST', body, duplex: 'half' } as RequestInit);
    expect(await readCapped(req, bytes.length)).toBe('şehir 東京');
    expect(await readCapped(post('東京'), 5)).toBeNull();
  });

  it('answers an empty body with an empty string', async () => {
    expect(await readCapped(new Request('http://localhost/api', { method: 'POST' }), 10)).toBe('');
  });
});

/* What each route may read past its limit: the chunk that crossed it, and the
   ones the stream queued ahead. */
const SLACK = 4 * CHUNK;

describe('uploads without a Content-Length', () => {
  it('an OI body stops being read at its limit', async () => {
    const { req, sent } = upload(8_000_000);
    expect(req.headers.get('content-length')).toBeNull();
    expect(await readBody(req, 64_000)).toBeNull();
    expect(sent.bytes).toBeLessThanOrEqual(64_000 + SLACK);
    expect(sent.cancelled).toBe(true);
  });

  it('an MCP message stops being read at its limit', async () => {
    const { req, sent } = upload(8_000_000);
    expect((await mcp(req)).status).toBe(413);
    expect(sent.bytes).toBeLessThanOrEqual(3 * 256_000 + SLACK);
  });

  it('an SDK push stops being read at its limit', async () => {
    const { req, sent } = upload(4 * MAX_BODY_BYTES);
    expect((await ingest(req as never)).status).toBe(413);
    expect(sent.bytes).toBeLessThanOrEqual(MAX_BODY_BYTES + SLACK);
  });
});
