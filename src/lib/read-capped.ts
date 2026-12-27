/**
 * A request's body as text, or null once it is larger than `maxBytes`.
 *
 * `req.text()` holds the whole body in memory before anyone can measure it, and
 * Content-Length is missing on chunked and HTTP/2 uploads, so a limit checked
 * around it only decides what is accepted, not what is buffered. This counts
 * while reading and stops at the limit.
 */
export async function readCapped(req: Request, maxBytes: number): Promise<string | null> {
  if (Number(req.headers.get('content-length') || 0) > maxBytes) return null;
  if (!req.body) return '';
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      reader.cancel().catch(() => { /* the client is gone already */ });
      return null;
    }
    chunks.push(value);
  }
  return new TextDecoder().decode(Buffer.concat(chunks));
}
