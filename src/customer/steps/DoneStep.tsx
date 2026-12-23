import { Check } from 'lucide-react'
import type { OrderStatus } from '../../api/types'
import { OrderFeedbackForm } from '../OrderFeedbackForm'
import { OrderStatusTracker } from '../OrderStatusTracker'
import type { SplitShareLive } from './WaitingStep'
import { currency } from '../utils'

export function DoneStep({
  businessName,
  orderId,
  publicId,
  phone,
  googleReviewUrl,
  total,
  splitSummary,
  orderStatus,
  trackingLoading,
  trackingError,
  onOpenRewards,
  onOrderMore,
}: {
  businessName: string
  orderId: string | null
  publicId?: string | null
  phone?: string
  googleReviewUrl?: string | null
  total: number
  splitSummary?: SplitShareLive[] | null
  orderStatus: OrderStatus
  trackingLoading?: boolean
  trackingError?: string | null
  onOpenRewards?: () => void
  onOrderMore: () => void
}) {
  const showFeedback = Boolean(publicId && phone)
    && (orderStatus === 'Ready' || orderStatus === 'Completed')

  return (
    <div className="cm-step cm-step-enter cm-panel cm-done">
      <div className="cm-done-icon">
        <Check size={28} />
      </div>
      <h2>Payment confirmed</h2>
      <p className="cm-muted">
        {businessName} has your paid order
        {orderId ? ` (${orderId})` : ''}.
      </p>
      <p className="cm-done-total">{currency(total)}</p>

      {splitSummary && splitSummary.length > 0 ? (
        <div className="cm-receipt-items" style={{ width: '100%', textAlign: 'left', margin: '4px 0 8px' }}>
          <div className="cm-receipt-items-head">
            <span>Split payers (MoMo)</span>
            <span>Number</span>
            <span>Paid</span>
          </div>
          {splitSummary.map((share, index) => (
            <div className="cm-receipt-item-row" key={`${share.phone}-${index}`}>
              <span>{share.name || `Guest ${index + 1}`}</span>
              <span>{share.phone}</span>
              <strong>{currency(share.amount)}</strong>
            </div>
          ))}
        </div>
      ) : null}

      <OrderStatusTracker status={orderStatus} loading={trackingLoading} />
      {trackingError ? <div className="cm-error cm-order-track-error">{trackingError}</div> : null}

      {onOpenRewards ? (
        <div className="cm-done-rewards">
          <p className="cm-muted">You have a welcome gift on this phone — show it to staff.</p>
          <button type="button" className="cm-secondary cm-full" onClick={onOpenRewards}>
            Show welcome gift
          </button>
        </div>
      ) : null}

      {showFeedback && publicId && phone ? (
        <OrderFeedbackForm publicId={publicId} phone={phone} />
      ) : null}

      {googleReviewUrl ? (
        <p className="cm-muted">
          <a href={googleReviewUrl} target="_blank" rel="noreferrer">
            Leave a Google review
          </a>
        </p>
      ) : null}

      <button type="button" className="cm-primary cm-full" onClick={onOrderMore}>
        Order more
      </button>
    </div>
  )
}
