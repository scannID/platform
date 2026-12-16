import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  AlertCircle,
  ArrowDownToLine,
  BadgeDollarSign,
  ChevronLeft,
  ChevronRight,
  Landmark,
  Loader2,
  RefreshCw,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import scannyApi from '../api/services'
import type {
  AccountingSummary,
  AccountingLedgerResponse,
  AccountingDailyRevenueSeries,
} from '../api/types'
import { currency } from '../customer/utils'

const FONT = "'Outfit Variable', ui-sans-serif, system-ui, sans-serif"
const PAGE_SIZE = 50

type DateRange = 'today' | 'week' | 'month' | 'quarter' | 'year' | 'all' | 'custom'
type PayFilter = 'all' | 'PAYMENT' | 'REFUND'

const RANGES: { key: DateRange; label: string }[] = [
  { key: 'today',   label: 'Today' },
  { key: 'week',    label: 'Last 7 days' },
  { key: 'month',   label: 'This month' },
  { key: 'quarter', label: 'This quarter' },
  { key: 'year',    label: 'This year' },
  { key: 'all',     label: 'All time' },
  { key: 'custom',  label: 'Custom…' },
]

function toIsoDate(d: Date) {
  return d.toISOString().slice(0, 10)
}

function rangeToFromTo(range: DateRange, customFrom: string, customTo: string): [string | undefined, string | undefined] {
  const now = new Date()
  const today = toIsoDate(now)

  if (range === 'all')    return [undefined, undefined]
  if (range === 'custom') return [customFrom || undefined, customTo || undefined]
  if (range === 'today')  return [today, today]

  if (range === 'week') {
    const d = new Date(now); d.setDate(d.getDate() - 6)
    return [toIsoDate(d), today]
  }
  if (range === 'month') {
    return [`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`, today]
  }
  if (range === 'quarter') {
    const q = Math.floor(now.getMonth() / 3)
    const qStart = new Date(now.getFullYear(), q * 3, 1)
    return [toIsoDate(qStart), today]
  }
  if (range === 'year') {
    return [`${now.getFullYear()}-01-01`, today]
  }
  return [undefined, undefined]
}

function shortDate(iso: string) {
  return new Date(iso).toLocaleString('en-UG', {
    day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
  })
}

function PayBadge({ status }: { status: string }) {
  const styles: Record<string, { bg: string; color: string }> = {
    PAYMENT:  { bg: 'oklch(0.97 0.04 145)', color: '#059669' },
    Paid:     { bg: 'oklch(0.97 0.04 145)', color: '#059669' },
    REFUND:   { bg: 'oklch(0.97 0.04 30)',  color: '#dc2626' },
    Refunded: { bg: 'var(--muted)',          color: 'var(--muted-foreground)' },
    Unpaid:   { bg: 'oklch(0.97 0.06 75)',  color: '#b45309' },
  }
  const s = styles[status] ?? styles['Unpaid']
  return (
    <span style={{
      fontSize: 10, fontWeight: 600, padding: '2px 7px', borderRadius: 4,
      background: s.bg, color: s.color, letterSpacing: '0.04em',
    }}>
      {status}
    </span>
  )
}

function MoneyRow({
  label,
  value,
  tone = 'default',
  hint,
}: {
  label: string
  value: string
  tone?: 'default' | 'in' | 'out' | 'net'
  hint?: string
}) {
  return (
    <div className={`acct-money-row acct-money-row--${tone}`}>
      <div>
        <span>{label}</span>
        {hint ? <em>{hint}</em> : null}
      </div>
      <strong>{value}</strong>
    </div>
  )
}

/** Parse "YYYY-MM-DD" as a local calendar date (no UTC shift). */
function parseLocalDate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, (m || 1) - 1, d || 1)
}

function startOfToday(): Date {
  const n = new Date()
  return new Date(n.getFullYear(), n.getMonth(), n.getDate())
}

function addDays(d: Date, n: number): Date {
  const x = new Date(d)
  x.setDate(x.getDate() + n)
  return x
}

const DAY_MS = 86_400_000
function diffDays(a: Date, b: Date) {
  return Math.round((a.getTime() - b.getTime()) / DAY_MS)
}

/** How many trailing days to request so the selected range is fully covered (API clamps to 7–365). */
function chartDaysToFetch(range: DateRange, fromStr?: string): number {
  if (range === 'today') return 7
  if (!fromStr) return 365
  const back = diffDays(startOfToday(), parseLocalDate(fromStr)) + 1
  return Math.min(365, Math.max(7, back))
}

interface ChartData {
  labels: string[]
  values: number[]
  orders: number[]
  /** days covered by each bar (1 = daily, 7 = weekly) */
  bucket: number
  /** total calendar days in the chart */
  days: number
  /** true when "Today" was picked and we show the last week for context */
  context: boolean
}

/** Trim the trailing-days series to the selected range, and group into weeks when it gets long. */
function buildChartData(
  series: AccountingDailyRevenueSeries,
  range: DateRange,
  fromStr: string | undefined,
  toStr: string | undefined,
): ChartData {
  const len = series.labels.length
  const today = startOfToday()
  const firstDay = addDays(today, -(len - 1))
  let lo = 0
  let hi = len - 1
  const context = range === 'today'

  if (!context) {
    if (fromStr) lo = Math.max(0, diffDays(parseLocalDate(fromStr), firstDay))
    if (toStr) hi = Math.min(len - 1, diffDays(parseLocalDate(toStr), firstDay))
  }
  if (hi < lo) hi = lo

  let labels = series.labels.slice(lo, hi + 1)
  let values = series.netRevenue.slice(lo, hi + 1)
  let orders = series.orderCount.slice(lo, hi + 1)

  // "All time": start at the first day that has any sales (keep at least a week).
  if (range === 'all' || (!fromStr && range === 'custom')) {
    const firstSale = values.findIndex((v) => v !== 0)
    const keepFrom = firstSale < 0 ? 0 : Math.min(firstSale, Math.max(0, values.length - 7))
    labels = labels.slice(keepFrom)
    values = values.slice(keepFrom)
    orders = orders.slice(keepFrom)
  }

  const days = values.length
  let bucket = 1
  if (days > 120) {
    bucket = 7
    const gl: string[] = []
    const gv: number[] = []
    const go: number[] = []
    for (let i = 0; i < days; i += bucket) {
      gl.push(`Week of ${labels[i]}`)
      gv.push(values.slice(i, i + bucket).reduce((a, b) => a + b, 0))
      go.push(orders.slice(i, i + bucket).reduce((a, b) => a + b, 0))
    }
    labels = gl
    values = gv
    orders = go
  }
  return { labels, values, orders, bucket, days, context }
}

/** Take-home sales as plain bars for whatever range is selected, with a short "what am I looking at" summary. */
function DailyNetChart({ data, periodLabel }: { data: ChartData; periodLabel: string }) {
  const { labels, values, orders, bucket, context } = data
  const unit = bucket === 7 ? 'week' : 'day'

  const stats = useMemo(() => {
    const total = values.reduce((a, b) => a + b, 0)
    const max = Math.max(...values, 0)
    const bestIdx = max > 0 ? values.indexOf(max) : -1
    const activeBars = values.filter((v) => v > 0).length
    return { total, max, bestIdx, activeBars, avg: values.length ? total / values.length : 0 }
  }, [values])

  if (values.length === 0) return null

  const totalLabel = context ? 'Total, last 7 days' : `Total, ${periodLabel.toLowerCase()}`
  const gap = values.length > 90 ? 0 : values.length > 45 ? 1 : 2

  return (
    <div className="acct-chart">
      <p className="acct-chart-explain">
        {context
          ? 'Today is the last bar, shown next to the previous 6 days so you can compare. '
          : `Each bar is one ${unit}${bucket === 7 ? ' (this range is long, so days are grouped into weeks)' : ''}. `}
        A taller bar means you took home more from sales that {unit} (after fees). Hover a bar for the exact amount.
      </p>

      <div className="acct-chart-stats">
        <div>
          <span>{totalLabel}</span>
          <strong>{currency(stats.total)}</strong>
        </div>
        <div>
          <span>{bucket === 7 ? 'Best week' : 'Best day'}</span>
          <strong>{stats.bestIdx >= 0 ? currency(stats.max) : '—'}</strong>
          <em>{stats.bestIdx >= 0 ? labels[stats.bestIdx] : 'No sales yet'}</em>
        </div>
        <div>
          <span>Average per {unit}</span>
          <strong>{currency(Math.round(stats.avg))}</strong>
          <em>{stats.activeBars} of {values.length} {unit}s with sales</em>
        </div>
      </div>

      <div
        className="acct-chart-plot"
        role="img"
        aria-label={`Take-home sales per ${unit}, ${labels[0]} to ${labels[labels.length - 1]}`}
      >
        <div className="acct-chart-axis">
          <span>{currency(stats.max)}</span>
          <span>{currency(Math.round(stats.max / 2))}</span>
          <span>0</span>
        </div>
        <div className="acct-chart-bars" style={{ gap }}>
          {values.map((v, i) => {
            const pct = stats.max > 0 ? (v / stats.max) * 100 : 0
            const n = orders[i]
            const isLast = context && i === values.length - 1
            return (
              <div
                key={`${labels[i]}-${i}`}
                className="acct-chart-col"
                title={`${labels[i]}${isLast ? ' (today)' : ''}: ${v > 0 ? currency(v) : 'no sales'}${n ? ` · ${n} order${n === 1 ? '' : 's'}` : ''}`}
              >
                <span
                  className={`acct-chart-bar${i === stats.bestIdx || isLast ? ' is-best' : ''}${v <= 0 ? ' is-empty' : ''}`}
                  style={{ height: v > 0 ? `${Math.max(pct, 4)}%` : '2px' }}
                />
              </div>
            )
          })}
        </div>
      </div>
      <div className="acct-chart-dates">
        <span>{labels[0]}</span>
        {labels.length > 2 && <span>{labels[Math.floor((labels.length - 1) / 2)]}</span>}
        <span>{labels[labels.length - 1]}</span>
      </div>
    </div>
  )
}

export function AccountingPage({ businessId, refreshKey = 0 }: { businessId: string; refreshKey?: number }) {
  const [range, setRange]           = useState<DateRange>('month')
  const [customFrom, setCustomFrom] = useState('')
  const [customTo, setCustomTo]     = useState('')

  const [summary, setSummary]       = useState<AccountingSummary | null>(null)
  const [ledger, setLedger]         = useState<AccountingLedgerResponse | null>(null)
  const [series, setSeries]         = useState<AccountingDailyRevenueSeries | null>(null)

  const [summaryLoading, setSummaryLoading] = useState(false)
  const [ledgerLoading, setLedgerLoading]   = useState(false)
  const [summaryError, setSummaryError]     = useState<string | null>(null)
  const [ledgerError, setLedgerError]       = useState<string | null>(null)
  const [payFilter, setPayFilter]           = useState<PayFilter>('all')
  const [ledgerPage, setLedgerPage]         = useState(0)

  const [fromStr, toStr] = rangeToFromTo(range, customFrom, customTo)

  const fetchSummary = useCallback(async () => {
    if (!businessId) return
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone
    setSummaryLoading(true)
    setSummaryError(null)
    try {
      const sum = await scannyApi.accounting.getSummary(businessId, fromStr, toStr, tz)
      setSummary(sum)
    } catch (err) {
      setSummaryError(err instanceof Error ? err.message : 'Failed to load summary')
    } finally {
      setSummaryLoading(false)
    }
    try {
      const srv = await scannyApi.accounting.getDailyRevenue(businessId, chartDaysToFetch(range, fromStr), tz)
      setSeries(srv)
    } catch {
      setSeries(null) // optional chart; never show another range's data
    }
  }, [businessId, range, fromStr, toStr, refreshKey]) // eslint-disable-line react-hooks/exhaustive-deps

  const fetchLedger = useCallback(async () => {
    if (!businessId) return
    setLedgerLoading(true)
    setLedgerError(null)
    try {
      const result = await scannyApi.accounting.getLedger(businessId, {
        from: fromStr,
        to: toStr,
        entryType: payFilter === 'all' ? undefined : payFilter,
        page: ledgerPage,
        size: PAGE_SIZE,
      })
      setLedger(result)
    } catch (err) {
      setLedgerError(err instanceof Error ? err.message : 'Failed to load ledger')
    } finally {
      setLedgerLoading(false)
    }
  }, [businessId, fromStr, toStr, payFilter, ledgerPage, refreshKey]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { setLedgerPage(0) }, [businessId, fromStr, toStr, payFilter])
  useEffect(() => { void fetchSummary() }, [fetchSummary])
  useEffect(() => { void fetchLedger()  }, [fetchLedger])

  function handleExport() {
    scannyApi.accounting.triggerCsvExport(businessId, fromStr, toStr)
  }

  const totalLedgerPages = ledger ? Math.max(1, ledger.totalPages) : 1
  const canPrev = ledgerPage > 0
  const canNext = ledgerPage < totalLedgerPages - 1
  const rangeLabel = RANGES.find((r) => r.key === range)?.label ?? range
  const chartData = useMemo(
    () => (series ? buildChartData(series, range, fromStr, toStr) : null),
    [series, range, fromStr, toStr],
  )

  return (
    <section className="acct-page" style={{ fontFamily: FONT }}>
      <header className="acct-header">
        <div className="acct-title">
          <Landmark size={18} />
          <div>
            <h2>Books & ledger</h2>
            <p>Net payout, fees, COGS, and every money movement.</p>
          </div>
        </div>
        <div className="acct-actions">
          <Button
            variant="outline" size="sm" className="h-8 gap-1.5"
            onClick={() => { void fetchSummary(); void fetchLedger() }}
            disabled={summaryLoading || ledgerLoading}
          >
            <RefreshCw size={13} className={summaryLoading || ledgerLoading ? 'animate-spin' : ''} />
            Refresh
          </Button>
          <Button
            variant="outline" size="sm" className="h-8 gap-1.5"
            onClick={() => void handleExport()}
          >
            <ArrowDownToLine size={13} />
            Export CSV
          </Button>
        </div>
      </header>

      <div className="acct-range">
        <div className="acct-range-tabs" aria-label="Accounting range">
          {RANGES.map((r) => (
            <button
              key={r.key}
              type="button"
              className={range === r.key ? 'active' : ''}
              onClick={() => setRange(r.key)}
            >
              {r.label}
            </button>
          ))}
        </div>
        {range === 'custom' && (
          <div className="acct-custom-dates">
            <label>
              From
              <input type="date" value={customFrom} onChange={(e) => setCustomFrom(e.target.value)} />
            </label>
            <label>
              To
              <input type="date" value={customTo} onChange={(e) => setCustomTo(e.target.value)} />
            </label>
          </div>
        )}
      </div>

      {summaryError && (
        <div className="acct-error">
          <AlertCircle size={15} />
          {summaryError}
        </div>
      )}

      {summaryLoading && !summary ? (
        <div className="acct-loading">
          <Loader2 size={24} className="animate-spin" />
        </div>
      ) : summary ? (
        <div className="acct-body">
          <aside className="acct-statement">
            <div className="acct-statement-head">
              <span>Profit & loss</span>
              <em>{rangeLabel}</em>
            </div>
            <MoneyRow label="Gross billed" value={currency(summary.grossRevenue)} hint="Incl. service fees" />
            <MoneyRow label="Service fees" value={`− ${currency(summary.totalServiceFees)}`} tone="out" hint={`PSO ${currency(summary.totalPsoFees)} · Platform ${currency(summary.totalPlatformFees)}`} />
            <MoneyRow label="Net to you" value={currency(summary.netRevenue)} tone="in" hint="Merchant payout" />
            <MoneyRow label="COGS" value={`− ${currency(summary.totalCogs)}`} tone="out" hint="Recipe cost" />
            <MoneyRow
              label="Gross profit"
              value={currency(summary.grossProfit)}
              tone="net"
              hint={`Margin ${summary.marginPercent.toFixed(1)}%`}
            />
            <div className="acct-statement-divider" />
            <MoneyRow
              label="Outstanding"
              value={currency(summary.outstandingRevenue)}
              tone="out"
              hint={`${summary.unpaidOrderCount} unpaid`}
            />
            <div className="acct-channels">
              <div>
                <span>MoMo</span>
                <strong>{currency(summary.momoNetRevenue)}</strong>
                <em>{summary.momoOrderCount} orders</em>
              </div>
              <div>
                <span>Cash</span>
                <strong>{currency(summary.cashNetRevenue)}</strong>
                <em>{summary.cashOrderCount} orders</em>
              </div>
            </div>
          </aside>

          <div className="acct-side">
            <div className="acct-panel">
              <div className="acct-panel-head">
                <h3>Fee split · {rangeLabel}</h3>
                <span>{currency(summary.totalServiceFees)}</span>
              </div>
              <div className="acct-fee-bars">
                {[
                  { label: 'PSO (MoMo)', value: summary.totalPsoFees, color: '#b45309' },
                  { label: 'Platform', value: summary.totalPlatformFees, color: '#4338ca' },
                ].map(({ label, value, color }) => {
                  const total = summary.totalServiceFees || 1
                  const pctVal = (value / total) * 100
                  return (
                    <div key={label} className="acct-fee-row">
                      <div className="acct-fee-meta">
                        <span>{label}</span>
                        <strong>{currency(value)} · {pctVal.toFixed(0)}%</strong>
                      </div>
                      <div className="acct-fee-track">
                        <span style={{ width: `${pctVal}%`, background: color }} />
                      </div>
                    </div>
                  )
                })}
              </div>
              {(summary.totalPsoFees > 0 || summary.totalPlatformFees > 0) && (
                <p className="acct-fee-note">
                  <BadgeDollarSign size={13} />
                  Fees leave gross billed before your net payout. Sales page shows floor activity; this page shows the books.
                </p>
              )}
            </div>

            {chartData && chartData.values.some((v) => v !== 0) && (
              <div className="acct-panel">
                <div className="acct-panel-head">
                  <h3>{chartData.context ? 'Today & the past week' : `Your sales · ${rangeLabel}`}</h3>
                  <span>{chartData.labels[0]} – {chartData.labels[chartData.labels.length - 1]}</span>
                </div>
                <DailyNetChart data={chartData} periodLabel={rangeLabel} />
              </div>
            )}
          </div>
        </div>
      ) : null}

      <div className="acct-ledger">
        <div className="acct-ledger-head">
          <div>
            <h3>Transaction ledger · {rangeLabel}</h3>
            {ledger && <span>{ledger.totalEntries} entries</span>}
          </div>
          <div className="acct-ledger-filters">
            {(['all', 'PAYMENT', 'REFUND'] as PayFilter[]).map((f) => (
              <button
                key={f}
                type="button"
                className={payFilter === f ? 'active' : ''}
                onClick={() => setPayFilter(f)}
              >
                {f === 'all' ? 'All' : f}
              </button>
            ))}
          </div>
        </div>

        {ledgerError && (
          <div className="acct-error acct-error--inline">
            <AlertCircle size={14} />
            {ledgerError}
          </div>
        )}

        {ledgerLoading ? (
          <div className="acct-loading">
            <Loader2 size={22} className="animate-spin" />
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="acct-table">
              <thead>
                <tr>
                  {['Date', 'Method', 'Gross', 'Net', 'COGS', 'Profit', 'Entry', 'Order'].map((h) => (
                    <th key={h}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {(!ledger || ledger.entries.length === 0) ? (
                  <tr>
                    <td colSpan={8} className="acct-empty-cell">
                      No transactions found for this period.
                    </td>
                  </tr>
                ) : ledger.entries.map((e) => (
                  <tr key={e.orderId}>
                    <td className="acct-muted">{shortDate(e.createdAt)}</td>
                    <td>
                      <span className={`acct-method acct-method--${e.paymentMethod === 'CASH' ? 'cash' : 'momo'}`}>
                        {e.paymentMethod}
                      </span>
                    </td>
                    <td className="acct-num">{currency(e.grossAmount)}</td>
                    <td className="acct-num acct-num--in">{currency(e.netAmount)}</td>
                    <td className="acct-num acct-muted">{currency(e.cogs)}</td>
                    <td className={`acct-num ${e.profit >= 0 ? 'acct-num--in' : 'acct-num--out'}`}>
                      {currency(e.profit)}
                    </td>
                    <td><PayBadge status={e.paymentStatus} /></td>
                    <td><PayBadge status={e.orderStatus} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {ledger && ledger.totalPages > 1 && (
          <div className="acct-pager">
            <span>
              Page {ledgerPage + 1} of {totalLedgerPages} · {ledger.totalEntries} entries
            </span>
            <div>
              <Button
                variant="outline" size="sm" className="h-7 px-2"
                disabled={!canPrev || ledgerLoading}
                onClick={() => setLedgerPage((p) => p - 1)}
              >
                <ChevronLeft size={14} />
              </Button>
              <Button
                variant="outline" size="sm" className="h-7 px-2"
                disabled={!canNext || ledgerLoading}
                onClick={() => setLedgerPage((p) => p + 1)}
              >
                <ChevronRight size={14} />
              </Button>
            </div>
          </div>
        )}
      </div>
    </section>
  )
}
