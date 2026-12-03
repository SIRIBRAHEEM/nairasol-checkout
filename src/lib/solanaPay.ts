import { USDC_MINT, type PayToken } from './prices';

const BASE58_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export function isValidSolanaAddress(address: string): boolean {
  return BASE58_RE.test(address.trim());
}

export function makeReference(): string {
  // Random 32 byte reference encoded as base58-ish text for Solana Pay.
  // Uses crypto.getRandomValues when available.
  const alphabet = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
  const bytes = new Uint8Array(32);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  let out = '';
  for (const b of bytes) out += alphabet[b % alphabet.length];
  return out;
}

export interface SolanaPayParams {
  recipient: string;
  amount: number;
  token: PayToken;
  label?: string;
  message?: string;
  memo?: string;
  reference?: string;
}

export function buildSolanaPayUrl(params: SolanaPayParams): string {
  const recipient = params.recipient.trim();
  if (!isValidSolanaAddress(recipient)) {
    throw new Error('Recipient is not a valid Solana address');
  }
  if (!Number.isFinite(params.amount) || params.amount <= 0) {
    throw new Error('Amount must be greater than zero');
  }
  const amount = params.token === 'USDC' ? params.amount.toFixed(2) : params.amount.toFixed(6);
  const search = new URLSearchParams();
  search.set('amount', amount);
  if (params.token === 'USDC') {
    search.set('spl-token', USDC_MINT);
  }
  if (params.reference) search.set('reference', params.reference);
  if (params.label) search.set('label', params.label);
  if (params.message) search.set('message', params.message);
  if (params.memo) search.set('memo', params.memo);
  return 'solana:' + recipient + '?' + search.toString();
}
