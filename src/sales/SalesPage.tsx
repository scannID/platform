import { useEffect, useMemo, useState } from 'react'
import { Download, ShoppingBag } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { PaginationBar } from '../components/PaginationBar'
import { usePagination } from '../hooks/usePagination'
import { buildReportData, filterOrdersByRange } from '../lib/orderAnalytics'
import type { Order } from '../api/types'

const FONT = "'Outfit Variable', ui-sans-serif, system-ui, sans-serif"

function ugx(amount: number) {
  return new Intl.NumberFormat('en-UG', {
    style: 'currency',
    currency: 'UGX',
    maximumFractionDigits: 0,
  }).format(amount)
}

function pct(value: number, decimals = 1) {
  return `${value.toFixed(decimals)}%`
}

function shortDate(iso: string) {
  return new Date(iso).toLocaleString('en-UG', {
    day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
  })
}

function exportCSV(orders: Order[], rangeLabel: string) {
  const header = ['Order ID', 'Date', 'Customer', 'Items', 'Total', 'Payment', 'Method', 'Status']
  const rows = orders.map((o) => [
    o.id,
    new Date(o.createdAt).toISOString(),
    o.customer.name,
    o.items.map((i) => `${i.quantity}x ${i.name}`).join(' | '),
    o.total,
    o.paymentStatus,
    o.paymentMethod ?? '',
    o.status,
  ])
  const csv = [header, ...rows].map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n')
  const blob = new Blob([csv], { type: 'text/csv' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `sales-${rangeLabel.toLowerCase().replace(/\s+/g, '-')}-${new Date().toISOString().slice(0, 10)}.csv`
  a.click()
  URL.revokeObjectURL(url)
}

type Range = 'today' | 'week' | 'month' | 'all'

const RANGES: { key: Range; label: string }[] = [
  { key: 'today', label: 'Today' },
  { key: 'week', label: 'Last 7 days' },
  { key: 'month', label: 'This month' },
  { key: 'all', label: 'All time' },
]

export function SalesPage({
  orders,
  onRefresh,
}: {
  orders: Order[]
  onRefresh?: () => void
}) {
  const [range, setRange] = useState<Range>('today')

  useEffect(() => {
    onRefresh?.()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const d = useMemo(() => buildReportData(orders, range), [orders, range])
  const filtered = useMemo(() => filterOrdersByRange(orders, range), [orders, range])
  const paidOrders = filtered.filter((o) => o.paymentStatus === 'Paid')
  const cashOrders = paidOrders.filter((o) => o.paymentMethod === 'CASH')
  const momoOrders = paidOrders.filter((o) => o.paymentMethod !== 'CASH')
  const unpaidCount = filtered.filter((o) => o.paymentStatus === 'Unpaid').length

  const avgOrderValue = d.totalOrders > 0 ? d.totalRevenue / d.totalOrders : 0
  const completionRate = d.totalOrders > 0 ? (d.completedOrders / d.totalOrders) * 100 : 0
  const rangeLabel = RANGES.find((r) => r.key === range)?.label ?? range

  const tableOrders = useMemo(
    () => [...filtered].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    [filtered],
  )
  const pagination = usePagination(tableOrders, { initialPageSize: 10, resetKey: range })

  return (
    <section className="sales-page" style={{ fontFamily: FONT }}>
      <header className="sales-page-header">
        <div className="sales-page-title">
          <ShoppingBag size={18} />
          <div>
            <h2>Sales floor</h2>
            <p>What sold, how busy you were, and which items moved.</p>
          </div>
        </div>
        <Button
          variant="outline"
          size="sm"
          className="h-8 gap-1.5"
          onClick={() => exportCSV(filtered, rangeLabel)}
        >
          <Download size={13} />
          Export CSV
        </Button>
      </header>

      <div className="range-tabs" aria-label="Sales range">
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

      <div className="sales-hero">
        <div className="sales-hero-main">
          <span className="sales-hero-label">Paid sales · {rangeLabel}</span>
          <strong>{ugx(d.totalRevenue)}</strong>
          <span className="sales-hero-sub">{paidOrders.length} paid of {d.totalOrders} orders</span>
        </div>
        <div className="sales-hero-stats">
          <div>
            <span>Avg ticket</span>
            <strong>{ugx(avgOrderValue)}</strong>
          </div>
          <div>
            <span>Completed</span>
            <strong>{pct(completionRate, 0)}</strong>
          </div>
          <div>
            <span>Cash / MoMo</span>
            <strong>{cashOrders.length} · {momoOrders.length}</strong>
          </div>
          <div>
            <span>Still unpaid</span>
            <strong className={unpaidCount > 0 ? 'sales-warn' : ''}>{unpaidCount}</strong>
          </div>
        </div>
      </div>

      <div className="sales-split">
        <div className="sales-card">
          <div className="sales-card-head">
            <h3>Top items</h3>
            <span>{d.itemSales.length} sold</span>
          </div>
          {d.itemSales.length === 0 ? (
            <p className="sales-empty">No paid sales in this range.</p>
          ) : (
            <ol className="sales-top-list">
              {d.itemSales.slice(0, 8).map((row, i) => (
                <li key={row.name}>
                  <span className="sales-top-rank">{i + 1}</span>
                  <div className="sales-top-meta">
                    <strong>{row.name}</strong>
                    <span>{row.quantity} sold · {ugx(row.revenue)}</span>
                  </div>
                  <div className="sales-top-bar" aria-hidden>
                    <span style={{
                      width: `${Math.max(8, (row.quantity / (d.itemSales[0]?.quantity || 1)) * 100)}%`,
                    }} />
                  </div>
                </li>
              ))}
            </ol>
          )}
        </div>

        <div className="sales-card">
          <div className="sales-card-head">
            <h3>Order pipeline</h3>
            <span>{d.totalOrders} orders</span>
          </div>
          <div className="sales-pipeline">
            {[
              { label: 'Completed', key: 'Completed' as const, color: '#10b981' },
              { label: 'Pending', key: 'Pending' as const, color: '#f59e0b' },
              { label: 'Preparing', key: 'Preparing' as const, color: '#3b82f6' },
              { label: 'Ready', key: 'Ready' as const, color: '#0ea5e9' },
              { label: 'Cancelled', key: 'Cancelled' as const, color: '#ef4444' },
            ].map(({ label, key, color }) => {
              const count = d.statusBreakdown[key]
              const total = d.totalOrders || 1
              return (
                <div key={key} className="sales-pipeline-row">
                  <span className="sales-pipeline-dot" style={{ background: color }} />
                  <span className="sales-pipeline-label">{label}</span>
                  <strong>{count}</strong>
                  <span className="sales-pipeline-pct">{pct((count / total) * 100, 0)}</span>
                </div>
              )
            })}
          </div>
          <div className="sales-pay-pills">
            {[
              { label: 'Paid', value: d.paymentBreakdown.Paid, color: '#10b981' },
              { label: 'Unpaid', value: d.paymentBreakdown.Unpaid, color: '#f59e0b' },
              { label: 'Refunded', value: d.paymentBreakdown.Refunded, color: '#64748b' },
            ].map(({ label, value, color }) => (
              <div key={label} className="sales-pay-pill">
                <span style={{ background: color }} />
                <div>
                  <strong>{ugx(value)}</strong>
                  <em>{label}</em>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="sales-card" style={{ overflow: 'hidden' }}>
        <div className="sales-card-head">
          <h3>Orders · {rangeLabel}</h3>
          <span>{filtered.length} rows</span>
        </div>
        {tableOrders.length === 0 ? (
          <p className="sales-empty">No orders in this range.</p>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="sales-table">
              <thead>
                <tr>
                  {['ID', 'When', 'Customer', 'Items', 'Total', 'Pay', 'Status'].map((h) => (
                    <th key={h}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {pagination.pageItems.map((order) => (
                  <tr key={order.id}>
                    <td style={{ fontFamily: 'monospace', fontSize: 11 }}>{order.id.slice(-6).toUpperCase()}</td>
                    <td style={{ whiteSpace: 'nowrap', color: 'var(--muted-foreground)' }}>{shortDate(order.createdAt)}</td>
                    <td style={{ fontWeight: 500 }}>{order.customer.name}</td>
                    <td style={{ color: 'var(--muted-foreground)', fontSize: 11 }}>
                      {order.items.slice(0, 2).map((i) => `${i.quantity}× ${i.name}`).join(', ')}
                      {order.items.length > 2 ? ` +${order.items.length - 2}` : ''}
                    </td>
                    <td style={{ fontVariantNumeric: 'tabular-nums' }}>{ugx(order.total)}</td>
                    <td>
                      <span className={`sales-badge sales-badge--${order.paymentStatus.toLowerCase()}`}>
                        {order.paymentStatus}
                        {order.paymentMethod === 'CASH' ? ' · Cash' : order.paymentStatus === 'Paid' ? ' · MoMo' : ''}
                      </span>
                    </td>
                    <td>
                      <span className={`sales-badge sales-badge--status-${order.status.toLowerCase()}`}>
                        {order.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <PaginationBar pagination={pagination} hideWhenEmpty={false} />
      </div>
    </section>
  )
}
