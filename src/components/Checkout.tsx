import { useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  convertNgnToToken,
  fetchPrices,
  formatNgn,
  formatToken,
  parseNgnInput,
  roundTokenAmount,
  type PayToken,
  type PriceResult,
} from '../lib/prices';
import { buildSolanaPayUrl, isValidSolanaAddress, makeReference } from '../lib/solanaPay';

const DEMO_WALLET = '11111111111111111111111111111111';
const QUICK_AMOUNTS = [1000, 5000, 10000, 25000, 50000];

function changeLabel(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '24h change not shown';
  // Avoid "-0.00%" for tiny negative moves that round to zero.
  const rounded = Math.round(value * 100) / 100;
  const sign = rounded > 0 ? '+' : '';
  return sign + rounded.toFixed(2) + '% in 24h';
}

export default function Checkout() {
  const [ngnInput, setNgnInput] = useState('10000');
  const [token, setToken] = useState<PayToken>('USDC');
  const [recipient, setRecipient] = useState(DEMO_WALLET);
  const [label, setLabel] = useState('Market stall payment');
  const [message, setMessage] = useState('Payment for goods');
  const [result, setResult] = useState<PriceResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [reference, setReference] = useState(() => makeReference());
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');
  // Guards against a slow older price request overwriting a newer one
  // when Refresh is tapped more than once.
  const loadSeq = useRef(0);

  async function loadPrices() {
    const seq = ++loadSeq.current;
    setLoading(true);
    const next = await fetchPrices();
    if (seq !== loadSeq.current) return;
    setResult(next);
    setLoading(false);
  }

  useEffect(() => {
    void loadPrices();
  }, []);

  const ngnAmount = parseNgnInput(ngnInput);
  const amountInvalid = ngnInput.trim() !== '' && !Number.isFinite(ngnAmount);
  const amountNotPositive = Number.isFinite(ngnAmount) && ngnAmount <= 0 && ngnInput.trim() !== '';
  const price = result?.prices[token];
  const tokenAmount = price ? convertNgnToToken(ngnAmount, price.ngn) : 0;
  // The amount the customer actually pays: rounded to 6 decimals, the
  // same value that goes into the Solana Pay QR code.
  const payableAmount = roundTokenAmount(tokenAmount);
  const amountTooSmall =
    Number.isFinite(ngnAmount) && ngnAmount > 0 && tokenAmount > 0 && payableAmount <= 0;
  const walletOk = isValidSolanaAddress(recipient);
  const usingDemoWallet = recipient.trim() === DEMO_WALLET;
  const isLive = result?.source === 'live';

  // A new token, recipient or amount is a new payment request, so it
  // gets a fresh reference. Reusing one reference across different
  // amounts would make wallet-side payment matching ambiguous.
  useEffect(() => {
    setReference(makeReference());
  }, [token, recipient, payableAmount]);

  const payUrl = useMemo(() => {
    if (!walletOk || payableAmount <= 0) return '';
    try {
      return buildSolanaPayUrl({
        recipient,
        amount: payableAmount,
        token,
        label: label.trim() || undefined,
        message: message.trim() || undefined,
        memo: 'nairasol-checkout',
        reference,
      });
    } catch {
      return '';
    }
  }, [recipient, payableAmount, token, label, message, reference, walletOk]);

  useEffect(() => {
    let cancelled = false;
    setError('');
    if (!payUrl) {
      setQrDataUrl('');
      return;
    }
    QRCode.toDataURL(payUrl, { width: 640, margin: 2, color: { dark: '#0b0f1a', light: '#ffffff' } })
      .then((url: string) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) {
          setQrDataUrl('');
          setError('QR code could not be made. Copy the payment link instead.');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [payUrl]);

  async function copyLink() {
    if (!payUrl) return;
    try {
      await navigator.clipboard.writeText(payUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setError('Copy failed. Select the link text and copy it by hand.');
    }
  }

  return (
    <main className="page">
      <div className="glow glow-a" aria-hidden="true" />
      <div className="glow glow-b" aria-hidden="true" />

      <header className="topbar">
        <div className="brand">
          <img className="brand-mark" src="/logo-mark.svg" alt="" width={48} height={48} />
          <div>
            <strong>NairaSol Checkout</strong>
            <span>Price in naira. Pay on Solana.</span>
          </div>
        </div>
        <span className={isLive ? 'badge live' : 'badge demo'} role="status">
          <span className="badge-dot" aria-hidden="true" />
          {loading && !result ? 'Loading prices' : isLive ? 'Live CoinGecko prices' : 'Demo prices'}
        </span>
      </header>

      <section className="hero">
        <p className="eyebrow">Solana Pay checkout for Nigerian sellers</p>
        <h1>
          Your price stays in naira.
          <span className="hero-accent">Your customer pays in crypto.</span>
        </h1>
        <p className="hero-sub">
          Type the naira amount like you would say it at the stall. NairaSol turns it into
          USDC or SOL with CoinGecko prices, then makes a Solana Pay QR code your customer
          can scan with a Solana wallet.
        </p>

        <div className="rate-strip" aria-label="Current rates">
          {(['USDC', 'SOL'] as PayToken[]).map((item) => {
            const point = result?.prices[item];
            const up = (point?.change24h ?? 0) >= 0;
            return (
              <button
                key={item}
                type="button"
                className={token === item ? 'rate-card active' : 'rate-card'}
                onClick={() => setToken(item)}
                aria-pressed={token === item}
              >
                <span className="rate-top">
                  <strong>{item}</strong>
                  <span className={up ? 'change up' : 'change down'}>
                    {point ? changeLabel(point.change24h) : 'loading'}
                  </span>
                </span>
                <span className="rate-price mono">
                  {point ? formatNgn(point.ngn) : '...'}
                </span>
                <span className="rate-sub">{item === 'USDC' ? 'USD Coin on Solana' : 'Solana native token'}</span>
              </button>
            );
          })}
        </div>
      </section>

      <div className="grid">
        <section className="card glass" aria-label="Checkout form">
          <div className="card-head">
            <h2>Make a payment request</h2>
            <span className="step-pill">Step 1 of 2</span>
          </div>

          <label className="field">
            <span>Amount in naira (NGN)</span>
            <span className="amount-wrap">
              <span className="amount-prefix" aria-hidden="true">NGN</span>
              <input
                className="amount-input mono"
                inputMode="decimal"
                value={ngnInput}
                onChange={(e) => setNgnInput(e.target.value)}
                placeholder="10000"
                maxLength={15}
                aria-invalid={amountInvalid || amountNotPositive}
                aria-describedby="amount-help"
              />
            </span>
            <small id="amount-help" className="help">Type it like you say it. Commas are fine.</small>
            {amountInvalid && (
              <small className="warn" role="alert">That amount is not a number yet. Use digits only, for example 10000.</small>
            )}
            {amountNotPositive && (
              <small className="warn" role="alert">Amount must be more than zero. For example 10000.</small>
            )}
            {amountTooSmall && (
              <small className="warn" role="alert">
                That amount is too small to pay in {token}. Try a bigger naira amount.
              </small>
            )}
          </label>

          <div className="quick" aria-label="Quick amounts">
            {QUICK_AMOUNTS.map((amount) => (
              <button
                key={amount}
                type="button"
                className={ngnAmount === amount ? 'chip active' : 'chip'}
                onClick={() => setNgnInput(String(amount))}
                aria-pressed={ngnAmount === amount}
              >
                {formatNgn(amount)}
              </button>
            ))}
          </div>

          <div className="field">
            <span id="token-label">Customer pays with</span>
            <div className="token-row" role="group" aria-labelledby="token-label">
              {(['USDC', 'SOL'] as PayToken[]).map((item) => (
                <button
                  key={item}
                  type="button"
                  className={token === item ? 'token active' : 'token'}
                  onClick={() => setToken(item)}
                  aria-pressed={token === item}
                >
                  <span className="token-head">
                    <strong>{item}</strong>
                    {token === item && <span className="token-check" aria-hidden="true">Selected</span>}
                  </span>
                  <small className="mono">
                    {result ? formatNgn(result.prices[item].ngn) + ' each' : 'loading'}
                  </small>
                </button>
              ))}
            </div>
          </div>

          <label className="field">
            <span>Your Solana wallet address</span>
            <input
              className="mono"
              value={recipient}
              onChange={(e) => setRecipient(e.target.value)}
              placeholder="Paste your Solana wallet address"
              spellCheck={false}
              aria-invalid={!walletOk}
              aria-describedby="wallet-help"
            />
            <span id="wallet-help">
              {!walletOk && <small className="warn" role="alert">This does not look like a Solana address yet.</small>}
              {usingDemoWallet && walletOk && (
                <small className="warn">Demo wallet shown. Paste your own wallet before taking real payment.</small>
              )}
            </span>
          </label>

          <div className="field-row">
            <label className="field">
              <span>Shop name or label</span>
              <input value={label} onChange={(e) => setLabel(e.target.value)} maxLength={40} />
            </label>
            <label className="field">
              <span>Note for the customer</span>
              <input value={message} onChange={(e) => setMessage(e.target.value)} maxLength={60} />
            </label>
          </div>

          <div className="receipt" aria-live="polite">
            <div className="receipt-row">
              <span>You asked for</span>
              <strong className="mono">{Number.isFinite(ngnAmount) && ngnAmount > 0 ? formatNgn(ngnAmount) : 'NGN 0'}</strong>
            </div>
            <div className="receipt-row total">
              <span>Customer pays</span>
              <strong className="mono">{formatToken(payableAmount, token)}</strong>
            </div>
            <div className="receipt-row">
              <span>Rate used</span>
              <strong className="mono">{price ? '1 ' + token + ' = ' + formatNgn(price.ngn) : 'loading'}</strong>
            </div>
          </div>

          <button type="button" className="refresh" onClick={() => void loadPrices()} disabled={loading}>
            {loading ? 'Refreshing prices...' : 'Refresh prices'}
          </button>
          {result && <p className="note">{result.note} Updated {new Date(result.fetchedAt).toLocaleTimeString()}.</p>}
          {error && <p className="note warn" role="alert">{error}</p>}
        </section>

        <section className="card glass qr-card" aria-label="Solana Pay QR code">
          <div className="card-head">
            <h2>Scan to pay</h2>
            <span className="step-pill">Step 2 of 2</span>
          </div>

          <div className="qr-frame">
            {loading && !qrDataUrl ? (
              <div className="qr-loading" aria-label="Loading QR code">
                <span className="skeleton" aria-hidden="true" />
                <p>Getting prices ready...</p>
              </div>
            ) : qrDataUrl ? (
              <img src={qrDataUrl} alt="Solana Pay QR code for this payment" className="qr" />
            ) : (
              <div className="qr-empty">
                <span className="qr-empty-icon" aria-hidden="true">QR</span>
                <p>Enter an amount and a valid wallet to see the QR code.</p>
              </div>
            )}
          </div>

          {qrDataUrl && (
            <p className="qr-amount mono" aria-live="polite">
              {formatToken(payableAmount, token)} for {formatNgn(ngnAmount > 0 ? ngnAmount : 0)}
            </p>
          )}

          <p className="qr-help">
            Customer opens a Solana wallet, scans this code, checks the amount, then approves.
            You confirm the payment in your wallet before you release goods.
          </p>

          {payUrl && (
            <>
              <code className="pay-link mono">{payUrl}</code>
              <div className="actions">
                <button type="button" className="btn-primary" onClick={() => void copyLink()}>
                  {copied ? 'Copied' : 'Copy payment link'}
                </button>
                <button type="button" className="btn-ghost" onClick={() => setReference(makeReference())}>
                  New reference
                </button>
              </div>
            </>
          )}

          <div className="steps">
            <h3>How it works</h3>
            <ol>
              <li>You set the price in naira.</li>
              <li>CoinGecko gives the NGN rate for USDC and SOL.</li>
              <li>NairaSol builds a Solana Pay link and QR code.</li>
              <li>Customer scans and pays. You check your wallet.</li>
            </ol>
          </div>
        </section>
      </div>

      <footer className="footer">
        <p>
          Price data by{' '}
          <a href="https://www.coingecko.com" target="_blank" rel="noreferrer">CoinGecko</a>.
          Payments use the Solana Pay standard. Always confirm payment in your wallet before
          you release goods.
        </p>
      </footer>
    </main>
  );
}
