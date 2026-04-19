import { createFileRoute } from '@tanstack/react-router'
import { useState, useEffect, useCallback } from 'react'
import {
  TrendingUp,
  TrendingDown,
  RefreshCw,
  IndianRupee,
  BarChart2,
  Briefcase,
  Activity,
  Clock,
  AlertCircle,
  CheckCircle2,
  ChevronUp,
  ChevronDown,
  Minus,
} from 'lucide-react'

export const Route = createFileRoute('/')({
  component: Dashboard,
})

// ─── Types ───────────────────────────────────────────────────────────────────

interface Holding {
  tradingsymbol: string
  exchange: string
  quantity: number
  average_price: number
  last_price: number
  pnl: number
  day_change: number
  day_change_percentage: number
  close_price: number
}

interface ZerodhaData {
  timestamp: string
  holdings: Holding[]
  positions: { net: any[]; day: any[] }
  margins: any
}

interface MStockPosition {
  tradingSymbol: string
  exchange: string
  netQuantity: number
  buyAvgPrice: number
  sellAvgPrice: number
  ltp: number
  pnl: number
  product: string
}

interface MStockTrade {
  tradingSymbol: string
  exchange: string
  quantity: number
  price: number
  tradeType: string
  orderTime: string
  product: string
}

interface MStockData {
  timestamp: string
  positions: MStockPosition[]
  orders: any[]
  trades: MStockTrade[]
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function fmt(n: number) {
  if (Math.abs(n) >= 10_00_000) return `₹${(n / 10_00_000).toFixed(2)}L`
  if (Math.abs(n) >= 1_000) return `₹${(n / 1_000).toFixed(2)}K`
  return `₹${n.toFixed(2)}`
}

function pct(n: number) {
  return `${n >= 0 ? '+' : ''}${n.toFixed(2)}%`
}

function relTime(iso: string) {
  const diff = Date.now() - new Date(iso).getTime()
  const mins = Math.floor(diff / 60000)
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins}m ago`
  const hrs = Math.floor(mins / 60)
  return `${hrs}h ${mins % 60}m ago`
}

function PnlBadge({ value, pct: p }: { value: number; pct?: number }) {
  const pos = value >= 0
  return (
    <span
      className={`inline-flex items-center gap-0.5 text-sm font-semibold ${pos ? 'text-emerald-400' : 'text-red-400'}`}
    >
      {pos ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
      {fmt(Math.abs(value))}
      {p !== undefined && <span className="opacity-70 text-xs ml-0.5">({pct(p)})</span>}
    </span>
  )
}

// ─── Setup Guide ─────────────────────────────────────────────────────────────

function SetupGuide({ broker }: { broker: 'zerodha' | 'mstock' }) {
  const zerodhaVars = [
    { key: 'ZERODHA_API_KEY', desc: 'From Kite Connect developer console' },
    { key: 'ZERODHA_API_SECRET', desc: 'From Kite Connect developer console' },
    { key: 'ZERODHA_USER_ID', desc: 'Your Zerodha client ID (e.g. AB1234)' },
    { key: 'ZERODHA_PASSWORD', desc: 'Your Zerodha login password' },
    {
      key: 'ZERODHA_TOTP_SECRET',
      desc: 'Base32 TOTP secret from your authenticator app setup',
    },
  ]

  const mstockVars = [
    { key: 'MSTOCK_API_KEY', desc: 'From mStock developer portal' },
    { key: 'MSTOCK_CLIENT_ID', desc: 'Your mStock client code' },
    { key: 'MSTOCK_PASSWORD', desc: 'Your mStock login password' },
    {
      key: 'MSTOCK_TOTP_SECRET',
      desc: 'Base32 TOTP secret from your authenticator app setup',
    },
  ]

  const vars = broker === 'zerodha' ? zerodhaVars : mstockVars
  const title = broker === 'zerodha' ? 'Zerodha Kite Connect' : 'mStock OpenAPI'
  const link =
    broker === 'zerodha'
      ? 'https://kite.trade/docs/connect/v3/'
      : 'https://developers.mstock.trade'

  return (
    <div className="max-w-2xl mx-auto mt-16 px-4">
      <div className="bg-slate-800 border border-slate-700 rounded-2xl p-8">
        <div className="flex items-center gap-3 mb-6">
          <div className="w-10 h-10 bg-amber-500/20 rounded-xl flex items-center justify-center">
            <AlertCircle className="w-5 h-5 text-amber-400" />
          </div>
          <div>
            <h3 className="text-white font-semibold">One-time setup required</h3>
            <p className="text-slate-400 text-sm">
              Add these env vars in Netlify → Site Settings → Environment Variables
            </p>
          </div>
        </div>

        <div className="space-y-3 mb-6">
          {vars.map((v) => (
            <div
              key={v.key}
              className="flex items-start gap-3 bg-slate-900/60 rounded-lg p-3"
            >
              <code className="text-xs font-mono text-cyan-400 mt-0.5 whitespace-nowrap">
                {v.key}
              </code>
              <span className="text-slate-400 text-xs">{v.desc}</span>
            </div>
          ))}
        </div>

        <p className="text-slate-500 text-xs">
          After adding env vars, trigger a redeploy and data will appear automatically.
          Data is fetched{' '}
          {broker === 'zerodha'
            ? 'once daily at 4:05 PM IST (after market close)'
            : 'every 10 min during market hours (9:00 AM – 3:45 PM IST)'}
          .{' '}
          <a
            href={link}
            target="_blank"
            rel="noopener noreferrer"
            className="text-cyan-400 hover:underline"
          >
            API docs ↗
          </a>
        </p>
      </div>
    </div>
  )
}

// ─── Zerodha Tab ─────────────────────────────────────────────────────────────

function ZerodhaTab() {
  const [data, setData] = useState<ZerodhaData | null>(null)
  const [configured, setConfigured] = useState(true)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true)
    else setRefreshing(true)
    try {
      const res = await fetch('/api/zerodha')
      const json = await res.json()
      setConfigured(json.configured)
      setData(json.data)
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  if (loading)
    return (
      <div className="flex items-center justify-center h-64 text-slate-400">
        <RefreshCw className="w-5 h-5 animate-spin mr-2" />
        Loading portfolio…
      </div>
    )

  if (!configured) return <SetupGuide broker="zerodha" />

  if (!data)
    return (
      <div className="text-center mt-16 text-slate-400">
        No data yet. The scheduled job runs at 4:05 PM IST on trading days.
      </div>
    )

  const holdings = data.holdings ?? []
  const totalInvested = holdings.reduce(
    (s, h) => s + h.average_price * h.quantity,
    0,
  )
  const totalCurrent = holdings.reduce(
    (s, h) => s + h.last_price * h.quantity,
    0,
  )
  const totalPnl = totalCurrent - totalInvested
  const totalPnlPct = totalInvested > 0 ? (totalPnl / totalInvested) * 100 : 0
  const dayGain = holdings.reduce(
    (s, h) => s + h.day_change * h.quantity,
    0,
  )

  const stats = [
    {
      label: "Invested",
      value: fmt(totalInvested),
      icon: IndianRupee,
      color: "text-slate-300",
      bg: "bg-slate-700/50",
    },
    {
      label: "Current Value",
      value: fmt(totalCurrent),
      icon: Briefcase,
      color: "text-cyan-300",
      bg: "bg-cyan-500/10",
    },
    {
      label: "Total P&L",
      value: fmt(totalPnl),
      sub: pct(totalPnlPct),
      pos: totalPnl >= 0,
      icon: totalPnl >= 0 ? TrendingUp : TrendingDown,
      color: totalPnl >= 0 ? "text-emerald-400" : "text-red-400",
      bg: totalPnl >= 0 ? "bg-emerald-500/10" : "bg-red-500/10",
    },
    {
      label: "Day's Gain",
      value: fmt(dayGain),
      pos: dayGain >= 0,
      icon: Activity,
      color: dayGain >= 0 ? "text-emerald-400" : "text-red-400",
      bg: dayGain >= 0 ? "bg-emerald-500/10" : "bg-red-500/10",
    },
  ]

  const sorted = [...holdings].sort((a, b) => Math.abs(b.pnl) - Math.abs(a.pnl))

  return (
    <div>
      {/* Header row */}
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-2 text-slate-400 text-sm">
          <Clock className="w-4 h-4" />
          Updated {relTime(data.timestamp)}
        </div>
        <button
          onClick={() => load(true)}
          disabled={refreshing}
          className="flex items-center gap-1.5 text-xs text-slate-400 hover:text-white transition-colors px-3 py-1.5 bg-slate-800 hover:bg-slate-700 rounded-lg border border-slate-700"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {/* Stat cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        {stats.map((s) => (
          <div
            key={s.label}
            className={`${s.bg} border border-slate-700/50 rounded-xl p-4`}
          >
            <div className="flex items-center gap-2 mb-2">
              <s.icon className={`w-4 h-4 ${s.color}`} />
              <span className="text-slate-400 text-xs">{s.label}</span>
            </div>
            <p className={`text-xl font-bold ${s.color}`}>{s.value}</p>
            {s.sub && <p className={`text-xs mt-0.5 ${s.color} opacity-70`}>{s.sub}</p>}
          </div>
        ))}
      </div>

      {/* Holdings table */}
      <div className="bg-slate-800/50 border border-slate-700/50 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-700/50 flex items-center justify-between">
          <h3 className="text-white font-semibold">
            Holdings <span className="text-slate-500 text-sm font-normal ml-1">({holdings.length})</span>
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-slate-500 text-xs uppercase tracking-wide border-b border-slate-700/50">
                <th className="text-left px-5 py-3">Symbol</th>
                <th className="text-right px-4 py-3">Qty</th>
                <th className="text-right px-4 py-3">Avg Cost</th>
                <th className="text-right px-4 py-3">LTP</th>
                <th className="text-right px-4 py-3">P&L</th>
                <th className="text-right px-5 py-3">Day Chg</th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((h, i) => (
                <tr
                  key={h.tradingsymbol}
                  className={`border-b border-slate-700/30 hover:bg-slate-700/20 transition-colors ${i % 2 === 0 ? '' : 'bg-slate-800/30'}`}
                >
                  <td className="px-5 py-3.5">
                    <div className="font-medium text-white">{h.tradingsymbol}</div>
                    <div className="text-slate-500 text-xs">{h.exchange}</div>
                  </td>
                  <td className="text-right px-4 py-3.5 text-slate-300">{h.quantity}</td>
                  <td className="text-right px-4 py-3.5 text-slate-300">₹{h.average_price?.toFixed(2)}</td>
                  <td className="text-right px-4 py-3.5 text-white font-medium">₹{h.last_price?.toFixed(2)}</td>
                  <td className="text-right px-4 py-3.5">
                    <PnlBadge value={h.pnl} />
                  </td>
                  <td className="text-right px-5 py-3.5">
                    <span className={`text-xs font-medium ${h.day_change_percentage >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                      {pct(h.day_change_percentage ?? 0)}
                    </span>
                  </td>
                </tr>
              ))}
              {holdings.length === 0 && (
                <tr>
                  <td colSpan={6} className="text-center py-12 text-slate-500">
                    No holdings found
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}

// ─── mStock Tab ───────────────────────────────────────────────────────────────

function MStockTab() {
  const [latest, setLatest] = useState<MStockData | null>(null)
  const [todayLog, setTodayLog] = useState<{ snapshots: MStockData[] } | null>(null)
  const [configured, setConfigured] = useState(true)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true)
    else setRefreshing(true)
    try {
      const [latestRes, todayRes] = await Promise.all([
        fetch('/api/mstock?view=latest'),
        fetch('/api/mstock?view=today'),
      ])
      const [latestJson, todayJson] = await Promise.all([latestRes.json(), todayRes.json()])
      setConfigured(latestJson.configured)
      setLatest(latestJson.data)
      setTodayLog(todayJson.data)
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [])

  useEffect(() => {
    load()
    const timer = setInterval(() => load(true), 60_000)
    return () => clearInterval(timer)
  }, [load])

  if (loading)
    return (
      <div className="flex items-center justify-center h-64 text-slate-400">
        <RefreshCw className="w-5 h-5 animate-spin mr-2" />
        Loading trades…
      </div>
    )

  if (!configured) return <SetupGuide broker="mstock" />

  if (!latest)
    return (
      <div className="text-center mt-16 text-slate-400">
        No data yet. The tracker runs every 10 min during market hours (9:00 AM – 3:45 PM IST).
      </div>
    )

  const positions: MStockPosition[] = latest.positions ?? []
  const trades: MStockTrade[] = latest.trades ?? []

  const totalPnl = positions.reduce((s, p) => s + (p.pnl ?? 0), 0)
  const openPositions = positions.filter((p) => p.netQuantity !== 0)
  const closedPositions = positions.filter((p) => p.netQuantity === 0)

  // P&L over time from today's snapshots
  const pnlHistory =
    todayLog?.snapshots.map((snap) => ({
      time: new Date(snap.timestamp).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
      pnl: (snap.positions ?? []).reduce((s: number, p: any) => s + (p.pnl ?? 0), 0),
    })) ?? []

  return (
    <div>
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-2 text-slate-400 text-sm">
          <Clock className="w-4 h-4" />
          Updated {relTime(latest.timestamp)}
          <span className="ml-2 flex items-center gap-1 text-xs bg-emerald-500/10 text-emerald-400 px-2 py-0.5 rounded-full">
            <span className="w-1.5 h-1.5 bg-emerald-400 rounded-full animate-pulse" />
            Live · every 10 min
          </span>
        </div>
        <button
          onClick={() => load(true)}
          disabled={refreshing}
          className="flex items-center gap-1.5 text-xs text-slate-400 hover:text-white transition-colors px-3 py-1.5 bg-slate-800 hover:bg-slate-700 rounded-lg border border-slate-700"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        {[
          {
            label: "Today's P&L",
            value: fmt(totalPnl),
            sub: totalPnl >= 0 ? '▲ Profit' : '▼ Loss',
            color: totalPnl >= 0 ? 'text-emerald-400' : 'text-red-400',
            bg: totalPnl >= 0 ? 'bg-emerald-500/10' : 'bg-red-500/10',
            icon: totalPnl >= 0 ? TrendingUp : TrendingDown,
          },
          {
            label: 'Open Positions',
            value: String(openPositions.length),
            color: 'text-cyan-300',
            bg: 'bg-cyan-500/10',
            icon: Activity,
          },
          {
            label: 'Trades Today',
            value: String(trades.length),
            color: 'text-violet-300',
            bg: 'bg-violet-500/10',
            icon: BarChart2,
          },
          {
            label: 'Closed Positions',
            value: String(closedPositions.length),
            color: 'text-slate-300',
            bg: 'bg-slate-700/50',
            icon: CheckCircle2,
          },
        ].map((s) => (
          <div key={s.label} className={`${s.bg} border border-slate-700/50 rounded-xl p-4`}>
            <div className="flex items-center gap-2 mb-2">
              <s.icon className={`w-4 h-4 ${s.color}`} />
              <span className="text-slate-400 text-xs">{s.label}</span>
            </div>
            <p className={`text-xl font-bold ${s.color}`}>{s.value}</p>
            {s.sub && <p className={`text-xs mt-0.5 ${s.color} opacity-70`}>{s.sub}</p>}
          </div>
        ))}
      </div>

      {/* P&L chart (mini sparkline using CSS bars) */}
      {pnlHistory.length > 1 && (
        <div className="bg-slate-800/50 border border-slate-700/50 rounded-xl p-5 mb-6">
          <h3 className="text-white font-semibold mb-4 text-sm">P&L Timeline — Today</h3>
          <div className="flex items-end gap-1 h-20">
            {pnlHistory.map((pt, i) => {
              const max = Math.max(...pnlHistory.map((p) => Math.abs(p.pnl)), 1)
              const heightPct = Math.max((Math.abs(pt.pnl) / max) * 100, 4)
              const pos = pt.pnl >= 0
              return (
                <div
                  key={i}
                  className="flex-1 flex flex-col items-center justify-end group relative"
                  title={`${pt.time}: ${fmt(pt.pnl)}`}
                >
                  <div
                    className={`w-full rounded-sm transition-all ${pos ? 'bg-emerald-500' : 'bg-red-500'} group-hover:opacity-80`}
                    style={{ height: `${heightPct}%` }}
                  />
                  <div className="hidden group-hover:block absolute bottom-full mb-1 bg-slate-900 text-white text-xs px-2 py-1 rounded whitespace-nowrap border border-slate-700">
                    {pt.time}: {fmt(pt.pnl)}
                  </div>
                </div>
              )
            })}
          </div>
          <div className="flex justify-between text-slate-500 text-xs mt-2">
            <span>{pnlHistory[0]?.time}</span>
            <span>{pnlHistory[pnlHistory.length - 1]?.time}</span>
          </div>
        </div>
      )}

      {/* Positions table */}
      <div className="bg-slate-800/50 border border-slate-700/50 rounded-xl overflow-hidden mb-6">
        <div className="px-5 py-4 border-b border-slate-700/50">
          <h3 className="text-white font-semibold">
            Positions <span className="text-slate-500 text-sm font-normal ml-1">({positions.length})</span>
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-slate-500 text-xs uppercase tracking-wide border-b border-slate-700/50">
                <th className="text-left px-5 py-3">Symbol</th>
                <th className="text-right px-4 py-3">Qty</th>
                <th className="text-right px-4 py-3">Avg Buy</th>
                <th className="text-right px-4 py-3">LTP</th>
                <th className="text-right px-4 py-3">P&L</th>
                <th className="text-right px-5 py-3">Product</th>
              </tr>
            </thead>
            <tbody>
              {positions.map((p, i) => (
                <tr
                  key={`${p.tradingSymbol}-${i}`}
                  className={`border-b border-slate-700/30 hover:bg-slate-700/20 transition-colors ${i % 2 === 0 ? '' : 'bg-slate-800/30'}`}
                >
                  <td className="px-5 py-3.5">
                    <div className="font-medium text-white">{p.tradingSymbol}</div>
                    <div className="text-slate-500 text-xs">{p.exchange}</div>
                  </td>
                  <td className="text-right px-4 py-3.5">
                    <span className={`font-medium ${p.netQuantity > 0 ? 'text-emerald-400' : p.netQuantity < 0 ? 'text-red-400' : 'text-slate-400'}`}>
                      {p.netQuantity > 0 ? '+' : ''}{p.netQuantity}
                    </span>
                  </td>
                  <td className="text-right px-4 py-3.5 text-slate-300">₹{p.buyAvgPrice?.toFixed(2)}</td>
                  <td className="text-right px-4 py-3.5 text-white font-medium">₹{p.ltp?.toFixed(2)}</td>
                  <td className="text-right px-4 py-3.5">
                    <PnlBadge value={p.pnl ?? 0} />
                  </td>
                  <td className="text-right px-5 py-3.5">
                    <span className="text-xs bg-slate-700 text-slate-300 px-2 py-0.5 rounded">{p.product}</span>
                  </td>
                </tr>
              ))}
              {positions.length === 0 && (
                <tr>
                  <td colSpan={6} className="text-center py-12 text-slate-500">
                    No positions for today
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Trade book */}
      {trades.length > 0 && (
        <div className="bg-slate-800/50 border border-slate-700/50 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-700/50">
            <h3 className="text-white font-semibold">
              Trade Book <span className="text-slate-500 text-sm font-normal ml-1">({trades.length})</span>
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-slate-500 text-xs uppercase tracking-wide border-b border-slate-700/50">
                  <th className="text-left px-5 py-3">Symbol</th>
                  <th className="text-left px-4 py-3">Type</th>
                  <th className="text-right px-4 py-3">Qty</th>
                  <th className="text-right px-4 py-3">Price</th>
                  <th className="text-right px-4 py-3">Product</th>
                  <th className="text-right px-5 py-3">Time</th>
                </tr>
              </thead>
              <tbody>
                {trades.map((t, i) => (
                  <tr
                    key={i}
                    className={`border-b border-slate-700/30 hover:bg-slate-700/20 transition-colors ${i % 2 === 0 ? '' : 'bg-slate-800/30'}`}
                  >
                    <td className="px-5 py-3 font-medium text-white">{t.tradingSymbol}</td>
                    <td className="px-4 py-3">
                      <span className={`text-xs font-bold ${t.tradeType === 'BUY' ? 'text-emerald-400' : 'text-red-400'}`}>
                        {t.tradeType}
                      </span>
                    </td>
                    <td className="text-right px-4 py-3 text-slate-300">{t.quantity}</td>
                    <td className="text-right px-4 py-3 text-slate-300">₹{t.price?.toFixed(2)}</td>
                    <td className="text-right px-4 py-3">
                      <span className="text-xs bg-slate-700 text-slate-300 px-2 py-0.5 rounded">{t.product}</span>
                    </td>
                    <td className="text-right px-5 py-3 text-slate-500 text-xs">
                      {t.orderTime
                        ? new Date(t.orderTime).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })
                        : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}

// ─── Main Dashboard ───────────────────────────────────────────────────────────

const TABS = [
  { id: 'zerodha', label: 'Zerodha Portfolio', icon: Briefcase },
  { id: 'mstock', label: 'mStock Trading', icon: BarChart2 },
] as const

function Dashboard() {
  const [tab, setTab] = useState<'zerodha' | 'mstock'>('zerodha')

  return (
    <div className="min-h-screen bg-slate-950 text-white">
      {/* Top bar */}
      <header className="border-b border-slate-800 bg-slate-900/80 backdrop-blur sticky top-0 z-10">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 bg-gradient-to-br from-cyan-500 to-blue-600 rounded-lg flex items-center justify-center">
              <TrendingUp className="w-4.5 h-4.5 text-white w-[18px] h-[18px]" />
            </div>
            <span className="font-bold text-lg tracking-tight">InvestTrack</span>
          </div>
          <div className="flex items-center gap-2 text-slate-400 text-xs">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            Live Dashboard
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8">
        {/* Tab nav */}
        <div className="flex gap-1 bg-slate-900 border border-slate-800 rounded-xl p-1 w-fit mb-8">
          {TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-medium transition-all ${
                tab === t.id
                  ? 'bg-slate-700 text-white shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <t.icon className="w-4 h-4" />
              {t.label}
            </button>
          ))}
        </div>

        {tab === 'zerodha' ? <ZerodhaTab /> : <MStockTab />}
      </main>
    </div>
  )
}
