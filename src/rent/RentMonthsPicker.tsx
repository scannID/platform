import { useState } from 'react'
import { Check, CalendarClock, Clock, RefreshCw, ChevronDown, ChevronUp } from 'lucide-react'
import type { PayablePeriod } from './types'

function money(n: number, currency: string) {
  return `${n.toLocaleString()} ${currency}`
}

export function monthName(label: string): string {
  try {
    const [y, m] = label.split('-')
    return new Date(Number(y), Number(m) - 1, 1).toLocaleDateString([], { month: 'long', year: 'numeric' })
  } catch {
    return label
  }
}

function dueText(iso: string | null): string {
  if (!iso) return ''
  try {
    return new Date(iso).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' })
  } catch {
    return iso
  }
}

const ORANGE = '#e86a17'

const KIND_STYLE: Record<PayablePeriod['status'], { label: string; color: string }> = {
  OVERDUE: { label: 'Overdue', color: 'var(--rp-red)' },
  PARTIAL: { label: 'Part paid', color: 'var(--rp-amber)' },
  UNPAID: { label: 'Due now', color: 'var(--rp-blue)' },
  UPCOMING: { label: 'Pay ahead', color: 'var(--rp-green)' },
}

export interface MonthsLeaseInfo {
  leaseEnd: string | null
  leaseStatus: 'ACTIVE' | 'EXPIRED' | null
  renewalBlocked: 'NOTICE' | 'LAPSED' | null
  noticeEffectiveDate: string | null
}

/** Explains what paying does to the lease (auto-renewal) or why renewal is closed. */
function LeaseBanner({ lease, periods }: { lease: MonthsLeaseInfo; periods: PayablePeriod[] }) {
  const renewing = periods.some((p) => p.renewsLease)
  let tone: string | null = null
  let text: string | null = null

  if (lease.renewalBlocked === 'NOTICE') {
    tone = 'var(--rp-amber)'
    text = `Your property manager has given notice to vacate${
      lease.noticeEffectiveDate ? ` by ${dueText(lease.noticeEffectiveDate)}` : ''
    }, so your lease will not renew. You can pay rent up to that date.`
  } else if (lease.renewalBlocked === 'LAPSED') {
    tone = 'var(--rp-red)'
    text = `Your lease ended${
      lease.leaseEnd ? ` on ${dueText(lease.leaseEnd)}` : ''
    }. Please contact your property manager to continue your tenancy.`
  } else if (renewing) {
    tone = 'var(--rp-blue)'
    text = `Your lease ${lease.leaseStatus === 'EXPIRED' ? 'ended' : 'ends'}${
      lease.leaseEnd ? ` on ${dueText(lease.leaseEnd)}` : ''
    }. Paying a month marked "Renews lease" extends it automatically by every month you pay.`
  }
  if (!text || !tone) return null
  return (
    <div
      role="status"
      style={{
        display: 'flex',
        gap: 8,
        alignItems: 'flex-start',
        padding: '10px 12px',
        marginBottom: 12,
        borderRadius: 10,
        fontSize: 12,
        lineHeight: 1.45,
        border: `1px solid ${tone}`,
        background: `color-mix(in srgb, ${tone} 8%, transparent)`,
      }}
    >
      <RefreshCw size={14} style={{ flexShrink: 0, marginTop: 1, color: tone }} />
      <span>{text}</span>
    </div>
  )
}

/** Amount that one period adds to a payment (outstanding minus anything already in flight). */
export function periodAvailable(p: PayablePeriod): number {
  return Math.max(0, p.outstanding - p.pending)
}

/**
 * Lists exactly which months a payment will cover. Months must be paid oldest first,
 * so ticking a month also ticks every earlier one, and un-ticking one clears the later ones.
 */
export function MonthsPicker({
  periods,
  lease,
  paidThrough,
  selected,
  currency,
  disabled,
  onChange,
}: {
  periods: PayablePeriod[]
  lease?: MonthsLeaseInfo | null
  /** Last day already paid for (ISO); new months start after it. */
  paidThrough?: string | null
  selected: string[]
  currency: string
  disabled?: boolean
  onChange: (labels: string[]) => void
}) {
  // Only the leading run of payable months can be chosen; a month with a payment
  // already in progress blocks everything after it until that payment settles.
  const prefix: string[] = []
  for (const p of periods) {
    if (!p.payable) break
    prefix.push(p.periodLabel)
  }
  const selectedCount = prefix.filter((l) => selected.includes(l)).length
  // Once months are picked, the other months below are tucked away (they can be re-opened).
  const [showAll, setShowAll] = useState(false)
  const collapsed = selectedCount > 0 && !showAll
  // Months still not ticked: drops by one every time another month is added.
  const otherCount = Math.max(0, periods.length - selectedCount)
  const hiddenCount = otherCount
  const total = periods
    .filter((p) => selected.includes(p.periodLabel))
    .reduce((sum, p) => sum + periodAvailable(p), 0)

  function toggle(index: number) {
    // Clicking a ticked month un-ticks it and later ones; otherwise tick up to it.
    const count = index < selectedCount ? index : index + 1
    onChange(prefix.slice(0, count))
  }

  return (
    <div className="rp-card" style={{ marginBottom: 14 }}>
      <p className="rp-section-heading" style={{ marginBottom: 4 }}>What you're paying for</p>
      {paidThrough ? (
        <p style={{ margin: '0 0 12px', fontSize: 12, color: 'var(--rp-muted)', display: 'flex', alignItems: 'center', gap: 6 }}>
          <Check size={13} strokeWidth={3} style={{ color: 'var(--rp-green)' }} />
          Paid through <strong style={{ color: 'var(--rp-text)' }}>{dueText(paidThrough)}</strong>. New months start after this.
        </p>
      ) : (
        <p style={{ margin: '0 0 12px', fontSize: 12, color: 'var(--rp-muted)' }}>Tick the months you want to pay.</p>
      )}

      {prefix.length > 1 && (
        <button
          type="button"
          disabled={disabled}
          onClick={() => onChange(selectedCount > 0 ? [] : prefix.slice(0, Math.min(3, prefix.length)))}
          style={{
            width: '100%',
            marginBottom: 12,
            padding: '11px 14px',
            borderRadius: 12,
            fontFamily: 'inherit',
            fontSize: 13,
            fontWeight: 800,
            cursor: disabled ? 'not-allowed' : 'pointer',
            color: selectedCount > 0 ? '#fff' : ORANGE,
            background: selectedCount > 0 ? ORANGE : 'transparent',
            border: `1.5px solid ${ORANGE}`,
          }}
        >
          {/* Starts at 3 and follows the ticks: add a month and it reads 4, remove one and it drops. */}
          Pay next {selectedCount > 0 ? selectedCount : Math.min(3, prefix.length)} month{(selectedCount > 0 ? selectedCount : Math.min(3, prefix.length)) === 1 ? '' : 's'}
        </button>
      )}
      {lease && <LeaseBanner lease={lease} periods={periods} />}

      <div style={{ display: 'grid', gap: 8, maxHeight: 380, overflowY: 'auto', paddingRight: 2 }}>
        {periods.map((p) => {
          const idx = prefix.indexOf(p.periodLabel)
          if (collapsed && !(idx >= 0 && selected.includes(p.periodLabel))) return null
          const selectable = idx >= 0 && !disabled
          const checked = selected.includes(p.periodLabel) && idx >= 0
          const inProgress = !p.payable && p.pending > 0
          const style = KIND_STYLE[p.status]
          return (
            <button
              key={p.periodLabel}
              type="button"
              onClick={() => selectable && toggle(idx)}
              disabled={!selectable}
              aria-pressed={checked}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                textAlign: 'left',
                padding: '12px 14px',
                borderRadius: 12,
                fontFamily: 'inherit',
                color: 'inherit',
                cursor: selectable ? 'pointer' : 'not-allowed',
                opacity: selectable || inProgress ? 1 : 0.55,
                border: `1.5px solid ${checked ? ORANGE : 'var(--rp-border)'}`,
                background: checked
                  ? 'color-mix(in srgb, #e86a17 9%, transparent)'
                  : 'transparent',
              }}
            >
              <span
                style={{
                  width: 22,
                  height: 22,
                  borderRadius: 7,
                  flexShrink: 0,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  border: `1.5px solid ${checked ? ORANGE : 'var(--rp-border)'}`,
                  background: checked ? ORANGE : 'transparent',
                  color: '#fff',
                }}
              >
                {checked && <Check size={14} strokeWidth={3} />}
              </span>

              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <strong style={{ fontSize: 14 }}>{monthName(p.periodLabel)}</strong>
                  <span
                    style={{
                      fontSize: 10,
                      fontWeight: 800,
                      textTransform: 'uppercase',
                      letterSpacing: '0.05em',
                      color: style.color,
                      border: `1px solid ${style.color}`,
                      borderRadius: 6,
                      padding: '1px 6px',
                    }}
                  >
                    {style.label}
                  </span>
                  {p.renewsLease && (
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 3,
                        fontSize: 10,
                        fontWeight: 800,
                        textTransform: 'uppercase',
                        letterSpacing: '0.05em',
                        color: 'var(--rp-blue)',
                        border: '1px solid var(--rp-blue)',
                        borderRadius: 6,
                        padding: '1px 6px',
                      }}
                    >
                      <RefreshCw size={9} /> Renews lease
                    </span>
                  )}
                </span>
                <span
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 5,
                    marginTop: 3,
                    fontSize: 11,
                    color: inProgress ? 'var(--rp-amber)' : 'var(--rp-muted)',
                  }}
                >
                  {inProgress ? <Clock size={11} /> : <CalendarClock size={11} />}
                  {inProgress
                    ? 'Payment in progress — approve the prompt on your phone'
                    : p.dueDate
                      ? `${p.kind === 'ARREARS' ? 'Was due' : 'Due'} ${dueText(p.dueDate)}`
                      : ''}
                </span>
              </span>

              <strong style={{ fontSize: 14, flexShrink: 0 }}>
                {money(periodAvailable(p) > 0 ? periodAvailable(p) : p.outstanding, currency)}
              </strong>
            </button>
          )
        })}
      </div>

      {selectedCount > 0 && periods.length > selectedCount && (
        <button
          type="button"
          onClick={() => setShowAll((v) => !v)}
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
            width: '100%',
            marginTop: 10,
            padding: '9px 12px',
            borderRadius: 10,
            fontFamily: 'inherit',
            fontSize: 12,
            fontWeight: 700,
            cursor: 'pointer',
            color: ORANGE,
            background: 'transparent',
            border: '1px dashed ' + ORANGE,
          }}
        >
          {collapsed ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
          {collapsed
            ? `Show ${hiddenCount} more month${hiddenCount === 1 ? '' : 's'}`
            : `Hide ${otherCount} other month${otherCount === 1 ? '' : 's'}`}
        </button>
      )}

      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginTop: 14,
          paddingTop: 12,
          borderTop: '1px dashed var(--rp-border)',
          fontSize: 13,
        }}
      >
        <span style={{ color: 'var(--rp-muted)' }}>
          {selectedCount === 0
            ? 'Select the months to pay'
            : `${selectedCount} month${selectedCount === 1 ? '' : 's'} selected`}
        </span>
        <strong style={{ fontSize: 16 }}>{money(total, currency)}</strong>
      </div>
    </div>
  )
}
