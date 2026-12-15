import { Check } from 'lucide-react'
import type { OrderStatus } from '../../api/types'
import { OrderFeedbackForm } from '../OrderFeedbackForm'
import { OrderStatusTracker } from '../OrderStatusTracker'
import { currency } from '../utils'

export function DoneStep({
  businessName,
  orderId,
  publicId,
  phone,
  googleReviewUrl,
  total,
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
