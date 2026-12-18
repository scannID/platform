import { type FormEvent, useCallback, useEffect, useMemo, useState } from 'react'
import { Building2, ChevronDown, ChevronRight } from 'lucide-react'
import { rentDashboardApi } from '../api'
import type { PropertyAccountingEntry, PropertyAccountingSummary } from '../types'
import { money } from './format'
import {
  btnPrimaryStyle,
  btnSecondaryStyle,
  fieldInputStyle,
  fieldLabelStyle,
  fieldSelectStyle,
  fieldSelectWrapStyle,
  selectChevronStyle,
} from './styles'
import { PaginationBar } from '../../components/PaginationBar'
import { AttachmentList } from '../../components/AttachmentList'
import { usePagination } from '../../hooks/usePagination'
import { CenteredDanceLoader, EmptyState, errMsg, ModalShell, PageHeader, PropertySelect, smallBtnStyle, type PropertyOption } from './opsShared'

export function AccountingTab({
  properties,
  portfolioRoles,
}: {
  properties: PropertyOption[]
  /** propertyId → access role */
  portfolioRoles?: Record<string, string>
}) {
  const [propertyId, setPropertyId] = useState(() => properties[0]?.id ?? '')
  const [summary, setSummary] = useState<PropertyAccountingSummary | null>(null)
  const [entries, setEntries] = useState<PropertyAccountingEntry[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [range, setRange] = useState<'month' | 'all'>('month')
  const [expenseAmount, setExpenseAmount] = useState('')
  const [expenseCategory, setExpenseCategory] = useState('Maintenance')
  const [expenseNote, setExpenseNote] = useState('')
  const [expenseBusy, setExpenseBusy] = useState(false)
  const [expenseErr, setExpenseErr] = useState<string | null>(null)
  const [expenseDocs, setExpenseDocs] = useState<PropertyAccountingEntry | null>(null)
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({})

  useEffect(() => {
    if (properties.length === 0) return
    const stillValid = properties.some((p) => p.id === propertyId)
    if (!propertyId || !stillValid) setPropertyId(properties[0].id)
  }, [properties, propertyId])

  const role = portfolioRoles?.[propertyId] ?? 'OWNER_MANAGER'
  const canManage = role === 'MANAGER' || role === 'OWNER_MANAGER'
  const currency = summary?.currency ?? 'UGX'

  const load = useCallback(async () => {
    if (!propertyId) {
      setSummary(null)
      setEntries([])
      return
    }
    setLoading(true)
    setError(null)
    try {
      const now = new Date()
      const from =
        range === 'month'
          ? `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`
          : undefined
      const to = range === 'month' ? now.toISOString().slice(0, 10) : undefined
      const [sum, ledger] = await Promise.all([
        rentDashboardApi.getAccountingSummary(propertyId, from, to),
        rentDashboardApi.getAccountingLedger(propertyId, { from, to, page: 0, size: 50 }),
      ])
      setSummary(sum)
      setEntries(ledger.entries ?? [])
    } catch (e) {
      setError(errMsg(e, 'Could not load accounting'))
      setSummary(null)
      setEntries([])
    } finally {
      setLoading(false)
    }
  }, [propertyId, range])

  useEffect(() => {
    void load()
  }, [load])

  const ledgerItems = useMemo(() => {
    type LedgerItem =
      | { kind: 'single'; key: string; row: PropertyAccountingEntry }
      | {
          kind: 'group'
          key: string
          unitNumber: string | null
          tenantLabel: string
          dateLabel: string
          totalAmount: number
          periodRange: string
          rows: PropertyAccountingEntry[]
        }

    const cleanTenant = (label: string) => label.replace(/^Rent collected\s*·\s*/i, '').trim() || label
    const dayKey = (iso: string | null | undefined) => (iso ? iso.slice(0, 10) : '')
    const fmtDate = (iso: string | null | undefined) =>
      iso ? new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : ''

    const groups = new Map<string, PropertyAccountingEntry[]>()
    const order: { key: string; single?: PropertyAccountingEntry }[] = []

    for (const row of entries) {
      if (row.type !== 'RENT') {
        order.push({ key: row.id, single: row })
        continue
      }
      const gKey = `RENT|${row.unitNumber ?? ''}|${row.label}|${dayKey(row.createdAt)}`
      const existing = groups.get(gKey)
      if (existing) {
        existing.push(row)
      } else {
        groups.set(gKey, [row])
        order.push({ key: gKey })
      }
    }

    const result: LedgerItem[] = []
    for (const item of order) {
      if (item.single) {
        result.push({ kind: 'single', key: item.key, row: item.single })
        continue
      }
      const rows = groups.get(item.key) ?? []
      if (rows.length <= 1) {
        if (rows[0]) result.push({ kind: 'single', key: rows[0].id, row: rows[0] })
        continue
      }
      const periods = rows.map((r) => r.note).filter((n): n is string => Boolean(n)).sort()
      const periodRange =
        periods.length >= 2
          ? `${periods[0]} – ${periods[periods.length - 1]}`
          : periods[0] ?? ''
      result.push({
        kind: 'group',
        key: item.key,
        unitNumber: rows[0].unitNumber ?? null,
        tenantLabel: cleanTenant(rows[0].label),
        dateLabel: fmtDate(rows[0].createdAt),
        totalAmount: rows.reduce((sum, r) => sum + r.amount, 0),
        periodRange,
        rows,
      })
    }
    return result
  }, [entries])

  const entriesPg = usePagination(ledgerItems, {
    initialPageSize: 10,
    resetKey: `${propertyId}|${range}|${ledgerItems.length}`,
  })

  async function handleAddExpense(e: FormEvent) {
    e.preventDefault()
    if (!propertyId) return
    setExpenseErr(null)
    const amt = Math.round(Number(expenseAmount))
    if (!amt || amt < 1) {
      setExpenseErr('Enter an amount of at least 1')
      return
    }
    setExpenseBusy(true)
    try {
      await rentDashboardApi.createExpense(propertyId, {
        amount: amt,
        category: expenseCategory.trim() || 'Other',
        note: expenseNote.trim() || undefined,
      })
      setExpenseAmount('')
      setExpenseNote('')
      await load()
    } catch (err) {
      setExpenseErr(err instanceof Error ? err.message : 'Could not save expense')
    } finally {
      setExpenseBusy(false)
    }
  }

  if (properties.length === 0) {
    return (
      <EmptyState
        icon={<Building2 size={36} />}
        title="No properties yet"
        hint="Add a property first, then track rent collected and expenses here."
      />
    )
  }

  return (
    <div>
      <PageHeader
        title="Accounting"
        subtitle="Rent collected, deposits, and expenses by property"
        right={
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <div style={{ width: 240 }}>
              <PropertySelect properties={properties} value={propertyId} onChange={setPropertyId} />
            </div>
            <button type="button" onClick={() => setRange('month')} style={range === 'month' ? btnPrimaryStyle : btnSecondaryStyle}>
              This month
            </button>
            <button type="button" onClick={() => setRange('all')} style={range === 'all' ? btnPrimaryStyle : btnSecondaryStyle}>
              All time
            </button>
          </div>
        }
      />

      {loading && !summary && <CenteredDanceLoader label="Loading accounting…" size={90} />}
      {error && <p className="scanny-error" style={{ marginBottom: 12 }}>{error}</p>}

      {summary && (
        <div style={{ display: 'grid', gap: 16 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10 }}>
            {[
              { label: 'Rent collected', value: money(summary.rentCollected, currency), hint: `${summary.paymentCount} payments` },
              { label: 'Outstanding', value: money(summary.outstanding, currency), hint: `Late ${money(summary.overdueOutstanding, currency)}` },
              { label: 'Deposits held', value: money(summary.depositsHeld, currency), hint: `Refunded ${money(summary.depositsRefunded, currency)}` },
              { label: 'Expenses', value: money(summary.expenses, currency), hint: `${summary.expenseCount} logged` },
              { label: 'Net cash', value: money(summary.netCash, currency), hint: 'Collected − expenses' },
            ].map((card) => (
              <div key={card.label} style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 10, padding: '12px 14px' }}>
                <p style={{ margin: 0, fontSize: 11, color: 'var(--muted-foreground)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em' }}>{card.label}</p>
                <p style={{ margin: '6px 0 0', fontSize: 18, fontWeight: 800 }}>{card.value}</p>
                <p style={{ margin: '4px 0 0', fontSize: 11, color: 'var(--muted-foreground)' }}>{card.hint}</p>
              </div>
            ))}
          </div>

          {((summary.managementFeePercent ?? 0) > 0 || (summary.managementCut ?? 0) > 0) && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10 }}>
              {[
                {
                  label: `Management cut (${summary.managementFeePercent ?? 0}%)`,
                  value: money(summary.managementCut ?? 0, currency),
                  hint: 'Gross cut from rent collected',
                  accent: undefined,
                },
                {
                  label: `Koddly deduction (${summary.platformSharePercent ?? 0}%)`,
                  value: `−${money(summary.platformCut ?? 0, currency)}`,
                  hint: 'Platform share of your cut',
                  accent: 'var(--destructive, #dc2626)',
                },
                {
                  label: 'Net to you',
                  value: money(summary.netManagerCut ?? 0, currency),
                  hint: 'Management cut − Koddly share',
                  accent: '#059669',
                },
              ].map((card) => (
                <div key={card.label} style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 10, padding: '12px 14px' }}>
                  <p style={{ margin: 0, fontSize: 11, color: 'var(--muted-foreground)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em' }}>{card.label}</p>
                  <p style={{ margin: '6px 0 0', fontSize: 18, fontWeight: 800, color: card.accent }}>{card.value}</p>
                  <p style={{ margin: '4px 0 0', fontSize: 11, color: 'var(--muted-foreground)' }}>{card.hint}</p>
                </div>
              ))}
            </div>
          )}

          {canManage && (
            <form onSubmit={handleAddExpense} style={{ display: 'grid', gap: 10, border: '1px solid var(--border)', borderRadius: 10, padding: 14, background: 'var(--card)' }}>
              <p style={{ margin: 0, fontSize: 13, fontWeight: 700 }}>Log expense</p>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 10 }}>
                <label style={{ display: 'grid', gap: 4 }}>
                  <span style={fieldLabelStyle}>Amount</span>
                  <input className="scanny-input" type="number" min={1} value={expenseAmount} onChange={(e) => setExpenseAmount(e.target.value)} style={fieldInputStyle} disabled={expenseBusy} />
                </label>
                <label style={{ display: 'grid', gap: 4 }}>
                  <span style={fieldLabelStyle}>Category</span>
                  <div style={fieldSelectWrapStyle}>
                    <select value={expenseCategory} onChange={(e) => setExpenseCategory(e.target.value)} style={fieldSelectStyle} disabled={expenseBusy}>
                      <option>Maintenance</option>
                      <option>Utilities</option>
                      <option>Supplies</option>
                      <option>Security</option>
                      <option>Other</option>
                    </select>
                    <ChevronDown size={16} aria-hidden="true" style={selectChevronStyle} />
                  </div>
                </label>
                <label style={{ display: 'grid', gap: 4 }}>
                  <span style={fieldLabelStyle}>Note</span>
                  <input className="scanny-input" value={expenseNote} onChange={(e) => setExpenseNote(e.target.value)} style={fieldInputStyle} placeholder="Optional" disabled={expenseBusy} />
                </label>
              </div>
              {expenseErr && <p className="scanny-error" style={{ margin: 0 }}>{expenseErr}</p>}
              <button type="submit" disabled={expenseBusy} style={{ ...btnSecondaryStyle, justifySelf: 'start' }}>
                {expenseBusy ? 'Saving…' : 'Add expense'}
              </button>
            </form>
          )}

          <div style={{ border: '1px solid var(--border)', borderRadius: 10, overflow: 'hidden', background: 'var(--card)' }}>
            <div style={{ padding: '10px 14px', borderBottom: '1px solid var(--border)', fontSize: 13, fontWeight: 700 }}>
              Ledger
            </div>
            {entries.length === 0 ? (
              <div style={{ padding: 18 }}>
                <p style={{ margin: 0, fontSize: 13, fontWeight: 600 }}>No money movement yet</p>
                <p style={{ margin: '6px 0 0', fontSize: 12, color: 'var(--muted-foreground)', lineHeight: 1.45 }}>
                  Rent collected and expenses will show here. Assign a tenant and take payment, or log an expense above.
                </p>
              </div>
            ) : (
              <div style={{ display: 'grid' }}>
                {entriesPg.pageItems.map((item) => {
                  if (item.kind === 'group') {
                    const isOpen = Boolean(expandedGroups[item.key])
                    return (
                      <div key={item.key} style={{ borderTop: '1px solid var(--border)' }}>
                        <button
                          type="button"
                          onClick={() => setExpandedGroups((prev) => ({ ...prev, [item.key]: !prev[item.key] }))}
                          style={{
                            width: '100%',
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            gap: 12,
                            padding: '10px 14px',
                            fontSize: 12,
                            background: 'transparent',
                            border: 'none',
                            textAlign: 'left',
                            cursor: 'pointer',
                            color: 'inherit',
                          }}
                        >
                          <div style={{ minWidth: 0, display: 'flex', alignItems: 'flex-start', gap: 8 }}>
                            <span style={{ marginTop: 2, color: 'var(--muted-foreground)', display: 'inline-flex' }}>
                              {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                            </span>
                            <div style={{ minWidth: 0 }}>
                              <div style={{ fontWeight: 700 }}>
                                Rent in{item.unitNumber ? ` · Unit ${item.unitNumber}` : ''}
                                <span
                                  style={{
                                    marginLeft: 6,
                                    fontSize: 10,
                                    fontWeight: 600,
                                    padding: '1px 6px',
                                    borderRadius: 999,
                                    background: 'var(--muted)',
                                    color: 'var(--muted-foreground)',
                                  }}
                                >
                                  {item.rows.length} months
                                </span>
                              </div>
                              <div style={{ color: 'var(--muted-foreground)', marginTop: 2 }}>
                                {item.tenantLabel}
                                {item.periodRange ? ` · ${item.periodRange}` : ''}
                                {item.dateLabel ? ` · ${item.dateLabel}` : ''}
                              </div>
                            </div>
                          </div>
                          <strong style={{ color: '#059669', whiteSpace: 'nowrap' }}>
                            +{money(item.totalAmount, currency)}
                          </strong>
                        </button>
                        {isOpen && (
                          <div style={{ background: 'var(--muted)', padding: '4px 14px 8px 36px', display: 'grid', gap: 4 }}>
                            {item.rows.map((sub) => (
                              <div
                                key={sub.id}
                                style={{
                                  display: 'flex',
                                  justifyContent: 'space-between',
                                  gap: 12,
                                  fontSize: 11,
                                  color: 'var(--muted-foreground)',
                                  padding: '3px 0',
                                }}
                              >
                                <span>{sub.note || 'Rent period'}</span>
                                <span style={{ fontWeight: 600, color: '#059669', whiteSpace: 'nowrap' }}>
                                  +{money(sub.amount, currency)}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )
                  }

                  const row = item.row
                  const displayLabel =
                    row.type === 'RENT'
                      ? row.label.replace(/^Rent collected\s*·\s*/i, '').trim() || row.label
                      : row.label
                  return (
                    <div
                      key={row.id}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        gap: 12,
                        padding: '10px 14px',
                        borderTop: '1px solid var(--border)',
                        fontSize: 12,
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 700 }}>
                          {row.type === 'EXPENSE' ? 'Expense' : 'Rent in'}
                          {row.unitNumber ? ` · Unit ${row.unitNumber}` : ''}
                        </div>
                        <div style={{ color: 'var(--muted-foreground)', marginTop: 2 }}>
                          {displayLabel}
                          {row.note ? ` · ${row.note}` : ''}
                          {row.createdAt
                            ? ` · ${new Date(row.createdAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}`
                            : ''}
                        </div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        {row.type === 'EXPENSE' && (
                          <button
                            type="button"
                            style={smallBtnStyle}
                            onClick={() => setExpenseDocs(row)}
                          >
                            Docs
                          </button>
                        )}
                        <strong style={{ color: row.type === 'EXPENSE' ? 'var(--destructive, #dc2626)' : '#059669', whiteSpace: 'nowrap' }}>
                          {row.type === 'EXPENSE' ? '−' : '+'}{money(row.amount, currency)}
                        </strong>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
            <PaginationBar pagination={entriesPg} hideWhenEmpty={false} />
          </div>
        </div>
      )}

      {expenseDocs && (
        <ModalShell
          title="Expense documents"
          subtitle={`${expenseDocs.label} · ${money(expenseDocs.amount, currency)}`}
          onClose={() => setExpenseDocs(null)}
          width={520}
        >
          <AttachmentList
            entityType="RENT_EXPENSE"
            entityId={expenseDocs.id}
            allowedTypes={['INVOICE', 'RECEIPT', 'VOUCHER', 'OTHER']}
            canEdit={canManage}
            title="Invoices, receipts & vouchers"
          />
        </ModalShell>
      )}
    </div>
  )
}
