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
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const res = await fetch(buildPriceProxyUrl(), {
      headers: { accept: 'application/json' },
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error('CoinGecko request failed with status ' + res.status);
    }
    const data = (await res.json()) as SimplePriceResponse;
    const usdc = data['usd-coin'];
    const sol = data.solana;
    if (
      !usdc?.ngn ||
      !sol?.ngn ||
      !Number.isFinite(usdc.ngn) ||
      !Number.isFinite(sol.ngn) ||
      usdc.ngn <= 0 ||
      sol.ngn <= 0
    ) {
      throw new Error('CoinGecko response is missing NGN prices');
    }
    const finiteOr = (value: number | undefined, fallback: number | null): number | null =>
      typeof value === 'number' && Number.isFinite(value) ? value : fallback;
    return {
      source: 'live',
      fetchedAt: new Date().toISOString(),
      prices: {
        USDC: {
          id: 'usd-coin',
          symbol: 'USDC',
          name: 'USD Coin',
          ngn: usdc.ngn,
          usd: finiteOr(usdc.usd, 1) ?? 1,
          change24h: finiteOr(usdc.ngn_24h_change, null),
        },
        SOL: {
          id: 'solana',
          symbol: 'SOL',
          name: 'Solana',
          ngn: sol.ngn,
          usd: finiteOr(sol.usd, 0) ?? 0,
          change24h: finiteOr(sol.ngn_24h_change, null),
        },
      },
      note: 'Live prices from CoinGecko.',
    };
  } catch (err) {
    const timedOut = err instanceof Error && err.name === 'AbortError';
    return {
      source: 'demo',
      fetchedAt: new Date().toISOString(),
      prices: DEMO_PRICES,
      note:
        'Live price request failed, demo prices shown instead. ' +
        (timedOut
          ? 'The request timed out.'
          : err instanceof Error
            ? err.message
            : 'Unknown error'),
    };
  } finally {
    clearTimeout(timer);
  }
}

export function convertNgnToToken(ngnAmount: number, priceNgnPerToken: number): number {
  if (!Number.isFinite(ngnAmount) || ngnAmount <= 0) return 0;
  if (!Number.isFinite(priceNgnPerToken) || priceNgnPerToken <= 0) return 0;
  return ngnAmount / priceNgnPerToken;
}

// Parse what a seller types into the amount box. Accepts commas, spaces
// and a leading naira sign ("10,000", "10 000", "NGN 5000" style input
// with the sign character). Returns NaN for anything that is not a
// plain number with at most one decimal point.
export function parseNgnInput(raw: string): number {
  const cleaned = raw.replace(/[₦\s,]/g, '');
  if (cleaned === '') return Number.NaN;
  if (!/^-?\d*(\.\d*)?$/.test(cleaned) || cleaned === '-' || cleaned === '.' || cleaned === '-.') {
    return Number.NaN;
  }
  return Number(cleaned);
}

// Token amounts are rounded to 6 decimal places (USDC has 6 decimals,
// SOL amounts at 6 places are exact to the micro-SOL). The receipt and
// the QR code both use this same rounded value so they always match.
export function roundTokenAmount(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.round(value * 1e6) / 1e6;
}

// Decimal string for the Solana Pay URL: 6 places max, trailing zeros
// trimmed, never in exponent form.
export function formatAmountForUrl(value: number): string {
  const rounded = roundTokenAmount(value);
  let text = rounded.toFixed(6);
  if (text.includes('.')) {
    text = text.replace(/0+$/, '').replace(/\.$/, '');
  }
  return text;
}

export function formatNgn(value: number): string {
  // Show kobo (2 decimals) whenever the value has a fractional part, so
  // the receipt and the rate line always match the numbers used in the
  // conversion. Whole naira amounts stay clean with no decimals.
  const hasFraction = Number.isFinite(value) && Math.abs(value % 1) > 0;
  return new Intl.NumberFormat('en-NG', {
    style: 'currency',
    currency: 'NGN',
    minimumFractionDigits: hasFraction ? 2 : 0,
    maximumFractionDigits: hasFraction ? 2 : 0,
  }).format(value);
}

export function formatToken(value: number, token: PayToken): string {
  // Same rounding as the Solana Pay URL, so the receipt always matches
  // what the customer is asked to pay. At least 2 decimals are shown.
  const rounded = roundTokenAmount(value);
  let text = rounded.toFixed(6);
  if (text.includes('.')) {
    text = text.replace(/0+$/, '').replace(/\.$/, '');
  }
  const dot = text.indexOf('.');
  if (dot === -1) {
    text += '.00';
  } else if (text.length - dot - 1 === 1) {
    text += '0';
  }
  return text + ' ' + token;
}
