# InvestTrack — Zerodha & mStock Dashboard

A personal investment tracking dashboard that aggregates your **Zerodha** portfolio and **mStock** intraday trading performance in one beautiful, dark-themed interface.

## Features

| Feature | Details |
|---|---|
| **Zerodha Portfolio** | Daily snapshot of holdings, P&L, cost basis, and day-change |
| **mStock Trading** | Live positions, trade book, and intraday P&L timeline chart |
| **Automated Fetching** | Zerodha data logged daily at 4:05 PM IST; mStock tracked every 10 min during market hours |
| **TOTP Login** | Fully automated login using your TOTP secret — no manual intervention |
| **Persistent Storage** | All data stored in Netlify Blobs, survives redeploys |

## Tech Stack

- **Framework**: TanStack Start (React 19, TanStack Router v1)
- **Build**: Vite 7
- **Styling**: Tailwind CSS 4 (dark theme)
- **Storage**: Netlify Blobs (key-value)
- **Scheduled Jobs**: Netlify Scheduled Functions (cron)
- **TOTP**: `otplib`
- **Deployment**: Netlify

## One-Time Setup

### 1. Zerodha (Kite Connect)

Set the following environment variables in **Netlify → Site Settings → Environment Variables**:

| Variable | Description |
|---|---|
| `ZERODHA_API_KEY` | From the [Kite Connect developer console](https://developers.kite.trade) |
| `ZERODHA_API_SECRET` | From the Kite Connect developer console |
| `ZERODHA_USER_ID` | Your Zerodha client ID (e.g. `AB1234`) |
| `ZERODHA_PASSWORD` | Your Zerodha login password |
| `ZERODHA_TOTP_SECRET` | Base32 TOTP secret from your authenticator app setup screen |

> **How to get TOTP secret**: When enabling TOTP on Zerodha, the QR code encodes a `secret=XXXXX` parameter. Copy that base32 string.

### 2. mStock (Mirae Asset)

| Variable | Description |
|---|---|
| `MSTOCK_API_KEY` | From the [mStock developer portal](https://developers.mstock.trade) |
| `MSTOCK_CLIENT_ID` | Your mStock client code |
| `MSTOCK_PASSWORD` | Your mStock login password |
| `MSTOCK_TOTP_SECRET` | Base32 TOTP secret from your authenticator app |

### 3. Deploy

After setting env vars, trigger a redeploy. Scheduled functions run automatically on published deploys — no further action needed.

## Scheduled Jobs

| Function | Schedule | Purpose |
|---|---|---|
| `zerodha-daily` | `35 10 * * 1-5` (4:05 PM IST, weekdays) | Fetches holdings & positions post market-close |
| `mstock-tracker` | `*/10 * * * *` (every 10 min) | Fetches positions & trades during market hours |

## Running Locally

```bash
npm install
npm run dev
```

Uses the Netlify Vite plugin, so Blobs and environment variables are automatically configured in local dev via:

```bash
netlify dev
```

> Scheduled functions can be tested locally with: `netlify functions:invoke zerodha-daily`

## Architecture

```
src/routes/
  index.tsx              ← Dashboard UI (Zerodha + mStock tabs)
  api/zerodha.ts         ← Serves latest Zerodha snapshot from Blobs
  api/mstock.ts          ← Serves latest + today's mStock data from Blobs

netlify/functions/
  zerodha-daily.mts      ← Scheduled: login → fetch holdings → store in Blobs
  mstock-tracker.mts     ← Scheduled: login → fetch positions → store in Blobs
```
