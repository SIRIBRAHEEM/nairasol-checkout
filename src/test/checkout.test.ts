import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildPriceProxyUrl,
  convertNgnToToken,
  DEMO_PRICES,
  fetchPrices,
  formatToken,
} from '../lib/prices';
import { buildSolanaPayUrl, isValidSolanaAddress, makeReference } from '../lib/solanaPay';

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

  it('formats token amounts', () => {
    expect(formatToken(10, 'USDC')).toBe('10.00 USDC');
    expect(formatToken(1.5, 'SOL')).toBe('1.5000 SOL');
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
});

describe('Solana address check', () => {
  it('accepts a base58 address', () => {
    expect(isValidSolanaAddress(WALLET)).toBe(true);
  });

  it('rejects short or invalid text', () => {
    expect(isValidSolanaAddress('abc')).toBe(false);
    expect(isValidSolanaAddress('not a wallet!')).toBe(false);
    expect(isValidSolanaAddress('')).toBe(false);
  });
});

describe('Solana Pay URL', () => {
  it('builds a USDC payment URL with the SPL token mint', () => {
    const url = buildSolanaPayUrl({
      recipient: WALLET,
      amount: 10,
      token: 'USDC',
      label: 'Market stall payment',
      message: 'Payment for goods',
      reference: 'testreference123',
    });
    expect(url.startsWith('solana:' + WALLET + '?')).toBe(true);
    expect(url).toContain('amount=10.00');
    expect(url).toContain('spl-token=EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v');
    expect(url).toContain('reference=testreference123');
    expect(url).toContain('label=Market+stall+payment');
  });

  it('builds a SOL payment URL without an SPL token', () => {
    const url = buildSolanaPayUrl({ recipient: WALLET, amount: 0.5, token: 'SOL' });
    expect(url).toContain('amount=0.500000');
    expect(url).not.toContain('spl-token');
  });

  it('rejects a bad recipient and a zero amount', () => {
    expect(() => buildSolanaPayUrl({ recipient: 'bad', amount: 1, token: 'SOL' })).toThrow();
    expect(() => buildSolanaPayUrl({ recipient: WALLET, amount: 0, token: 'SOL' })).toThrow();
  });

  it('makes a 32 character reference', () => {
    expect(makeReference()).toHaveLength(32);
  });
});
