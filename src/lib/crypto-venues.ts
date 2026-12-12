/**
 * OSIRIS — crypto exchange quotes.
 *
 * Spot prices for BTC and ETH from public, keyless exchange APIs. Each venue
 * prices its own market, and every quote keeps the exchange's own last-update
 * time so the Markets panel can show where the price came from and when.
 *
 * None of these calls needs a key or an account. A venue that does not answer
 * is left out; the others still fill the table.
 */

export const VENUE_PAIRS = ['BTC', 'ETH'] as const;
export type VenuePair = (typeof VENUE_PAIRS)[number];
export type VenueMarket = 'USD' | 'USDT';

export interface VenueQuote {
  /** The exchange, shown as the quote's source. */
  exchange: string;
  pair: VenuePair;
  market: VenueMarket;
  /** Unique row key, e.g. COINBASE-BTC. */
  symbol: string;
  /** The pair's base coin, for sorting. */
  name: string;
  price: number;
  change_percent: number;
  up: boolean;
  currency: VenueMarket;
  market_open: true;
  group: 'venues';
  /** The exchange's last update, unix seconds. */
  time: number;
}

const UA = 'OSIRIS/5.0 (+https://osirisai.live)';
const TIMEOUT_MS = 7_000;

/** A finite number, or null when the answer has none. */
function num(v: unknown): number | null {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
}

/** Exchange times arrive in seconds or milliseconds; make both milliseconds. */
function asMs(v: unknown): number {
  const n = num(v);
  if (n === null || n <= 0) return NaN;
  return n < 1e12 ? n * 1000 : n;
}

async function getJson(url: string): Promise<any | null> {
  try {
    const res = await fetch(url, {
      headers: { accept: 'application/json', 'user-agent': UA },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: 'no-store',
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

function make(
  exchange: string,
  pair: VenuePair,
  market: VenueMarket,
  price: number | null,
  change: number | null,
  timeMs: number,
): VenueQuote | null {
  if (price === null || price <= 0 || change === null || !Number.isFinite(change)) return null;
  const at = Number.isFinite(timeMs) && timeMs > 0 ? timeMs : Date.now();
  return {
    exchange,
    pair,
    market,
    symbol: `${exchange.toUpperCase().replace(/[^A-Z0-9]+/g, '-')}-${pair}`,
    name: pair,
    price,
    change_percent: change,
    up: change >= 0,
    currency: market,
    market_open: true,
    group: 'venues',
    time: Math.floor(at / 1000),
  };
}

/** Coinbase: the ticker carries the price and time; the 24 h stats carry the open. */
async function coinbase(): Promise<VenueQuote[]> {
  const rows = await Promise.all(VENUE_PAIRS.map(async pair => {
    const [ticker, stats] = await Promise.all([
      getJson(`https://api.exchange.coinbase.com/products/${pair}-USD/ticker`),
      getJson(`https://api.exchange.coinbase.com/products/${pair}-USD/stats`),
    ]);
    const price = num(ticker?.price);
    const open = num(stats?.open);
    if (price === null || open === null || open === 0) return null;
    return make('Coinbase', pair, 'USD', price, ((price - open) / open) * 100, Date.parse(String(ticker?.time ?? '')));
  }));
  return rows.filter((q): q is VenueQuote => q !== null);
}

/**
 * Kraken: one ticker call for both pairs, and one hourly series per pair for
 * the price a rolling 24 hours ago. Kraken's ticker `o` is today's open, which
 * would read as a much smaller move just after midnight.
 */
async function kraken(): Promise<VenueQuote[]> {
  const body = await getJson('https://api.kraken.com/0/public/Ticker?pair=XBTUSD,ETHUSD');
  const keys: Record<VenuePair, string> = { BTC: 'XXBTZUSD', ETH: 'XETHZUSD' };
  const pairs: Record<VenuePair, string> = { BTC: 'XBTUSD', ETH: 'ETHUSD' };
  const rows = await Promise.all(VENUE_PAIRS.map(async pair => {
    const price = num(body?.result?.[keys[pair]]?.c?.[0]);
    if (price === null) return null;
    const ohlc = await getJson(`https://api.kraken.com/0/public/OHLC?pair=${pairs[pair]}&interval=60`);
    const result = ohlc?.result as Record<string, unknown> | undefined;
    const key = result && typeof result === 'object' ? Object.keys(result).find(k => k !== 'last') : undefined;
    const list = key && result ? result[key] : null;
    const base = Array.isArray(list)
      ? [...list].reverse().find((row): row is unknown[] => Array.isArray(row) && Number(row[0]) <= Date.now() / 1000 - 86_400)
      : null;
    const open = Array.isArray(base) ? num(base[4]) : null;
    if (open === null || open === 0) return null;
    return make('Kraken', pair, 'USD', price, ((price - open) / open) * 100, Date.now());
  }));
  return rows.filter((q): q is VenueQuote => q !== null);
}

/** Bitstamp: 24 h change and a unix-seconds timestamp in the ticker. */
async function bitstamp(): Promise<VenueQuote[]> {
  const rows = await Promise.all(VENUE_PAIRS.map(async pair => {
    const body = await getJson(`https://www.bitstamp.net/api/v2/ticker/${pair.toLowerCase()}usd/`);
    return make('Bitstamp', pair, 'USD', num(body?.last), num(body?.percent_change_24), asMs(body?.timestamp));
  }));
  return rows.filter((q): q is VenueQuote => q !== null);
}

/** KuCoin: change as a fraction, time in milliseconds. */
async function kucoin(): Promise<VenueQuote[]> {
  const rows = await Promise.all(VENUE_PAIRS.map(async pair => {
    const body = await getJson(`https://api.kucoin.com/api/v1/market/stats?symbol=${pair}-USDT`);
    const change = num(body?.data?.changeRate);
    return make('KuCoin', pair, 'USDT', num(body?.data?.last), change === null ? null : change * 100, asMs(body?.data?.time));
  }));
  return rows.filter((q): q is VenueQuote => q !== null);
}

/** MEXC: change as a fraction, time in milliseconds. */
async function mexc(): Promise<VenueQuote[]> {
  const rows = await Promise.all(VENUE_PAIRS.map(async pair => {
    const body = await getJson(`https://api.mexc.com/api/v3/ticker/24hr?symbol=${pair}USDT`);
    const change = num(body?.priceChangePercent);
    return make('MEXC', pair, 'USDT', num(body?.lastPrice), change === null ? null : change * 100, asMs(body?.closeTime));
  }));
  return rows.filter((q): q is VenueQuote => q !== null);
}

/** HTX: the merged ticker carries the 24 h open, the last price and a timestamp. */
async function htx(): Promise<VenueQuote[]> {
  const rows = await Promise.all(VENUE_PAIRS.map(async pair => {
    const body = await getJson(`https://api.huobi.pro/market/detail/merged?symbol=${pair.toLowerCase()}usdt`);
    const price = num(body?.tick?.close);
    const open = num(body?.tick?.open);
    if (price === null || open === null || open === 0) return null;
    return make('HTX', pair, 'USDT', price, ((price - open) / open) * 100, asMs(body?.ts));
  }));
  return rows.filter((q): q is VenueQuote => q !== null);
}

/** Every venue that answers, in a stable order: by pair, then by exchange. */
export async function fetchVenueQuotes(): Promise<VenueQuote[]> {
  const results = await Promise.allSettled([coinbase(), kraken(), bitstamp(), kucoin(), mexc(), htx()]);
  return results
    .flatMap(r => (r.status === 'fulfilled' ? r.value : []))
    .sort((a, b) => a.name.localeCompare(b.name) || a.exchange.localeCompare(b.exchange));
}
