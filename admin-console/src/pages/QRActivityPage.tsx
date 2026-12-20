import { useMemo, useState } from 'react'
import { Building2, Store } from 'lucide-react'
import { InlineSpinner } from '../components/LoadingSpinner'
import { PaginationBar } from '../components/PaginationBar'
import QRActivityChart from '../components/QRActivityChart'
import { usePagination } from '../hooks/usePagination'
import { useQrActivity } from '../hooks/usePlatform'

export default function QRActivityPage() {
  const [activeTab, setActiveTab] = useState<'restaurants' | 'properties'>('restaurants')
  const { data, loading, error } = useQrActivity()
  const summary = data?.summary
  const hourly = data?.hourly ?? []
  const topCodes = data?.topCodes ?? []
  const sortedTopCodes = useMemo(
    () =>
      [...topCodes].sort(
        (a, b) => (b.scans ?? 0) - (a.scans ?? 0) || (b.orders ?? 0) - (a.orders ?? 0),
      ),
    [topCodes],
  )
  const codesPagination = usePagination(sortedTopCodes, { initialPageSize: 10 })

  // TODO: Add rent property scan data hook
  // const { data: rentData, loading: rentLoading, error: rentError } = useRentQrActivity()

  const tabStyle = (isActive: boolean): React.CSSProperties => ({
    padding: '8px 16px',
    fontSize: 14,
    fontWeight: 600,
    border: 'none',
    background: isActive ? 'var(--primary)' : 'transparent',
    color: isActive ? 'white' : 'var(--muted-foreground)',
    borderRadius: 8,
    cursor: 'pointer',
    display: 'inline-flex',
    alignItems: 'center',
    gap: 8,
    transition: 'all 0.15s',
  })

  return (
    <>
      {error && <div style={{ padding: '12px 16px', marginBottom: 16, color: 'crimson', fontSize: 13 }}>Could not load QR activity: {error}</div>}
      {loading && (
        <div className="admin-loading-banner">
          <InlineSpinner label="Loading QR activity…" />
        </div>
      )}

      {/* Tab Navigation */}
      <div style={{ marginBottom: 24, display: 'flex', gap: 8, padding: '4px', background: 'var(--muted)', borderRadius: 10, width: 'fit-content' }}>
        <button type="button" onClick={() => setActiveTab('restaurants')} style={tabStyle(activeTab === 'restaurants')}>
          <Store size={16} />
          Restaurants
        </button>
        <button type="button" onClick={() => setActiveTab('properties')} style={tabStyle(activeTab === 'properties')}>
          <Building2 size={16} />
          Properties
        </button>
      </div>

      {activeTab === 'restaurants' ? (
        <>
          <div className="admin-metric-grid">
            {[
              { label: 'Total Scans Today', value: (summary?.totalScansToday ?? 0).toLocaleString() },
              { label: 'Unique Devices', value: (summary?.uniqueDevices ?? 0).toLocaleString() },
              { label: 'Scan → Order Rate', value: `${summary?.conversionRate ?? 0}%` },
              { label: 'Active QR Codes', value: String(summary?.activeQrCodes ?? 0) },
            ].map((c) => (
              <div key={c.label} className="admin-metric-card">
                <span className="metric-label">{c.label}</span>
                <span className="metric-value">{c.value}</span>
              </div>
            ))}
          </div>

          <div className="admin-card">
            <div className="admin-card-header">
              <div>
                <h3>QR Scans + Orders — Last 24 Hours</h3>
                <p>Track peaks to improve busy-hour performance</p>
              </div>
            </div>
            <div style={{ padding: '4px 20px 20px' }}>
              <QRActivityChart hourly={hourly} />
            </div>
          </div>

          <div className="admin-card">
            <div className="admin-card-header"><div><h3>Top QR Codes by Scans</h3><p>Estimated from order activity</p></div></div>
            <div className="admin-table-wrap">
              <table style={{ width: '100%', fontSize: 13, borderCollapse: 'collapse' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--border)' }}>
                    {['Merchant', 'QR Token', 'Scans', 'Orders', 'Conversion'].map((h) => (
                      <th key={h} style={{ padding: '8px 16px', textAlign: 'left', fontSize: 10, fontWeight: 500, letterSpacing: '0.1em', textTransform: 'uppercase', color: 'var(--muted-foreground)' }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {codesPagination.pageItems.length === 0 ? (
                    <tr><td colSpan={5} style={{ padding: 16, color: 'var(--muted-foreground)' }}>{loading ? <InlineSpinner label="Loading…" /> : 'No QR codes yet.'}</td></tr>
                  ) : codesPagination.pageItems.map((q) => (
                    <tr key={q.token} style={{ borderBottom: '1px solid var(--border)' }}>
                      <td style={{ padding: '10px 16px', fontWeight: 500 }}>{q.merchant}</td>
                      <td style={{ padding: '10px 16px', fontFamily: 'monospace', fontSize: 12, color: 'var(--muted-foreground)' }}>{q.token}</td>
                      <td style={{ padding: '10px 16px', fontFamily: 'monospace' }}>{q.scans.toLocaleString()}</td>
                      <td style={{ padding: '10px 16px', fontFamily: 'monospace' }}>{q.orders}</td>
                      <td style={{ padding: '10px 16px', color: 'var(--primary)', fontWeight: 500 }}>{q.conversion}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <PaginationBar pagination={codesPagination} hideWhenEmpty={false} />
          </div>
        </>
      ) : (
        <PropertyQRActivity />
      )}
    </>
  )
}

// Property QR Activity Component
function PropertyQRActivity() {
  const [subTab, setSubTab] = useState<'hunters' | 'payments'>('hunters')
  
  // TODO: Replace with actual data hooks
  const hunterScans = {
    totalScansToday: 0,
    uniqueDevices: 0,
    viewRate: 0,
    activeProperties: 0,
    hourly: [],
    topProperties: []
  }
  
  const paymentScans = {
    totalScansToday: 0,
    uniqueTenants: 0,
    paymentRate: 0,
    activeUnits: 0,
    hourly: [],
    topUnits: []
  }

  const subTabStyle = (isActive: boolean): React.CSSProperties => ({
    padding: '6px 12px',
    fontSize: 13,
    fontWeight: 600,
    border: 'none',
    background: isActive ? 'var(--primary)' : 'var(--muted)',
    color: isActive ? 'white' : 'var(--muted-foreground)',
    borderRadius: 6,
    cursor: 'pointer',
    transition: 'all 0.15s',
  })

  return (
    <>
      {/* Sub-tabs for Hunters vs Payments */}
      <div style={{ marginBottom: 20, display: 'flex', gap: 6, padding: '3px', background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 8, width: 'fit-content' }}>
        <button type="button" onClick={() => setSubTab('hunters')} style={subTabStyle(subTab === 'hunters')}>
          House Hunters
        </button>
        <button type="button" onClick={() => setSubTab('payments')} style={subTabStyle(subTab === 'payments')}>
          Rent Payments
        </button>
      </div>

      {subTab === 'hunters' ? (
        <>
          <div className="admin-metric-grid">
            {[
              { label: 'Total Scans Today', value: hunterScans.totalScansToday.toLocaleString() },
              { label: 'Unique Devices', value: hunterScans.uniqueDevices.toLocaleString() },
              { label: 'Scan → View Rate', value: `${hunterScans.viewRate}%` },
              { label: 'Active Properties', value: String(hunterScans.activeProperties) },
            ].map((c) => (
              <div key={c.label} className="admin-metric-card">
                <span className="metric-label">{c.label}</span>
                <span className="metric-value">{c.value}</span>
              </div>
            ))}
          </div>

          <div className="admin-card">
            <div className="admin-card-header">
              <div>
                <h3>Property QR Scans — Last 24 Hours</h3>
                <p>Track when house hunters are viewing vacant units</p>
              </div>
            </div>
            <div style={{ padding: '4px 20px 20px' }}>
              <QRActivityChart hourly={hunterScans.hourly} />
            </div>
          </div>

          <div className="admin-card">
            <div className="admin-card-header"><div><h3>Top Properties by Scans</h3><p>Most viewed vacant unit listings</p></div></div>
            <div className="admin-table-wrap">
              <table style={{ width: '100%', fontSize: 13, borderCollapse: 'collapse' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--border)' }}>
                    {['Property', 'QR Token', 'Scans', 'Views', 'Conversion'].map((h) => (
                      <th key={h} style={{ padding: '8px 16px', textAlign: 'left', fontSize: 10, fontWeight: 500, letterSpacing: '0.1em', textTransform: 'uppercase', color: 'var(--muted-foreground)' }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <tr><td colSpan={5} style={{ padding: 16, color: 'var(--muted-foreground)', textAlign: 'center' }}>No data yet — coming soon</td></tr>
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : (
        <>
          <div className="admin-metric-grid">
            {[
              { label: 'Total Scans Today', value: paymentScans.totalScansToday.toLocaleString() },
              { label: 'Unique Tenants', value: paymentScans.uniqueTenants.toLocaleString() },
              { label: 'Scan → Payment Rate', value: `${paymentScans.paymentRate}%` },
              { label: 'Active Units', value: String(paymentScans.activeUnits) },
            ].map((c) => (
              <div key={c.label} className="admin-metric-card">
                <span className="metric-label">{c.label}</span>
                <span className="metric-value">{c.value}</span>
              </div>
            ))}
          </div>

          <div className="admin-card">
            <div className="admin-card-header">
              <div>
                <h3>Rent Payment QR Scans — Last 24 Hours</h3>
                <p>Track when tenants are scanning to pay rent</p>
              </div>
            </div>
            <div style={{ padding: '4px 20px 20px' }}>
              <QRActivityChart hourly={paymentScans.hourly} />
            </div>
          </div>

          <div className="admin-card">
            <div className="admin-card-header"><div><h3>Top Units by Payment Scans</h3><p>Most active rent collection QR codes</p></div></div>
            <div className="admin-table-wrap">
              <table style={{ width: '100%', fontSize: 13, borderCollapse: 'collapse' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--border)' }}>
                    {['Property', 'Unit', 'QR Token', 'Scans', 'Payments'].map((h) => (
                      <th key={h} style={{ padding: '8px 16px', textAlign: 'left', fontSize: 10, fontWeight: 500, letterSpacing: '0.1em', textTransform: 'uppercase', color: 'var(--muted-foreground)' }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <tr><td colSpan={5} style={{ padding: 16, color: 'var(--muted-foreground)', textAlign: 'center' }}>No data yet — coming soon</td></tr>
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </>
  )
}
