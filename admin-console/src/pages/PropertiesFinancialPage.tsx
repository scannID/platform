import { useEffect, useMemo, useState } from 'react'
import { Building2 } from 'lucide-react'
import { InlineSpinner } from '../components/LoadingSpinner'
import { PaginationBar } from '../components/PaginationBar'
import { usePagination } from '../hooks/usePagination'
import { rentAdminApi } from '../api/services'
import type { RentAccountingSummary } from '../api/types'

function ugx(n: number) {
  return new Intl.NumberFormat('en-UG', { style: 'currency', currency: 'UGX', maximumFractionDigits: 0 }).format(n)
}

/**
 * Financial tracking for rent/properties module.
 * Shows rent payments, outstanding charges, and property revenue.
 */
export default function PropertiesFinancialPage() {
  const [summary, setSummary] = useState<RentAccountingSummary | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const sortedPerPropertyRevenue = useMemo(
    () =>
      [...(summary?.perPropertyRevenue ?? [])].sort(
        (a, b) =>
          (b.platformCut ?? 0) - (a.platformCut ?? 0) ||
          (b.totalCollected ?? 0) - (a.totalCollected ?? 0) ||
          a.propertyName.localeCompare(b.propertyName),
      ),
    [summary?.perPropertyRevenue],
  )
  const propPagination = usePagination(sortedPerPropertyRevenue, { initialPageSize: 10 })

  useEffect(() => {
    rentAdminApi.getAccounting()
      .then(setSummary)
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load'))
      .finally(() => setLoading(false))
  }, [])

  if (loading) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', padding: '60px 0' }}>
        <InlineSpinner label="Loading properties financials…" />
      </div>
    )
  }

  if (error) {
    return (
      <div className="admin-card" style={{ padding: 40, textAlign: 'center' }}>
        <p style={{ color: 'var(--destructive)', fontSize: 14, margin: 0 }}>{error}</p>
      </div>
    )
  }

  if (!summary) {
    return (
      <div className="admin-card" style={{ padding: 40, textAlign: 'center' }}>
        <p style={{ color: 'var(--muted-foreground)', fontSize: 13 }}>No data available</p>
      </div>
    )
  }

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 24 }}>
        <div style={{ 
          width: 40, height: 40, borderRadius: 12, 
          background: 'oklch(0.95 0.05 30 / 0.5)', 
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          color: 'oklch(0.5 0.15 30)'
        }}>
          <Building2 size={20} />
        </div>
        <div>
          <h1 style={{ margin: 0, fontSize: 20, fontWeight: 700 }}>Properties Financials</h1>
          <p style={{ margin: '2px 0 0', fontSize: 13, color: 'var(--muted-foreground)' }}>
            Rent payments and property revenue tracking
          </p>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 16, marginBottom: 24 }}>
        <div className="admin-metric-card" style={{ borderTop: '3px solid var(--chart-1)' }}>
          <span className="metric-label">Total Rent Collected</span>
          <span className="metric-value">{ugx(summary.totalCollectedAllTime)}</span>
          <span className="metric-sub">All time · {summary.totalPayments} payments</span>
        </div>
        <div className="admin-metric-card" style={{ borderTop: '3px solid var(--chart-2)' }}>
          <span className="metric-label">This Month Rent</span>
          <span className="metric-value">{ugx(summary.collectedThisMonth)}</span>
          <span className="metric-sub">Cash received · {summary.currentPeriod}</span>
        </div>
        <div className="admin-metric-card" style={{ borderTop: '3px solid #16a34a' }}>
          <span className="metric-label">Koddly Platform Cut</span>
          <span className="metric-value" style={{ color: '#16a34a' }}>{ugx(summary.platformCutAllTime ?? 0)}</span>
          <span className="metric-sub">This month: {ugx(summary.platformCutThisMonth ?? 0)}</span>
        </div>
        <div className="admin-metric-card" style={{ borderTop: '3px solid var(--chart-3)' }}>
          <span className="metric-label">Manager Cuts</span>
          <span className="metric-value">{ugx(summary.managementCutAllTime ?? 0)}</span>
          <span className="metric-sub">{summary.totalProperties} properties · {summary.activeTenants} tenants</span>
        </div>
      </div>

      <div className="admin-card">
        <div className="admin-card-header">
          <h3>Summary</h3>
          <p>Rent accounting overview</p>
        </div>
        <div style={{ padding: '0 20px 16px' }}>
          <div style={{ display: 'grid', gap: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 0', borderBottom: '1px solid var(--border)' }}>
              <span style={{ fontSize: 13, color: 'var(--muted-foreground)' }}>Cash received this month</span>
              <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--primary)' }}>
                {ugx(summary.collectedThisMonth)}
              </span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 0', borderBottom: '1px solid var(--border)' }}>
              <span style={{ fontSize: 13, color: 'var(--muted-foreground)' }}>Cash received last month</span>
              <span style={{ fontSize: 14, fontWeight: 600 }}>
                {ugx(summary.collectedLastMonth)}
              </span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 0', borderBottom: '1px solid var(--border)' }}>
              <span style={{ fontSize: 13, color: 'var(--muted-foreground)' }}>Total payments</span>
              <span style={{ fontSize: 14, fontWeight: 600 }}>{summary.totalPayments}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 0', borderBottom: '1px solid var(--border)' }}>
              <span style={{ fontSize: 13, color: 'var(--muted-foreground)' }}>Overdue charges</span>
              <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--destructive)' }}>
                {ugx(summary.overdueCharges)}
              </span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 0' }}>
              <span style={{ fontSize: 13, color: 'var(--muted-foreground)' }}>Unpaid charges</span>
              <span style={{ fontSize: 14, fontWeight: 600 }}>
                {ugx(summary.unpaidCharges)}
              </span>
            </div>
          </div>
        </div>
      </div>

      {sortedPerPropertyRevenue.length > 0 && (
        <div className="admin-card" style={{ marginTop: 20 }}>
          <div className="admin-card-header">
            <h3>Per-Property Revenue &amp; Koddly Cut</h3>
            <p>Gross rent collected, manager fee %, Koddly share %, and deducted platform revenue</p>
          </div>
          <div className="admin-table-wrap">
            <table style={{ width: '100%', fontSize: 13, borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid var(--border)' }}>
                  {['Property', 'Mgmt %', 'Koddly Share %', 'Gross Rent', 'Manager Cut', 'Koddly Revenue'].map((h) => (
                    <th key={h} style={{ padding: '8px 16px', textAlign: 'left', fontSize: 10, fontWeight: 600, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--muted-foreground)' }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {propPagination.pageItems.map((row) => (
                  <tr key={row.propertyId} style={{ borderBottom: '1px solid var(--border)' }}>
                    <td style={{ padding: '10px 16px', fontWeight: 600 }}>{row.propertyName}</td>
                    <td style={{ padding: '10px 16px', fontFamily: 'monospace' }}>{row.managementFeePercent ?? 0}%</td>
                    <td style={{ padding: '10px 16px', fontFamily: 'monospace' }}>{row.platformSharePercent ?? 0}%</td>
                    <td style={{ padding: '10px 16px', fontFamily: 'monospace' }}>{ugx(row.totalCollected)}</td>
                    <td style={{ padding: '10px 16px', fontFamily: 'monospace' }}>{ugx(row.managementCut ?? 0)}</td>
                    <td style={{ padding: '10px 16px', fontFamily: 'monospace', fontWeight: 700, color: '#16a34a' }}>{ugx(row.platformCut ?? 0)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <PaginationBar pagination={propPagination} hideWhenEmpty={false} />
        </div>
      )}
    </div>
  )
}
