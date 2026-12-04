// Proxy handler tests (plain JS so tsc does not need types for api/).
// Uses a dummy key only; the real key is never read here.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import handler from '../../api/coingecko.js';

function mockRes() {
  return {
    statusCode: 0,
    headers: {},
    body: '',
    setHeader(name, value) {
      this.headers[name.toLowerCase()] = value;
    },
    end(body) {
      this.body = body;
    },
  };
}

function req(url, method = 'GET') {
  return { method, url };
}

const OK_URL = '/api/coingecko?path=simple%2Fprice&ids=usd-coin%2Csolana&vs_currencies=ngn%2Cusd&include_24hr_change=true';

describe('CoinGecko proxy handler', () => {
  beforeEach(() => {
    process.env.COINGECKO_API_KEY = 'dummy-test-key';
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    delete process.env.COINGECKO_API_KEY;
  });

  it('forwards only the allowlisted request with the server key header', async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ 'usd-coin': { ngn: 1356.57 }, solana: { ngn: 90879 } }),
    }));
    vi.stubGlobal('fetch', fetchMock);
    const res = mockRes();
    await handler(req(OK_URL + '&evil=1&api_key=leak'), res);
    expect(res.statusCode).toBe(200);
    const [upstream, init] = fetchMock.mock.calls[0];
    const upstreamText = String(upstream);
    expect(upstreamText).toContain('pro-api.coingecko.com/api/v3/simple/price');
    expect(upstreamText).toContain('ids=usd-coin%2Csolana');
    expect(upstreamText).not.toContain('evil');
    expect(upstreamText).not.toContain('leak');
    expect(init.headers['x-cg-pro-api-key']).toBe('dummy-test-key');
    expect(res.body).not.toContain('dummy-test-key');
  });

  it('rejects non-GET methods', async () => {
    const res = mockRes();
    await handler(req(OK_URL, 'POST'), res);
    expect(res.statusCode).toBe(405);
  });

  it('rejects other paths and traversal attempts', async () => {
    for (const bad of ['coins/markets', '../ping', '..%2Fping', 'simple/price/extra', '']) {
      const res = mockRes();
      await handler(
        req('/api/coingecko?path=' + encodeURIComponent(bad) + '&ids=solana&vs_currencies=ngn'),
        res,
      );
      expect(res.statusCode).toBe(400);
    }
  });

  it('rejects ids and currencies outside the allowlist', async () => {
    const badId = mockRes();
    await handler(req('/api/coingecko?path=simple%2Fprice&ids=bitcoin&vs_currencies=ngn'), badId);
    expect(badId.statusCode).toBe(400);

    const badCur = mockRes();
    await handler(req('/api/coingecko?path=simple%2Fprice&ids=solana&vs_currencies=eur'), badCur);
    expect(badCur.statusCode).toBe(400);

    const noIds = mockRes();
    await handler(req('/api/coingecko?path=simple%2Fprice&vs_currencies=ngn'), noIds);
    expect(noIds.statusCode).toBe(400);
  });

  it('fails closed when the server key is missing', async () => {
    delete process.env.COINGECKO_API_KEY;
    const res = mockRes();
    await handler(req(OK_URL), res);
    expect(res.statusCode).toBe(500);
  });

  it('passes through rate limiting and hides other upstream errors as 502', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 429, json: async () => ({}) })));
    const limited = mockRes();
    await handler(req(OK_URL), limited);
    expect(limited.statusCode).toBe(429);

    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 401, json: async () => ({}) })));
    const failed = mockRes();
    await handler(req(OK_URL), failed);
    expect(failed.statusCode).toBe(502);
    expect(failed.body).not.toContain('dummy-test-key');
  });

  it('returns 502 when the upstream request throws or times out', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('aborted');
      }),
    );
    const res = mockRes();
    await handler(req(OK_URL), res);
    expect(res.statusCode).toBe(502);
  });

  it('sends nosniff on all responses and no-store on errors only', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ 'usd-coin': { ngn: 1 }, solana: { ngn: 1 } }) })));
    const ok = mockRes();
    await handler(req(OK_URL), ok);
    expect(ok.headers['x-content-type-options']).toBe('nosniff');
    expect(ok.headers['cache-control']).toContain('s-maxage=30');

    const bad = mockRes();
    await handler(req('/api/coingecko?path=ping'), bad);
    expect(bad.statusCode).toBe(400);
    expect(bad.headers['x-content-type-options']).toBe('nosniff');
    expect(bad.headers['cache-control']).toBe('no-store');
  });
});
