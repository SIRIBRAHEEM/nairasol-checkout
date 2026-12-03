export const USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';

export type PayToken = 'USDC' | 'SOL';

export interface PricePoint {
  id: string;
  symbol: string;
  name: string;
  ngn: number;
  usd: number;
  change24h: number | null;
}

export interface PriceResult {
  source: 'live' | 'demo';
  fetchedAt: string;
  prices: Record<'USDC' | 'SOL', PricePoint>;
  note: string;
}

// Clearly labelled demo numbers. Used only when no API key is set or the
// live request fails, so the page never shows fake live data.
export const DEMO_PRICES: Record<'USDC' | 'SOL', PricePoint> = {
  USDC: {
    id: 'usd-coin',
    symbol: 'USDC',
    name: 'USD Coin',
    ngn: 1550,
    usd: 1,
    change24h: 0.02,
  },
  SOL: {
    id: 'solana',
    symbol: 'SOL',
    name: 'Solana',
    ngn: 232500,
    usd: 150,
    change24h: 2.4,
  },
};

// Live prices come from the server-side CoinGecko proxy at
// /api/coingecko (see api/coingecko.js). The CoinGecko API key stays on
// the server and is never present in browser code.
export const PRICE_PROXY_PATH = '/api/coingecko';

export function buildPriceProxyUrl(): string {
  const params = new URLSearchParams({
    path: 'simple/price',
    ids: 'usd-coin,solana',
    vs_currencies: 'ngn,usd',
    include_24hr_change: 'true',
  });
  return PRICE_PROXY_PATH + '?' + params.toString();
}

interface SimplePriceResponse {
  'usd-coin'?: { ngn?: number; usd?: number; ngn_24h_change?: number };
  solana?: { ngn?: number; usd?: number; ngn_24h_change?: number };
}

export async function fetchPrices(): Promise<PriceResult> {
  try {
    const res = await fetch(buildPriceProxyUrl(), {
      headers: { accept: 'application/json' },
    });
    if (!res.ok) {
      throw new Error('CoinGecko request failed with status ' + res.status);
    }
    const data = (await res.json()) as SimplePriceResponse;
    const usdc = data['usd-coin'];
    const sol = data.solana;
    if (!usdc?.ngn || !sol?.ngn) {
      throw new Error('CoinGecko response is missing NGN prices');
    }
    return {
      source: 'live',
      fetchedAt: new Date().toISOString(),
      prices: {
        USDC: {
          id: 'usd-coin',
          symbol: 'USDC',
          name: 'USD Coin',
          ngn: usdc.ngn,
          usd: usdc.usd ?? 1,
          change24h: usdc.ngn_24h_change ?? null,
        },
        SOL: {
          id: 'solana',
          symbol: 'SOL',
          name: 'Solana',
          ngn: sol.ngn,
          usd: sol.usd ?? 0,
          change24h: sol.ngn_24h_change ?? null,
        },
      },
      note: 'Live prices from CoinGecko.',
    };
  } catch (err) {
    return {
      source: 'demo',
      fetchedAt: new Date().toISOString(),
      prices: DEMO_PRICES,
      note:
        'Live price request failed, demo prices shown instead. ' +
        (err instanceof Error ? err.message : 'Unknown error'),
    };
  }
}

export function convertNgnToToken(ngnAmount: number, priceNgnPerToken: number): number {
  if (!Number.isFinite(ngnAmount) || ngnAmount <= 0) return 0;
  if (!Number.isFinite(priceNgnPerToken) || priceNgnPerToken <= 0) return 0;
  return ngnAmount / priceNgnPerToken;
}

export function formatNgn(value: number): string {
  return new Intl.NumberFormat('en-NG', {
    style: 'currency',
    currency: 'NGN',
    maximumFractionDigits: value >= 1000 ? 0 : 2,
  }).format(value);
}

export function formatToken(value: number, token: PayToken): string {
  const digits = token === 'USDC' ? 2 : 4;
  return value.toFixed(digits) + ' ' + token;
}
