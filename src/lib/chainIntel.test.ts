import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/sanctions', () => ({ matchExact: async () => [] }));

import { analyseAddress, detectChain, nanoRawToXno } from './chainIntel';

// Published Nano accounts: the genesis account and the burn address.
const GENESIS = 'nano_3t6k35gi95xu6tergt6p69ck76ogmitsa8mnijtpxm9fkcm736xtoncuohr3';
const BURN = 'nano_1111111111111111111111111111111111111111111111111111hifc8npp';

describe('detectChain', () => {
  it('recognises Nano (XNO) addresses, including the legacy xrb_ prefix', () => {
    expect(detectChain(GENESIS)).toEqual({ chain: 'nano', ambiguous: false });
    expect(detectChain(BURN)).toEqual({ chain: 'nano', ambiguous: false });
    expect(detectChain('xrb_' + GENESIS.slice(5))).toEqual({ chain: 'nano', ambiguous: false });
  });

  it('rejects near-misses rather than guessing a chain', () => {
    expect(detectChain(GENESIS.slice(0, -1)).chain).toBeNull(); // one short
    expect(detectChain(GENESIS.slice(0, -1) + 'v').chain).toBeNull(); // v is not in the alphabet
    expect(detectChain('nano_2' + GENESIS.slice(6)).chain).toBeNull(); // must start 1 or 3
  });

  it('leaves the other chains as they were', () => {
    expect(detectChain('0x52908400098527886E0F7030069857D2E4169EE7').chain).toBe('ethereum');
    expect(detectChain('bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq').chain).toBe('bitcoin');
  });
});

describe('nanoRawToXno', () => {
  it('converts raw strings above 2^53 exactly to six decimals', () => {
    expect(nanoRawToXno('1000000000000000000000000000000')).toBe(1);
    expect(nanoRawToXno('325586539664609129644855132177')).toBe(0.325586);
    expect(nanoRawToXno('0')).toBe(0);
    expect(nanoRawToXno('not a number')).toBe(0);
  });
});

/** Answers the Nano node RPC by action and CoinGecko's price call. */
function stubFetch(nodeReplies: Record<string, unknown>) {
  const calls: string[] = [];
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const u = String(url);
    if (u.includes('coingecko')) {
      return new Response(JSON.stringify({ nano: { usd: 1.5 } }), { status: 200 });
    }
    const action = JSON.parse(String(init?.body ?? '{}')).action as string;
    calls.push(action);
    return new Response(JSON.stringify(nodeReplies[action] ?? { error: 'unexpected' }), { status: 200 });
  });
  return calls;
}

afterEach(() => vi.unstubAllGlobals());

describe('analyseAddress for Nano', () => {
  it('maps the account chain into balance, flow, counterparties and a complete history', async () => {
    const calls = stubFetch({
      account_info: { balance: '2000000000000000000000000000000', block_count: '3', receivable: '0' },
      account_history: {
        history: [
          { type: 'send', account: BURN, amount: '500000000000000000000000000000', local_timestamp: '1700000200', hash: 'B3' },
          { type: 'receive', account: GENESIS, amount: '1500000000000000000000000000000', local_timestamp: '1700000100', hash: 'B2' },
          { type: 'receive', account: GENESIS, amount: '1000000000000000000000000000000', local_timestamp: '1700000000', hash: 'B1' },
        ],
      },
    });
    const r = await analyseAddress('nano_1ipx847tk8o46pwxt5qjdbncjqcbwcc1rrmqnkztrfjy5k7z4imsrata9est');
    expect(calls).toEqual(['account_info', 'account_history']);
    expect(r.chain).toBe('nano');
    expect(r.symbol).toBe('XNO');
    expect(r.balance).toEqual({ native: 2, usd: 3, price_usd: 1.5 });
    expect(r.activity.tx_count).toBe(3);
    expect(r.activity.history_complete).toBe(true);
    expect(r.activity.first_seen).toBe(new Date(1700000000 * 1000).toISOString());
    expect(r.flow).toEqual({ total_in: 2.5, total_out: 0.5, net: 2 });
    expect(r.transactions[0]).toMatchObject({ hash: 'B3', direction: 'out', value: 0.5, counterparty: BURN, fee: 0 });
    expect(r.counterparties[0]).toMatchObject({ address: GENESIS, direction: 'in', txs: 2 });
    expect(r.sources).toContain('Nano node RPC');
  });

  it('reports an incomplete sample when the node says older blocks remain', async () => {
    stubFetch({
      account_info: { balance: '0', block_count: '900', receivable: '1000000000000000000000000000' },
      account_history: {
        history: [{ type: 'send', account: BURN, amount: '1', local_timestamp: '0', hash: 'X' }],
        previous: 'ABCD',
      },
    });
    const r = await analyseAddress(GENESIS);
    expect(r.activity.history_complete).toBe(false);
    expect(r.activity.age_days).toBeNull();
    expect(r.flow).toBeNull();
    expect(r.transactions[0].time).toBeNull(); // local_timestamp 0 = unknown
    expect(r.labels).toContain('Receivable: 0.001 XNO not yet pocketed');
  });

  it('treats a valid but unopened account as empty, not as an error', async () => {
    const calls = stubFetch({ account_info: { error: 'Account not found' }, account_balance: { balance: '0', receivable: '0' } });
    const r = await analyseAddress(BURN);
    expect(calls).toEqual(['account_info', 'account_balance']);
    expect(r.balance.native).toBe(0);
    expect(r.activity.tx_count).toBe(0);
    expect(r.labels).toEqual(['Unopened account']);
  });

  it('reports XNO waiting to be received by an unopened account', async () => {
    stubFetch({
      account_info: { error: 'Account not found' },
      // above 2^53 raw: 1.234567890123456789012345678901 XNO
      account_balance: { balance: '0', receivable: '1234567890123456789012345678901' },
    });
    const r = await analyseAddress(BURN);
    expect(r.balance.native).toBe(0);
    expect(r.labels).toEqual(['Unopened account', 'Receivable: 1.234567 XNO not yet pocketed']);
  });

  it('surfaces any other node error', async () => {
    stubFetch({ account_info: { error: 'Bad account number' } });
    await expect(analyseAddress(GENESIS)).rejects.toThrow('account_info: Bad account number');
  });
});

describe('analyseAddress for Nano against the live node', () => {
  it.runIf(process.env.RUN_LIVE_TESTS === '1')('reads the genesis account', async () => {
    const r = await analyseAddress(GENESIS);
    expect(r.chain).toBe('nano');
    expect(r.activity.tx_count).toBeGreaterThan(0);
    expect(r.transactions.length).toBeGreaterThan(0);
  });
});
