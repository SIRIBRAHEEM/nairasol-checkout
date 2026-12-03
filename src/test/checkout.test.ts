import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildPriceProxyUrl,
  convertNgnToToken,
  DEMO_PRICES,
  fetchPrices,
  formatAmountForUrl,
  formatNgn,
  formatToken,
  parseNgnInput,
  roundTokenAmount,
} from '../lib/prices';
import {
  buildSolanaPayUrl,
  decodeBase58,
  encodeBase58,
  isValidSolanaAddress,
  makeReference,
} from '../lib/solanaPay';

const WALLET = '11111111111111111111111111111111';

describe('NGN conversion', () => {
  it('converts naira to USDC at the given rate', () => {
    expect(convertNgnToToken(15500, 1550)).toBe(10);
  });

  it('converts naira to SOL at the given rate', () => {
    expect(convertNgnToToken(232500, 232500)).toBe(1);
  });

  it('returns zero for bad amounts or bad rates', () => {
    expect(convertNgnToToken(0, 1550)).toBe(0);
    expect(convertNgnToToken(-5, 1550)).toBe(0);
    expect(convertNgnToToken(1000, 0)).toBe(0);
    expect(convertNgnToToken(Number.NaN, 1550)).toBe(0);
  });

  it('keeps demo prices clearly separate from live prices', () => {
    expect(DEMO_PRICES.USDC.ngn).toBe(1550);
    expect(DEMO_PRICES.SOL.ngn).toBe(232500);
  });

  it('formats token amounts with the same rounding as the payment URL', () => {
    expect(formatToken(10, 'USDC')).toBe('10.00 USDC');
    expect(formatToken(1.5, 'SOL')).toBe('1.50 SOL');
    expect(formatToken(0.1114394, 'SOL')).toBe('0.111439 SOL');
    expect(formatToken(0.0736, 'USDC')).toBe('0.0736 USDC');
    expect(formatToken(0, 'USDC')).toBe('0.00 USDC');
  });

  it('rounds token amounts to 6 decimal places', () => {
    expect(roundTokenAmount(7.3572001)).toBe(7.3572);
    expect(roundTokenAmount(0.0000004)).toBe(0);
    expect(roundTokenAmount(-1)).toBe(0);
    expect(roundTokenAmount(Number.NaN)).toBe(0);
  });

  it('formats URL amounts without trailing zeros or exponent form', () => {
    expect(formatAmountForUrl(10)).toBe('10');
    expect(formatAmountForUrl(0.5)).toBe('0.5');
    expect(formatAmountForUrl(7.3572)).toBe('7.3572');
    expect(formatAmountForUrl(0.000007)).toBe('0.000007');
  });

  it('shows kobo in naira formatting only when the value has a fraction', () => {
    // Whole naira stays clean, fractional values keep 2 decimals so the
    // receipt and rate line match the numbers used in the conversion.
    expect(formatNgn(10000)).toContain('10,000');
    expect(formatNgn(10000)).not.toContain('.00');
    expect(formatNgn(1500.5)).toContain('1,500.50');
    expect(formatNgn(1356.57)).toContain('1,356.57');
    expect(formatNgn(999999999)).toContain('999,999,999');
  });

  it('keeps receipt and URL amounts identical across edge amounts', () => {
    const rate = 1356.57;
    for (const ngn of [1, 100, 10000, 25000, 999999999]) {
      const payable = roundTokenAmount(convertNgnToToken(ngn, rate));
      const url = buildSolanaPayUrl({ recipient: WALLET, amount: payable, token: 'USDC' });
      const urlAmount = new URLSearchParams(url.split('?')[1]).get('amount');
      expect(Number(urlAmount)).toBe(payable);
      // Receipt text shows the same number (it may pad to 2 decimals).
      expect(Number(formatToken(payable, 'USDC').replace(' USDC', ''))).toBe(payable);
    }
  });
});

describe('naira amount parsing', () => {
  it('accepts plain, comma, space and naira-sign input', () => {
    expect(parseNgnInput('10000')).toBe(10000);
    expect(parseNgnInput('10,000')).toBe(10000);
    expect(parseNgnInput('10 000')).toBe(10000);
    expect(parseNgnInput('₦5,000')).toBe(5000);
    expect(parseNgnInput('1500.50')).toBe(1500.5);
    expect(parseNgnInput(' 25000 ')).toBe(25000);
  });

  it('rejects text that is not a plain number', () => {
    expect(parseNgnInput('')).toBeNaN();
    expect(parseNgnInput('abc')).toBeNaN();
    expect(parseNgnInput('1.2.3')).toBeNaN();
    expect(parseNgnInput('10k')).toBeNaN();
    expect(parseNgnInput('.')).toBeNaN();
  });

  it('keeps zero and negative values for the caller to reject', () => {
    expect(parseNgnInput('0')).toBe(0);
    expect(parseNgnInput('-500')).toBe(-500);
    expect(convertNgnToToken(parseNgnInput('-500'), 1550)).toBe(0);
  });
});

describe('price proxy fetch', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('builds a same-origin proxy URL with no API key in it', () => {
    const url = buildPriceProxyUrl();
    expect(url.startsWith('/api/coingecko?')).toBe(true);
    expect(url).toContain('path=simple%2Fprice');
    expect(url).toContain('ids=usd-coin%2Csolana');
    expect(url).not.toContain('key');
  });

  it('returns live prices when the proxy responds', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        status: 200,
        json: async () => ({
          'usd-coin': { ngn: 1600, usd: 1, ngn_24h_change: 0.5 },
          solana: { ngn: 240000, usd: 150, ngn_24h_change: 3.1 },
        }),
      })),
    );
    const result = await fetchPrices();
    expect(result.source).toBe('live');
    expect(result.prices.USDC.ngn).toBe(1600);
    expect(result.prices.SOL.ngn).toBe(240000);
    expect(result.prices.SOL.change24h).toBe(3.1);
  });

  it('falls back to labelled demo prices when the proxy fails', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: false, status: 500, json: async () => ({}) })),
    );
    const result = await fetchPrices();
    expect(result.source).toBe('demo');
    expect(result.prices.USDC.ngn).toBe(DEMO_PRICES.USDC.ngn);
    expect(result.note).toContain('demo prices shown');
  });

  it('falls back to demo prices with a timeout note on abort', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        const err = new Error('The operation was aborted');
        err.name = 'AbortError';
        throw err;
      }),
    );
    const result = await fetchPrices();
    expect(result.source).toBe('demo');
    expect(result.note).toContain('timed out');
  });

  it('rejects non-finite or missing NGN prices from the proxy', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        status: 200,
        json: async () => ({
          'usd-coin': { ngn: Number.POSITIVE_INFINITY, usd: 1 },
          solana: { ngn: 240000, usd: 150 },
        }),
      })),
    );
    const result = await fetchPrices();
    expect(result.source).toBe('demo');
  });
});

describe('Solana address check', () => {
  it('accepts a base58 address', () => {
    expect(isValidSolanaAddress(WALLET)).toBe(true);
    expect(isValidSolanaAddress('DGRkJe7KjpStG3vShPeHYyga5DaxtcriDEHFNrEY675i')).toBe(true);
  });

  it('rejects short or invalid text', () => {
    expect(isValidSolanaAddress('abc')).toBe(false);
    expect(isValidSolanaAddress('not a wallet!')).toBe(false);
    expect(isValidSolanaAddress('')).toBe(false);
  });

  it('rejects base58 text that does not decode to 32 bytes', () => {
    // 44 z characters pass a charset check but decode to 33 bytes.
    expect(isValidSolanaAddress('z'.repeat(44))).toBe(false);
    // 44 leading ones decode to 44 zero bytes.
    expect(isValidSolanaAddress('1'.repeat(44))).toBe(false);
  });

  it('round-trips base58 encoding', () => {
    const bytes = new Uint8Array([0, 0, 1, 2, 3, 250, 251, 252, 253, 254, 255]);
    const encoded = encodeBase58(bytes);
    expect(decodeBase58(encoded)).toEqual(bytes);
    expect(decodeBase58('0OIl')).toBeNull();
  });
});

describe('Solana Pay URL', () => {
  it('builds a USDC payment URL with the SPL token mint', () => {
    const reference = makeReference();
    const url = buildSolanaPayUrl({
      recipient: WALLET,
      amount: 10,
      token: 'USDC',
      label: 'Market stall payment',
      message: 'Payment for goods',
      reference,
    });
    expect(url.startsWith('solana:' + WALLET + '?')).toBe(true);
    expect(url).toContain('amount=10');
    expect(url).toContain('spl-token=EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v');
    expect(url).toContain('reference=' + reference);
    expect(url).toContain('label=Market%20stall%20payment');
  });

  it('keeps 6 decimal places for small USDC amounts', () => {
    const url = buildSolanaPayUrl({ recipient: WALLET, amount: 0.0736, token: 'USDC' });
    expect(url).toContain('amount=0.0736');
  });

  it('builds a SOL payment URL without an SPL token', () => {
    const url = buildSolanaPayUrl({ recipient: WALLET, amount: 0.5, token: 'SOL' });
    expect(url).toContain('amount=0.5');
    expect(url).not.toContain('spl-token');
  });

  it('rejects a bad recipient and a zero amount', () => {
    expect(() => buildSolanaPayUrl({ recipient: 'bad', amount: 1, token: 'SOL' })).toThrow();
    expect(() => buildSolanaPayUrl({ recipient: WALLET, amount: 0, token: 'SOL' })).toThrow();
  });

  it('rejects an amount that rounds to zero at 6 decimal places', () => {
    expect(() => buildSolanaPayUrl({ recipient: WALLET, amount: 0.0000004, token: 'USDC' })).toThrow();
  });

  it('rejects a reference that is not a 32 byte public key', () => {
    expect(() =>
      buildSolanaPayUrl({ recipient: WALLET, amount: 1, token: 'SOL', reference: 'testreference123' }),
    ).toThrow();
  });

  it('makes references that decode to exactly 32 bytes', () => {
    for (let i = 0; i < 25; i++) {
      const reference = makeReference();
      expect(isValidSolanaAddress(reference)).toBe(true);
      expect(decodeBase58(reference)).toHaveLength(32);
    }
  });

  it('encodes label and message so special characters survive the URL', () => {
    const url = buildSolanaPayUrl({
      recipient: WALLET,
      amount: 1,
      token: 'SOL',
      label: 'A & B = C?',
      message: 'Pay ₦5,000 now #1 + thanks',
      memo: 'nairasol-checkout',
    });
    const params = new URLSearchParams(url.split('?')[1]);
    expect(params.get('label')).toBe('A & B = C?');
    expect(params.get('message')).toBe('Pay ₦5,000 now #1 + thanks');
    expect(params.get('memo')).toBe('nairasol-checkout');
    // No raw separators leak into the query string.
    expect(url).not.toContain('A & B');
  });

  it('accepts the real payout wallet and rejects look-alikes', () => {
    expect(isValidSolanaAddress('DGRkJe7KjpStG3vShPeHYyga5DaxtcriDEHFNrEY675i')).toBe(true);
    // Shortened enough that it no longer decodes to 32 bytes.
    expect(isValidSolanaAddress('DGRkJe7KjpStG3vShPeHYyga5DaxtcriDEHFNrEY')).toBe(false);
    expect(isValidSolanaAddress('0GRkJe7KjpStG3vShPeHYyga5DaxtcriDEHFNrEY675i')).toBe(false);
    expect(isValidSolanaAddress(' DGRkJe7KjpStG3vShPeHYyga5DaxtcriDEHFNrEY675i ')).toBe(true);
  });
});
