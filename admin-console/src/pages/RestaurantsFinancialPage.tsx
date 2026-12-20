import { useMemo } from 'react'
import { RefreshCw } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { InlineSpinner } from '../components/LoadingSpinner'
import { PaginationBar } from '../components/PaginationBar'
import MonthlyRevenueDonut from '../components/MonthlyRevenueDonut'
import { useRevenue } from '../hooks/usePlatform'
import { usePagination } from '../hooks/usePagination'
import type { RevenueTransaction } from '../api/types'

function ugx(n: number, currency = 'UGX') {
  return new Intl.NumberFormat('en-UG', {
    style: 'currency',
    currency,
    maximumFractionDigits: 0,
  }).format(n)
}

function growthLabel(pct: number | undefined) {
  if (pct == null || Number.isNaN(pct)) return null
  const sign = pct > 0 ? '+' : ''
  return `${sign}${pct.toFixed(1)}%`
}

/**
 * Restaurant operations financials — GMV, platform fees, methods, recent txs.
 * (Separate from the double-entry Ledger under Accounting → Ledger.)
 */
export default function RestaurantsFinancialPage() {
  const { loading, error, overview, transactions, refresh } = useRevenue()
  const sortedTransactions = useMemo(
    () => [...(transactions ?? [])].sort((a, b) => (b.amount ?? 0) - (a.amount ?? 0)),
    [transactions],
  )
  const txPagination = usePagination(sortedTransactions, { initialPageSize: 10 })

  if (loading && !overview) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', padding: '60px 0' }}>
        <InlineSpinner label="Loading restaurant financials…" />
      </div>
    )
  }

  if (error && !overview) {
    return (
      <div className="admin-card" style={{ padding: 40, textAlign: 'center' }}>
        <p style={{ color: 'var(--destructive)', fontSize: 14, margin: 0 }}>{error}</p>
        <Button variant="outline" size="sm" onClick={() => refresh()} style={{ marginTop: 16 }}>
          Retry
        </Button>
      </div>
    )
  }

  if (!overview) {
    return (
      <div className="admin-card" style={{ padding: 40, textAlign: 'center' }}>
        <p style={{ color: 'var(--muted-foreground)', fontSize: 13, margin: 0 }}>No restaurant financial data yet</p>
      </div>
    )
  }

  const current = overview.currentMonth
  const currency = current.currency || 'UGX'
  const revGrowth = growthLabel(current.growth?.revenue)
  const txGrowth = growthLabel(current.growth?.transactions)

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 28, paddingBottom: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <Button variant="outline" size="sm" onClick={() => refresh()}>
          <RefreshCw size={14} style={{ marginRight: 6 }} />
          Refresh
        </Button>
      </div>

      {error && (
        <div
          style={{
            padding: '12px 16px',
            borderRadius: 10,
            border: '1px solid var(--border)',
            background: 'var(--muted)',
            fontSize: 13,
            color: 'var(--destructive)',
          }}
        >
          {error}
        </div>
      )}

      {/* KPIs */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
          gap: 16,
        }}
      >
        <div className="admin-metric-card" style={{ borderTop: '3px solid var(--chart-1)' }}>
          <span className="metric-label">Revenue MTD</span>
          <span className="metric-value">{ugx(current.revenue, currency)}</span>
          <span className="metric-sub">{revGrowth ? `${revGrowth} vs prior` : 'Gross merchant revenue'}</span>
        </div>
        <div className="admin-metric-card" style={{ borderTop: '3px solid var(--chart-2)' }}>
          <span className="metric-label">Merchant GMV</span>
          <span className="metric-value">{ugx(current.merchantGmv, currency)}</span>
          <span className="metric-sub">Paid to merchants</span>
        </div>
        <div className="admin-metric-card" style={{ borderTop: '3px solid var(--chart-3)' }}>
          <span className="metric-label">Platform fees</span>
          <span className="metric-value">{ugx(current.platformFees, currency)}</span>
          <span className="metric-sub">Koddly service fees</span>
        </div>
        <div className="admin-metric-card" style={{ borderTop: '3px solid var(--chart-4)' }}>
          <span className="metric-label">PSO fees</span>
          <span className="metric-value">{ugx(current.psoFees, currency)}</span>
          <span className="metric-sub">Payment provider cut</span>
        </div>
        <div className="admin-metric-card" style={{ borderTop: '3px solid var(--chart-5)' }}>
          <span className="metric-label">Transactions</span>
          <span className="metric-value">{current.transactions.toLocaleString()}</span>
          <span className="metric-sub">{txGrowth ? `${txGrowth} vs prior` : 'Paid orders this month'}</span>
        </div>
        <div className="admin-metric-card" style={{ borderTop: '3px solid var(--destructive)' }}>
          <span className="metric-label">Failed payments</span>
          <span
            className="metric-value"
            style={{ color: current.failedPayments > 0 ? 'var(--destructive)' : undefined }}
          >
            {current.failedPayments.toLocaleString()}
          </span>
          <span className="metric-sub">This month</span>
        </div>
      </div>

      {/* Charts */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))',
          gap: 20,
        }}
      >
        <div className="admin-card">
          <div className="admin-card-header">
            <div>
              <h3>Monthly revenue</h3>
              <p>{currency} · last {overview.monthly.length || 0} months</p>
            </div>
          </div>
          <div style={{ padding: '18px 22px 22px' }}>
            <MonthlyRevenueDonut monthly={overview.monthly} currency={currency} />
          </div>
        </div>

        <div className="admin-card">
          <div className="admin-card-header">
            <div>
              <h3>Payment methods</h3>
              <p>Share of volume this month</p>
            </div>
          </div>
          <div style={{ padding: '18px 22px 22px', display: 'flex', flexDirection: 'column', gap: 14 }}>
            {(overview.paymentMethods ?? []).length === 0 ? (
              <p style={{ margin: 0, fontSize: 13, color: 'var(--muted-foreground)' }}>No payment method data yet</p>
            ) : (
              overview.paymentMethods.map((pm) => (
                <div key={pm.method}>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      gap: 12,
                      marginBottom: 6,
                      fontSize: 13,
                    }}
                  >
                    <span style={{ fontWeight: 560 }}>{pm.method}</span>
                    <span style={{ color: 'var(--muted-foreground)', fontVariantNumeric: 'tabular-nums' }}>
                      {pm.percentage.toFixed(1)}% · {ugx(pm.amount, currency)}
                    </span>
                  </div>
                  <div
                    style={{
                      height: 6,
                      background: 'var(--muted)',
                      borderRadius: 999,
                      overflow: 'hidden',
                    }}
                  >
                    <div
                      style={{
                        height: '100%',
                        width: `${Math.min(100, Math.max(0, pm.percentage))}%`,
                        background: 'var(--primary)',
                        borderRadius: 999,
                      }}
                    />
                  </div>
                </div>
              ))
            )}

            <div
              style={{
                marginTop: 4,
                paddingTop: 14,
                borderTop: '1px solid var(--border)',
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: 12,
                fontSize: 12,
              }}
            >
              <div>
                <div style={{ color: 'var(--muted-foreground)', marginBottom: 2 }}>Avg order</div>
                <div style={{ fontWeight: 650, fontVariantNumeric: 'tabular-nums' }}>
                  {ugx(current.avgOrderValue, currency)}
                </div>
              </div>
              <div>
                <div style={{ color: 'var(--muted-foreground)', marginBottom: 2 }}>Currency</div>
                <div style={{ fontWeight: 650 }}>{currency}</div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Transactions */}
      <div className="admin-card">
        <div className="admin-card-header">
          <div>
            <h3>Recent transactions</h3>
            <p>{(transactions?.length ?? 0).toLocaleString()} loaded</p>
          </div>
        </div>
        <div style={{ padding: '8px 0 0' }}>
          <div className="admin-table-wrap" style={{ padding: '0 8px' }}>
            <table style={{ width: '100%', fontSize: 13, borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid var(--border)', textAlign: 'left' }}>
                  {['Txn', 'Merchant', 'Amount', 'Method', 'Status', 'Date'].map((h) => (
                    <th
                      key={h}
                      style={{
                        padding: '10px 14px',
                        fontSize: 11,
                        fontWeight: 500,
                        letterSpacing: '0.04em',
                        textTransform: 'uppercase',
                        color: 'var(--muted-foreground)',
                      }}
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {txPagination.pageItems.length === 0 ? (
                  <tr>
                    <td colSpan={6} style={{ padding: 32, textAlign: 'center', color: 'var(--muted-foreground)' }}>
                      No transactions yet
                    </td>
                  </tr>
                ) : (
                  txPagination.pageItems.map((t: RevenueTransaction) => (
                    <tr key={t.id} style={{ borderBottom: '1px solid var(--border)' }}>
                      <td
                        style={{
                          padding: '12px 14px',
                          fontFamily: 'ui-monospace, monospace',
                          fontSize: 11,
                          maxWidth: 140,
                        }}
                      >
                        <span style={{ wordBreak: 'break-all' }}>{t.id}</span>
                      </td>
                      <td style={{ padding: '12px 14px' }}>{t.merchant}</td>
                      <td style={{ padding: '12px 14px', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                        {ugx(t.amount, t.currency || currency)}
                      </td>
                      <td style={{ padding: '12px 14px', color: 'var(--muted-foreground)' }}>{t.method}</td>
                      <td style={{ padding: '12px 14px' }}>
                        <Badge
                          variant={
                            t.status === 'Settled' || t.status === 'PAID' || t.status === 'SUCCESS'
                              ? 'default'
                              : t.status === 'Failed' || t.status === 'FAILED'
                                ? 'destructive'
                                : 'secondary'
                          }
                        >
                          {t.status}
                        </Badge>
                      </td>
                      <td style={{ padding: '12px 14px', color: 'var(--muted-foreground)', fontSize: 12, whiteSpace: 'nowrap' }}>
                        {new Date(t.date).toLocaleString([], {
                          day: 'numeric',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <div style={{ padding: '12px 22px 18px' }}>
            <PaginationBar pagination={txPagination} hideWhenEmpty={false} />
          </div>
        </div>
      </div>
    </div>
  )
}
