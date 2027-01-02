import { afterEach, describe, expect, it, vi } from 'vitest';
import { getClientIp } from './ssrf-guard';

const req = (headers: Record<string, string>) => new Request('http://localhost/', { headers });
const forged = {
  'cf-connecting-ip': '203.0.113.1',
  'x-real-ip': '203.0.113.2',
  'x-forwarded-for': '203.0.113.3',
};

describe('getClientIp', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('reads the headers of a proxy by default', () => {
    expect(getClientIp(req(forged))).toBe('203.0.113.1');
  });

  it('puts every caller in one bucket when forwarded headers are ignored', () => {
    vi.stubEnv('OSIRIS_IGNORE_FORWARDED_HEADERS', 'true');
    expect(getClientIp(req(forged))).toBe('unknown');
  });
});
