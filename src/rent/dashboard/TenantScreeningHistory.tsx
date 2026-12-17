import { useEffect } from 'react'
import { money } from './format'
import { playScreeningFlagSoundOnce } from './screeningAlert'
import type { TenantScreeningCharge, TenantScreeningResult } from '../types'

const FLAG_RED = '#dc2626'
const OK_GREEN = '#059669'

function isFlaggedStatus(status: string) {
  return status === 'UNPAID' || status === 'OVERDUE' || status === 'PARTIAL'
}

function chargeFlagged(charge: TenantScreeningCharge) {
  return isFlaggedStatus(charge.status) || charge.outstandingAmount > 0
}

function statusColor(status: string) {
  if (status === 'PAID' || status === 'WAIVED') return OK_GREEN
  if (isFlaggedStatus(status)) return FLAG_RED
  return '#6b7280'
}

export function TenantScreeningHistory({
  result,
}: {
  result: TenantScreeningResult
}) {
  if (!result.found) {
    return (
      <div style={{
        padding: '12px 14px',
        borderRadius: 10,
        border: '1.5px solid var(--border)',
        background: 'var(--muted, var(--card))',
        fontSize: 13,
        color: 'var(--muted-foreground)',
      }}>
        {result.message}
      </div>
    )
  }

  const currency = result.currency || 'UGX'
  const flagged = Boolean(
    result.tenantActive
    || result.outstandingAmount > 0
    || result.overdueCharges > 0
    || result.unpaidCharges > 0
    || result.charges.some(chargeFlagged),
  )
  const flagColor = flagged ? FLAG_RED : 'var(--foreground)'
  const mutedFlag = flagged ? FLAG_RED : 'var(--muted-foreground)'
  const blinkClass = flagged ? 'screening-flag-blink' : undefined

  useEffect(() => {
    if (!flagged) return
    playScreeningFlagSoundOnce(`${result.nin}:${result.tenantName}:${result.outstandingAmount}`)
  }, [flagged, result.nin, result.tenantName, result.outstandingAmount])

  return (
    <div
      data-screening-flagged={flagged ? 'true' : 'false'}
      style={{ display: 'grid', gap: 10 }}
    >
      <div className={blinkClass} style={{
        padding: '12px 14px',
        borderRadius: 10,
        border: `1.5px solid ${flagged ? FLAG_RED : 'var(--border)'}`,
        background: flagged ? 'rgba(220, 38, 38, 0.06)' : 'var(--card)',
      }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center' }}>
          <div style={{ fontSize: 15, fontWeight: 800, color: flagColor }}>{result.tenantName}</div>
          {flagged && (
            <span className="screening-flag-blink" style={{
              fontSize: 11,
              fontWeight: 800,
              color: '#fff',
              background: FLAG_RED,
              borderRadius: 5,
              padding: '2px 7px',
            }}>
              Flagged
            </span>
          )}
        </div>
        <div style={{ fontSize: 13, color: mutedFlag, marginTop: 2 }}>
          Last property: {result.propertyName}
          {result.city ? ` · ${result.city}` : ''}
          {result.unitNumber ? ` · Unit ${result.unitNumber}` : ''}
        </div>
        <div style={{ fontSize: 12, color: mutedFlag, marginTop: 4 }}>
          {result.moveInDate ? `Moved in ${result.moveInDate}` : 'Move-in date not recorded'}
          {result.leaseEnd ? ` · lease end ${result.leaseEnd}` : ''}
          {result.leaseStatus ? ` · ${result.leaseStatus.toLowerCase()}` : ''}
          {result.tenantActive ? ' · still occupying' : ' · vacated'}
        </div>
        {result.monthlyAmount != null && (
          <div style={{ fontSize: 13, fontWeight: 700, marginTop: 6, color: flagColor }}>
            {money(result.monthlyAmount, currency)} / month
          </div>
        )}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8 }}>
        <SummaryStat
          label="Paid / waived"
          value={String(result.paidCharges)}
          warn={flagged && result.paidCharges === 0}
        />
        <SummaryStat label="Late" value={String(result.overdueCharges)} warn={result.overdueCharges > 0 || flagged} />
        <SummaryStat
          label="Outstanding"
          value={money(result.outstandingAmount, currency)}
          warn={result.outstandingAmount > 0}
        />
      </div>

      {result.message && (
        <p className={blinkClass} style={{ margin: 0, fontSize: 12, color: mutedFlag, fontWeight: flagged ? 700 : 400 }}>{result.message}</p>
      )}

      {result.charges.length > 0 && (
        <div className={blinkClass} style={{
          border: `1.5px solid ${flagged ? FLAG_RED : 'var(--border)'}`,
          borderRadius: 10,
          overflow: 'hidden',
        }}>
          {result.charges.map((charge) => {
            const flaggedCharge = chargeFlagged(charge)
            const rowColor = flaggedCharge ? FLAG_RED : 'var(--foreground)'
            return (
              <div
                key={`${charge.periodLabel}-${charge.dueDate}-${charge.chargeType}`}
                data-screening-charge-flagged={flaggedCharge ? 'true' : 'false'}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  gap: 12,
                  padding: '8px 12px',
                  borderBottom: `1px solid ${flaggedCharge ? 'rgba(220, 38, 38, 0.25)' : 'var(--border)'}`,
                  fontSize: 13,
                  background: flaggedCharge ? 'rgba(220, 38, 38, 0.06)' : 'transparent',
                  color: rowColor,
                }}
              >
                <div>
                  <div style={{ fontWeight: 700, color: rowColor }}>
                    {charge.label || charge.periodLabel}
                  </div>
                  <div style={{ fontSize: 11, color: flaggedCharge ? FLAG_RED : 'var(--muted-foreground)' }}>
                    Due {charge.dueDate} · paid {money(charge.paidAmount, currency)}
                  </div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontWeight: 700, color: rowColor }}>{money(charge.amount, currency)}</div>
                  <div style={{ fontSize: 11, fontWeight: 700, color: statusColor(charge.status) }}>
                    {charge.status}
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

function SummaryStat({
  label,
  value,
  warn,
}: {
  label: string
  value: string
  warn?: boolean
}) {
  return (
    <div className={warn ? 'screening-flag-blink' : undefined} style={{
      padding: '8px 10px',
      borderRadius: 8,
      border: `1.5px solid ${warn ? FLAG_RED : 'var(--border)'}`,
      background: warn ? 'rgba(220, 38, 38, 0.06)' : 'var(--card)',
    }}>
      <div style={{ fontSize: 11, fontWeight: 600, color: warn ? FLAG_RED : 'var(--muted-foreground)' }}>{label}</div>
      <div style={{ fontSize: 14, fontWeight: 800, color: warn ? FLAG_RED : 'var(--foreground)' }}>{value}</div>
    </div>
  )
}
