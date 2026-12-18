import { type FormEvent, useCallback, useEffect, useState } from 'react'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { rentDashboardApi } from '../api'
import type { DepositLedgerResponse, RentUnit, UnitDashboardRow } from '../types'
import { money, periodDisplay } from './format'
import { btnPrimaryStyle, btnSecondaryStyle, fieldInputStyle, fieldLabelStyle } from './styles'
import { ModalShell } from './opsShared'
import { QRCodePanel } from './QRCodePanel'
import { StatusBadge } from './StatusBadge'

function depositStatusLabel(status: string) {
  if (status === 'HELD') return 'Held'
  if (status === 'PARTIAL') return 'Partially settled'
  if (status === 'REFUNDED') return 'Refunded'
  return 'None recorded'
}

function depositStatusColor(status: string) {
  if (status === 'HELD') return '#059669'
  if (status === 'PARTIAL') return '#d97706'
  if (status === 'REFUNDED') return '#64748b'
  return 'var(--muted-foreground)'
}

function entryTypeLabel(type: string) {
  if (type === 'RECEIVED') return 'Received'
  if (type === 'REFUND') return 'Refunded'
  if (type === 'DEDUCTION') return 'Deducted'
  return type
}

export function UnitSheet({
  row,
  propertyId,
  currency,
  onClose,
  onChanged,
  onRequestAddTenant,
}: {
  row: UnitDashboardRow
  propertyId: string
  currency: string
  onClose: () => void
  onChanged: () => void
  onRequestAddTenant: (unit: RentUnit) => void
}) {
  const { unit, currentCharge } = row
  const tenant = unit.activeTenant
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [flash, setFlash] = useState<string | null>(null)
  const [ledger, setLedger] = useState<DepositLedgerResponse | null>(null)
  const [ledgerLoading, setLedgerLoading] = useState(false)

  const loadLedger = useCallback(async () => {
    setLedgerLoading(true)
    try {
      const res = await rentDashboardApi.getDepositLedger(propertyId, unit.id)
      setLedger(res)
    } catch {
      setLedger(null)
    } finally {
      setLedgerLoading(false)
    }
  }, [propertyId, unit.id])

  useEffect(() => {
    void loadLedger()
  }, [loadLedger])

  const [confirmDeactivate, setConfirmDeactivate] = useState(false)
  const [partialRefundOpen, setPartialRefundOpen] = useState(false)
  const [partialAmount, setPartialAmount] = useState('')
  const [partialNote, setPartialNote] = useState('Partial security deposit refund')

  function removeTenant() {
    if (!tenant) return
    setConfirmDeactivate(true)
  }

  async function confirmRemoveTenant() {
    if (!tenant) return
    setBusy(true)
    setErr(null)
    try {
      await rentDashboardApi.deactivateTenant(propertyId, unit.id, tenant.id)
      setConfirmDeactivate(false)
      onChanged()
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not deactivate tenant')
      setConfirmDeactivate(false)
    } finally {
      setBusy(false)
    }
  }

  async function submitRefund(amount: number, note: string, full: boolean) {
    if (!ledger || ledger.depositHeld <= 0) return
    if (!Number.isFinite(amount) || amount <= 0) {
      setErr('Enter a refund amount greater than 0')
      return
    }
    if (amount > ledger.depositHeld) {
      setErr(`Amount exceeds deposit held (${ledger.depositHeld.toLocaleString()} ${currency})`)
      return
    }
    setBusy(true)
    setErr(null)
    try {
      const res = await rentDashboardApi.addDepositLedgerEntry(propertyId, unit.id, {
        entryType: 'REFUND',
        amount: Math.round(amount),
        note: note.trim() || undefined,
      })
      setLedger(res)
      setPartialRefundOpen(false)
      setFlash(full ? 'Security deposit marked refunded.' : 'Partial refund recorded.')
      onChanged()
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not record refund')
    } finally {
      setBusy(false)
    }
  }

  async function refundDeposit(full: boolean) {
    if (!ledger || ledger.depositHeld <= 0) return
    if (full) {
      await submitRefund(ledger.depositHeld, 'Full security deposit refunded', true)
      return
    }
    setPartialAmount(String(ledger.depositHeld))
    setPartialNote('Partial security deposit refund')
    setErr(null)
    setPartialRefundOpen(true)
  }

  function handlePartialRefundSubmit(e: FormEvent) {
    e.preventDefault()
    void submitRefund(Number(partialAmount), partialNote, false)
  }

  const status = ledger?.status ?? 'NONE'
  const statusColor = depositStatusColor(status)

  return (
    <>
    <ModalShell title={`Unit ${unit.unitNumber}`} subtitle={unit.floor || 'No floor'} onClose={onClose} width={780} padding={28}>
      {err && <p className="scanny-error" style={{ marginBottom: 14, fontSize: 13 }}>{err}</p>}
      {flash && <p className="scanny-hint scanny-hint-ok" style={{ marginBottom: 14 }}>{flash}</p>}

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 28, alignItems: 'start' }}>
        {/* Left column */}
        <div style={{ display: 'grid', gap: 22 }}>
          <section style={{ padding: '4px 2px 2px' }}>
            <p style={{ margin: 0, fontSize: 11, fontWeight: 700, color: 'var(--muted-foreground)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Unit</p>
            <div style={{ marginTop: 12, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px 18px', fontSize: 13 }}>
              <div>
                <p style={{ margin: 0, fontSize: 11, color: 'var(--muted-foreground)' }}>Monthly rent</p>
                <p style={{ margin: '4px 0 0', fontWeight: 700 }}>{money(unit.monthlyAmount, currency)}</p>
              </div>
              <div>
                <p style={{ margin: 0, fontSize: 11, color: 'var(--muted-foreground)' }}>Floor</p>
                <p style={{ margin: '4px 0 0', fontWeight: 600 }}>{unit.floor || '—'}</p>
              </div>
              {(unit.bedrooms != null || unit.bathrooms != null) && (
                <>
                  <div>
                    <p style={{ margin: 0, fontSize: 11, color: 'var(--muted-foreground)' }}>Bedrooms</p>
                    <p style={{ margin: '4px 0 0', fontWeight: 600 }}>{unit.bedrooms ?? '—'}</p>
                  </div>
                  <div>
                    <p style={{ margin: 0, fontSize: 11, color: 'var(--muted-foreground)' }}>Bathrooms</p>
                    <p style={{ margin: '4px 0 0', fontWeight: 600 }}>{unit.bathrooms ?? '—'}</p>
                  </div>
                </>
              )}
            </div>
            {unit.amenities && (
              <p style={{ margin: '14px 0 0', fontSize: 12, color: 'var(--muted-foreground)', lineHeight: 1.5 }}>
                {unit.amenities.replace(/\[SECURITY_DEPOSIT_REQUIRED\]/g, '').replace(/,\s*,/g, ',').replace(/^,\s*|,\s*$/g, '').trim() || '—'}
              </p>
            )}
          </section>

          <section style={{ borderTop: '1px solid var(--border)', paddingTop: 20, paddingInline: 2 }}>
            <p style={{ margin: 0, fontSize: 11, fontWeight: 700, color: 'var(--muted-foreground)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Tenant</p>
            {tenant ? (
              <div style={{ marginTop: 12 }}>
                <p style={{ margin: 0, fontWeight: 700, fontSize: 15 }}>{tenant.name}</p>
                <p style={{ margin: '6px 0 0', fontSize: 13, color: 'var(--muted-foreground)' }}>{tenant.phone}</p>
                {tenant.email && <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--muted-foreground)' }}>{tenant.email}</p>}
                <div style={{ display: 'flex', gap: 18, marginTop: 12, fontSize: 12, color: 'var(--muted-foreground)', flexWrap: 'wrap' }}>
                  {tenant.moveInDate && <span>Move-in {tenant.moveInDate.slice(0, 10)}</span>}
                  {tenant.leaseEnd && <span>Lease ends {tenant.leaseEnd.slice(0, 10)}</span>}
                </div>
                <button type="button" disabled={busy} onClick={removeTenant} style={{ ...btnSecondaryStyle, marginTop: 14, color: 'var(--destructive)', borderColor: 'var(--destructive)', padding: '8px 14px' }}>
                  Remove tenant
                </button>
              </div>
            ) : (
              <div style={{ marginTop: 12 }}>
                <p style={{ margin: 0, fontSize: 13, color: 'var(--muted-foreground)' }}>Vacant</p>
                <button
                  type="button"
                  onClick={() => onRequestAddTenant(unit)}
                  style={{ ...btnSecondaryStyle, marginTop: 12, padding: '8px 14px' }}
                >
                  Add tenant
                </button>
              </div>
            )}
          </section>

          <section style={{ borderTop: '1px solid var(--border)', paddingTop: 20, paddingInline: 2 }}>
            <p style={{ margin: 0, fontSize: 11, fontWeight: 700, color: 'var(--muted-foreground)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Current charge</p>
            {currentCharge ? (
              <div style={{ marginTop: 12 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
                  <StatusBadge status={currentCharge.status} />
                  <span style={{ fontSize: 13 }}>{money(currentCharge.amount, currency)}</span>
                </div>
                {currentCharge.outstandingAmount > 0 && currentCharge.status !== 'PAID' && (
                  <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--destructive)' }}>
                    Outstanding {money(currentCharge.outstandingAmount, currency)}
                  </p>
                )}
                <p style={{ margin: '6px 0 0', fontSize: 12, color: 'var(--muted-foreground)' }}>
                  {currentCharge.status === 'OVERDUE' ? 'Late since' : 'Due'}{' '}
                  {currentCharge.dueDate.slice(0, 10)} · {periodDisplay(currentCharge.periodLabel)}
                </p>
              </div>
            ) : (
              <p style={{ margin: '12px 0 0', fontSize: 13, color: 'var(--muted-foreground)', lineHeight: 1.45 }}>
                {tenant ? 'Charge will appear automatically for this cycle.' : 'No charge this period.'}
              </p>
            )}
            <p style={{ margin: '14px 0 0', fontSize: 11, color: 'var(--muted-foreground)', lineHeight: 1.45 }}>
              Utility bills are set in property Config — they apply to all occupied units.
            </p>
          </section>
        </div>

        {/* Right column */}
        <div style={{ display: 'grid', gap: 22 }}>
          <section style={{ padding: '4px 2px 2px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
              <p style={{ margin: 0, fontSize: 11, fontWeight: 700, color: 'var(--muted-foreground)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                Security deposit
              </p>
              <span style={{
                fontSize: 11,
                fontWeight: 700,
                color: statusColor,
                background: `${statusColor}18`,
                border: `1px solid ${statusColor}33`,
                borderRadius: 5,
                padding: '3px 9px',
              }}>
                {ledgerLoading ? '…' : depositStatusLabel(status)}
              </span>
            </div>
            <div style={{ marginTop: 14, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px 16px', fontSize: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
                <span style={{ color: 'var(--muted-foreground)' }}>Held (1 month)</span>
                <span style={{ fontWeight: 700 }}>{money(ledger?.depositHeld ?? 0, currency)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
                <span style={{ color: 'var(--muted-foreground)' }}>Paid (total)</span>
                <span style={{ fontWeight: 700 }}>{money((ledger?.totalPaid ?? 0) > 0 ? ledger!.totalPaid! : (ledger?.depositReceived ?? 0), currency)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
                <span style={{ color: 'var(--muted-foreground)' }}>Refunded</span>
                <span style={{ fontWeight: 700 }}>{money(ledger?.depositRefunded ?? 0, currency)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
                <span style={{ color: 'var(--muted-foreground)' }}>Deducted</span>
                <span style={{ fontWeight: 700 }}>{money(ledger?.depositDeducted ?? 0, currency)}</span>
              </div>
            </div>
            {(ledger?.monthsPaid ?? 0) > 0 && (ledger?.monthlyRent ?? 0) > 0 && (
              <p style={{ margin: '10px 0 0', fontSize: 11, color: 'var(--muted-foreground)', lineHeight: 1.45 }}>
                {ledger!.monthsPaid} {ledger!.monthsPaid === 1 ? 'month' : 'months'} paid × {money(ledger!.monthlyRent!, currency)} = {money(ledger!.totalPaid ?? 0, currency)}.
                {(ledger!.depositHeld > 0 || ledger!.depositReceived > 0) ? ' One month of that is held as the refundable deposit.' : ''}
              </p>
            )}
            {(ledger?.entries?.length ?? 0) > 0 && (
              <div style={{ marginTop: 14, maxHeight: 168, overflowY: 'auto', borderTop: '1px solid var(--border)', paddingTop: 12, display: 'grid', gap: 10 }}>
                {ledger!.entries.map((e) => (
                  <div key={e.id} style={{ display: 'grid', gap: 3, fontSize: 11 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
                      <span style={{ color: 'var(--muted-foreground)', fontWeight: 600 }}>
                        {entryTypeLabel(e.entryType)}
                        {e.createdAt
                          ? ` · ${new Date(e.createdAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}`
                          : ''}
                      </span>
                      <span style={{ fontWeight: 700 }}>{money(e.amount, currency)}</span>
                    </div>
                    {e.note?.trim() && (
                      <p style={{ margin: 0, color: 'var(--muted-foreground)', lineHeight: 1.4 }}>
                        {e.note.trim()}
                      </p>
                    )}
                    {e.createdBy && (
                      <p style={{ margin: 0, color: 'var(--muted-foreground)', opacity: 0.75, fontSize: 10 }}>
                        by {e.createdBy}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
            {(ledger?.depositHeld ?? 0) > 0 && (
              <div style={{ display: 'flex', gap: 10, marginTop: 14, flexWrap: 'wrap' }}>
                <button type="button" disabled={busy} onClick={() => void refundDeposit(true)} style={{ ...btnPrimaryStyle, padding: '8px 14px', fontSize: 12 }}>
                  Mark refunded
                </button>
                <button type="button" disabled={busy} onClick={() => void refundDeposit(false)} style={{ ...btnSecondaryStyle, padding: '8px 14px', fontSize: 12 }}>
                  Partial refund
                </button>
              </div>
            )}
            {status === 'REFUNDED' && (
              <p style={{ margin: '12px 0 0', fontSize: 11, color: 'var(--muted-foreground)', lineHeight: 1.45 }}>
                Tenant pay page shows this refund with date and note.
              </p>
            )}
            {status === 'NONE' && !ledgerLoading && (
              <p style={{ margin: '12px 0 0', fontSize: 11, color: 'var(--muted-foreground)', lineHeight: 1.45 }}>
                Posted automatically when a tenant is assigned with deposit paid.
              </p>
            )}
          </section>

          {unit.qrCodeUrl && (
            <section style={{ borderTop: '1px solid var(--border)', paddingTop: 20, paddingInline: 2 }}>
              <p style={{ margin: 0, fontSize: 11, fontWeight: 700, color: 'var(--muted-foreground)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                Unit QR
              </p>
              <p style={{ margin: '10px 0 14px', fontSize: 12, color: 'var(--muted-foreground)', lineHeight: 1.45 }}>
                Tenant scans to view activity and pay rent.
              </p>
              <div style={{ padding: '16px 14px', borderRadius: 12, border: '1px solid var(--border)', background: 'var(--muted)' }}>
                <QRCodePanel
                  url={unit.qrCodeUrl}
                  label={`Unit ${unit.unitNumber}`}
                  sublabel={tenant?.name ?? 'Door sticker'}
                  defaultExpanded
                  size={148}
                />
              </div>
            </section>
          )}
        </div>
      </div>
    </ModalShell>

    <ConfirmDialog
      open={confirmDeactivate}
      onOpenChange={(open) => { if (!open) setConfirmDeactivate(false) }}
      title="Deactivate tenant?"
      description="This tenant will be deactivated and will no longer be able to pay via their link."
      confirmLabel="Deactivate"
      destructive
      busy={busy}
      onConfirm={confirmRemoveTenant}
    />

    {partialRefundOpen && ledger && (
      <ModalShell
        title="Partial security deposit refund"
        subtitle={`Deposit held: ${ledger.depositHeld.toLocaleString()} ${currency}`}
        onClose={() => { if (!busy) setPartialRefundOpen(false) }}
        width={400}
      >
        <form onSubmit={handlePartialRefundSubmit} style={{ display: 'grid', gap: 12 }}>
          <label style={{ display: 'grid', gap: 6 }}>
            <span style={fieldLabelStyle}>Refund amount ({currency})</span>
            <input
              className="scanny-input"
              type="number"
              min={1}
              max={ledger.depositHeld}
              required
              value={partialAmount}
              onChange={(e) => setPartialAmount(e.target.value)}
              style={fieldInputStyle}
              disabled={busy}
              autoFocus
            />
          </label>
          <label style={{ display: 'grid', gap: 6 }}>
            <span style={fieldLabelStyle}>Note (optional)</span>
            <input
              className="scanny-input"
              type="text"
              maxLength={500}
              value={partialNote}
              onChange={(e) => setPartialNote(e.target.value)}
              style={fieldInputStyle}
              disabled={busy}
            />
          </label>
          {err && <p className="scanny-error" style={{ margin: 0 }}>{err}</p>}
          <div style={{ display: 'flex', gap: 10 }}>
            <button
              type="button"
              disabled={busy}
              onClick={() => setPartialRefundOpen(false)}
              style={{ ...btnSecondaryStyle, flex: 1, justifyContent: 'center' }}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              style={{ ...btnPrimaryStyle, flex: 1, justifyContent: 'center' }}
            >
              {busy ? 'Saving…' : 'Record refund'}
            </button>
          </div>
        </form>
      </ModalShell>
    )}
    </>
  )
}
