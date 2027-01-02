import { afterEach, expect, it, vi } from 'vitest';
import { GET } from './route';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const request = (headers: Record<string, string> = {}) => new Request('http://localhost/api/geo', { headers });
const ipapi = (lat: number, lon: number, city: string) =>
  Response.json({ ip: 'x', latitude: lat, longitude: lon, city, region: '', country_name: '', org: '' });

it('locates the visitor by their own address', async () => {
  const fetchMock = vi.fn().mockResolvedValue(ipapi(51.5, -0.13, 'London'));
  vi.stubGlobal('fetch', fetchMock);
  const res = await GET(request({ 'cf-connecting-ip': '81.2.69.142' }));
  const body = await res.json();
  expect(fetchMock.mock.calls[0][0]).toBe('https://ipapi.co/81.2.69.142/json/');
  expect(body).toMatchObject({ status: 'success', lat: 51.5, lon: -0.13, city: 'London' });
});

it('never lets a cache hand one visitor’s location to another', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(ipapi(51.5, -0.13, 'London')));
  const res = await GET(request({ 'cf-connecting-ip': '81.2.69.142' }));
  expect(res.headers.get('cache-control')).toBe('private, no-store');
});

it('in production, does not fall back to locating the server when the visitor address is lost', async () => {
  vi.stubEnv('NODE_ENV', 'production');
  const fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
  const res = await GET(request({ 'x-real-ip': '172.18.0.5', 'x-forwarded-for': '10.0.0.4' }));
  expect(await res.json()).toMatchObject({ status: 'fail' });
  expect(res.headers.get('cache-control')).toBe('private, no-store');
  expect(fetchMock).not.toHaveBeenCalled();
});

it('in development, locates the developer’s own connection', async () => {
  vi.stubEnv('NODE_ENV', 'development');
  const fetchMock = vi.fn().mockResolvedValue(ipapi(45.5, -73.6, 'Montreal'));
  vi.stubGlobal('fetch', fetchMock);
  await GET(request());
  expect(fetchMock.mock.calls[0][0]).toBe('https://ipapi.co/json/');
});

const ip2locationio = (lat: number, lon: number, city: string) =>
  Response.json({
    ip: '81.2.69.142', country_code: 'GB', country_name: 'United Kingdom of Great Britain and Northern Ireland',
    region_name: 'England', city_name: city, latitude: lat, longitude: lon, zip_code: 'EC1A',
    time_zone: '+00:00', asn: '20712', as: 'Andrews & Arnold Ltd', is_proxy: false,
  });

it('asks IP2Location.io when ipapi.co and freeipapi.com cannot answer', async () => {
  const fetchMock = vi.fn()
    .mockResolvedValueOnce(new Response('', { status: 429 }))
    .mockResolvedValueOnce(new Response('', { status: 503 }))
    .mockResolvedValueOnce(ip2locationio(51.5, -0.13, 'London'));
  vi.stubGlobal('fetch', fetchMock);
  const res = await GET(request({ 'cf-connecting-ip': '81.2.69.142' }));
  const body = await res.json();
  expect(String(fetchMock.mock.calls[2][0])).toBe('https://api.ip2location.io/?ip=81.2.69.142');
  expect(body).toMatchObject({
    status: 'success', query: '81.2.69.142', lat: 51.5, lon: -0.13, city: 'London', regionName: 'England',
    country: 'United Kingdom of Great Britain and Northern Ireland', isp: 'Andrews & Arnold Ltd', as: 'AS20712 Andrews & Arnold Ltd',
  });
  expect(res.headers.get('cache-control')).toBe('private, no-store');
});

it('asks IP2Location.io first, with the key, when IP2LOCATIONIO_API_KEY is set', async () => {
  vi.stubEnv('IP2LOCATIONIO_API_KEY', 'test-key');
  const fetchMock = vi.fn().mockResolvedValue(ip2locationio(51.5, -0.13, 'London'));
  vi.stubGlobal('fetch', fetchMock);
  const body = await (await GET(request({ 'cf-connecting-ip': '81.2.69.142' }))).json();
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(String(fetchMock.mock.calls[0][0])).toBe('https://api.ip2location.io/?ip=81.2.69.142&key=test-key');
  expect(body).toMatchObject({ status: 'success', city: 'London' });
});

it('moves on to ip-api.com when IP2Location.io answers with an error', async () => {
  const fetchMock = vi.fn()
    .mockResolvedValueOnce(new Response('', { status: 429 }))
    .mockResolvedValueOnce(new Response('', { status: 503 }))
    .mockResolvedValueOnce(Response.json({ error: { error_code: 10001, error_message: 'Invalid IP address.' } }))
    .mockResolvedValueOnce(Response.json({ status: 'success', lat: 51.5, lon: -0.13, city: 'London' }));
  vi.stubGlobal('fetch', fetchMock);
  const body = await (await GET(request({ 'cf-connecting-ip': '81.2.69.142' }))).json();
  expect(String(fetchMock.mock.calls[3][0])).toContain('http://ip-api.com/json/81.2.69.142');
  expect(body).toMatchObject({ status: 'success', city: 'London' });
});
