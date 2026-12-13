import { NextResponse } from 'next/server';
import style from '@/lib/basemap/dark-matter.json';

/**
 * OSIRIS — the basemap: CARTO's Dark Matter style over the Protomaps
 * OpenStreetMap world map. Tiles come from our own Martin tile server, or
 * from public URL templates where no server can run. Cloudflare caches what
 * this route answers.
 *
 * GET /api/basemap/style                          the map style
 * GET /api/basemap/tiles/{tileset}/{z}/{x}/{y}    a vector tile
 * GET /api/basemap/fonts/{fontstack}/{range}      label glyphs, the stack's fonts merged in order
 * GET /api/basemap/sprite[@2x].{json,png}         the icon sheet
 *
 * BASEMAP_URL is the tile server and BASEMAP_TILESET the world map on it.
 * Tile addresses carry the tileset, so a new world map gets new addresses and
 * every tile can be cached for a year.
 *
 * Or set BASEMAP_TILES_URL, BASEMAP_FONTS_URL and BASEMAP_SPRITE_URL to use
 * public sources instead. No Martin server is needed then: the tile template
 * supplies every tile, and BASEMAP_TILESET only names the path this app
 * serves (it defaults to protomaps). These settings take precedence over
 * BASEMAP_URL. Without a tile source every request here answers 503, and the
 * map has no basemap.
 */
export const dynamic = 'force-dynamic';

const YEAR = 'public, max-age=31536000, immutable';
const MONTH = 'public, max-age=2592000';
const SHORT = 'public, max-age=60';
const LOCAL_HOST = /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/i;
/** Addresses only a proxy or this machine can reach: the public origin has to come from a proxy header. */
const PRIVATE_HOST = /^(?:10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})(?::\d{1,5})?$/i;
const HOST = /^[a-z0-9.-]+(?::\d{1,5})?$/i;
const TILESET = /^[a-z0-9][a-z0-9_-]{0,63}$/i;
const FONTSTACK = /^[A-Za-z0-9 ,-]{1,1500}$/;
const SPRITE = /^sprite(@2x)?\.(json|png)$/;
/** The stack the public font source serves in place of Noto Sans Bold alone. */
const BOLD_FALLBACK = 'Open Sans Bold,Noto Sans Bold';

/** The public origin in a browser's Referer; null when absent or not public. */
function refererOrigin(req: Request): string | null {
  try {
    const url = new URL(req.headers.get('referer') ?? '');
    return /^https?:$/.test(url.protocol) && HOST.test(url.host) && !PRIVATE_HOST.test(url.host) ? url.origin : null;
  } catch {
    return null;
  }
}

/** This site's address as visitors see it. A proxy that reaches this app on a private address passes the visitor's host in x-forwarded-host, or only in the page's Referer, so a preview or a container router gets public URLs. A public Host keeps those headers untrusted: they could be forged into the cached style. */
function publicOrigin(req: Request): string {
  const host = req.headers.get('host') ?? '';
  if (PRIVATE_HOST.test(host)) {
    const forwarded = (req.headers.get('x-forwarded-host') ?? '').split(',')[0].trim();
    if (HOST.test(forwarded) && !PRIVATE_HOST.test(forwarded)) return `https://${forwarded}`;
    const referer = refererOrigin(req);
    if (referer) return referer;
  }
  if (LOCAL_HOST.test(host)) return `http://${host}`;
  return `https://${HOST.test(host) ? host : 'osirisai.live'}`;
}

/**
 * A public upstream for hosting, where no tile server can run. Each is a URL
 * template. A value that is not http(s) or lacks a required placeholder is
 * ignored; a tile template is required before the others are used.
 */
function upstream(value: string | undefined, placeholders: string[]): string {
  const url = value?.trim() ?? '';
  return /^https?:\/\//.test(url) && placeholders.every(p => url.includes(p)) ? url : '';
}

const MAX_ZOOM = style.sources.protomaps.maxzoom;
const zooms = new Map<string, { maxzoom: number; at: number }>();

/** The deepest zoom the tileset holds, from the tile server's TileJSON. Past it the map enlarges the deepest tiles instead of asking for ones that don't exist. */
async function tilesetMaxzoom(server: string, tileset: string): Promise<number> {
  const key = `${server}/${tileset}`;
  const known = zooms.get(key);
  if (known && Date.now() - known.at < 60_000) return known.maxzoom;
  try {
    const res = await fetch(`${server}/${tileset}`, { cache: 'no-store', signal: AbortSignal.timeout(3_000) });
    const z = res.ok ? Number((await res.json())?.maxzoom) : NaN;
    if (Number.isInteger(z) && z >= 0 && z <= MAX_ZOOM) {
      zooms.set(key, { maxzoom: z, at: Date.now() });
      return z;
    }
  } catch { /* the style's own zoom range, below */ }
  return MAX_ZOOM;
}

const styles = new Map<string, string>();
function styleFor(origin: string, tileset: string, maxzoom: number): string {
  const key = `${origin} ${tileset} ${maxzoom}`;
  let text = styles.get(key);
  if (!text) {
    const sized = { ...style, sources: { protomaps: { ...style.sources.protomaps, maxzoom } } };
    text = JSON.stringify(sized).replaceAll('@origin@', origin).replaceAll('@tileset@', tileset);
    if (styles.size > 16) styles.clear();
    styles.set(key, text);
  }
  return text;
}

/** Fetches one file from the tile server and answers with it, cached for `cache` when it exists. */
async function relay(url: string, contentType: string, cache: string): Promise<Response> {
  let res: Response;
  try {
    // No Next fetch cache: tiles stored there filled the servers' disks before.
    res = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(10_000) });
  } catch {
    return new NextResponse(null, { status: 502, headers: { 'Cache-Control': 'no-store' } });
  }
  // An empty tile (204) stays empty for this tileset, so it is cached like a full one.
  if (res.status === 204) return new NextResponse(null, { status: 204, headers: { 'Cache-Control': cache } });
  if (res.status === 404) return new NextResponse(null, { status: 404, headers: { 'Cache-Control': SHORT } });
  if (!res.ok) return new NextResponse(null, { status: 502, headers: { 'Cache-Control': 'no-store' } });
  return new NextResponse(await res.arrayBuffer(), {
    headers: { 'Content-Type': res.headers.get('content-type') || contentType, 'Cache-Control': cache },
  });
}

const notFound = () => new NextResponse(null, { status: 404, headers: { 'Cache-Control': SHORT } });
const missingSource = (name: string) => NextResponse.json(
  { error: `No source for this basemap asset: set ${name} (see .env.example).` },
  { status: 503, headers: { 'Cache-Control': 'no-store' } },
);

export async function GET(req: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const path = (await params).path.map(part => { try { return decodeURIComponent(part); } catch { return ''; } });
  const server = process.env.BASEMAP_URL?.trim().replace(/\/+$/, '');
  const namedTileset = process.env.BASEMAP_TILESET?.trim() ?? '';
  /* Optional public upstreams for hosting. With these set, the app still owns
     every URL the map asks for, but fetches the bytes from a public source. */
  const tilesTemplate = upstream(process.env.BASEMAP_TILES_URL, ['{z}', '{x}', '{y}']);
  const fontsTemplate = upstream(process.env.BASEMAP_FONTS_URL, ['{fontstack}', '{range}']);
  const spriteBase = upstream(process.env.BASEMAP_SPRITE_URL, []);
  // A public tile template is a complete tile source on its own: no server is needed.
  const martin = !!server && /^https?:\/\//.test(server) && TILESET.test(namedTileset);
  const configured = martin || !!tilesTemplate;
  /* The tileset is a path this app serves, not an upstream name. It defaults
     when only public upstreams are set, so they need no placeholder value. */
  const tileset = TILESET.test(namedTileset) ? namedTileset : 'protomaps';

  if (!configured) {
    return NextResponse.json(
      { error: 'No basemap is set up: set BASEMAP_URL and BASEMAP_TILESET, or BASEMAP_TILES_URL (see .env.example).' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }
  if (path.length === 1 && path[0] === 'style') {
    // With public tiles there is no Martin TileJSON to ask: use the style's own range.
    const maxzoom = tilesTemplate ? MAX_ZOOM : await tilesetMaxzoom(server!, tileset);
    return new NextResponse(styleFor(publicOrigin(req), tileset, maxzoom), {
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=300, s-maxage=3600' },
    });
  }

  const [kind, ...rest] = path;
  if (kind === 'tiles' && rest.length === 4) {
    const [set, ...zxy] = rest;
    const [z, x, y] = zxy.map(n => (/^\d{1,8}$/.test(n) ? Number(n) : -1));
    if (!TILESET.test(set) || z < 0 || z > MAX_ZOOM || x < 0 || y < 0 || x >= 2 ** z || y >= 2 ** z) return notFound();
    const url = tilesTemplate
      ? tilesTemplate.replaceAll('{tileset}', encodeURIComponent(set)).replaceAll('{z}', String(z)).replaceAll('{x}', String(x)).replaceAll('{y}', String(y))
      : `${server}/${set}/${z}/${x}/${y}`;
    return relay(url, 'application/x-protobuf', YEAR);
  }
  if (kind === 'fonts' && rest.length === 2) {
    const [stack, range] = rest;
    const m = /^(\d{1,5})-(\d{1,5})$/.exec(range);
    if (!FONTSTACK.test(stack) || !m || Number(m[1]) % 256 !== 0 || Number(m[2]) !== Number(m[1]) + 255 || Number(m[2]) > 65535) return notFound();
    if (!fontsTemplate && !server) return missingSource('BASEMAP_FONTS_URL');
    const fontUrl = (name: string) => fontsTemplate
      ? fontsTemplate.replaceAll('{fontstack}', encodeURIComponent(name)).replaceAll('{range}', range)
      : `${server}/font/${encodeURIComponent(name)}/${range}`;
    const res = await relay(fontUrl(stack), 'application/x-protobuf', MONTH);
    /* CARTO serves no Noto Sans Bold on its own, but serves it after Open Sans
       Bold. A style that asks for Noto Sans Bold alone still gets glyphs. */
    if (res.status === 404 && stack === 'Noto Sans Bold') {
      return relay(fontUrl(BOLD_FALLBACK), 'application/x-protobuf', MONTH);
    }
    return res;
  }
  if (kind && SPRITE.test(kind) && rest.length === 0) {
    if (!spriteBase && !server) return missingSource('BASEMAP_SPRITE_URL');
    const [, retina, ext] = SPRITE.exec(kind)!;
    // The setting is the sheet's base name; the density and extension are added here.
    const base = spriteBase || `${server}/sprite/osiris`;
    return relay(`${base}${retina ?? ''}.${ext}`, ext === 'png' ? 'image/png' : 'application/json', MONTH);
  }
  return notFound();
}
