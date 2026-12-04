// Server-side CoinGecko proxy (Vercel serverless function).
//
// The CoinGecko Analyst API key lives only in the server environment
// variable COINGECKO_API_KEY. It is never sent to the browser, never
// bundled into frontend code, and never committed to git.
//
// This is not an open proxy. Only the allowlisted CoinGecko paths and
// query values below are forwarded. Everything else is rejected.

const COINGECKO_BASE = 'https://pro-api.coingecko.com/api/v3';

const ALLOWED_PATHS = new Set(['simple/price']);
const ALLOWED_IDS = new Set(['usd-coin', 'solana']);
const ALLOWED_CURRENCIES = new Set(['ngn', 'usd']);

function sendJson(res, status, body) {
  res.statusCode = status;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('x-content-type-options', 'nosniff');
  // Error responses must never be cached by the CDN: a cached 429 or
  // 502 would keep the app on demo prices after CoinGecko recovers.
  if (status !== 200) {
    res.setHeader('cache-control', 'no-store');
  }
  res.end(JSON.stringify(body));
}

function parseList(value) {
  return (value || '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return sendJson(res, 405, { error: 'Method not allowed' });
  }

  const apiKey = (process.env.COINGECKO_API_KEY || '').trim();
  if (!apiKey) {
    return sendJson(res, 500, { error: 'CoinGecko API key is not set on the server' });
  }

  let url;
  try {
    url = new URL(req.url, 'http://localhost');
  } catch {
    return sendJson(res, 400, { error: 'Bad request URL' });
  }

  const path = (url.searchParams.get('path') || '').replace(/^\/+|\/+$/g, '');
  if (!ALLOWED_PATHS.has(path)) {
    return sendJson(res, 400, { error: 'CoinGecko path not allowed' });
  }

  const ids = parseList(url.searchParams.get('ids'));
  if (ids.length === 0 || ids.some((id) => !ALLOWED_IDS.has(id))) {
    return sendJson(res, 400, { error: 'CoinGecko ids not allowed' });
  }

  const currencies = parseList(url.searchParams.get('vs_currencies'));
  if (currencies.length === 0 || currencies.some((code) => !ALLOWED_CURRENCIES.has(code))) {
    return sendJson(res, 400, { error: 'CoinGecko currencies not allowed' });
  }

  const upstream = new URL(COINGECKO_BASE + '/' + path);
  upstream.searchParams.set('ids', ids.join(','));
  upstream.searchParams.set('vs_currencies', currencies.join(','));
  const include24h = url.searchParams.get('include_24hr_change');
  if (include24h === 'true' || include24h === 'false') {
    upstream.searchParams.set('include_24hr_change', include24h);
  }

  let upstreamRes;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    upstreamRes = await fetch(upstream, {
      headers: {
        accept: 'application/json',
        'x-cg-pro-api-key': apiKey,
      },
      signal: controller.signal,
    });
  } catch {
    clearTimeout(timer);
    return sendJson(res, 502, { error: 'CoinGecko request could not be completed' });
  }

  if (!upstreamRes.ok) {
    clearTimeout(timer);
    const status = upstreamRes.status === 429 ? 429 : 502;
    return sendJson(res, status, {
      error: 'CoinGecko request failed with status ' + upstreamRes.status,
    });
  }

  let data;
  try {
    data = await upstreamRes.json();
  } catch {
    clearTimeout(timer);
    return sendJson(res, 502, { error: 'CoinGecko returned invalid JSON' });
  }
  clearTimeout(timer);

  // Short shared cache so repeat page loads do not burn API calls.
  res.setHeader('cache-control', 'public, s-maxage=30, stale-while-revalidate=60');
  return sendJson(res, 200, data);
}
