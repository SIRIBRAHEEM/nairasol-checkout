# Superteam submission draft - Long Tail: Consumer Apps with Coingecko Data

Listing: https://superteam.fun/earn/listing/long-tail-consumer-apps-with-coingecko-data
Deadline: 15 Dec 2026 23:59 UTC
Winners by: 22 Dec 2026
Cost: 0 credits (hackathon track)
Status: built locally, not deployed, not submitted. Waiting for Ibrahim approval.

## Project name

NairaSol Checkout

## One line pitch

Price in naira, pay in USDC or SOL on Solana, with live CoinGecko NGN rates and a Solana Pay QR code.

## What was built

- NGN to USDC and NGN to SOL converter for shop and market payments
- Live CoinGecko `/simple/price` calls with `ids=usd-coin,solana` and `vs_currencies=ngn,usd`
- Solana Pay link and QR code with amount, USDC mint for USDC payments, label, message, memo and reference
- Labelled demo mode when no API key is set, so demo numbers are never shown as live
- Tests for conversion math, address checks and Solana Pay URL building

## Fields needed on Superteam (fill at submission time)

- Live app link: TODO after deploy
- Public GitHub repo link: TODO after push
- Demo video link (under 3 minutes): TODO, record after deploy
- Project name: NairaSol Checkout
- Short description: see pitch above, expand with the README summary
- CoinGecko API proof: README section "How CoinGecko API is used" (server-side proxy in api/coingecko.js, key only in the Vercel server env), plus the live app showing the "Live CoinGecko prices" badge
- Solana use: Solana Pay QR checkout, USDC mint EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v

## Before submission checklist

- [ ] Ibrahim creates a fresh CoinGecko account (new account for this hackathon)
- [ ] Ibrahim submits the CoinGecko Analyst access form before 12 Dec 2026 23:59 UTC
- [ ] Ibrahim creates a new Solana wallet never used on Superteam Earn before, for this entry
- [ ] Email on CoinGecko account matches the Superteam profile email
- [ ] Put the real API key in the Vercel server environment as COINGECKO_API_KEY (server only, used by api/coingecko.js), never in git and never in frontend code
- [ ] Deploy the app and confirm the page shows "Live CoinGecko prices"
- [ ] Push the public GitHub repo with README and .env.example
- [ ] Record a demo video under 3 minutes: naira amount, token switch, QR scan flow, wallet confirm note
- [ ] Submit on Superteam before 15 Dec 2026 23:59 UTC

## Notes

- Cash prizes on this track are $3,000 / $2,000 / $1,250 for 1st to 3rd, plus CoinGecko API plan value. The 27,310 figure in the mail is total value, not cash.
- Free tools only were used: Vite, React, TypeScript, qrcode, Vitest.
- Do not present this as submitted until the Superteam confirmation is seen on the page.
