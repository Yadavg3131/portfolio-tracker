import type { Config } from '@netlify/functions'
import { getStore } from '@netlify/blobs'
import { authenticator } from 'otplib'

// mStock (Mirae Asset) OpenAPI base — verify at https://developers.mstock.trade
const MSTOCK_BASE = 'https://api.mstock.trade'

async function getMStockHeaders(): Promise<Record<string, string>> {
  const clientId = Netlify.env.get('MSTOCK_CLIENT_ID')!
  const password = Netlify.env.get('MSTOCK_PASSWORD')!
  const totpSecret = Netlify.env.get('MSTOCK_TOTP_SECRET')!
  const apiKey = Netlify.env.get('MSTOCK_API_KEY')!

  const totp = authenticator.generate(totpSecret)

  // Step 1: Obtain session token
  const loginResp = await fetch(`${MSTOCK_BASE}/openapi/connect/login`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Api-Key': apiKey,
    },
    body: JSON.stringify({ clientCode: clientId, password, totp }),
  })
  const loginData = await loginResp.json()
  const jwtToken = loginData.data?.jwtToken ?? loginData.data?.accessToken

  if (!jwtToken) throw new Error(`mStock login failed: ${JSON.stringify(loginData)}`)

  return {
    'Content-Type': 'application/json',
    'X-Api-Key': apiKey,
    Authorization: `Bearer ${jwtToken}`,
  }
}

function isMarketHours(now: Date): boolean {
  const day = now.getUTCDay()
  if (day === 0 || day === 6) return false // Weekend

  // 9:00 AM IST = 3:30 AM UTC,  3:45 PM IST = 10:15 AM UTC
  const totalMinsUTC = now.getUTCHours() * 60 + now.getUTCMinutes()
  return totalMinsUTC >= 210 && totalMinsUTC <= 615
}

export default async (_req: Request) => {
  const apiKey = Netlify.env.get('MSTOCK_API_KEY')
  if (!apiKey) {
    console.log('[mstock-tracker] MSTOCK_API_KEY not configured — skipping')
    return
  }

  if (!isMarketHours(new Date())) {
    console.log('[mstock-tracker] Outside market hours — skipping')
    return
  }

  try {
    const headers = await getMStockHeaders()

    const [posResp, orderResp, tradeResp] = await Promise.all([
      fetch(`${MSTOCK_BASE}/openapi/portfolio/v1/positions`, { headers }),
      fetch(`${MSTOCK_BASE}/openapi/orders`, { headers }),
      fetch(`${MSTOCK_BASE}/openapi/trades`, { headers }),
    ])

    const [posData, orderData, tradeData] = await Promise.all([
      posResp.json(),
      orderResp.json(),
      tradeResp.json(),
    ])

    const timestamp = new Date().toISOString()
    const dateKey = timestamp.split('T')[0]
    const timeKey = timestamp.replace(/[:.]/g, '-').slice(0, 19)

    const snapshot = {
      timestamp,
      positions: posData.data ?? [],
      orders: orderData.data ?? [],
      trades: tradeData.data ?? [],
    }

    const store = getStore('mstock-data')
    await Promise.all([
      store.setJSON(`snapshots/${dateKey}/${timeKey}`, snapshot),
      store.setJSON('latest', snapshot),
    ])

    // Append to today's aggregated log
    const todayKey = `today/${dateKey}`
    const todayLog: any = (await store.get(todayKey, { type: 'json' })) ?? { date: dateKey, snapshots: [] }
    todayLog.snapshots.push(snapshot)
    await store.setJSON(todayKey, todayLog)

    console.log(`[mstock-tracker] Snapshot stored at ${timestamp} — ${snapshot.positions.length} positions`)
  } catch (err) {
    console.error('[mstock-tracker] Error:', err)
  }
}

// Every 10 minutes
export const config: Config = {
  schedule: '*/10 * * * *',
}
