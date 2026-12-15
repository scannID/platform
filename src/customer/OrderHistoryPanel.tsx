import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { PaginationBar } from '../components/PaginationBar'
import { usePagination } from '../hooks/usePagination'
import { operationsApi } from '../api/operations'
import { isValidUgLocalStrict } from '../lib/phone'
import { currency } from './utils'

const SESSION_KEY = 'kodte:customer-history-session'

type HistoryOrder = {
  publicId: string
  businessName: string
  total: number
  status: string
  createdAt: string
}

type Rewards = {
  membershipId: string | null
  points: number
  rewardThreshold: number
  referralCode: string | null
  marketingConsent: boolean
  openOffers: Array<{
    code: string
    title: string
    expiresAt: string
  }>
}

export function OrderHistoryPanel({
  businessId,
  businessName,
  initialPhone = '',
  onClose,
}: {
  businessId: string
  businessName?: string
  initialPhone?: string
  onClose: () => void
}) {
  const [phone, setPhone] = useState(initialPhone)
  const [code, setCode] = useState('')
  const [codeSent, setCodeSent] = useState(false)
  const [orders, setOrders] = useState<HistoryOrder[]>([])
  const [rewards, setRewards] = useState<Rewards | null>(null)
  const [sessionToken, setSessionToken] = useState(() => sessionStorage.getItem(SESSION_KEY) || '')
  const [busy, setBusy] = useState(false)
  const [referralCopied, setReferralCopied] = useState(false)
  const ordersPg = usePagination(orders, { initialPageSize: 10, resetKey: sessionToken })

  function validateLocalPhone(value: string) {
    return isValidUgLocalStrict(value)
  }

  async function loadRewards(token: string) {
    try {
      const result = await operationsApi.getRewards(businessId, token)
      setRewards(result)
    } catch {
      setRewards(null)
    }
  }

  useEffect(() => {
    if (!sessionToken) return
    void (async () => {
      setBusy(true)
      try {
        const result = await operationsApi.listHistory(sessionToken)
        setOrders(result.orders)
        setSessionToken(result.sessionToken)
        sessionStorage.setItem(SESSION_KEY, result.sessionToken)
        await loadRewards(result.sessionToken)
      } catch {
        sessionStorage.removeItem(SESSION_KEY)
        setSessionToken('')
        setOrders([])
        setRewards(null)
      } finally {
        setBusy(false)
      }
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- unlock once on mount when session exists
  }, [businessId])

  async function requestCode() {
    if (!phone.trim()) {
      toast.error('Enter your phone number')
      return
    }
    const phoneError = validateLocalPhone(phone)
    if (phoneError) {
      toast.error(phoneError)
      return
    }
    const normalizedPhone = phone.replace(/\D/g, '')
    setBusy(true)
    try {
      await operationsApi.requestHistoryCode(normalizedPhone)
      setCodeSent(true)
      toast.success('Verification code sent')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not send code')
    } finally {
      setBusy(false)
    }
  }

  async function verify() {
    const phoneError = validateLocalPhone(phone)
    if (phoneError) {
      toast.error(phoneError)
      return
    }
    const normalizedPhone = phone.replace(/\D/g, '')
    setBusy(true)
    try {
      const result = await operationsApi.verifyHistory(normalizedPhone, code.trim())
      sessionStorage.setItem(SESSION_KEY, result.sessionToken)
      setSessionToken(result.sessionToken)
      setOrders(result.orders)
      await loadRewards(result.sessionToken)
      toast.success('Rewards unlocked')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Invalid code')
    } finally {
      setBusy(false)
    }
  }

  async function refresh() {
    if (!sessionToken) return
    setBusy(true)
    try {
      const result = await operationsApi.listHistory(sessionToken)
      setOrders(result.orders)
      setSessionToken(result.sessionToken)
      sessionStorage.setItem(SESSION_KEY, result.sessionToken)
      await loadRewards(result.sessionToken)
    } catch (err) {
      sessionStorage.removeItem(SESSION_KEY)
      setSessionToken('')
      setOrders([])
      setRewards(null)
      toast.error(err instanceof Error ? err.message : 'Session expired')
    } finally {
      setBusy(false)
    }
  }

  async function copyReferral() {
    if (!rewards?.referralCode) return
    const url = new URL(window.location.href)
    url.searchParams.set('ref', rewards.referralCode)
    try {
      await navigator.clipboard.writeText(url.toString())
      setReferralCopied(true)
      toast.success('Invite link copied')
      window.setTimeout(() => setReferralCopied(false), 2000)
    } catch {
      toast.error('Could not copy link')
    }
  }

  return (
    <div className="customer-overlay">
      <div className="customer-overlay-card">
        <div className="customer-overlay-header">
          <h2>My offers & history</h2>
          <button type="button" onClick={onClose} aria-label="Close">×</button>
        </div>

        {!sessionToken ? (
          <div className="history-form">
            <p className="cm-muted" style={{ marginBottom: 12 }}>
              Verify your phone to see offers sent by the restaurant, points, and recent orders
              {businessName ? ` at ${businessName}` : ''}.
            </p>
            <label>
              Phone
              <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="07…" />
            </label>
            {codeSent ? (
              <label>
                Code
                <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="123456" />
              </label>
            ) : null}
            <div className="history-actions">
              {!codeSent ? (
                <button type="button" disabled={busy} onClick={() => void requestCode()}>
                  Send code
                </button>
              ) : (
                <button type="button" disabled={busy} onClick={() => void verify()}>
                  Verify
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="history-list">
            <button type="button" className="customer-secondary-btn" disabled={busy} onClick={() => void refresh()}>
              Refresh
            </button>

            {rewards ? (
              <div className="history-rewards">
                <div className="history-rewards-row">
                  <strong>{rewards.points}</strong>
                  <span> points · reward at {rewards.rewardThreshold}</span>
                </div>
                {rewards.marketingConsent ? (
                  <p className="cm-muted">WhatsApp updates on — gifts come from the restaurant</p>
                ) : (
                  <p className="cm-muted">Join offers at checkout to get gifts over WhatsApp</p>
                )}
                {rewards.referralCode ? (
                  <div className="history-referral">
                    <span>Invite code <strong>{rewards.referralCode}</strong></span>
                    <button type="button" className="customer-secondary-btn" onClick={() => void copyReferral()}>
                      {referralCopied ? 'Copied' : 'Copy invite link'}
                    </button>
                  </div>
                ) : null}
                <h3 className="history-section-title">Sent by restaurant</h3>
                {rewards.openOffers.length > 0 ? (
                  <ul className="history-offers">
                    {rewards.openOffers.map((offer) => (
                      <li key={offer.code}>
                        <strong>{offer.code}</strong>
                        <span> · {offer.title}</span>
                        <div className="text-xs text-muted-foreground">
                          Expires {new Date(offer.expiresAt).toLocaleDateString()}
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="cm-muted">No gifts yet. When the restaurant sends one, it shows up here.</p>
                )}
              </div>
            ) : null}

            <h3 className="history-section-title">Recent orders</h3>
            <ul>
              {ordersPg.pageItems.map((order) => (
                <li key={order.publicId}>
                  <strong>{order.businessName}</strong>
                  <span> · {currency(order.total)} · {order.status}</span>
                  <div className="text-xs text-muted-foreground">
                    {new Date(order.createdAt).toLocaleString()}
                  </div>
                </li>
              ))}
              {orders.length === 0 ? <li>No recent orders for this phone.</li> : null}
            </ul>
            <PaginationBar pagination={ordersPg} hideWhenEmpty={false} />
          </div>
        )}
      </div>
    </div>
  )
}
