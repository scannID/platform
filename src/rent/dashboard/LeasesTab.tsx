import { type FormEvent, useEffect, useState } from 'react'
import { rentDashboardApi } from '../api'
import { CenteredDanceLoader } from './opsShared'
import { PaginationBar } from '../../components/PaginationBar'
import { AttachmentList } from '../../components/AttachmentList'
import { usePagination } from '../../hooks/usePagination'
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table'
import type { LeaseResponse, RentUnit, TenantSummary } from '../types'
import { btnPrimaryStyle, btnSecondaryStyle, fieldInputStyle, fieldLabelStyle } from './styles'
import { ChecklistSheet } from './ChecklistSheet'
import { errMsg, fmtDate, ModalShell, PageHeader, Pill, smallBtnStyle, TH_CLASS } from './opsShared'

export type LeaseRow = {
  unit: RentUnit
  tenant: TenantSummary
  daysLeft: number | null
  propertyName: string
  propertyId: string
}

type Action = { kind: 'renew' | 'notice' | 'terminate'; row: LeaseRow; lease: LeaseResponse }
type LeaseCache = Record<string, LeaseResponse | null>

function plusDays(n: number) {
  const d = new Date()
  d.setDate(d.getDate() + n)
  return d.toISOString().slice(0, 10)
}

export function LeasesTab({
  rows,
  loading,
  onChanged,
}: {
  rows: LeaseRow[]
  loading: boolean
  /** Called after a lease change so the parent can reload dashboards. */
  onChanged: () => void
}) {
  const pg = usePagination(rows, { initialPageSize: 10, resetKey: rows.length })
  const [leases, setLeases] = useState<LeaseCache>({})
  const [action, setAction] = useState<Action | null>(null)
  const [checklist, setChecklist] = useState<{ row: LeaseRow; lease: LeaseResponse } | null>(null)
  const [docsModal, setDocsModal] = useState<{ row: LeaseRow; lease: LeaseResponse } | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  // Active lease for the visible page (404 → no active lease).
  const pageKey = pg.pageItems.map((r) => r.unit.id).join(',')
  useEffect(() => {
    const missing = pg.pageItems.filter((r) => !(r.unit.id in leases))
    if (missing.length === 0) return
    let cancelled = false
    void Promise.all(
      missing.map((r) =>
        rentDashboardApi.getUnitLease(r.propertyId, r.unit.id)
          .then((l) => [r.unit.id, l] as const)
          .catch(() => [r.unit.id, null] as const),
      ),
    ).then((entries) => {
      if (cancelled) return
      setLeases((prev) => ({ ...prev, ...Object.fromEntries(entries) }))
    })
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pageKey, leases])

  function afterChange(row: LeaseRow, updated: LeaseResponse | null, message: string) {
    setLeases((prev) => {
      const next = { ...prev }
      if (updated && updated.status === 'ACTIVE' && updated.unitId === row.unit.id) next[row.unit.id] = updated
      else delete next[row.unit.id] // re-fetch (renewal / termination changes the active lease)
      return next
    })
    setNotice(message)
    onChanged()
  }

  if (loading) {
    return (
      <CenteredDanceLoader label="Loading leases…" size={100} />
    )
  }

  const expiring = rows.filter((r) => r.daysLeft != null && r.daysLeft >= 0 && r.daysLeft <= 60).length
  const expired = rows.filter((r) => r.daysLeft != null && r.daysLeft < 0).length

  return (
    <div>
      <PageHeader
        title="Leases"
        subtitle={
          <>
            {rows.length} total
            {expiring > 0 && <span style={{ color: '#d97706', marginLeft: 8 }}>· {expiring} expiring soon</span>}
            {expired > 0 && <span style={{ color: '#dc2626', marginLeft: 8 }}>· {expired} expired</span>}
          </>
        }
      />
      {notice && <p className="scanny-hint scanny-hint-ok" style={{ marginBottom: 12 }}>{notice}</p>}

      <div className="overflow-hidden rounded-xl border border-border bg-card">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent border-b border-border">
              <TableHead className={`pl-5 ${TH_CLASS}`}>Tenant</TableHead>
              <TableHead className={TH_CLASS}>Unit</TableHead>
              <TableHead className={TH_CLASS}>Property</TableHead>
              <TableHead className={TH_CLASS}>Move-in</TableHead>
              <TableHead className={TH_CLASS}>Lease end</TableHead>
              <TableHead className={TH_CLASS}>Days left</TableHead>
              <TableHead className={`pr-5 ${TH_CLASS}`}>Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {pg.pageItems.length === 0 ? (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={7} className="py-10 text-center text-sm text-muted-foreground">No tenants yet.</TableCell>
              </TableRow>
            ) : pg.pageItems.map((row) => {
              const { unit, tenant, daysLeft, propertyName } = row
              const lease = leases[unit.id]
              const leaseKnown = unit.id in leases
              const isExpired = daysLeft != null && daysLeft < 0
              const isUrgent = daysLeft != null && daysLeft >= 0 && daysLeft <= 14
              const isWarning = daysLeft != null && daysLeft > 14 && daysLeft <= 60
              const col = isExpired || isUrgent ? '#dc2626' : isWarning ? '#d97706' : daysLeft !== null ? '#059669' : '#6b7280'
              const disabled = !lease
              return (
                <TableRow key={unit.id} className="border-b border-border hover:bg-muted/40">
                  <TableCell className="pl-5 py-2.5">
                    <p className="text-sm font-medium text-foreground">{tenant.name}</p>
                    {tenant.phone && <p className="text-xs text-muted-foreground mt-0.5">{tenant.phone}</p>}
                  </TableCell>
                  <TableCell className="text-sm text-foreground">{unit.unitNumber}</TableCell>
                  <TableCell className="text-sm text-foreground">{propertyName}</TableCell>
                  <TableCell className="text-sm text-foreground">
                    {tenant.moveInDate ? fmtDate(tenant.moveInDate) : <span className="text-muted-foreground">—</span>}
                  </TableCell>
                  <TableCell className="text-sm text-foreground">
                    {tenant.leaseEnd ? fmtDate(tenant.leaseEnd) : <span className="text-muted-foreground">Open-ended</span>}
                    {lease?.noticeEffectiveDate && (
                      <div style={{ marginTop: 3 }}>
                        <Pill color="#d97706">Notice → {fmtDate(lease.noticeEffectiveDate)}</Pill>
                      </div>
                    )}
                  </TableCell>
                  <TableCell>
                    {daysLeft === null
                      ? <span className="text-xs text-muted-foreground">—</span>
                      : <Pill color={col}>{isExpired ? `${Math.abs(daysLeft)}d ago` : daysLeft === 0 ? 'Today' : `${daysLeft}d`}</Pill>}
                  </TableCell>
                  <TableCell className="pr-5">
                    {!leaseKnown ? (
                      <span className="text-xs text-muted-foreground">…</span>
                    ) : !lease ? (
                      <span className="text-xs text-muted-foreground">No active lease</span>
                    ) : (
                      <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                        <button type="button" style={smallBtnStyle} disabled={disabled} onClick={() => setAction({ kind: 'renew', row, lease })}>Renew</button>
                        <button type="button" style={smallBtnStyle} disabled={disabled} onClick={() => setAction({ kind: 'notice', row, lease })}>Give notice</button>
                        <button type="button" style={{ ...smallBtnStyle, color: 'var(--destructive, #dc2626)' }} disabled={disabled} onClick={() => setAction({ kind: 'terminate', row, lease })}>Terminate</button>
                        <button type="button" style={smallBtnStyle} disabled={disabled} onClick={() => setChecklist({ row, lease })}>Checklist</button>
                        <button type="button" style={smallBtnStyle} disabled={disabled} onClick={() => setDocsModal({ row, lease })}>Docs</button>
                      </div>
                    )}
                  </TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
        <PaginationBar pagination={pg} hideWhenEmpty={false} />
      </div>

      {action && (
        <LeaseActionModal
          action={action}
          onClose={() => setAction(null)}
          onDone={(updated, message) => {
            afterChange(action.row, updated, message)
            setAction(null)
          }}
        />
      )}

      {checklist && (
        <ChecklistSheet
          propertyId={checklist.row.propertyId}
          leaseId={checklist.lease.id}
          title={`${checklist.row.tenant.name} · Unit ${checklist.row.unit.unitNumber}`}
          initialType={checklist.lease.noticeGivenAt ? 'MOVE_OUT' : 'MOVE_IN'}
          onClose={() => setChecklist(null)}
        />
      )}

      {docsModal && (
        <ModalShell
          title="Lease documents"
          subtitle={`${docsModal.row.tenant.name} · Unit ${docsModal.row.unit.unitNumber}`}
          onClose={() => setDocsModal(null)}
          width={520}
        >
          <AttachmentList
            entityType="RENT_LEASE"
            entityId={docsModal.lease.id}
            allowedTypes={['CONTRACT', 'RECEIPT', 'OTHER']}
            title="Signed lease & agreements"
          />
        </ModalShell>
      )}
    </div>
  )
}

function LeaseActionModal({
  action,
  onClose,
  onDone,
}: {
  action: Action
  onClose: () => void
  onDone: (updated: LeaseResponse | null, message: string) => void
}) {
  const { kind, row, lease } = action
  const [termMonths, setTermMonths] = useState('12')
  const [effectiveDate, setEffectiveDate] = useState(lease.noticeEffectiveDate ?? plusDays(30))
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const who = `${row.tenant.name} · Unit ${row.unit.unitNumber}`

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      if (kind === 'renew') {
        const months = Math.floor(Number(termMonths))
        if (!months || months < 1) { setError('Term must be at least 1 month'); setBusy(false); return }
        const next = await rentDashboardApi.renewLease(row.propertyId, lease.id, months)
        onDone(next, `Lease renewed for ${months} month${months === 1 ? '' : 's'} — ends ${fmtDate(next.leaseEnd)}.`)
      } else if (kind === 'notice') {
        if (!effectiveDate) { setError('Choose the date the notice takes effect'); setBusy(false); return }
        if (!reason.trim()) { setError('Add a reason the tenant must vacate'); setBusy(false); return }
        const next = await rentDashboardApi.giveNotice(row.propertyId, lease.id, effectiveDate, reason.trim())
        onDone(next, `Notice recorded — effective ${fmtDate(next.noticeEffectiveDate)}.`)
      } else {
        const next = await rentDashboardApi.terminateLease(row.propertyId, lease.id, reason.trim() || undefined)
        onDone(next, `Lease for ${who} terminated.`)
      }
    } catch (err) {
      setError(errMsg(err, 'Action failed'))
      setBusy(false)
    }
  }

  const title = kind === 'renew' ? 'Renew lease' : kind === 'notice' ? 'Give notice' : 'Terminate lease'

  return (
    <ModalShell title={title} subtitle={who} onClose={() => !busy && onClose()} width={400}>
      <form onSubmit={(e) => void submit(e)} style={{ display: 'grid', gap: 12 }}>
        {kind === 'renew' && (
          <label style={{ display: 'grid', gap: 6 }}>
            <span style={fieldLabelStyle}>New term (months)</span>
            <input className="scanny-input" type="number" min={1} max={120} value={termMonths} onChange={(e) => setTermMonths(e.target.value)} style={fieldInputStyle} disabled={busy} autoFocus />
            <span style={{ fontSize: 11, color: 'var(--muted-foreground)' }}>
              Creates a new lease starting when the current one ends{lease.leaseEnd ? ` (${fmtDate(lease.leaseEnd)})` : ''}.
            </span>
          </label>
        )}
        {kind === 'notice' && (
          <>
            <label style={{ display: 'grid', gap: 6 }}>
              <span style={fieldLabelStyle}>Notice effective date</span>
              <input className="scanny-input" type="date" min={plusDays(0)} value={effectiveDate} onChange={(e) => setEffectiveDate(e.target.value)} style={fieldInputStyle} disabled={busy} />
              <span style={{ fontSize: 11, color: 'var(--muted-foreground)' }}>
                Intended move-out date. The tenant sees this in their inbox and is messaged about it.
              </span>
            </label>
            <label style={{ display: 'grid', gap: 6 }}>
              <span style={fieldLabelStyle}>Reason</span>
              <textarea
                className="scanny-input"
                rows={3}
                maxLength={1000}
                required
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Why the tenant must vacate"
                style={{ ...fieldInputStyle, resize: 'vertical' }}
                disabled={busy}
                autoFocus
              />
            </label>
          </>
        )}
        {kind === 'terminate' && (
          <>
            <p style={{ margin: 0, fontSize: 13, color: 'var(--destructive, #dc2626)', lineHeight: 1.5 }}>
              This ends the lease immediately, deactivates the tenant (freeing the unit) and waives unpaid cycles that haven't started. It cannot be undone.
            </p>
            <label style={{ display: 'grid', gap: 6 }}>
              <span style={fieldLabelStyle}>Reason (optional)</span>
              <textarea className="scanny-input" rows={3} maxLength={1000} value={reason} onChange={(e) => setReason(e.target.value)} style={{ ...fieldInputStyle, resize: 'vertical' }} disabled={busy} />
            </label>
          </>
        )}
        {error && <p className="scanny-error" style={{ margin: 0 }}>{error}</p>}
        <div style={{ display: 'flex', gap: 10 }}>
          <button type="button" disabled={busy} onClick={onClose} style={{ ...btnSecondaryStyle, flex: 1, justifyContent: 'center' }}>Cancel</button>
          <button
            type="submit"
            disabled={busy}
            style={{
              ...btnPrimaryStyle, flex: 1, justifyContent: 'center',
              ...(kind === 'terminate' ? { background: 'var(--destructive, #dc2626)', borderColor: 'var(--destructive, #dc2626)', color: '#fff' } : {}),
            }}
          >
            {busy ? 'Working…' : title}
          </button>
        </div>
      </form>
    </ModalShell>
  )
}
