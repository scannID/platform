import { type CSSProperties, type FormEvent, useEffect, useState } from 'react'
import { rentDashboardApi } from './api'
import { DatePicker } from '../components/ui/date-picker'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import type { RentUnit, TenantScreeningResult } from './types'
import { TenantScreeningHistory } from './dashboard/TenantScreeningHistory'
import { unlockScreeningAudio } from './dashboard/screeningAlert'
import { SECURITY_DEPOSIT_RULE_MANAGER, monthsPaidBreakdown, splitMonthsPaid } from './securityDeposit'

function money(amount: number, currency: string) {
  return `${amount.toLocaleString()} ${currency}`
}

const fieldLabelStyle: CSSProperties = {
  fontSize: 12,
  fontWeight: 600,
  color: 'var(--muted-foreground)',
  marginBottom: 4,
}

const fieldInputStyle: CSSProperties = {
  width: '100%',
  padding: '9px 12px',
  borderRadius: 8,
  border: '1.5px solid var(--border)',
  background: 'var(--background)',
  color: 'var(--foreground)',
  fontSize: 14,
  fontFamily: 'inherit',
}

const btnPrimaryStyle: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 8,
  padding: '10px 16px',
  borderRadius: 8,
  fontSize: 14,
  fontWeight: 700,
  border: 'none',
  background: 'var(--primary)',
  color: 'var(--primary-foreground)',
  cursor: 'pointer',
  fontFamily: 'inherit',
}

const btnSecondaryStyle: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 8,
  padding: '10px 16px',
  borderRadius: 8,
  fontSize: 14,
  fontWeight: 700,
  border: '1.5px solid var(--border)',
  background: 'var(--card)',
  color: 'var(--foreground)',
  cursor: 'pointer',
  fontFamily: 'inherit',
}

function dueDaySuffix(day: number) {
  if (day === 1 || day === 21) return 'st'
  if (day === 2 || day === 22) return 'nd'
  if (day === 3 || day === 23) return 'rd'
  return 'th'
}

export default function AddTenantModal({
  propertyId,
  unit,
  currency,
  onClose,
  onAdded,
}: {
  propertyId: string
  unit: RentUnit
  currency: string
  onClose: () => void
  onAdded: () => void | Promise<void>
}) {
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [nin, setNin] = useState('')
  const [screening, setScreening] = useState<TenantScreeningResult | null>(null)
  const [screeningBusy, setScreeningBusy] = useState(false)
  const [screeningError, setScreeningError] = useState<string | null>(null)
  // Prefill from the unit’s listed rent — editable for this assignment.
  const [monthlyAmount, setMonthlyAmount] = useState(String(unit.monthlyAmount || ''))
  const [startDate, setStartDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [monthsPaid, setMonthsPaid] = useState('')
  const [depositPaid, setDepositPaid] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const dueDay = Math.min(28, Math.max(1, Number(startDate.slice(8, 10)) || 1))
  const monthsPaidNum = Math.max(0, Math.min(36, Number(monthsPaid) || 0))
  const { rentMonths: rentMonthsPaid } = splitMonthsPaid(monthsPaidNum, depositPaid)
  const rentAmount = Math.max(0, Math.round(Number(monthlyAmount) || 0))
  const normalizedNin = nin.replace(/[\s-]/g, '').toUpperCase()

  useEffect(() => {
    if (normalizedNin.length < 5) {
      setScreening(null)
      setScreeningError(null)
      setScreeningBusy(false)
      return
    }
    let cancelled = false
    setScreeningBusy(true)
    const timer = window.setTimeout(() => {
      void rentDashboardApi.screenTenant(nin, propertyId)
        .then((result) => {
          if (cancelled) return
          setScreening(result)
          setScreeningError(null)
          if (result.found) {
            if (result.tenantName) setName((current) => current.trim() ? current : result.tenantName || '')
            if (result.tenantPhone) setPhone((current) => current.trim() ? current : result.tenantPhone || '')
            if (result.tenantEmail) setEmail((current) => current.trim() ? current : result.tenantEmail || '')
          }
        })
        .catch((err: unknown) => {
          if (cancelled) return
          setScreening(null)
          setScreeningError(err instanceof Error ? err.message : 'Could not screen this NIN')
        })
        .finally(() => {
          if (!cancelled) setScreeningBusy(false)
        })
    }, 400)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [nin, normalizedNin, propertyId])

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    if (!name.trim() || !phone.trim()) {
      setError('Name and phone are required')
      return
    }
    if (!email.trim()) {
      setError('Email is required')
      return
    }
    if (normalizedNin.length < 5) {
      setError('NIN is required so this tenant can be screened later')
      return
    }
    if (rentAmount <= 0) {
      setError('Monthly rent must be greater than 0')
      return
    }
    if (!startDate) {
      setError('Start date is required')
      return
    }
    const prepaid = Math.max(0, Math.min(36, Number(monthsPaid) || 0))
    if (depositPaid && prepaid < 1) {
      setError('The security deposit is one of the months paid — enter at least 1 month paid, or untick the security deposit.')
      return
    }
    unlockScreeningAudio()
    setBusy(true)
    try {
      // Persist edited rent on the unit before creating the lease/charges.
      if (rentAmount !== unit.monthlyAmount) {
        await rentDashboardApi.updateUnit(propertyId, unit.id, { monthlyAmount: rentAmount })
      }
      await rentDashboardApi.addTenant(propertyId, unit.id, {
        name: name.trim(),
        phone: phone.trim(),
        email: email.trim(),
        nationalIdNumber: nin.trim(),
        activationDate: startDate,
        prepaidMonths: prepaid,
        securityDepositReceived: depositPaid,
      })
      await onAdded()
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add tenant')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent className="w-full sm:max-w-xl max-h-[min(92vh,900px)] flex flex-col gap-0 p-0 overflow-hidden" showCloseButton>
        <DialogHeader className="border-b border-border px-6 py-4 pr-12 text-left shrink-0">
          <DialogTitle className="text-lg font-bold">Add tenant — Unit {unit.unitNumber}</DialogTitle>
          <DialogDescription>Assign someone to this vacant unit</DialogDescription>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto px-6 py-5 min-h-0">
        {error && <p className="scanny-error" style={{ marginBottom: 12 }}>{error}</p>}

        <form onSubmit={handleSubmit} style={{ display: 'grid', gap: 12 }} noValidate>
          <label style={{ display: 'grid' }}>
            <span style={fieldLabelStyle}>NIN (National ID) *</span>
            <input
              id="add-tenant-nin"
              name="nationalIdNumber"
              className="scanny-input"
              value={nin}
              onChange={(e) => {
                unlockScreeningAudio()
                setNin(e.target.value)
              }}
              style={fieldInputStyle}
              disabled={busy}
              autoFocus
              placeholder="CM123456789012"
              autoComplete="off"
              inputMode="text"
            />
          </label>
          {screeningBusy && (
            <p style={{ margin: 0, fontSize: 12, color: 'var(--muted-foreground)' }}>Checking last property history…</p>
          )}
          {screeningError && <p className="scanny-error" style={{ margin: 0 }}>{screeningError}</p>}
          {screening && <TenantScreeningHistory result={screening} />}
          <label style={{ display: 'grid' }}>
            <span style={fieldLabelStyle}>Name *</span>
            <input
              className="scanny-input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              style={fieldInputStyle}
              disabled={busy}
            />
          </label>
          <label style={{ display: 'grid' }}>
            <span style={fieldLabelStyle}>Phone *</span>
            <input
              className="scanny-input"
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              style={fieldInputStyle}
              disabled={busy}
            />
          </label>
          <label style={{ display: 'grid' }}>
            <span style={fieldLabelStyle}>Email *</span>
            <input
              className="scanny-input"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              style={fieldInputStyle}
              disabled={busy}
            />
          </label>
          <label style={{ display: 'grid' }}>
            <span style={fieldLabelStyle}>
              Monthly rent *{' '}
              <span style={{ fontWeight: 500, color: 'var(--muted-foreground)' }}>
                (from unit · editable)
              </span>
            </span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <input
                className="scanny-input"
                type="number"
                min={1}
                step={1}
                value={monthlyAmount}
                onChange={(e) => setMonthlyAmount(e.target.value)}
                style={{ ...fieldInputStyle, flex: 1 }}
                disabled={busy}
              />
              <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--muted-foreground)', whiteSpace: 'nowrap' }}>
                {currency}
              </span>
            </div>
            {unit.monthlyAmount > 0 && rentAmount !== unit.monthlyAmount && (
              <span style={{ marginTop: 4, fontSize: 11, color: 'var(--muted-foreground)' }}>
                Unit was listed at {money(unit.monthlyAmount, currency)}
              </span>
            )}
          </label>
          <label style={{ display: 'grid' }}>
            <span style={fieldLabelStyle}>Start date *</span>
            <DatePicker
              value={startDate}
              onChange={setStartDate}
              disabled={busy}
              placeholder="Select start date"
            />
          </label>
          <label style={{ display: 'grid' }}>
            <span style={fieldLabelStyle}>Total months paid (optional — leave 0 if nothing collected yet)</span>
            <input
              className="scanny-input"
              type="number"
              min={0}
              max={36}
              placeholder="0"
              value={monthsPaid}
              onChange={(e) => setMonthsPaid(e.target.value)}
              style={fieldInputStyle}
              disabled={busy}
            />
          </label>
          {startDate && (
            <p style={{ margin: 0, fontSize: 12, color: 'var(--muted-foreground)' }}>
              Due day auto-set to the {dueDay}{dueDaySuffix(dueDay)} each month
              {rentMonthsPaid > 0
                ? ` · first ${rentMonthsPaid} month(s) recorded as rent paid · ${money(rentAmount * rentMonthsPaid, currency)}`
                : ' · no rent recorded as paid — rent will show as unpaid until collected · 12-month lease'}
            </p>
          )}
          <label
            style={{
              display: 'flex', alignItems: 'flex-start', gap: 10, fontSize: 13, cursor: 'pointer',
              padding: '10px 12px', borderRadius: 10, border: '1.5px solid var(--border)',
            }}
          >
            <input
              type="checkbox"
              checked={depositPaid}
              onChange={(e) => setDepositPaid(e.target.checked)}
              disabled={busy}
              style={{ marginTop: 3 }}
            />
            <span style={{ display: 'grid', gap: 3 }}>
              <strong style={{ fontWeight: 700 }}>
                Security deposit included
                {rentAmount > 0 ? ` (${money(rentAmount, currency)})` : ''}
              </strong>
              <span style={{ fontSize: 12, color: 'var(--muted-foreground)', lineHeight: 1.45 }}>
                {SECURITY_DEPOSIT_RULE_MANAGER}
              </span>
              {depositPaid && monthsPaidNum > 0 && (
                <span style={{ fontSize: 12, fontWeight: 700, color: '#059669' }}>
                  {monthsPaidBreakdown(monthsPaidNum, true)}
                </span>
              )}
            </span>
          </label>
          <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
            <button type="submit" disabled={busy} style={{ ...btnPrimaryStyle, flex: 1 }}>
              {busy ? 'Assigning…' : 'Assign tenant'}
            </button>
            <button type="button" disabled={busy} onClick={onClose} style={btnSecondaryStyle}>
              Cancel
            </button>
          </div>
        </form>
        </div>
      </DialogContent>
    </Dialog>
  )
}
