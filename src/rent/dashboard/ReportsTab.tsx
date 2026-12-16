import { useCallback, useEffect, useState } from 'react'
import { BarChart3, Download, FileText } from 'lucide-react'
import { rentDashboardApi } from '../api'
import { CenteredDanceLoader } from './opsShared'
import type { ReportsResponse } from '../types'
import { currentPeriod, money } from './format'
import { MonthPicker } from '../../components/ui/date-picker'
import { btnPrimaryStyle, btnSecondaryStyle, fieldLabelStyle } from './styles'
import { downloadStatementCsv, downloadStatementPdf, printStatement } from './statementExport'
import { EmptyState, errMsg, PageHeader, PropertySelect, type PropertyOption } from './opsShared'

const AGING: { key: string; label: string; color: string }[] = [
  { key: '0_30', label: '0–30 days', color: '#d97706' },
  { key: '31_60', label: '31–60 days', color: '#ea580c' },
  { key: '61_plus', label: '61+ days', color: '#dc2626' },
]

export function ReportsTab({ properties }: { properties: PropertyOption[] }) {
  const [propertyId, setPropertyId] = useState('')
  const [report, setReport] = useState<ReportsResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [period, setPeriod] = useState(currentPeriod())
  const [stmtBusy, setStmtBusy] = useState<'pdf' | 'print' | 'csv' | null>(null)
  const [stmtError, setStmtError] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      setReport(await rentDashboardApi.getReports(propertyId || undefined))
    } catch (e) {
      setError(errMsg(e, 'Could not load reports'))
    } finally {
      setLoading(false)
    }
  }, [propertyId])

  useEffect(() => { void load() }, [load])

  // Statements are per property: own picker, defaulting to the report filter or the first property.
  const [stmtPropertyId, setStmtPropertyId] = useState('')
  const statementPropertyId =
    properties.find((p) => p.id === stmtPropertyId)?.id ||
    properties.find((p) => p.id === propertyId)?.id ||
    properties[0]?.id ||
    ''

  async function downloadStatement(kind: 'pdf' | 'print' | 'csv') {
    if (!statementPropertyId) return
    setStmtBusy(kind)
    setStmtError(null)
    try {
      const s = await rentDashboardApi.getStatement(statementPropertyId, period)
      if (kind === 'pdf') await downloadStatementPdf(s)
      else if (kind === 'print') printStatement(s)
      else downloadStatementCsv(s)
    } catch (e) {
      setStmtError(errMsg(e, 'Could not generate statement'))
    } finally {
      setStmtBusy(null)
    }
  }

  const cur = report?.currency && report.currency !== 'MIXED' ? report.currency : 'UGX'
  const mixed = report?.currency === 'MIXED'

  const kpis = report
    ? [
        { label: 'Occupancy', value: `${report.occupancyPct.toFixed(1)}%`, sub: `${report.occupiedUnits}/${report.totalUnits} units`, color: 'var(--primary)' },
        { label: 'Collected (month)', value: money(report.collectedThisMonth, cur), sub: `${report.activeLeases} active leases`, color: '#059669' },
        { label: 'Overdue', value: money(report.overdueAmount, cur), sub: `${report.overdueCount} overdue · ${report.unpaidCount} open`, color: '#dc2626' },
        { label: 'Vacant', value: String(report.vacantUnits), sub: `${report.propertyCount} ${report.propertyCount === 1 ? 'property' : 'properties'}`, color: '#d97706' },
      ]
    : []

  const agingTotal = report ? AGING.reduce((s, a) => s + (report.agingBuckets?.[a.key] ?? 0), 0) : 0

  return (
    <div>
      <PageHeader
        title="Reports"
        subtitle={propertyId ? properties.find((p) => p.id === propertyId)?.name : 'Portfolio overview'}
        right={
          properties.length > 1 ? (
            <div style={{ width: 240 }}>
              <PropertySelect properties={properties} value={propertyId} onChange={setPropertyId} allLabel="All properties" />
            </div>
          ) : undefined
        }
      />

      {error && <p className="scanny-error" style={{ marginBottom: 12 }}>{error}</p>}

      {loading && !report ? (
        <CenteredDanceLoader label="Loading reports…" size={100} />
      ) : !report ? (
        <EmptyState icon={<BarChart3 size={32} />} title="No report data" hint="Add a property to start tracking performance." />
      ) : (
        <div style={{ opacity: loading ? 0.6 : 1, transition: 'opacity 0.15s' }}>
          {mixed && (
            <p style={{ margin: '0 0 10px', fontSize: 12, color: 'var(--muted-foreground)' }}>
              This portfolio spans several currencies — amounts are shown without conversion. Filter by property for exact figures.
            </p>
          )}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 10, marginBottom: 16 }}>
            {kpis.map((k) => (
              <div key={k.label} className="rounded-xl border border-border bg-card" style={{ padding: '12px 14px' }}>
                <p style={{ margin: 0, fontSize: 10, fontWeight: 600, color: 'var(--muted-foreground)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>{k.label}</p>
                <p style={{ margin: '4px 0 0', fontSize: 20, fontWeight: 800, color: k.color }}>{k.value}</p>
                <p style={{ margin: '2px 0 0', fontSize: 11, color: 'var(--muted-foreground)' }}>{k.sub}</p>
              </div>
            ))}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 14, alignItems: 'start' }}>
            {/* Aging buckets */}
            <div className="rounded-xl border border-border bg-card" style={{ padding: '16px 18px' }}>
              <p style={{ margin: 0, fontSize: 13, fontWeight: 700 }}>Overdue aging</p>
              <p style={{ margin: '2px 0 14px', fontSize: 12, color: 'var(--muted-foreground)' }}>Outstanding overdue balance by days past due</p>
              {agingTotal === 0 ? (
                <p style={{ margin: 0, fontSize: 13, color: 'var(--muted-foreground)' }}>Nothing overdue — nice.</p>
              ) : (
                <div style={{ display: 'grid', gap: 12 }}>
                  {AGING.map((a) => {
                    const v = report.agingBuckets?.[a.key] ?? 0
                    const pct = agingTotal > 0 ? (v / agingTotal) * 100 : 0
                    return (
                      <div key={a.key}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 4 }}>
                          <span style={{ fontWeight: 600 }}>{a.label}</span>
                          <span style={{ fontFamily: 'monospace', color: a.color, fontWeight: 700 }}>{money(v, cur)}</span>
                        </div>
                        <div style={{ height: 8, borderRadius: 99, background: 'var(--border)', overflow: 'hidden' }}>
                          <div style={{ height: '100%', width: `${pct}%`, background: a.color, borderRadius: 99 }} />
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>

            {/* Statement */}
            <div className="rounded-xl border border-border bg-card" style={{ padding: '16px 18px' }}>
              <p style={{ margin: 0, fontSize: 13, fontWeight: 700 }}>Monthly statement</p>
              <p style={{ margin: '2px 0 14px', fontSize: 12, color: 'var(--muted-foreground)' }}>
                Charges and payments for one property. Download as PDF or CSV, or print.
              </p>
              {properties.length > 1 && (
                <label style={{ display: 'grid', gap: 6, marginBottom: 12 }}>
                  <span style={fieldLabelStyle}>Property</span>
                  <PropertySelect
                    properties={properties}
                    value={statementPropertyId}
                    onChange={setStmtPropertyId}
                  />
                </label>
              )}
              <label style={{ display: 'grid', gap: 6, marginBottom: 12 }}>
                <span style={fieldLabelStyle}>Period</span>
                <MonthPicker
                  value={period}
                  max={currentPeriod()}
                  onChange={(v) => setPeriod(v || currentPeriod())}
                  placeholder="Select period"
                  aria-label="Statement period"
                />
              </label>
              {!statementPropertyId && (
                <p style={{ margin: '0 0 10px', fontSize: 12, color: 'var(--muted-foreground)' }}>
                  Add a property to download its statement.
                </p>
              )}
              {stmtError && <p className="scanny-error" style={{ marginBottom: 10 }}>{stmtError}</p>}
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  disabled={!statementPropertyId || stmtBusy != null}
                  onClick={() => void downloadStatement('pdf')}
                  style={{ ...btnPrimaryStyle, opacity: !statementPropertyId || stmtBusy ? 0.6 : 1 }}
                >
                  <Download size={15} /> {stmtBusy === 'pdf' ? 'Preparing…' : 'Download statement'}
                </button>
                <button
                  type="button"
                  disabled={!statementPropertyId || stmtBusy != null}
                  onClick={() => void downloadStatement('print')}
                  style={{ ...btnSecondaryStyle, opacity: !statementPropertyId || stmtBusy ? 0.6 : 1 }}
                >
                  {stmtBusy === 'print' ? 'Preparing…' : 'Print'}
                </button>
                <button
                  type="button"
                  disabled={!statementPropertyId || stmtBusy != null}
                  onClick={() => void downloadStatement('csv')}
                  style={{ ...btnSecondaryStyle, opacity: !statementPropertyId || stmtBusy ? 0.6 : 1 }}
                >
                  <FileText size={15} /> {stmtBusy === 'csv' ? 'Preparing…' : 'CSV'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
