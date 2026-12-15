import { useMemo } from 'react'
import { Megaphone, X } from 'lucide-react'
import { PaginationBar } from '../components/PaginationBar'
import { usePagination } from '../hooks/usePagination'
import type { Business, MerchantBroadcast, Order } from '../api/types'
import { currency, merchantPayoutOf } from '../lib/money'

export function NotificationsPanel({
  businessName,
  orders,
  broadcasts = [],
  onOpenBroadcast,
  onDismissBroadcast,
}: {
  businessName: string
  orders: Order[]
  broadcasts?: MerchantBroadcast[]
  onOpenBroadcast?: (id: string) => void
  onDismissBroadcast?: (id: string) => void
}) {
  const sortedOrders = useMemo(
    () => [...orders].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    [orders],
  )
  const ordersPagination = usePagination(sortedOrders, { initialPageSize: 10 })
  const broadcastsPagination = usePagination(broadcasts, { initialPageSize: 10 })
  const unpaid = orders.filter(o => o.paymentStatus === 'Unpaid' && o.status !== 'Cancelled').length
  const pending = orders.filter(o => o.status === 'Pending').length

  const systemNotifs = [
    unpaid > 0 && {
      icon: '💳',
      bg: 'oklch(0.96 0.02 30)',
      title: `${unpaid} unpaid order${unpaid > 1 ? 's' : ''}`,
      sub: 'Awaiting payment collection',
      time: 'Now',
      dot: true,
    },
    pending > 0 && {
      icon: '🔔',
      bg: 'oklch(0.96 0.04 75)',
      title: `${pending} order${pending > 1 ? 's' : ''} pending`,
      sub: 'Needs your attention',
      time: 'Now',
      dot: true,
    },
  ].filter(Boolean) as { icon: string; bg: string; title: string; sub: string; time: string; dot: boolean }[]

  return (
    <div>
      {broadcasts.length > 0 && (
        <div style={{ borderBottom: '1px solid var(--border)' }}>
          <p style={{ margin: 0, padding: '10px 20px 6px', fontSize: 10, fontWeight: 600, letterSpacing: '0.1em', textTransform: 'uppercase', color: 'var(--muted-foreground)' }}>From Koddly</p>
          {broadcastsPagination.pageItems.map((b) => (
            <div
              key={b.id}
              role="button"
              tabIndex={0}
              onClick={() => onOpenBroadcast?.(b.id)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  onOpenBroadcast?.(b.id)
                }
              }}
              style={{ display: 'flex', alignItems: 'flex-start', gap: 12, padding: '12px 20px', borderBottom: '1px solid var(--border)', cursor: 'pointer' }}
            >
              <div style={{ width: 34, height: 34, borderRadius: 9, background: b.severity === 'CRITICAL' ? 'oklch(0.96 0.02 30)' : b.severity === 'WARNING' ? 'oklch(0.96 0.04 75)' : 'oklch(0.94 0.04 250)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, color: 'var(--foreground)' }}>
                <Megaphone size={15} />
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <p style={{ margin: 0, fontSize: 13, fontWeight: b.unread ? 600 : 500, color: 'var(--foreground)' }}>{b.title}</p>
                <p style={{ margin: '2px 0 0', fontSize: 11, color: 'var(--muted-foreground)', whiteSpace: 'pre-wrap' }}>{b.body}</p>
                <p style={{ margin: '4px 0 0', fontSize: 10, color: 'var(--muted-foreground)' }}>
                  {b.publishedAt ? new Date(b.publishedAt).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'Koddly'}
                  {b.dismissed ? ' · Dismissed' : ''}
                </p>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 6 }}>
                {b.unread && !b.dismissed ? <span style={{ width: 7, height: 7, borderRadius: '50%', background: 'var(--destructive)', flexShrink: 0 }} /> : null}
                {!b.dismissed ? (
                  <button
                    type="button"
                    aria-label={`Dismiss ${b.title}`}
                    onClick={(e) => {
                      e.stopPropagation()
                      onDismissBroadcast?.(b.id)
                    }}
                    style={{ border: 'none', background: 'transparent', color: 'var(--muted-foreground)', cursor: 'pointer', padding: 2 }}
                  >
                    <X size={12} />
                  </button>
                ) : null}
              </div>
            </div>
          ))}
          <PaginationBar pagination={broadcastsPagination} hideWhenEmpty={false} />
        </div>
      )}

      {/* System alerts */}
      {systemNotifs.length > 0 && (
        <div style={{ borderBottom: '1px solid var(--border)' }}>
          <p style={{ margin: 0, padding: '10px 20px 6px', fontSize: 10, fontWeight: 600, letterSpacing: '0.1em', textTransform: 'uppercase', color: 'var(--muted-foreground)' }}>Alerts</p>
          {systemNotifs.map((n, i) => (
            <div key={i} style={{ display: 'flex', alignItems: 'flex-start', gap: 12, padding: '12px 20px', borderBottom: '1px solid var(--border)' }}>
              <div style={{ width: 34, height: 34, borderRadius: 9, background: n.bg, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 15, flexShrink: 0 }}>{n.icon}</div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <p style={{ margin: 0, fontSize: 13, fontWeight: 500, color: 'var(--foreground)' }}>{n.title}</p>
                <p style={{ margin: '2px 0 0', fontSize: 11, color: 'var(--muted-foreground)' }}>{n.sub}</p>
              </div>
              {n.dot && <span style={{ width: 7, height: 7, borderRadius: '50%', background: 'var(--destructive)', flexShrink: 0, marginTop: 5 }} />}
            </div>
          ))}
        </div>
      )}

      {/* Recent orders */}
      <div>
        <p style={{ margin: 0, padding: '10px 20px 6px', fontSize: 10, fontWeight: 600, letterSpacing: '0.1em', textTransform: 'uppercase', color: 'var(--muted-foreground)' }}>Recent Orders</p>
        {ordersPagination.totalItems === 0 ? (
          <div style={{ padding: '32px 20px', textAlign: 'center' }}>
            <p style={{ margin: 0, fontSize: 13, color: 'var(--muted-foreground)' }}>No orders yet for {businessName || 'your business'}.</p>
          </div>
        ) : (
          <>
            {ordersPagination.pageItems.map((order) => (
              <div key={order.id} style={{ display: 'flex', alignItems: 'flex-start', gap: 12, padding: '12px 20px', borderBottom: '1px solid var(--border)' }}>
                <div style={{ width: 34, height: 34, borderRadius: 9, background: order.status === 'Pending' ? 'oklch(0.96 0.04 75)' : order.status === 'Completed' ? 'oklch(0.94 0.04 145)' : 'var(--muted)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 15, flexShrink: 0 }}>
                  {order.status === 'Pending' ? '🕐' : order.status === 'Completed' ? '✅' : order.status === 'Preparing' ? '👨‍🍳' : order.status === 'Ready' ? '🛎' : '❌'}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <p style={{ margin: 0, fontSize: 13, fontWeight: 500, color: 'var(--foreground)' }}>{order.id} · {order.customer.name}</p>
                  <p style={{ margin: '2px 0 0', fontSize: 11, color: 'var(--muted-foreground)' }}>
                    {order.status} · {order.paymentStatus} · {currency(merchantPayoutOf(order))}
                  </p>
                </div>
                <span style={{ fontSize: 11, color: 'var(--muted-foreground)', flexShrink: 0 }}>
                  {new Date(order.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </span>
              </div>
            ))}
            <PaginationBar pagination={ordersPagination} hideWhenEmpty={false} />
          </>
        )}
      </div>
    </div>
  )
}

