import { useCallback, useEffect, useMemo, useState } from 'react'
import { Building2, Coins, CreditCard, RefreshCw, Store, TrendingUp } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { InlineSpinner } from '../components/LoadingSpinner'
import { PaginationBar } from '../components/PaginationBar'
import { usePagination } from '../hooks/usePagination'
import { accountingApi, rentAdminApi, revenueApi } from '../api/services'
import type {
  AccountingDashboard,
  CashCollectionsResponse,
  RentAccountingSummary,
  RevenueOverview,
} from '../api/types'

function ugx(amount: number, currency = 'UGX') {
  return new Intl.NumberFormat('en-UG', {
    style: 'currency',
    currency,
    maximumFractionDigits: 0,
  }).format(amount || 0)
}

function pctLabel(part: number, whole: number) {
  if (!whole || whole <= 0) return '0.0%'
  return `${((part / whole) * 100).toFixed(1)}%`
}

/**
 * Unified Platform Revenue page — shows how much money the Koddly platform itself
 * has earned across all modules (Restaurants MoMo fees, Restaurant cash cuts,
 * Properties/Rent platform fees, and verified double-entry ledger revenue).
 */
export default function PlatformRevenuePage() {
  const [restaurantRev, setRestaurantRev] = useState<RevenueOverview | null>(null)
  const [cashCollections, setCashCollections] = useState<CashCollectionsResponse | null>(null)
  const [rentSummary, setRentSummary] = useState<RentAccountingSummary | null>(null)
  const [ledgerDash, setLedgerDash] = useState<AccountingDashboard | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [revRes, cashRes, rentRes, ledgerRes] = await Promise.allSettled([
        revenueApi.getOverview(),
        revenueApi.getCashCollections(),
        rentAdminApi.getAccounting(),
        accountingApi.getDashboard(),
      ])

      if (revRes.status === 'fulfilled') setRestaurantRev(revRes.value)
      if (cashRes.status === 'fulfilled') setCashCollections(cashRes.value)
      if (rentRes.status === 'fulfilled') setRentSummary(rentRes.value)
      if (ledgerRes.status === 'fulfilled') setLedgerDash(ledgerRes.value)

      const allFailed =
        revRes.status === 'rejected' &&
        cashRes.status === 'rejected' &&
        rentRes.status === 'rejected' &&
        ledgerRes.status === 'rejected'
      if (allFailed) {
        setError('Could not load platform revenue data.')
      }
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const currency = restaurantRev?.currentMonth.currency || 'UGX'

  // Koddly's actual platform earnings (separate from merchant GMV & landlord rent)
  const restaurantMomoFeesMtd = restaurantRev?.currentMonth.platformFees ?? 0
  const restaurantCashCut = cashCollections?.grandKoddlyCut ?? 0
  const restaurantTotalPlatformEarnings = restaurantMomoFeesMtd + restaurantCashCut

  const propertiesCutMtd = rentSummary?.platformCutThisMonth ?? 0
  const propertiesCutLastMonth = rentSummary?.platformCutLastMonth ?? 0
  const propertiesCutAllTime = rentSummary?.platformCutAllTime ?? 0

  const totalPlatformEarningsMtd = restaurantTotalPlatformEarnings + propertiesCutMtd
  const psoFeesMtd = restaurantRev?.currentMonth.psoFees ?? 0

  // Gross volume processed through Koddly
  const restaurantGmvMtd = restaurantRev?.currentMonth.merchantGmv ?? 0
  const restaurantCashGross = cashCollections?.grandTotalCash ?? 0
  const rentCollectedMtd = rentSummary?.collectedThisMonth ?? 0
  const totalVolumeProcessedMtd = restaurantGmvMtd + restaurantCashGross + rentCollectedMtd

  const takeRatePct =
    totalVolumeProcessedMtd > 0
      ? ((totalPlatformEarningsMtd / totalVolumeProcessedMtd) * 100).toFixed(2)
      : '0.00'

  const streams = useMemo(() => {
    const items = [
      {
        label: 'Restaurants — MoMo platform fees (MTD)',
        amount: restaurantMomoFeesMtd,
        color: 'var(--chart-1)',
        sub: `${restaurantRev?.currentMonth.transactions ?? 0} MoMo transactions`,
      },
      {
        label: 'Restaurants — Cash order Koddly cut',
        amount: restaurantCashCut,
        color: 'var(--chart-2)',
        sub: `${cashCollections?.rows.length ?? 0} merchants with cash orders`,
      },
      {
        label: 'Properties — Rent platform cut (MTD)',
        amount: propertiesCutMtd,
        color: 'var(--chart-3)',
        sub: `All-time: ${ugx(propertiesCutAllTime, currency)} · Last mo: ${ugx(propertiesCutLastMonth, currency)}`,
      },
    ]
    return items
  }, [
    restaurantMomoFeesMtd,
    restaurantCashCut,
    propertiesCutMtd,
    propertiesCutAllTime,
    propertiesCutLastMonth,
    restaurantRev?.currentMonth.transactions,
    cashCollections?.rows.length,
    currency,
  ])

  const sortedProperties = useMemo(
    () =>
      [...(rentSummary?.perPropertyRevenue ?? [])]
        .filter((p) => (p.platformCut ?? 0) > 0 || (p.totalCollected ?? 0) > 0)
        .sort((a, b) => (b.platformCut ?? 0) - (a.platformCut ?? 0)),
    [rentSummary?.perPropertyRevenue],
  )
  const propPagination = usePagination(sortedProperties, { initialPageSize: 8 })

  const sortedCashMerchants = useMemo(
    () => [...(cashCollections?.rows ?? [])].sort((a, b) => (b.koddlyCut ?? 0) - (a.koddlyCut ?? 0)),
    [cashCollections?.rows],
  )

  if (loading && !restaurantRev && !rentSummary && !cashCollections) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', padding: '60px 0' }}>
        <InlineSpinner label="Loading platform revenue…" />
      </div>
    )
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24, paddingBottom: 16 }}>
      {/* Header row */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div
            style={{
              width: 40,
              height: 40,
              borderRadius: 12,
              background: 'color-mix(in srgb, var(--primary) 14%, transparent)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'var(--primary)',
            }}
          >
            <Coins size={20} />
          </div>
          <div>
            <h1 style={{ margin: 0, fontSize: 20, fontWeight: 700 }}>Platform Revenue</h1>
            <p style={{ margin: '2px 0 0', fontSize: 13, color: 'var(--muted-foreground)' }}>
              Money Koddly has made across Restaurants &amp; Properties (excludes merchant payouts &amp; landlord rent).
            </p>
          </div>
        </div>
        <Button variant="outline" size="sm" onClick={() => void load()} disabled={loading}>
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

      {/* Top KPI Cards */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
          gap: 16,
        }}
      >
        <div className="admin-metric-card" style={{ borderTop: '3px solid var(--chart-1)' }}>
          <span className="metric-label">Platform Earnings (MTD)</span>
          <span className="metric-value">{ugx(totalPlatformEarningsMtd, currency)}</span>
          <span className="metric-sub" style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <TrendingUp size={11} />
            {takeRatePct}% effective take-rate on volume
          </span>
        </div>

        <div className="admin-metric-card" style={{ borderTop: '3px solid var(--chart-2)' }}>
          <span className="metric-label">Restaurants Cut (MTD)</span>
          <span className="metric-value">{ugx(restaurantTotalPlatformEarnings, currency)}</span>
          <span className="metric-sub">
            MoMo {ugx(restaurantMomoFeesMtd, currency)} · Cash {ugx(restaurantCashCut, currency)}
          </span>
        </div>

        <div className="admin-metric-card" style={{ borderTop: '3px solid var(--chart-3)' }}>
          <span className="metric-label">Properties Cut (MTD)</span>
          <span className="metric-value">{ugx(propertiesCutMtd, currency)}</span>
          <span className="metric-sub">All-time: {ugx(propertiesCutAllTime, currency)}</span>
        </div>

        <div className="admin-metric-card" style={{ borderTop: '3px solid var(--chart-4)' }}>
          <span className="metric-label">Gross Volume Processed (MTD)</span>
          <span className="metric-value">{ugx(totalVolumeProcessedMtd, currency)}</span>
          <span className="metric-sub">Merchant GMV + Rent collected</span>
        </div>

        <div className="admin-metric-card" style={{ borderTop: '3px solid var(--border)' }}>
          <span className="metric-label">PSO Provider Fees (MTD)</span>
          <span className="metric-value">{ugx(psoFeesMtd, currency)}</span>
          <span className="metric-sub">Paid to payment gateways</span>
        </div>
      </div>

      {/* Revenue Streams Breakdown + Ledger Verification */}
      <div className="admin-two-col">
        <div className="admin-card">
          <div className="admin-card-header">
            <div>
              <h3>Earnings by Revenue Stream</h3>
              <p>Share of Koddly platform income (MTD)</p>
            </div>
          </div>
          <div style={{ padding: '16px 20px', display: 'flex', flexDirection: 'column', gap: 16 }}>
            {streams.map((s) => {
              const share =
                totalPlatformEarningsMtd > 0
                  ? Math.min(100, (s.amount / totalPlatformEarningsMtd) * 100)
                  : 0
              return (
                <div key={s.label}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4, fontSize: 13 }}>
                    <span style={{ fontWeight: 500, color: 'var(--foreground)' }}>{s.label}</span>
                    <span style={{ fontWeight: 600, color: 'var(--foreground)' }}>
                      {ugx(s.amount, currency)}{' '}
                      <span style={{ fontWeight: 400, color: 'var(--muted-foreground)', fontSize: 11 }}>
                        ({pctLabel(s.amount, totalPlatformEarningsMtd)})
                      </span>
                    </span>
                  </div>
                  <div style={{ height: 7, background: 'var(--muted)', borderRadius: 4, overflow: 'hidden' }}>
                    <div
                      style={{
                        height: '100%',
                        width: `${share}%`,
                        background: s.color,
                        borderRadius: 4,
                        transition: 'width 250ms ease',
                      }}
                    />
                  </div>
                  <p style={{ margin: '4px 0 0', fontSize: 11, color: 'var(--muted-foreground)' }}>{s.sub}</p>
                </div>
              )
            })}
          </div>
        </div>

        <div className="admin-card">
          <div className="admin-card-header">
            <div>
              <h3>Double-Entry Ledger Revenue</h3>
              <p>
                Period: {ledgerDash?.currentPeriod || 'Current'} ·{' '}
                <Badge variant="secondary" className="text-[10px]">
                  {ledgerDash?.periodStatus || 'OPEN'}
                </Badge>
              </p>
            </div>
          </div>
          <div style={{ padding: '16px 20px', display: 'flex', flexDirection: 'column', gap: 12 }}>
            {(ledgerDash?.revenueByModule ?? []).length === 0 ? (
              <p style={{ margin: 0, fontSize: 13, color: 'var(--muted-foreground)' }}>
                No posted ledger revenue entries yet for this period.
              </p>
            ) : (
              ledgerDash!.revenueByModule.map((row) => (
                <div
                  key={row.module}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '10px 12px',
                    borderRadius: 8,
                    border: '1px solid var(--border)',
                    background: 'var(--muted)',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <CreditCard size={14} style={{ color: 'var(--muted-foreground)' }} />
                    <span style={{ fontSize: 13, fontWeight: 600 }}>{row.module}</span>
                  </div>
                  <strong style={{ fontSize: 14 }}>{ugx(row.revenue, currency)}</strong>
                </div>
              ))
            )}
            {(ledgerDash?.pendingFailures ?? 0) > 0 && (
              <p style={{ margin: '4px 0 0', fontSize: 12, color: 'var(--destructive)' }}>
                {ledgerDash!.pendingFailures} pending accounting posting failure(s) — check Accounting → Ledger.
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Restaurant Cash Cuts Table */}
      <div className="admin-card">
        <div className="admin-card-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Store size={16} />
            <div>
              <h3>Restaurant Cash Platform Cut by Merchant</h3>
              <p>Platform fees owed from merchant cash collections</p>
            </div>
          </div>
        </div>
        <div className="admin-table-wrap">
          {sortedCashMerchants.length === 0 ? (
            <p style={{ padding: '20px', margin: 0, fontSize: 13, color: 'var(--muted-foreground)' }}>
              No restaurant cash collections recorded yet.
            </p>
          ) : (
            <table style={{ width: '100%', fontSize: 13, borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid var(--border)' }}>
                  {['Merchant', 'Cash Orders', 'Gross Cash', 'Platform Cut'].map((h) => (
                    <th
                      key={h}
                      style={{
                        padding: '10px 16px',
                        textAlign: h === 'Merchant' ? 'left' : 'right',
                        fontSize: 10,
                        fontWeight: 600,
                        letterSpacing: '0.08em',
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
                {sortedCashMerchants.map((row) => (
                  <tr key={row.merchantId} style={{ borderBottom: '1px solid var(--border)' }}>
                    <td style={{ padding: '10px 16px', fontWeight: 500 }}>{row.merchantName}</td>
                    <td style={{ padding: '10px 16px', textAlign: 'right', color: 'var(--muted-foreground)' }}>
                      {row.orderCount}
                    </td>
                    <td style={{ padding: '10px 16px', textAlign: 'right' }}>
                      {ugx(row.totalCash, row.currency || currency)}
                    </td>
                    <td style={{ padding: '10px 16px', textAlign: 'right', fontWeight: 600, color: '#16a34a' }}>
                      {ugx(row.koddlyCut, row.currency || currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Properties Platform Cut Table */}
      <div className="admin-card">
        <div className="admin-card-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Building2 size={16} />
            <div>
              <h3>Properties Platform Cut by Building</h3>
              <p>Platform fees earned per rent property</p>
            </div>
          </div>
        </div>
        <div className="admin-table-wrap">
          {sortedProperties.length === 0 ? (
            <p style={{ padding: '20px', margin: 0, fontSize: 13, color: 'var(--muted-foreground)' }}>
              No property fee revenue recorded yet.
            </p>
          ) : (
            <>
              <table style={{ width: '100%', fontSize: 13, borderCollapse: 'collapse' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--border)' }}>
                    {['Property', 'Rent Collected', 'Management Cut', 'Platform Cut'].map((h) => (
                      <th
                        key={h}
                        style={{
                          padding: '10px 16px',
                          textAlign: h === 'Property' ? 'left' : 'right',
                          fontSize: 10,
                          fontWeight: 600,
                          letterSpacing: '0.08em',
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
                  {propPagination.pageItems.map((prop) => (
                    <tr key={prop.propertyId} style={{ borderBottom: '1px solid var(--border)' }}>
                      <td style={{ padding: '10px 16px', fontWeight: 500 }}>{prop.propertyName}</td>
                      <td style={{ padding: '10px 16px', textAlign: 'right' }}>
                        {ugx(prop.totalCollected, currency)}
                      </td>
                      <td style={{ padding: '10px 16px', textAlign: 'right', color: 'var(--muted-foreground)' }}>
                        {ugx(prop.managementCut ?? 0, currency)}
                      </td>
                      <td style={{ padding: '10px 16px', textAlign: 'right', fontWeight: 600, color: '#16a34a' }}>
                        {ugx(prop.platformCut ?? 0, currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <PaginationBar pagination={propPagination} />
            </>
          )}
        </div>
      </div>
    </div>
  )
}
