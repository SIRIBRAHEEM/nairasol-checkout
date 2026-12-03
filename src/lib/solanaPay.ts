import { formatAmountForUrl, USDC_MINT, type PayToken } from './prices';

export { formatAmountForUrl, roundTokenAmount } from './prices';

const BASE58_ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const BASE58_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

// Encode raw bytes as base58 text (Bitcoin/Solana alphabet).
export function encodeBase58(bytes: Uint8Array): string {
  let zeros = 0;
  while (zeros < bytes.length && bytes[zeros] === 0) zeros++;
  const digits: number[] = [];
  for (let i = zeros; i < bytes.length; i++) {
    let carry = bytes[i];
    for (let j = 0; j < digits.length; j++) {
      carry += digits[j] << 8;
      digits[j] = carry % 58;
      carry = Math.floor(carry / 58);
    }
    while (carry > 0) {
      digits.push(carry % 58);
      carry = Math.floor(carry / 58);
    }
  }
  let out = '1'.repeat(zeros);
  for (let i = digits.length - 1; i >= 0; i--) out += BASE58_ALPHABET[digits[i]];
  return out;
}

// Decode base58 text back to bytes. Returns null for invalid input.
export function decodeBase58(text: string): Uint8Array | null {
  if (!text) return null;
  let zeros = 0;
  while (zeros < text.length && text[zeros] === '1') zeros++;
  const bytes: number[] = [];
  for (let i = zeros; i < text.length; i++) {
    const idx = BASE58_ALPHABET.indexOf(text[i]);
    if (idx < 0) return null;
    let carry = idx;
    for (let j = 0; j < bytes.length; j++) {
      carry += bytes[j] * 58;
      bytes[j] = carry & 0xff;
      carry >>= 8;
    }
    while (carry > 0) {
      bytes.push(carry & 0xff);
      carry >>= 8;
    }
  }
  const out = new Uint8Array(zeros + bytes.length);
  for (let i = 0; i < bytes.length; i++) out[zeros + i] = bytes[bytes.length - 1 - i];
  return out;
}

// A Solana address is a base58 string that decodes to exactly 32 bytes.
// A charset/length check alone is not enough: some 44 character strings
// decode to 33 or more bytes and are not valid public keys.
export function isValidSolanaAddress(address: string): boolean {
  const trimmed = address.trim();
  if (!BASE58_RE.test(trimmed)) return false;
  const decoded = decodeBase58(trimmed);
  return decoded !== null && decoded.length === 32;
}

export function makeReference(): string {
  // Solana Pay reference: a random 32 byte public key, base58 encoded.
  // It must decode back to exactly 32 bytes or wallets can reject it.
  const bytes = new Uint8Array(32);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  return encodeBase58(bytes);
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
  const amount = formatAmountForUrl(params.amount);
  if (Number(amount) <= 0) {
    throw new Error('Amount is too small to pay in this token');
  }
  if (params.reference !== undefined && !isValidSolanaAddress(params.reference)) {
    throw new Error('Reference is not a valid Solana public key');
  }
  const pairs: Array<[string, string]> = [['amount', amount]];
  if (params.token === 'USDC') {
    pairs.push(['spl-token', USDC_MINT]);
  }
  if (params.reference) pairs.push(['reference', params.reference]);
  if (params.label) pairs.push(['label', params.label]);
  if (params.message) pairs.push(['message', params.message]);
  if (params.memo) pairs.push(['memo', params.memo]);
  const query = pairs
    .map(([key, value]) => encodeURIComponent(key) + '=' + encodeURIComponent(value))
    .join('&');
  return 'solana:' + recipient + '?' + query;
}
