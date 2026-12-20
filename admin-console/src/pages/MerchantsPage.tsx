import { useEffect, useState } from 'react'
import { Search, Plus, MoreHorizontal } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { toast } from 'sonner'
import { InlineSpinner } from '../components/LoadingSpinner'
import { PaginationBar } from '../components/PaginationBar'
import { MerchantActivityPanel } from '../components/MerchantActivityPanel'
import { useMerchants } from '../hooks/useMerchants'
import { useServerPagination } from '../hooks/useServerPagination'
import { adminApi } from '../api/services'
import type { Merchant } from '../api/types'

type StatusAction = {
  merchantId: string
  merchantName: string
  status: 'SUSPENDED' | 'CLOSED' | 'ACTIVE'
}

const STATUS_STYLE: Record<string, string> = {
  active: 'bg-emerald-50 text-emerald-700',
  warning: 'bg-amber-50 text-amber-700',
  suspended: 'bg-red-50 text-red-600',
  pending: 'bg-red-50 text-red-600',
}

function currency(amount: number) {
  return new Intl.NumberFormat('en-UG', {
    style: 'currency',
    currency: 'UGX',
    maximumFractionDigits: 0,
  }).format(amount)
}

export default function MerchantsPage({ onAddMerchant }: { onAddMerchant?: () => void }) {
  const [query, setQuery] = useState('')
  const [totalItems, setTotalItems] = useState(0)
  const pagination = useServerPagination({
    totalItems,
    initialPageSize: 10,
    resetKey: query,
  })
  const { merchants, summary, pagination: apiPagination, loading, error, refresh } = useMerchants({
    page: pagination.page,
    limit: pagination.pageSize,
    search: query,
  })
  const [statusChanging, setStatusChanging] = useState<string | null>(null)
  const [pendingAction, setPendingAction] = useState<StatusAction | null>(null)
  const [actionReason, setActionReason] = useState('')
  const [selectedMerchant, setSelectedMerchant] = useState<Merchant | null>(null)

  useEffect(() => {
    setTotalItems(apiPagination?.total ?? 0)
  }, [apiPagination?.total])

  function openStatusDialog(merchantId: string, merchantName: string, status: 'SUSPENDED' | 'CLOSED' | 'ACTIVE') {
    setPendingAction({ merchantId, merchantName, status })
    setActionReason('')
  }

  async function confirmStatusAction() {
    if (!pendingAction) return
    setStatusChanging(pendingAction.merchantId)
    setPendingAction(null)
    try {
      await adminApi.merchants.updateStatus(pendingAction.merchantId, {
        status: pendingAction.status,
        reason: actionReason.trim() || undefined,
      })
      const label = pendingAction.status === 'ACTIVE' ? 'Activated' : pendingAction.status === 'SUSPENDED' ? 'Suspended' : 'Closed'
      toast.success(`${label}: ${pendingAction.merchantName}`)
      await refresh()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to update account status')
    } finally {
      setStatusChanging(null)
      setActionReason('')
    }
  }


  const displayMerchants = merchants.map((m) => ({    id: m.id,
    name: m.name,
    owner: m.owner,
    type: m.type,
    plan: m.plan,
    orders: m.orders,
    revenue: currency(m.revenue),
    status: (m.status || 'active').toLowerCase(),
    joined: new Date(m.joinedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }),
  }))

  const totalMerchants = summary?.total ?? (apiPagination?.total ?? displayMerchants.length)
  const activeMerchants = summary?.active ?? 0
  const pendingMerchants = summary?.pending ?? 0
  const suspendedMerchants = summary?.suspended ?? 0

  return (
    <>
      {error && (
        <div style={{ padding: '12px 16px', marginBottom: '16px', background: 'oklch(0.96 0.02 30 / 0.15)', border: '1px solid oklch(0.577 0.245 27.325 / 0.4)', borderRadius: '10px', color: 'oklch(0.577 0.245 27.325)', fontSize: '13px', fontWeight: '500' }}>
          Could not load merchants: {error}
        </div>
      )}
      {loading && (
        <div className="admin-loading-banner">
          <InlineSpinner label="Loading merchants…" />
        </div>
      )}

      <div className="admin-metric-grid">
        {[
          { label: 'Total', value: totalMerchants.toString(), sub: 'All time' },
          { label: 'Active', value: activeMerchants.toString(), sub: 'Currently live' },
          { label: 'Pending', value: pendingMerchants.toString(), sub: 'Awaiting email verification' },
          { label: 'Suspended', value: suspendedMerchants.toString(), sub: 'Violations / issues' },
        ].map((c) => (
          <div key={c.label} className="admin-metric-card">
            <span className="metric-label">{c.label} Merchants</span>
            <span className="metric-value">{c.value}</span>
            <span className="metric-sub">{c.sub}</span>
          </div>
        ))}
      </div>

      <div className="admin-card">
        <div className="admin-card-header">
          <div><h3>All Merchants</h3><p>{apiPagination?.total ?? displayMerchants.length} merchants</p></div>
          <div style={{ display: 'flex', gap: 8 }}>
            <div style={{ position: 'relative' }}>
              <Search size={13} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--muted-foreground)', pointerEvents: 'none' }} />
              <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search merchants…" className="h-8 pl-8 w-56 text-sm" />
            </div>
            <Button size="sm" className="h-8" onClick={() => onAddMerchant?.()}><Plus size={13} />Add merchant</Button>
          </div>
        </div>
        <div className="admin-table-wrap">
          <table style={{ width: '100%', fontSize: 13, borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ borderBottom: '1px solid var(--border)' }}>
                {['Merchant', 'Owner', 'Type', 'Plan', 'Orders', 'Revenue', 'Status', 'Joined', ''].map((h) => (
                  <th key={h} style={{ padding: '8px 16px', textAlign: 'left', fontSize: 10, fontWeight: 500, letterSpacing: '0.1em', textTransform: 'uppercase', color: 'var(--muted-foreground)', whiteSpace: 'nowrap' }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {displayMerchants.length === 0 ? (
                <tr>
                  <td colSpan={9} style={{ padding: '16px', color: 'var(--muted-foreground)' }}>
                    {loading ? <InlineSpinner label="Loading…" /> : 'No merchants found.'}
                  </td>
                </tr>
              ) : (
                displayMerchants.map((m) => (
                  <tr key={m.id} style={{ borderBottom: '1px solid var(--border)', transition: 'background 0.1s', cursor: 'pointer' }}
                    onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--muted)')}
                    onMouseLeave={(e) => (e.currentTarget.style.background = '')}
                    onClick={() => {
                      setSelectedMerchant({
                        id: m.id,
                        name: m.name,
                        owner: m.owner,
                        type: m.type,
                        plan: m.plan,
                        orders: m.orders,
                        revenue: 0,
                        currency: 'UGX',
                        status: m.status,
                        joinedAt: '',
                      })
                    }}
                  >
                    <td style={{ padding: '10px 16px', fontWeight: 500, color: 'var(--foreground)' }}>{m.name}</td>
                    <td style={{ padding: '10px 16px', color: 'var(--muted-foreground)' }}>{m.owner}</td>
                    <td style={{ padding: '10px 16px', color: 'var(--muted-foreground)' }}>{m.type}</td>
                    <td style={{ padding: '10px 16px' }}>
                      <Badge variant="secondary" className={m.plan === 'Pro' ? 'bg-primary/10 text-primary' : ''}>
                        {m.plan}
                      </Badge>
                    </td>
                    <td style={{ padding: '10px 16px', fontFamily: 'monospace', color: 'var(--foreground)' }}>{m.orders.toLocaleString()}</td>
                    <td style={{ padding: '10px 16px', fontFamily: 'monospace', color: 'var(--foreground)' }}>{m.revenue}</td>
                    <td style={{ padding: '10px 16px' }}>
                      <Badge variant="secondary" className={STATUS_STYLE[m.status] ?? STATUS_STYLE.active}>
                        {m.status.charAt(0).toUpperCase() + m.status.slice(1)}
                      </Badge>
                    </td>
                    <td style={{ padding: '10px 16px', color: 'var(--muted-foreground)', whiteSpace: 'nowrap' }}>{m.joined}</td>
                    <td style={{ padding: '10px 16px' }} onClick={(e) => e.stopPropagation()}>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon-sm" disabled={statusChanging === m.id}>
                            <MoreHorizontal size={14} />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          {m.status === 'pending' && (
                            <DropdownMenuItem disabled className="text-xs text-muted-foreground">
                              Awaiting email verification
                            </DropdownMenuItem>
                          )}
                          {(m.status === 'suspended' || m.status === 'closed') && (
                            <DropdownMenuItem onClick={() => openStatusDialog(m.id, m.name, 'ACTIVE')}>
                              Reactivate account
                            </DropdownMenuItem>
                          )}
                          {m.status === 'active' && (
                            <DropdownMenuItem
                              className="text-amber-600"
                              onClick={() => openStatusDialog(m.id, m.name, 'SUSPENDED')}
                            >
                              Suspend account
                            </DropdownMenuItem>
                          )}
                          {m.status !== 'closed' && (
                            <>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem
                                className="text-destructive"
                                onClick={() => openStatusDialog(m.id, m.name, 'CLOSED')}
                              >
                                Close account
                              </DropdownMenuItem>
                            </>
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <PaginationBar pagination={pagination} hideWhenEmpty={false} />
      </div>

      {/* ── Account Status Dialog ── */}      <Dialog open={!!pendingAction} onOpenChange={(open) => { if (!open) { setPendingAction(null); setActionReason('') } }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {pendingAction?.status === 'SUSPENDED' && 'Suspend account'}
              {pendingAction?.status === 'CLOSED' && 'Close account'}
              {pendingAction?.status === 'ACTIVE' && 'Activate account'}
            </DialogTitle>
            <DialogDescription>
              {pendingAction?.status === 'SUSPENDED' && (
                <>
                  <strong>{pendingAction.merchantName}</strong> will be temporarily blocked. They cannot log in or receive orders until reactivated.
                </>
              )}
              {pendingAction?.status === 'CLOSED' && (
                <>
                  <strong>{pendingAction.merchantName}</strong> will be permanently closed. This is intended for merchants leaving the platform. The account can still be reactivated by an admin if needed.
                </>
              )}
              {pendingAction?.status === 'ACTIVE' && (
                <>
                  Reactivate <strong>{pendingAction.merchantName}</strong>. They will regain full access and can receive orders again.
                </>
              )}
            </DialogDescription>
          </DialogHeader>

          {pendingAction?.status !== 'ACTIVE' && (
            <div className="space-y-2" style={{ marginTop: 4 }}>
              <Label htmlFor="action-reason">
                Reason <span style={{ color: 'var(--muted-foreground)', fontWeight: 400 }}>(optional — shown to merchant)</span>
              </Label>
              <Textarea
                id="action-reason"
                aria-label="Reason (optional — shown to merchant)"
                value={actionReason}
                onChange={(e) => setActionReason(e.target.value)}
                rows={3}
              />
            </div>
          )}

          <DialogFooter style={{ marginTop: 8 }}>
            <Button variant="outline" onClick={() => { setPendingAction(null); setActionReason('') }}>
              Cancel
            </Button>
            <Button
              variant={pendingAction?.status === 'ACTIVE' ? 'default' : 'destructive'}
              onClick={() => void confirmStatusAction()}
              disabled={!!statusChanging}
            >
              {pendingAction?.status === 'SUSPENDED' && 'Suspend'}
              {pendingAction?.status === 'CLOSED' && 'Close account'}
              {pendingAction?.status === 'ACTIVE' && 'Activate'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Merchant Activity Panel ── */}
      <MerchantActivityPanel
        merchant={selectedMerchant}
        open={selectedMerchant !== null}
        onClose={() => setSelectedMerchant(null)}
      />
    </>
  )
}
