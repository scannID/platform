import { useEffect, useState, useCallback, Fragment } from 'react'
import {
  ChevronDown,
  ChevronRight,
  AlertCircle,
  CheckCircle2,
  XCircle,
  RotateCcw,
  Filter,
  X,
  AlertTriangle,
  Play,
  RefreshCw,
} from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { InlineSpinner } from '../components/LoadingSpinner'
import { PaginationBar } from '../components/PaginationBar'
import { accountingApi } from '../api/services'
import type {
  AccountingPeriod,
  JournalEntry,
  JournalLine,
  TrialBalance,
  AccountingDashboard,
  PostingFailure,
} from '../api/types'

function ugx(n: number) {
  return new Intl.NumberFormat('en-UG', {
    style: 'currency',
    currency: 'UGX',
    maximumFractionDigits: 0,
  }).format(n)
}

/** Plain-language failure copy — raw exception stays available under “Details”. */
function explainPostingError(raw: string | null | undefined): { title: string; hint: string } {
  const msg = (raw || '').trim()
  if (!msg) {
    return { title: 'Posting failed', hint: 'No error details were recorded.' }
  }

  const balance = msg.match(/would not balance.*?debits=(\d+)\s+credits=(\d+)/i)
  if (balance) {
    const debits = Number(balance[1])
    const credits = Number(balance[2])
    const gap = Math.abs(debits - credits)
    return {
      title: 'Journal would not balance',
      hint: `Debits ${ugx(debits)} vs credits ${ugx(credits)} (off by ${ugx(gap)}). Check the posting rule amounts.`,
    }
  }

  if (/parse posting rule json|deserialize|RuleLine/i.test(msg)) {
    return {
      title: 'Posting rule is invalid',
      hint: 'The rule JSON for this event could not be read. Fix or reseed the posting rule, then retry.',
    }
  }

  if (/pg_advisory_xact_lock|bad SQL grammar/i.test(msg)) {
    return {
      title: 'Database lock step failed',
      hint: 'A Postgres-only lock ran on the wrong database. Safe to retry after the H2/Postgres guard is fixed.',
    }
  }

  if (/No open accounting period/i.test(msg)) {
    return {
      title: 'No open period',
      hint: 'There is no OPEN accounting period to post into. Open or create the current month, then retry.',
    }
  }

  if (/No active posting rule/i.test(msg)) {
    return {
      title: 'No posting rule',
      hint: 'No active rule matches this event type. Add or activate a posting rule, then retry.',
    }
  }

  if (/Account .* not found|unknown account/i.test(msg)) {
    return {
      title: 'Missing account',
      hint: 'A rule references an account code that is not in the chart of accounts.',
    }
  }

  // Fallback: first sentence, stripped of Java noise
  const cleaned = msg
    .replace(/^[A-Za-z0-9_.$]+Exception:\s*/g, '')
    .replace(/StatementCallback;\s*/gi, '')
    .split(/[\n\r]/)[0]
    .trim()
  const short = cleaned.length > 120 ? `${cleaned.slice(0, 117)}…` : cleaned
  return {
    title: 'Posting failed',
    hint: short || 'Something went wrong while creating the journal entry.',
  }
}

const STATUS_COLORS = {
  POSTED: 'default',
  REVERSED: 'secondary',
  REVERSAL: 'outline',
} as const

const MODULE_OPTIONS = [
  { value: 'ALL', label: 'All modules' },
  { value: 'RESTAURANTS', label: 'Restaurants' },
  { value: 'RENT', label: 'Rent' },
  // Ticketing chilled — keep filter only if old journal rows exist
  { value: 'TICKETING', label: 'Ticketing (paused)' },
  { value: 'PLATFORM', label: 'Platform' },
] as const

const STUB_ACTIONS = [
  {
    id: 'pack' as const,
    label: 'Full demo pack',
    hint: 'Restaurant MoMo + cash, and rent invoice→pay',
  },
  {
    id: 'restaurant-momo' as const,
    label: 'Restaurant MoMo',
    hint: 'IFRS principal: clearing + gross revenue + merchant payable',
  },
  {
    id: 'restaurant-cash' as const,
    label: 'Restaurant cash',
    hint: 'Commission receivable instead of MoMo clearing',
  },
  {
    id: 'rent' as const,
    label: 'Rent cycle',
    hint: 'Invoice (AR/suspense) then payment + platform fee',
  },
]

/**
 * Double-entry accounting ledger — journal, periods, trial balance, failures.
 * Local stub payments post through the real PostingService for learning.
 */
export default function AccountingLedgerPage() {
  const [dashboard, setDashboard] = useState<AccountingDashboard | null>(null)
  const [periods, setPeriods] = useState<AccountingPeriod[]>([])
  const [entries, setEntries] = useState<JournalEntry[]>([])
  const [entriesTotal, setEntriesTotal] = useState(0)
  const [failures, setFailures] = useState<PostingFailure[]>([])
  const [failuresTotal, setFailuresTotal] = useState(0)

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [entriesLoading, setEntriesLoading] = useState(false)
  const [failuresLoading, setFailuresLoading] = useState(false)

  // UI pagination is 1-based; API is 0-based
  const [entriesPage, setEntriesPage] = useState(1)
  const [entriesPageSize, setEntriesPageSize] = useState(10)
  const [failuresPage, setFailuresPage] = useState(1)
  const [failuresPageSize, setFailuresPageSize] = useState(10)

  const [moduleFilter, setModuleFilter] = useState('ALL')
  const [periodFilter, setPeriodFilter] = useState('ALL')
  const [showFilters, setShowFilters] = useState(false)

  const [expandedEntry, setExpandedEntry] = useState<number | null>(null)
  const [entryLines, setEntryLines] = useState<Record<number, JournalLine[]>>({})
  const [lineErrors, setLineErrors] = useState<Record<number, string>>({})

  const [trialBalance, setTrialBalance] = useState<TrialBalance | null>(null)
  const [trialBalanceError, setTrialBalanceError] = useState<string | null>(null)

  const [closingPeriod, setClosingPeriod] = useState<string | null>(null)
  const [resolvingFailure, setResolvingFailure] = useState<number | null>(null)
  const [retryingFailure, setRetryingFailure] = useState<number | null>(null)
  const [expandedFailure, setExpandedFailure] = useState<number | null>(null)
  const [pendingConfirm, setPendingConfirm] = useState<
    | { kind: 'close-period'; periodLabel: string }
    | { kind: 'resolve-failure'; failureId: number }
    | { kind: 'retry-failure'; failureId: number }
    | null
  >(null)

  const [stubEnabled, setStubEnabled] = useState(false)
  const [stubbing, setStubbing] = useState<string | null>(null)
  const [stubMessage, setStubMessage] = useState<string | null>(null)

  const loadDashboard = useCallback(async () => {
    try {
      setDashboard(await accountingApi.getDashboard())
    } catch (err) {
      console.error('Failed to load dashboard:', err)
    }
  }, [])

  const loadPeriods = useCallback(async () => {
    try {
      setPeriods(await accountingApi.getPeriods())
    } catch (err) {
      console.error('Failed to load periods:', err)
    }
  }, [])

  const loadEntries = useCallback(async () => {
    try {
      setEntriesLoading(true)
      const ent = await accountingApi.getEntries({
        page: Math.max(0, entriesPage - 1),
        size: entriesPageSize,
        module: moduleFilter === 'ALL' ? undefined : moduleFilter,
        period: periodFilter === 'ALL' ? undefined : periodFilter,
      })
      setEntries(ent.entries)
      setEntriesTotal(ent.total)
      const maxPage = Math.max(1, Math.ceil(ent.total / entriesPageSize) || 1)
      if (entriesPage > maxPage) setEntriesPage(maxPage)
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load entries')
    } finally {
      setEntriesLoading(false)
      setLoading(false)
    }
  }, [entriesPage, entriesPageSize, moduleFilter, periodFilter])

  const loadFailures = useCallback(async () => {
    try {
      setFailuresLoading(true)
      const fail = await accountingApi.getFailures({
        page: Math.max(0, failuresPage - 1),
        size: failuresPageSize,
        status: 'PENDING',
      })
      setFailures(fail.failures)
      setFailuresTotal(fail.total)
      const maxPage = Math.max(1, Math.ceil(fail.total / failuresPageSize) || 1)
      if (failuresPage > maxPage) setFailuresPage(maxPage)
    } catch (err) {
      console.error('Failed to load failures:', err)
    } finally {
      setFailuresLoading(false)
    }
  }, [failuresPage, failuresPageSize])

  useEffect(() => {
    loadDashboard()
    loadPeriods()
    accountingApi.stubPaymentsStatus()
      .then((s) => setStubEnabled(!!s.enabled))
      .catch(() => setStubEnabled(false))
  }, [loadDashboard, loadPeriods])

  useEffect(() => {
    loadEntries()
  }, [loadEntries])

  useEffect(() => {
    loadFailures()
  }, [loadFailures])

  const refreshAll = async () => {
    await Promise.all([loadDashboard(), loadPeriods(), loadEntries(), loadFailures()])
  }

  const loadTrialBalance = async (periodLabel: string) => {
    setTrialBalanceError(null)
    try {
      setTrialBalance(await accountingApi.getTrialBalance(periodLabel))
    } catch (err) {
      setTrialBalanceError(err instanceof Error ? err.message : 'Failed to load trial balance')
    }
  }

  const toggleEntry = async (entryId: number) => {
    if (expandedEntry === entryId) {
      setExpandedEntry(null)
      return
    }
    setExpandedEntry(entryId)
    if (entryLines[entryId]) return
    try {
      const lines = await accountingApi.getLines(entryId)
      setEntryLines((prev) => ({ ...prev, [entryId]: lines }))
      setLineErrors((prev) => {
        const next = { ...prev }
        delete next[entryId]
        return next
      })
    } catch (err) {
      setLineErrors((prev) => ({
        ...prev,
        [entryId]: err instanceof Error ? err.message : 'Failed to load lines',
      }))
    }
  }

  const closePeriod = (periodLabel: string) => {
    setPendingConfirm({ kind: 'close-period', periodLabel })
  }

  const resolveFailure = (failureId: number) => {
    setPendingConfirm({ kind: 'resolve-failure', failureId })
  }

  const retryFailure = (failureId: number) => {
    setPendingConfirm({ kind: 'retry-failure', failureId })
  }

  const runConfirmedAction = async () => {
    if (!pendingConfirm) return
    const action = pendingConfirm
    if (action.kind === 'close-period') {
      setClosingPeriod(action.periodLabel)
      try {
        await accountingApi.closePeriod(action.periodLabel)
        await refreshAll()
        toast.success(`Period ${action.periodLabel} closed`)
        setPendingConfirm(null)
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Failed to close period')
      } finally {
        setClosingPeriod(null)
      }
      return
    }
    if (action.kind === 'resolve-failure') {
      setResolvingFailure(action.failureId)
      try {
        await accountingApi.resolveFailure(action.failureId)
        await loadFailures()
        await loadDashboard()
        toast.success('Failure marked resolved')
        setPendingConfirm(null)
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Failed to resolve')
      } finally {
        setResolvingFailure(null)
      }
      return
    }
    if (action.kind === 'retry-failure') {
      setRetryingFailure(action.failureId)
      try {
        await accountingApi.retryFailure(action.failureId)
        await refreshAll()
        toast.success('Event posted to ledger')
        setPendingConfirm(null)
      } catch (err) {
        const raw = err instanceof Error ? err.message : 'Failed to retry'
        const explained = explainPostingError(raw.replace(/^Retry failed:\s*/i, ''))
        toast.error(explained.title, { description: explained.hint })
        await loadFailures()
        await loadDashboard()
        setPendingConfirm(null)
      } finally {
        setRetryingFailure(null)
      }
    }
  }

  const runStub = async (scenario: (typeof STUB_ACTIONS)[number]['id']) => {
    setStubbing(scenario)
    setStubMessage(null)
    try {
      const res = await accountingApi.postStubPayments(scenario)
      setStubMessage(
        `Posted ${res.posted}/${res.total}` +
          (res.failed ? ` · ${res.failed} failed (check failures queue)` : '') +
          ' — expand rows to see debit/credit lines'
      )
      setEntriesPage(1)
      setExpandedEntry(null)
      setEntryLines({})
      await refreshAll()
    } catch (err) {
      setStubMessage(err instanceof Error ? err.message : 'Stub payment failed')
    } finally {
      setStubbing(null)
    }
  }

  const clearFilters = () => {
    setModuleFilter('ALL')
    setPeriodFilter('ALL')
    setEntriesPage(1)
  }

  const hasActiveFilters = moduleFilter !== 'ALL' || periodFilter !== 'ALL'

  const getEntryTotal = (entryId: number) => {
    const lines = entryLines[entryId]
    if (!lines) return null
    const debits = lines.filter((l) => l.side === 'DEBIT').reduce((s, l) => s + l.amount, 0)
    const credits = lines.filter((l) => l.side === 'CREDIT').reduce((s, l) => s + l.amount, 0)
    return { total: debits, balanced: debits === credits }
  }

  if (loading) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', padding: '60px 0' }}>
        <InlineSpinner label="Loading accounting ledger…" />
      </div>
    )
  }

  if (error && !entries.length) {
    return (
      <div className="admin-card" style={{ padding: 40, textAlign: 'center' }}>
        <p style={{ color: 'var(--destructive)', fontSize: 14, margin: 0 }}>{error}</p>
        <Button onClick={() => loadEntries()} style={{ marginTop: 16 }}>
          Retry
        </Button>
      </div>
    )
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 28, paddingBottom: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <Button variant="outline" size="sm" onClick={() => refreshAll()}>
          <RefreshCw size={14} style={{ marginRight: 6 }} />
          Refresh
        </Button>
      </div>

      {/* Stub payments */}
      {stubEnabled && (
        <div className="admin-card">
          <div className="admin-card-header">
            <div>
              <h3>Stub payments</h3>
              <p>Local learning only — posts through the real posting engine (not fake rows)</p>
            </div>
          </div>
          <div style={{ padding: '16px 22px 22px' }}>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
                gap: 14,
              }}
            >
              {STUB_ACTIONS.map((action) => (
                <button
                  key={action.id}
                  type="button"
                  disabled={!!stubbing}
                  onClick={() => runStub(action.id)}
                  style={{
                    textAlign: 'left',
                    padding: '12px 14px',
                    borderRadius: 10,
                    border: '1px solid var(--border)',
                    background: stubbing === action.id ? 'var(--muted)' : 'var(--card)',
                    cursor: stubbing ? 'wait' : 'pointer',
                    opacity: stubbing && stubbing !== action.id ? 0.55 : 1,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                    <Play size={14} />
                    <span style={{ fontSize: 13, fontWeight: 600 }}>
                      {stubbing === action.id ? 'Posting…' : action.label}
                    </span>
                  </div>
                  <p style={{ margin: 0, fontSize: 11, color: 'var(--muted-foreground)', lineHeight: 1.4 }}>
                    {action.hint}
                  </p>
                </button>
              ))}
            </div>
            {stubMessage && (
              <p
                style={{
                  margin: '12px 0 0',
                  fontSize: 12,
                  color: stubMessage.includes('failed') && !stubMessage.startsWith('Posted')
                    ? 'var(--destructive)'
                    : 'var(--muted-foreground)',
                }}
              >
                {stubMessage}
              </p>
            )}
          </div>
        </div>
      )}

      {dashboard && (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
            gap: 16,
          }}
        >
          <div className="admin-metric-card" style={{ borderTop: '3px solid var(--chart-1)' }}>
            <span className="metric-label">Current period</span>
            <span className="metric-value">{dashboard.currentPeriod || 'None'}</span>
            <span className="metric-sub">{dashboard.periodStatus}</span>
          </div>
          <div className="admin-metric-card" style={{ borderTop: '3px solid var(--chart-2)' }}>
            <span className="metric-label">Journal entries</span>
            <span className="metric-value">{entriesTotal.toLocaleString()}</span>
            <span className="metric-sub">{periodFilter === 'ALL' ? 'This month (default)' : periodFilter}</span>
          </div>
          <div className="admin-metric-card" style={{ borderTop: '3px solid var(--destructive)' }}>
            <span className="metric-label">Posting failures</span>
            <span
              className="metric-value"
              style={{ color: dashboard.pendingFailures > 0 ? 'var(--destructive)' : undefined }}
            >
              {dashboard.pendingFailures}
            </span>
            <span className="metric-sub">Pending in DLQ</span>
          </div>
        </div>
      )}

      {/* Periods */}
      <div className="admin-card">
        <div className="admin-card-header">
          <h3>Accounting periods</h3>
          <p>Open months accept posts · close is irreversible</p>
        </div>
        <div style={{ padding: '16px 22px 22px' }}>
          {periods.length === 0 ? (
            <p style={{ textAlign: 'center', padding: 32, color: 'var(--muted-foreground)', fontSize: 13 }}>
              No periods configured
            </p>
          ) : (
            <div style={{ display: 'grid', gap: 12 }}>
              {periods.map((period) => (
                <div
                  key={period.periodLabel}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: 12,
                    background: 'var(--muted)',
                    borderRadius: 8,
                    border: '1px solid var(--border)',
                    gap: 12,
                    flexWrap: 'wrap',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <span style={{ fontSize: 14, fontWeight: 600 }}>{period.periodLabel}</span>
                    <Badge variant={period.status === 'OPEN' ? 'default' : 'secondary'}>{period.status}</Badge>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <Button variant="outline" size="sm" onClick={() => loadTrialBalance(period.periodLabel)}>
                      Trial balance
                    </Button>
                    {period.status === 'OPEN' && (
                      <Button
                        variant="destructive"
                        size="sm"
                        disabled={closingPeriod === period.periodLabel}
                        onClick={() => closePeriod(period.periodLabel)}
                      >
                        {closingPeriod === period.periodLabel ? 'Closing…' : 'Close period'}
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Trial balance modal */}
      {trialBalance && (
        <div
          onClick={() => setTrialBalance(null)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'oklch(0 0 0 / 0.5)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
          }}
          role="dialog"
          aria-modal="true"
          onKeyDown={(e) => e.key === 'Escape' && setTrialBalance(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              background: 'var(--card)',
              borderRadius: 12,
              width: '90%',
              maxWidth: 800,
              maxHeight: '80vh',
              overflow: 'auto',
              padding: 24,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <h2 style={{ margin: 0, fontSize: 18 }}>Trial balance — {trialBalance.periodLabel}</h2>
              <button
                type="button"
                onClick={() => setTrialBalance(null)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 4 }}
                aria-label="Close"
              >
                <X size={20} />
              </button>
            </div>

            {trialBalanceError ? (
              <div style={{ padding: 20, textAlign: 'center', color: 'var(--destructive)' }}>{trialBalanceError}</div>
            ) : (
              <>
                <table style={{ width: '100%', fontSize: 13, borderCollapse: 'collapse' }}>
                  <thead>
                    <tr style={{ borderBottom: '2px solid var(--border)' }}>
                      <th style={{ textAlign: 'left', padding: '8px 0' }}>Account</th>
                      <th style={{ textAlign: 'right', padding: '8px 0' }}>Debit</th>
                      <th style={{ textAlign: 'right', padding: '8px 0' }}>Credit</th>
                    </tr>
                  </thead>
                  <tbody>
                    {trialBalance.lines.length === 0 ? (
                      <tr>
                        <td colSpan={3} style={{ padding: 24, textAlign: 'center', color: 'var(--muted-foreground)' }}>
                          No posted activity in this period yet
                        </td>
                      </tr>
                    ) : (
                      trialBalance.lines.map((line) => (
                        <tr key={line.code} style={{ borderBottom: '1px solid var(--border)' }}>
                          <td style={{ padding: '8px 0' }}>
                            <span style={{ fontWeight: 500 }}>{line.code}</span> {line.name}
                          </td>
                          <td style={{ textAlign: 'right', padding: '8px 0', fontVariantNumeric: 'tabular-nums' }}>
                            {line.totalDebits > 0 ? ugx(line.totalDebits) : '—'}
                          </td>
                          <td style={{ textAlign: 'right', padding: '8px 0', fontVariantNumeric: 'tabular-nums' }}>
                            {line.totalCredits > 0 ? ugx(line.totalCredits) : '—'}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                  <tfoot>
                    <tr style={{ borderTop: '2px solid var(--border)', fontWeight: 700 }}>
                      <td style={{ padding: '8px 0' }}>Total</td>
                      <td style={{ textAlign: 'right', padding: '8px 0' }}>{ugx(trialBalance.totalDebits)}</td>
                      <td style={{ textAlign: 'right', padding: '8px 0' }}>{ugx(trialBalance.totalCredits)}</td>
                    </tr>
                  </tfoot>
                </table>
                <div style={{ marginTop: 16, textAlign: 'center' }}>
                  {trialBalance.balanceStatus === 'BALANCED' ? (
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--primary)' }}>
                      <CheckCircle2 size={16} /> Balanced
                    </span>
                  ) : (
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--destructive)' }}>
                      <XCircle size={16} /> Out of balance by{' '}
                      {ugx(Math.abs(trialBalance.totalDebits - trialBalance.totalCredits))}
                    </span>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Journal */}
      <div className="admin-card">
        <div className="admin-card-header">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
            <div>
              <h3>Journal entries</h3>
              <p>{entriesTotal.toLocaleString()} in view · click a row to see lines</p>
            </div>
            <Button variant="outline" size="sm" onClick={() => setShowFilters(!showFilters)}>
              <Filter size={14} style={{ marginRight: 6 }} />
              Filters
              {hasActiveFilters && (
                <span
                  style={{
                    marginLeft: 6,
                    background: 'var(--primary)',
                    color: 'white',
                    borderRadius: 999,
                    padding: '0 6px',
                    fontSize: 10,
                    fontWeight: 700,
                  }}
                >
                  on
                </span>
              )}
            </Button>
          </div>
        </div>

        {showFilters && (
          <div
            style={{
              padding: '12px 20px',
              background: 'var(--muted)',
              borderTop: '1px solid var(--border)',
              borderBottom: '1px solid var(--border)',
            }}
          >
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12 }}>
              <div>
                <label style={{ fontSize: 12, fontWeight: 500, marginBottom: 4, display: 'block' }}>Module</label>
                <Select
                  value={moduleFilter}
                  onValueChange={(v) => {
                    setModuleFilter(v)
                    setEntriesPage(1)
                  }}
                >
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {MODULE_OPTIONS.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value}>
                        {opt.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label style={{ fontSize: 12, fontWeight: 500, marginBottom: 4, display: 'block' }}>Period</label>
                <Select
                  value={periodFilter}
                  onValueChange={(v) => {
                    setPeriodFilter(v)
                    setEntriesPage(1)
                  }}
                >
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue placeholder="This month" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL">This month (default)</SelectItem>
                    {periods.map((p) => (
                      <SelectItem key={p.periodLabel} value={p.periodLabel}>
                        {p.periodLabel}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            {hasActiveFilters && (
              <div style={{ marginTop: 12, display: 'flex', justifyContent: 'flex-end' }}>
                <Button variant="ghost" size="sm" onClick={clearFilters}>
                  <X size={14} style={{ marginRight: 4 }} />
                  Clear filters
                </Button>
              </div>
            )}
          </div>
        )}

        <div style={{ padding: '16px 22px 22px' }}>
          {entriesLoading ? (
            <div style={{ padding: 40, textAlign: 'center' }}>
              <InlineSpinner label="Loading entries…" />
            </div>
          ) : entries.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '40px 16px' }}>
              <p style={{ margin: 0, fontSize: 14, fontWeight: 600 }}>No journal entries yet</p>
              <p style={{ margin: '8px 0 0', fontSize: 13, color: 'var(--muted-foreground)', maxWidth: 420, marginInline: 'auto' }}>
                {stubEnabled
                  ? 'Run a stub payment above to watch an event become a balanced journal entry.'
                  : 'Complete a real payment, or enable scanny.accounting.allow-stub-payments for local demos.'}
              </p>
            </div>
          ) : (
            <div style={{ display: 'grid', gap: 12 }}>
              {entries.map((entry) => {
                const isExpanded = expandedEntry === entry.id
                const lines = entryLines[entry.id]
                const lineError = lineErrors[entry.id]
                const entryTotal = lines ? getEntryTotal(entry.id) : null

                return (
                  <div key={entry.id}>
                    <button
                      type="button"
                      onClick={() => toggleEntry(entry.id)}
                      style={{
                        width: '100%',
                        padding: 12,
                        background: 'var(--muted)',
                        borderRadius: 8,
                        border: '1px solid var(--border)',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        textAlign: 'left',
                        gap: 12,
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flex: 1, minWidth: 0 }}>
                        {isExpanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 2, flexWrap: 'wrap' }}>
                            <p style={{ margin: 0, fontSize: 13, fontWeight: 600 }}>
                              #{entry.id} · {entry.entryDate}
                            </p>
                            <Badge variant={STATUS_COLORS[entry.status as keyof typeof STATUS_COLORS] || 'default'}>
                              {entry.status}
                            </Badge>
                            {entryTotal && (
                              <>
                                <span style={{ fontSize: 12, color: 'var(--muted-foreground)', fontVariantNumeric: 'tabular-nums' }}>
                                  {ugx(entryTotal.total)}
                                </span>
                                {entryTotal.balanced ? (
                                  <CheckCircle2 size={14} style={{ color: 'var(--primary)' }} />
                                ) : (
                                  <AlertTriangle size={14} style={{ color: 'var(--destructive)' }} />
                                )}
                              </>
                            )}
                          </div>
                          <p style={{ margin: '2px 0 0', fontSize: 12, color: 'var(--muted-foreground)' }}>
                            {entry.sourceModule} / {entry.sourceEventType}
                            {entry.sourceRecordId ? ` / ${entry.sourceRecordId}` : ''}
                          </p>
                        </div>
                      </div>
                      <span
                        style={{
                          fontSize: 12,
                          color: 'var(--muted-foreground)',
                          maxWidth: 280,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {entry.description}
                      </span>
                    </button>

                    {isExpanded && (
                      <div
                        style={{
                          marginLeft: 28,
                          marginTop: 8,
                          padding: 12,
                          background: 'var(--card)',
                          borderRadius: 8,
                          border: '1px solid var(--border)',
                        }}
                      >
                        {lineError ? (
                          <div style={{ padding: 16, textAlign: 'center', color: 'var(--destructive)', fontSize: 12 }}>
                            <AlertCircle size={20} style={{ marginBottom: 8 }} />
                            <p>{lineError}</p>
                          </div>
                        ) : lines ? (
                          <>
                            <table style={{ width: '100%', fontSize: 12 }}>
                              <thead>
                                <tr style={{ borderBottom: '1px solid var(--border)' }}>
                                  <th style={{ textAlign: 'left', padding: '4px 0' }}>Account</th>
                                  <th style={{ textAlign: 'left', padding: '4px 0' }}>Memo</th>
                                  <th style={{ textAlign: 'right', padding: '4px 0' }}>Debit</th>
                                  <th style={{ textAlign: 'right', padding: '4px 0' }}>Credit</th>
                                </tr>
                              </thead>
                              <tbody>
                                {lines.map((line) => (
                                  <tr key={line.id}>
                                    <td style={{ padding: '4px 0' }}>
                                      <span style={{ fontWeight: 500 }}>{line.accountCode}</span> {line.accountName}
                                    </td>
                                    <td style={{ padding: '4px 0', color: 'var(--muted-foreground)', fontSize: 11 }}>
                                      {line.memo || '—'}
                                    </td>
                                    <td style={{ textAlign: 'right', padding: '4px 0', fontVariantNumeric: 'tabular-nums' }}>
                                      {line.side === 'DEBIT' ? ugx(line.amount) : '—'}
                                    </td>
                                    <td style={{ textAlign: 'right', padding: '4px 0', fontVariantNumeric: 'tabular-nums' }}>
                                      {line.side === 'CREDIT' ? ugx(line.amount) : '—'}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                            <div
                              style={{
                                marginTop: 12,
                                paddingTop: 12,
                                borderTop: '1px solid var(--border)',
                                fontSize: 11,
                                color: 'var(--muted-foreground)',
                                display: 'grid',
                                gridTemplateColumns: '100px 1fr',
                                gap: 6,
                              }}
                            >
                              <span>Period</span>
                              <span>{entry.periodLabel}</span>
                              <span>Posted</span>
                              <span>{new Date(entry.postedAt).toLocaleString()}</span>
                              {entry.dimPaymentMethod && (
                                <>
                                  <span>Method</span>
                                  <span>{entry.dimPaymentMethod}</span>
                                </>
                              )}
                            </div>
                          </>
                        ) : (
                          <div style={{ padding: 20, textAlign: 'center' }}>
                            <InlineSpinner label="Loading lines…" />
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}

          {entriesTotal > 0 && !entriesLoading && (
            <div style={{ marginTop: 16 }}>
              <PaginationBar
                hideWhenEmpty={false}
                pagination={{
                  page: entriesPage,
                  pageSize: entriesPageSize,
                  totalPages: Math.max(1, Math.ceil(entriesTotal / entriesPageSize)),
                  totalItems: entriesTotal,
                  firstItem: entriesTotal === 0 ? 0 : (entriesPage - 1) * entriesPageSize + 1,
                  lastItem: Math.min(entriesPage * entriesPageSize, entriesTotal),
                  pageSizeOptions: [10, 25, 50, 100] as const,
                  setPage: setEntriesPage,
                  setPageSize: (size) => {
                    setEntriesPageSize(size)
                    setEntriesPage(1)
                  },
                }}
              />
            </div>
          )}
        </div>
      </div>

      {/* Failures — same quiet list language as journal, not alert cards */}
      {(failuresTotal > 0 || failuresLoading || (dashboard?.pendingFailures ?? 0) > 0) && (
        <div className="admin-card">
          <div className="admin-card-header">
            <div>
              <h3>Posting failures</h3>
              <p>
                {failuresTotal.toLocaleString()} pending
                {failuresTotal > 0 ? ' · retry re-runs PostingService' : ''}
              </p>
            </div>
          </div>
          <div style={{ padding: '16px 22px 22px' }}>
            {failuresLoading ? (
              <div style={{ padding: 40, textAlign: 'center' }}>
                <InlineSpinner label="Loading failures…" />
              </div>
            ) : failures.length === 0 ? (
              <p style={{ textAlign: 'center', padding: 32, color: 'var(--muted-foreground)', fontSize: 13 }}>
                No pending failures
              </p>
            ) : (
              <>
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', fontSize: 13, borderCollapse: 'collapse' }}>
                    <thead>
                      <tr style={{ borderBottom: '1px solid var(--border)', textAlign: 'left' }}>
                        <th style={{ padding: '8px 8px 8px 0', fontWeight: 500, color: 'var(--muted-foreground)' }}>Event</th>
                        <th style={{ padding: '8px', fontWeight: 500, color: 'var(--muted-foreground)' }}>Source</th>
                        <th style={{ padding: '8px', fontWeight: 500, color: 'var(--muted-foreground)' }}>Error</th>
                        <th style={{ padding: '8px', fontWeight: 500, color: 'var(--muted-foreground)' }}>Retries</th>
                        <th style={{ padding: '8px 0 8px 8px', fontWeight: 500, color: 'var(--muted-foreground)' }} />
                      </tr>
                    </thead>
                    <tbody>
                      {failures.map((failure) => {
                        const explained = explainPostingError(failure.lastError)
                        const showTech = expandedFailure === failure.id
                        return (
                          <Fragment key={failure.id}>
                            <tr style={{ borderBottom: showTech ? 'none' : '1px solid var(--border)', verticalAlign: 'top' }}>
                              <td style={{ padding: '12px 8px 12px 0', whiteSpace: 'nowrap' }}>
                                <div style={{ fontWeight: 600 }}>{failure.sourceEventType}</div>
                                <div style={{ fontSize: 11, color: 'var(--muted-foreground)', marginTop: 2 }}>
                                  {failure.sourceModule}
                                </div>
                              </td>
                              <td style={{ padding: 12, fontFamily: 'ui-monospace, monospace', fontSize: 11, maxWidth: 160 }}>
                                <span style={{ wordBreak: 'break-all' }}>{failure.sourceEventId}</span>
                              </td>
                              <td style={{ padding: 12, maxWidth: 380 }}>
                                <div style={{ fontWeight: 600, fontSize: 13 }}>{explained.title}</div>
                                <div style={{ fontSize: 12, color: 'var(--muted-foreground)', marginTop: 2, lineHeight: 1.4 }}>
                                  {explained.hint}
                                </div>
                                {failure.lastError && (
                                  <button
                                    type="button"
                                    onClick={() => setExpandedFailure(showTech ? null : failure.id)}
                                    style={{
                                      marginTop: 6,
                                      padding: 0,
                                      border: 'none',
                                      background: 'none',
                                      color: 'var(--muted-foreground)',
                                      fontSize: 11,
                                      cursor: 'pointer',
                                      textDecoration: 'underline',
                                    }}
                                  >
                                    {showTech ? 'Hide technical details' : 'Technical details'}
                                  </button>
                                )}
                              </td>
                              <td style={{ padding: 12, whiteSpace: 'nowrap' }}>
                                {failure.retryCount > 0 ? (
                                  <Badge variant="secondary">{failure.retryCount}</Badge>
                                ) : (
                                  <span style={{ color: 'var(--muted-foreground)' }}>0</span>
                                )}
                              </td>
                              <td style={{ padding: '12px 0 12px 8px', whiteSpace: 'nowrap', textAlign: 'right' }}>
                                <div style={{ display: 'inline-flex', gap: 6 }}>
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    disabled={retryingFailure === failure.id}
                                    onClick={() => retryFailure(failure.id)}
                                  >
                                    <RotateCcw size={12} style={{ marginRight: 4 }} />
                                    {retryingFailure === failure.id ? '…' : 'Retry'}
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    disabled={resolvingFailure === failure.id}
                                    onClick={() => resolveFailure(failure.id)}
                                  >
                                    {resolvingFailure === failure.id ? '…' : 'Resolve'}
                                  </Button>
                                </div>
                              </td>
                            </tr>
                            {showTech && (
                              <tr style={{ borderBottom: '1px solid var(--border)' }}>
                                <td colSpan={5} style={{ padding: '0 0 12px' }}>
                                  <pre
                                    style={{
                                      margin: 0,
                                      padding: '10px 12px',
                                      background: 'var(--muted)',
                                      borderRadius: 8,
                                      fontSize: 11,
                                      lineHeight: 1.45,
                                      whiteSpace: 'pre-wrap',
                                      wordBreak: 'break-word',
                                      color: 'var(--muted-foreground)',
                                      fontFamily: 'ui-monospace, monospace',
                                    }}
                                  >
                                    {failure.lastError}
                                  </pre>
                                </td>
                              </tr>
                            )}
                          </Fragment>
                        )
                      })}
                    </tbody>
                  </table>
                </div>

                <div style={{ marginTop: 16 }}>
                  <PaginationBar
                    hideWhenEmpty={false}
                    pagination={{
                      page: failuresPage,
                      pageSize: failuresPageSize,
                      totalPages: Math.max(1, Math.ceil(failuresTotal / failuresPageSize)),
                      totalItems: failuresTotal,
                      firstItem: failuresTotal === 0 ? 0 : (failuresPage - 1) * failuresPageSize + 1,
                      lastItem: Math.min(failuresPage * failuresPageSize, failuresTotal),
                      pageSizeOptions: [10, 20, 50] as const,
                      setPage: setFailuresPage,
                      setPageSize: (size) => {
                        setFailuresPageSize(size)
                        setFailuresPage(1)
                      },
                    }}
                  />
                </div>
              </>
            )}
          </div>
        </div>
      )}

      <ConfirmDialog
        open={pendingConfirm !== null}
        onOpenChange={(open) => { if (!open) setPendingConfirm(null) }}
        title={
          pendingConfirm?.kind === 'close-period'
            ? `Close period ${pendingConfirm.periodLabel}?`
            : pendingConfirm?.kind === 'resolve-failure'
              ? 'Mark failure as resolved?'
              : 'Retry posting event?'
        }
        description={
          pendingConfirm?.kind === 'close-period'
            ? `Closing ${pendingConfirm.periodLabel} cannot be undone. Future postings will route to the next open period.`
            : pendingConfirm?.kind === 'resolve-failure'
              ? 'This will remove the failure from the pending queue without creating the missing journal entry.'
              : 'This will re-run the event through PostingService to create the missing journal entry.'
        }
        confirmLabel={
          pendingConfirm?.kind === 'close-period'
            ? 'Close period'
            : pendingConfirm?.kind === 'resolve-failure'
              ? 'Mark resolved'
              : 'Retry posting'
        }
        destructive={pendingConfirm?.kind !== 'retry-failure'}
        busy={closingPeriod !== null || resolvingFailure !== null || retryingFailure !== null}
        onConfirm={runConfirmedAction}
      />
    </div>
  )
}
