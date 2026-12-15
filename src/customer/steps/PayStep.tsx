import { useRef } from 'react'
import { Smartphone, Banknote } from 'lucide-react'
import type { Business } from '../../api/types'
import { formatRemovedIngredients, isLodgingItem } from '../../lib/catalogCart'
import { effectivePrice } from '../../lib/catalogPricing'
import type { PaymentProvider } from '../payments'
import { currency, DEFAULT_SERVICE_FEE_UGX, formatUgPhoneHint, withServiceFee } from '../utils'
import { distributeEqually, redistributeRemaining, type SplitShareDraft } from '../splitValidation'
import type { CartLine } from './CartStep'
import { MoMoPhoneInput, detectProvider } from '../../components/MoMoPhoneInput'
import '../../components/MoMoPhoneInput.css'

export type { SplitShareDraft }

export function PayStep({
  business,
  cartItems,
  cartTotal,
  serviceFeeUgx = DEFAULT_SERVICE_FEE_UGX,
  orderTotal,
  provider,
  phone,
  saveNumber,
  deviceKnown,
  savedPhone,
  phoneError,
  submitting,
  splitEnabled,
  splitShares,
  feeConsent,
  marketingOptIn,
  paymentMethod,
  onPaymentMethod,
  onSplitEnabled,
  onSplitShares,
  onFeeConsent,
  onMarketingOptIn,
  onProvider,
  onPhone,
  onSaveNumber,
}: {
  business: Business
  cartItems: CartLine[]
  cartTotal: number
  serviceFeeUgx?: number
  /** Actual order total from the backend — used for split allocation so amounts match exactly. */
  orderTotal?: number
  provider: PaymentProvider
  phone: string
  saveNumber: boolean
  deviceKnown: boolean
  savedPhone?: string | null
  phoneError?: string | null
  submitting: boolean
  splitEnabled: boolean
  splitShares: SplitShareDraft[]
  feeConsent: boolean
  marketingOptIn: boolean
  paymentMethod: 'MOMO' | 'CASH'
  onPaymentMethod: (method: 'MOMO' | 'CASH') => void
  onSplitEnabled: (enabled: boolean) => void
  onSplitShares: (shares: SplitShareDraft[]) => void
  onFeeConsent: (value: boolean) => void
  onMarketingOptIn: (value: boolean) => void
  onProvider: (provider: PaymentProvider) => void
  onPhone: (value: string) => void
  onSaveNumber: (value: boolean) => void
}) {
  const phoneInputRef = useRef<HTMLInputElement | null>(null)
  const payableTotal = withServiceFee(cartTotal, serviceFeeUgx)
  // Use actual order total for split allocation when available (avoids backend mismatch)
  const splitTotal = orderTotal ?? payableTotal
  const allocated = splitShares.reduce((sum, share) => sum + (Math.round(Number(share.amount)) || 0), 0)
  const remaining = splitTotal - allocated

  function setPeopleCount(count: number) {
    onSplitShares(distributeEqually(splitTotal, count, splitShares))
  }

  function splitEqually() {
    setPeopleCount(splitShares.length || 2)
  }

  function updateShare(index: number, patch: Partial<SplitShareDraft>) {
    // Keep the leading 0 on phone — if the user clears it, restore the prefix.
    if ('phone' in patch && patch.phone !== undefined && patch.phone === '') {
      patch = { ...patch, phone: '0' }
    }
    const updated = splitShares.map((share, i) => (i === index ? { ...share, ...patch } : share))
    // When the user edits an amount, auto-assign the leftover to another share.
    if ('amount' in patch) {
      onSplitShares(redistributeRemaining(splitTotal, updated, index))
    } else {
      onSplitShares(updated)
    }
  }

  function toggleSplit(enabled: boolean) {
    onSplitEnabled(enabled)
    if (!enabled) return
    if (splitShares.length < 2) {
      const seeded = distributeEqually(splitTotal, 2, splitShares)
      // Primary splitter starts with the number already entered for checkout.
      if (phone.trim() && phone.trim() !== '0') {
        seeded[0] = { ...seeded[0], phone }
      }
      onSplitShares(seeded)
      return
    }
    if (phone.trim() && phone.trim() !== '0' && (!splitShares[0]?.phone || splitShares[0].phone === '0')) {
      onSplitShares(splitShares.map((share, i) => (i === 0 ? { ...share, phone } : share)))
    }
  }

  function assignRemainderToPrimary() {
    if (splitShares.length === 0) return
    const othersSum = splitShares
      .slice(1)
      .reduce((sum, share) => sum + (Math.round(Number(share.amount)) || 0), 0)
    const primaryAmount = Math.max(1, splitTotal - othersSum)
    onSplitShares(
      splitShares.map((share, i) => (i === 0 ? { ...share, amount: String(primaryAmount) } : share)),
    )
  }

  function beginChangeSavedNumber() {
    onPhone('0')
    window.setTimeout(() => {
      phoneInputRef.current?.focus()
      phoneInputRef.current?.setSelectionRange(1, 1)
    }, 0)
  }

  return (
    <div className="cm-step cm-step-enter cm-panel">
      <h2>Pay for your order</h2>
      <p className="cm-muted">
        Total {currency(payableTotal)} at <strong>{business.name}</strong>
      </p>
      {business.paymentReference ? <p className="cm-ref">Ref: {business.paymentReference}</p> : null}

      {/* ── Payment method toggle ── */}
      <div className="cm-pay-method-toggle" role="group" aria-label="Payment method">
        <button
          type="button"
          className={`cm-pay-method-btn${paymentMethod === 'MOMO' ? ' active' : ''}`}
          disabled={submitting}
          onClick={() => onPaymentMethod('MOMO')}
        >
          <Smartphone size={15} style={{ flexShrink: 0 }} /> Mobile Money
        </button>
        <button
          type="button"
          className={`cm-pay-method-btn${paymentMethod === 'CASH' ? ' active' : ''}`}
          disabled={submitting}
          onClick={() => onPaymentMethod('CASH')}
        >
          <Banknote size={15} style={{ flexShrink: 0 }} /> Cash
        </button>
      </div>

      <div className="cm-order-strip">
        {cartItems.map((item) => {
          const removed = formatRemovedIngredients(item.removedIngredients)
          const amount =
            isLodgingItem(item) && item.nights
              ? effectivePrice(item) * item.nights * item.quantity
              : effectivePrice(item) * item.quantity
          return (
            <div key={item.lineKey}>
              <span>
                {item.quantity}× {item.name}
                {item.checkInDate && item.checkOutDate
                  ? ` · ${item.checkInDate} → ${item.checkOutDate}`
                  : ''}
                {removed ? <em className="cm-line-removed"> · {removed}</em> : null}
              </span>
              <span>{currency(amount)}</span>
            </div>
          )
        })}
        <div>
          <span>Subtotal</span>
          <span>{currency(cartTotal)}</span>
        </div>
        <div>
          <span>Service fee</span>
          <span>{currency(serviceFeeUgx)}</span>
        </div>
        <div className="cm-order-strip-total">
          <span>Total</span>
          <strong>{currency(payableTotal)}</strong>
        </div>
      </div>
      <div className="cm-check-row">
        <label className="cm-check">
          <input
            type="checkbox"
            checked={feeConsent}
            onChange={(e) => onFeeConsent(e.target.checked)}
            disabled={submitting}
          />
          <span>Confirm total includes service fee</span>
        </label>
        <label className="cm-check">
          <input
            type="checkbox"
            checked={marketingOptIn}
            onChange={(e) => onMarketingOptIn(e.target.checked)}
            disabled={submitting}
          />
          <span>Join offers via WhatsApp</span>
        </label>
      </div>

      {/* ── Cash notice OR MoMo inputs ── */}
      {paymentMethod === 'CASH' ? (
        <div className="cm-cash-notice">
          <p className="cm-cash-notice-title"><Banknote size={16} style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />Pay with cash at the counter</p>
          <p className="cm-muted">
            Your order goes straight to the kitchen. Hand{' '}
            <strong>{currency(payableTotal)}</strong> to staff when it's ready.
            They'll mark it paid on their end.
          </p>
          <label className="cm-field" style={{ marginTop: 12 }}>
            WhatsApp number (optional)
            <MoMoPhoneInput
              value={phone}
              onChange={(v) => onPhone(v)}
              placeholder="07XX XXX XXX"
              disabled={submitting}
              inputClassName=""
            />
          </label>
        </div>
      ) : (
        <>
          <section className="split-pay-panel">
            <label className="cm-check">
              <input
                type="checkbox"
                checked={splitEnabled}
                disabled={submitting}
                onChange={(e) => toggleSplit(e.target.checked)}
              />
              <span>Split this bill (multi-payer)</span>
            </label>

            {splitEnabled ? (
              <>
                <p className="cm-muted" style={{ margin: 0 }}>
                  Bill splits equally across the phones you enter. Lower someone else's amount and the
                  difference moves to <strong>you (primary)</strong>. Each number gets its own MoMo
                  prompt
                  {business.paymentReference ? (
                    <>
                      {' '}
                      under ref <strong>{business.paymentReference}</strong>
                    </>
                  ) : null}
                  .
                </p>
                <label className="cm-field">
                  Number of people
                  <select
                    value={splitShares.length || 2}
                    disabled={submitting}
                    onChange={(e) => setPeopleCount(Number(e.target.value))}
                  >
                    {[2, 3, 4, 5, 6, 7, 8].map((n) => (
                      <option key={n} value={n}>
                        {n} people
                      </option>
                    ))}
                  </select>
                </label>
                <button type="button" className="customer-secondary-btn" disabled={submitting} onClick={splitEqually}>
                  Split equally
                </button>
                <ul>
                  {splitShares.map((share, index) => {
                    const shareAmount = Math.round(Number(share.amount)) || 0
                    const isPrimary = index === 0
                    return (
                      <li key={index} className="split-draft-row split-draft-row-multi">
                        <input
                          type="text"
                          aria-label={isPrimary ? 'Primary splitter name' : `Person ${index + 1} name`}
                          placeholder={isPrimary ? 'You (primary)' : `Guest ${index + 1}`}
                          value={share.name}
                          disabled={submitting}
                          onChange={(e) => updateShare(index, { name: e.target.value })}
                        />
                        <MoMoPhoneInput
                          value={share.phone}
                          onChange={(v) => updateShare(index, { phone: v })}
                          placeholder="07XX XXX XXX"
                          disabled={submitting}
                          aria-label={isPrimary ? 'Primary splitter phone' : `Person ${index + 1} phone`}
                        />
                        <div className="split-amount-cell">
                          <input
                            type="number"
                            min="1"
                            aria-label={isPrimary ? 'Primary splitter amount' : `Person ${index + 1} amount`}
                            placeholder="Amount"
                            value={share.amount}
                            disabled={submitting}
                            onChange={(e) => updateShare(index, { amount: e.target.value })}
                          />
                          {shareAmount > 0 && (
                            <span className="split-amount-hint">
                              {isPrimary ? 'Primary · ' : ''}
                              {currency(shareAmount)}
                            </span>
                          )}
                        </div>
                      </li>
                    )
                  })}
                </ul>
                <div className={`split-remaining ${remaining === 0 ? 'ok' : remaining < 0 ? 'over' : ''}`}>
                  <span>Allocated {currency(allocated)} of {currency(splitTotal)}</span>
                  <strong>
                    {remaining === 0
                      ? 'All allocated — ready to pay'
                      : remaining > 0
                        ? `${currency(remaining)} unallocated`
                        : `Over by ${currency(Math.abs(remaining))}`}
                  </strong>
                  {remaining !== 0 && splitShares.length > 0 && (
                    <button
                      type="button"
                      className="customer-secondary-btn"
                      style={{ marginTop: 4, fontSize: 12, padding: '4px 10px' }}
                      disabled={submitting}
                      onClick={assignRemainderToPrimary}
                    >
                      {remaining > 0
                        ? `Add ${currency(remaining)} to ${splitShares[0]?.name || 'primary'}`
                        : 'Fix allocation on primary'}
                    </button>
                  )}
                </div>
              </>
            ) : null}
          </section>

          {!splitEnabled ? (
            <>
              {deviceKnown && savedPhone ? (
                <div className="cm-saved-box">
                  <p className="cm-eyebrow">Saved on this phone</p>
                  <strong>{formatUgPhoneHint(savedPhone ?? '')}</strong>
                  <p className="cm-muted">
                    {provider
                      ? `We'll send the ${provider} prompt here. Change the number below if needed.`
                      : "We'll send the MoMo prompt here. Change the number below if needed."}
                  </p>
                  <button
                    type="button"
                    className="customer-secondary-btn"
                    disabled={submitting}
                    onClick={beginChangeSavedNumber}
                  >
                    Change number
                  </button>
                </div>
              ) : null}

              <label className="cm-field">
                Mobile money number
                <MoMoPhoneInput
                  value={phone}
                  onChange={(v) => {
                    onPhone(v)
                    const p = detectProvider(v)
                    if (p === 'MTN' || p === 'Airtel') onProvider(p)
                  }}
                  placeholder="07XX XXX XXX"
                  required
                  disabled={submitting}
                  inputClassName=""
                  aria-invalid={Boolean(phoneError)}
                />
                {phoneError ? <span className="cm-field-error">{phoneError}</span> : null}
              </label>

              {!deviceKnown ? (
                <label className="cm-check">
                  <input
                    type="checkbox"
                    checked={saveNumber}
                    onChange={(e) => onSaveNumber(e.target.checked)}
                    disabled={submitting}
                  />
                  <span>Save this number on this phone for faster checkout next time</span>
                </label>
              ) : phoneError ? (
                <p className="cm-field-error">{phoneError}</p>
              ) : null}

              <p className="cm-hint">
                {provider
                  ? `You'll get a ${provider} prompt on your phone. Approve it to complete payment — we won't mark the order paid until confirmation arrives.`
                  : "You'll get a MoMo prompt on your phone. Approve it to complete payment — we won't mark the order paid until confirmation arrives."}
              </p>
            </>
          ) : (
            <p className="cm-hint">
              {provider
                ? `Each person gets a ${provider} prompt for their share. When every share is approved, the order is paid under one Koddly ref.`
                : 'Each person gets a MoMo prompt for their share. When every share is approved, the order is paid under one Koddly ref.'}
            </p>
          )}
        </>
      )}
    </div>
  )
}
