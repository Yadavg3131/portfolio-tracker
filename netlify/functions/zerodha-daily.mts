import type { Config } from '@netlify/functions'
import { getStore } from '@netlify/blobs'
import { authenticator } from 'otplib'
import { createHash } from 'crypto'

const KITE_BASE = 'https://kite.zerodha.com'
const KITE_API = 'https://api.kite.trade'

async function getAccessToken(): Promise<string> {
  const userId = Netlify.env.get('ZERODHA_USER_ID')!
  const password = Netlify.env.get('ZERODHA_PASSWORD')!
  const totpSecret = Netlify.env.get('ZERODHA_TOTP_SECRET')!
  const apiKey = Netlify.env.get('ZERODHA_API_KEY')!
  const apiSecret = Netlify.env.get('ZERODHA_API_SECRET')!

  // Step 1: Password login
  const loginResp = await fetch(`${KITE_BASE}/api/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ user_id: userId, password }),
  })
  const loginData = await loginResp.json()
  if (!loginData.data?.request_id) throw new Error(`Login failed: ${JSON.stringify(loginData)}`)
  const requestId = loginData.data.request_id

  // Step 2: TOTP verification
  const totp = authenticator.generate(totpSecret)
  const twoFaResp = await fetch(`${KITE_BASE}/api/twofa`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      user_id: userId,
      request_id: requestId,
      twofa_value: totp,
      twofa_type: 'totp',
    }),
  })
  const twoFaData = await twoFaResp.json()
  if (!twoFaData.data?.request_token) throw new Error(`2FA failed: ${JSON.stringify(twoFaData)}`)
  const requestToken = twoFaData.data.request_token

  // Step 3: Exchange request_token for access_token
  const checksum = createHash('sha256')
    .update(apiKey + requestToken + apiSecret)
    .digest('hex')

  const tokenResp = await fetch(`${KITE_API}/session/token`, {
    method: 'POST',
    headers: {
      'X-Kite-Version': '3',
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({ api_key: apiKey, request_token: requestToken, checksum }),
  })
  const tokenData = await tokenResp.json()
  if (!tokenData.data?.access_token) throw new Error(`Token exchange failed: ${JSON.stringify(tokenData)}`)
  return tokenData.data.access_token
}

export default async (_req: Request) => {
  const apiKey = Netlify.env.get('ZERODHA_API_KEY')
  if (!apiKey) {
    console.error('ZERODHA_API_KEY not configured — skipping run')
    return
  }

  try {
    const accessToken = await getAccessToken()
    const authHeader = `token ${apiKey}:${accessToken}`
    const kiteHeaders = { 'X-Kite-Version': '3', Authorization: authHeader }

    const [holdingsResp, positionsResp, marginsResp] = await Promise.all([
      fetch(`${KITE_API}/portfolio/holdings`, { headers: kiteHeaders }),
      fetch(`${KITE_API}/portfolio/positions`, { headers: kiteHeaders }),
      fetch(`${KITE_API}/user/margins`, { headers: kiteHeaders }),
    ])

    const [holdingsData, positionsData, marginsData] = await Promise.all([
      holdingsResp.json(),
      positionsResp.json(),
      marginsResp.json(),
    ])

    const timestamp = new Date().toISOString()
    const dateKey = timestamp.split('T')[0]

    const snapshot = {
      timestamp,
      holdings: holdingsData.data ?? [],
      positions: positionsData.data ?? { net: [], day: [] },
      margins: marginsData.data ?? {},
    }

    const store = getStore('zerodha-data')
    await Promise.all([
      store.setJSON(`history/${dateKey}`, snapshot),
      store.setJSON('latest', snapshot),
    ])

    console.log(`[zerodha-daily] Snapshot stored for ${dateKey} — ${snapshot.holdings.length} holdings`)
  } catch (err) {
    console.error('[zerodha-daily] Error:', err)
  }
}

// Runs at 4:05 PM IST (10:35 AM UTC), weekdays only
export const config: Config = {
  schedule: '35 10 * * 1-5',
}
