# NairaSol Checkout

Price in naira, pay in USDC or SOL on Solana.

NairaSol Checkout is a small consumer app for shops and market sellers who price goods in Nigerian naira (NGN) but want to accept crypto payment on Solana. The seller types the naira amount, the app converts it to USDC or SOL with live CoinGecko prices, then builds a Solana Pay QR code the customer can scan with a Solana wallet.

## What it does

- NGN to USDC and NGN to SOL converter with quick amount buttons
- Live CoinGecko prices in NGN and USD, with 24h change data requested from the API
- Solana Pay payment link and QR code, with amount, token, label, message, memo and reference
- USDC payments use the official USDC mint on Solana: `EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v`
- Copy payment link button for sharing outside the QR flow
- Clear demo mode: when no API key is set, or the live request fails, the page labels the numbers as demo prices. Demo prices are never presented as live.

## How CoinGecko API is used

The browser never talks to CoinGecko directly and never sees the API key.
Prices flow through a small server-side proxy in `api/coingecko.js`
(a Vercel serverless function):

```text
Browser  ->  GET /api/coingecko?path=simple/price&ids=usd-coin,solana&vs_currencies=ngn,usd&include_24hr_change=true
Proxy    ->  GET https://pro-api.coingecko.com/api/v3/simple/price?ids=usd-coin,solana&vs_currencies=ngn,usd&include_24hr_change=true
             header: x-cg-pro-api-key (read from the server env var COINGECKO_API_KEY)
```

- `ids=usd-coin,solana` gets USDC and SOL prices.
- `vs_currencies=ngn,usd` gets the naira rate used for the conversion, plus the USD rate for reference.
- `include_24hr_change=true` asks for 24 hour change data.
- The proxy only forwards the allowlisted path `simple/price`, the coin ids
  `usd-coin` and `solana`, and the currencies `ngn` and `usd`. It is not an
  open proxy, and no other CoinGecko path or value can be requested through it.
- The API key is read from the server-only environment variable
  `COINGECKO_API_KEY` inside the function. It is not in the frontend code,
  not in the built `dist` files, and not in git. Keep it that way: a leaked
  key can get the hackathon entry disqualified.
- If the proxy request fails (for example the server key is missing, or the
  app is run with plain `npm run dev` where no `/api` route exists), the app
  falls back to fixed demo prices and shows a "Demo prices" badge on the page.
  Demo prices are never presented as live.

Price data by CoinGecko: https://www.coingecko.com

## How Solana is used

- Payments follow the Solana Pay standard: `solana:<recipient>?amount=...`
- USDC payments add `spl-token` with the USDC mint address.
- SOL payments use native SOL, so no `spl-token` parameter is added.
- Each request carries a random 32 byte `reference` (a base58 encoded public key, as the Solana Pay spec requires), a `label`, a `message`, and a `memo` so the seller can match the payment in a wallet.
- The QR code is generated locally in the browser with the free `qrcode` library. No payment data is sent to a server by this app.
- The seller must confirm the payment in their own wallet before releasing goods. This app creates the payment request only. It does not hold funds and it does not move funds.

## Setup

Requirements: Node.js 20 or newer, npm.

```bash
npm install
npm run dev
```

Open the local address Vite prints, usually `http://localhost:5173`.

Plain `npm run dev` has no `/api` route, so the page runs in labelled demo
mode. For live prices locally, run the app through Vercel's local runtime,
which serves the `api/coingecko.js` function:

```bash
cp .env.example .env.local
# edit .env.local and set COINGECKO_API_KEY (server only, never commit it)
npx vercel dev
```

### Environment variables

See `.env.example`.

| Variable | Required | What it does |
| --- | --- | --- |
| `COINGECKO_API_KEY` | Yes, for live prices | CoinGecko Analyst API key, read only by the server function in `api/coingecko.js` and sent as `x-cg-pro-api-key`. Without it the app runs in labelled demo mode. |

Never commit a real API key. `.env.local` is ignored by git in this repo.
Never rename the variable with a `VITE_` prefix: Vite bundles `VITE_`
variables into browser code, which would publish the key to every visitor.

## Build and test

```bash
npm run typecheck
npm test
npm run build
npm run preview
```

Tests cover the NGN conversion math, token formatting, Solana address checks, and Solana Pay URL building for USDC and SOL.

## Deploy

The app is a Vite site plus one serverless function, built for Vercel.
The `api/coingecko.js` function is picked up automatically, no extra
config file is needed.

1. Import the repo into Vercel.
2. In the Vercel project settings, under Environment Variables, add
   `COINGECKO_API_KEY` with the CoinGecko Analyst key. This is a
   server-only variable. Do not add any `VITE_` version of it.
3. Build command: `npm run build`
4. Output folder: `dist`
5. Deploy, then open the site and confirm the badge says
   "Live CoinGecko prices". If it says "Demo prices", the server
   variable is missing or the CoinGecko request failed.

A static-only host (for example GitHub Pages) cannot run the `/api`
function, so the deployed page would stay in demo mode there.

## Safety notes

- The wallet field starts with a demo address so the page works on first open. Paste your own Solana wallet address before taking a real payment.
- The page warns when the demo wallet is still in use.
- Always confirm the payment in your wallet before you release goods. A QR code alone is not proof of payment.

## Attribution

- Price data by CoinGecko: https://www.coingecko.com
- Solana Pay specification: https://docs.solanapay.com
- QR codes generated with the open source `qrcode` npm package.
