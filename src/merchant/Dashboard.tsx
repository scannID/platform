import { type ReactElement, useEffect, useMemo, useState } from 'react'
import { Trash2 } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Separator } from '@/components/ui/separator'
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select'
import {
  Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle,
} from '@/components/ui/sheet'
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table'
import { PaginationBar } from '../components/PaginationBar'
import { SplitBillPanel } from '../operations/SplitBillPanel'
import { useServerPagination } from '../hooks/useServerPagination'
import { formatRemovedIngredients } from '../lib/catalogCart'
import { dailySeries } from '../lib/orderAnalytics'
import { currency, merchantPayoutOf } from '../lib/money'
import { scannyApi } from '../api/services'
import type { Business, Order, OrderStatus, PaymentStatus } from '../api/types'
import { OrderActionMenu } from './OrderActionMenu'
import { PaymentBadge, StatusBadge } from './OrderBadges'

export function Dashboard({
  business,
  orders,
  onClearCompleted,
  onPaymentChange,
  onStatusChange,
  Sparkline,
}: {
  business: Business
  orders: Order[]
  onClearCompleted: () => void
  onPaymentChange: (orderId: string, paymentStatus: PaymentStatus) => void
  onStatusChange: (orderId: string, status: OrderStatus) => void
  Sparkline: (props: { data: number[]; color?: string }) => ReactElement | null
}) {
  const statusOptions: OrderStatus[] = ['Pending', 'Preparing', 'Ready', 'Completed', 'Cancelled']
  const paymentOptions: PaymentStatus[] = ['Unpaid', 'Paid', 'Refunded']
  const listKey = `${business.id}:${orders.length}`
  const [detailOrderId, setDetailOrderId] = useState('')
  const [detailListKey, setDetailListKey] = useState(listKey)
  const [pageOrders, setPageOrders] = useState<Order[]>([])
  const [totalItems, setTotalItems] = useState(0)
  const [listLoading, setListLoading] = useState(false)
  const [listError, setListError] = useState<string | null>(null)
  const [reloadToken, setReloadToken] = useState(0)

  if (detailListKey !== listKey) {
    setDetailListKey(listKey)
    setDetailOrderId('')
  }

  const pagination = useServerPagination({
    totalItems,
    initialPageSize: 10,
    resetKey: business.id,
  })

  useEffect(() => {
    if (!business.id) return
    let cancelled = false
    async function loadPage() {
      setListLoading(true)
      setListError(null)
      try {
        const result = await scannyApi.orders.listPaged(business.id, {
          page: pagination.page,
          size: pagination.pageSize,
        })
        if (cancelled) return
        setPageOrders(result.items)
        setTotalItems(result.pagination.totalItems)
      } catch (err) {
        if (cancelled) return
        setListError(err instanceof Error ? err.message : 'Failed to load orders')
        setPageOrders([])
        setTotalItems(0)
      } finally {
        if (!cancelled) setListLoading(false)
      }
    }
    void loadPage()
    return () => {
      cancelled = true
    }
  }, [business.id, pagination.page, pagination.pageSize, reloadToken, orders.length])

  const detailOrder =
    pageOrders.find((order) => order.id === detailOrderId) ??
    orders.find((order) => order.id === detailOrderId)

  const openCount = orders.filter(o => o.status !== 'Completed' && o.status !== 'Cancelled').length
  const paidSales = orders.filter(o => o.paymentStatus === 'Paid').reduce((sum, o) => sum + o.total, 0)
  const unpaidCount = orders.filter(o => o.paymentStatus === 'Unpaid' && o.status !== 'Cancelled').length
  const completedCount = orders.filter(o => o.status === 'Completed').length

  const openTrend = useMemo(
    () => dailySeries(orders, (dayOrders) => dayOrders.filter((o) => o.status !== 'Completed' && o.status !== 'Cancelled').length),
    [orders],
  )
  const paidTrend = useMemo(
    () => dailySeries(orders, (dayOrders) => dayOrders.filter((o) => o.paymentStatus === 'Paid').reduce((sum, o) => sum + o.total, 0)),
    [orders],
  )
  const unpaidTrend = useMemo(
    () => dailySeries(orders, (dayOrders) => dayOrders.filter((o) => o.paymentStatus === 'Unpaid' && o.status !== 'Cancelled').length),
    [orders],
  )
  const completedTrend = useMemo(
    () => dailySeries(orders, (dayOrders) => dayOrders.filter((o) => o.status === 'Completed').length),
    [orders],
  )

  async function handleStatusChange(orderId: string, status: OrderStatus) {
    await onStatusChange(orderId, status)
    setReloadToken((n) => n + 1)
  }

  async function handlePaymentChange(orderId: string, paymentStatus: PaymentStatus) {
    await onPaymentChange(orderId, paymentStatus)
    setReloadToken((n) => n + 1)
  }

  async function handleClearCompleted() {
    await onClearCompleted()
    setReloadToken((n) => n + 1)
  }

  return (
    <section className="dashboard">
      {/* Metric cards */}
      <section className="metric-grid" aria-label="Orders summary">
        <div>
          <span>Open orders</span>
          <strong>{openCount}</strong>
          <Sparkline data={openTrend} color="#3b82f6" />
        </div>
        <div>
          <span>Paid sales</span>
          <strong>{currency(paidSales)}</strong>
          <Sparkline data={paidTrend} color="#10b981" />
        </div>
        <div>
          <span>Awaiting payment</span>
          <strong>{unpaidCount}</strong>
          <Sparkline data={unpaidTrend} color="#f59e0b" />
        </div>
        <div>
          <span>Completed</span>
          <strong>{completedCount}</strong>
          <Sparkline data={completedTrend} color="#0ea5e9" />
        </div>
      </section>

      {/* Orders table */}
      <div className="overflow-hidden rounded-xl border border-border bg-card">
        {/* Toolbar */}
        <div className="flex items-center justify-between gap-4 border-b border-border px-5 py-3">
          <div>
            <p className="text-[10px] font-medium tracking-widest text-muted-foreground uppercase">Management</p>
            <h3 className="mt-0.5 text-base font-semibold text-foreground">Orders</h3>
          </div>
          <Button variant="outline" size="sm" className="h-8 text-xs gap-1.5" onClick={() => void handleClearCompleted()}>
            <Trash2 className="size-3.5" />
            Clear finished
          </Button>
        </div>

        <Table className={undefined}>
          <TableHeader className="">
            <TableRow className="hover:bg-transparent border-b border-border">
              <TableHead className="pl-5 text-[10px] font-medium tracking-widest text-muted-foreground uppercase">Order</TableHead>
              <TableHead className="text-[10px] font-medium tracking-widest text-muted-foreground uppercase">Customer</TableHead>
              <TableHead className="text-[10px] font-medium tracking-widest text-muted-foreground uppercase">
                {business.tableLabel || 'Table'}
              </TableHead>
              <TableHead className="text-[10px] font-medium tracking-widest text-muted-foreground uppercase">Note</TableHead>
              <TableHead className="text-[10px] font-medium tracking-widest text-muted-foreground uppercase">Items</TableHead>
              <TableHead className="text-[10px] font-medium tracking-widest text-muted-foreground uppercase">Total</TableHead>
              <TableHead className="text-[10px] font-medium tracking-widest text-muted-foreground uppercase">Status</TableHead>
              <TableHead className="text-[10px] font-medium tracking-widest text-muted-foreground uppercase">Payment</TableHead>
              <TableHead className="pr-5 text-right text-[10px] font-medium tracking-widest text-muted-foreground uppercase"></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody className={undefined}>
            {listLoading ? (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={9} className="py-10 text-center text-sm text-muted-foreground">
                  Loading orders…
                </TableCell>
              </TableRow>
            ) : listError ? (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={9} className="py-10 text-center text-sm text-destructive">
                  {listError}
                </TableCell>
              </TableRow>
            ) : pageOrders.length === 0 ? (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={9} className="py-10 text-center text-sm text-muted-foreground">
                  No orders yet.
                </TableCell>
              </TableRow>
            ) : (
              pageOrders.map((order) => (
              <TableRow
                key={order.id}
                className="border-b border-border hover:bg-muted/40 cursor-pointer"
                onClick={() => setDetailOrderId(order.id)}
              >
                <TableCell className="pl-5 py-3">
                  <p className="text-sm font-mono font-medium text-foreground">{order.id}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {new Date(order.createdAt).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                  </p>
                </TableCell>
                <TableCell className={undefined}>
                  <p className="text-sm font-medium text-foreground">{order.customer.name}</p>
                </TableCell>
                <TableCell className="text-sm text-foreground">
                  {order.customer.location?.trim() || <span className="text-muted-foreground">—</span>}
                </TableCell>
                <TableCell className="max-w-[160px]">
                  {order.customer.note?.trim() ? (
                    <p className="text-sm text-foreground truncate" title={order.customer.note}>
                      {order.customer.note}
                    </p>
                  ) : (
                    <span className="text-sm text-muted-foreground">—</span>
                  )}
                </TableCell>
                <TableCell className={undefined}>
                  <div className="flex flex-wrap gap-1">
                    {order.items.slice(0, 2).map((item) => (
                      <Badge key={item.id} variant="secondary" className="text-[11px] font-normal">{item.quantity}× {item.name}</Badge>
                    ))}
                    {order.items.length > 2 && (
                      <Badge
                        variant="secondary"
                        className="order-items-more text-[11px] font-normal"
                        title="Tap for full order details"
                      >
                        +{order.items.length - 2} more
                      </Badge>
                    )}
                  </div>
                </TableCell>
                <TableCell className="text-sm font-medium font-mono text-foreground">{currency(merchantPayoutOf(order))}</TableCell>
                <TableCell className={undefined}><StatusBadge status={order.status} /></TableCell>
                <TableCell className={undefined}>
                  <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', alignItems: 'center' }}>
                    <PaymentBadge status={order.paymentStatus} />
                    {order.inventoryUnderStock && (
                      <span style={{
                        fontSize: 10, fontWeight: 700, letterSpacing: '0.04em',
                        padding: '2px 6px', borderRadius: 4,
                        background: 'oklch(0.97 0.04 50)', color: 'oklch(0.45 0.15 50)',
                        border: '1px solid oklch(0.85 0.08 50)', whiteSpace: 'nowrap',
                      }} title="One or more ingredients went below zero stock when this order was consumed">
                        ⚠ Stock–
                      </span>
                    )}
                  </div>
                </TableCell>
                <TableCell className="pr-5 text-right" onClick={(e) => e.stopPropagation()}>
                  <OrderActionMenu
                    onViewDetails={() => setDetailOrderId(order.id)}
                  />
                </TableCell>
              </TableRow>
              ))
            )}
          </TableBody>
        </Table>

        <PaginationBar pagination={pagination} hideWhenEmpty={false} />
      </div>

      {/* Order detail — shadcn Sheet */}
      <Sheet open={!!detailOrderId} onOpenChange={(open) => { if (!open) setDetailOrderId('') }}>
        <SheetContent side="right" className="w-full sm:max-w-md flex flex-col gap-0 p-0">
          {detailOrder && (
            <>
              <SheetHeader className="border-b border-border px-6 py-4">
                <SheetTitle className="font-mono tracking-wide">{detailOrder.id}</SheetTitle>
                <SheetDescription className={undefined}>
                  {new Date(detailOrder.createdAt).toLocaleString([], { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}
                </SheetDescription>
              </SheetHeader>

              <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
                {/* Customer */}
                <div>
                  <p className="text-[10px] font-medium tracking-widest text-muted-foreground uppercase mb-2">Customer</p>
                  <p className="text-sm font-medium text-foreground">{detailOrder.customer.name}</p>
                  {detailOrder.customer.phone ? (
                    <p className="text-xs text-muted-foreground mt-0.5">{detailOrder.customer.phone}</p>
                  ) : null}
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <p className="text-[10px] font-medium tracking-widest text-muted-foreground uppercase mb-2">
                      {business.tableLabel || 'Table'}
                    </p>
                    <p className="text-sm text-foreground">
                      {detailOrder.customer.location?.trim() || '—'}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] font-medium tracking-widest text-muted-foreground uppercase mb-2">Note</p>
                    <p className="text-sm text-foreground">
                      {detailOrder.customer.note?.trim() || '—'}
                    </p>
                  </div>
                </div>

                <Separator className="" />

                {/* Items */}
                <div>
                  <p className="text-[10px] font-medium tracking-widest text-muted-foreground uppercase mb-2">Items</p>
                  <ul className="space-y-2">
                    {detailOrder.items.map((item) => {
                      const removed = formatRemovedIngredients(item.removedIngredients)
                      return (
                      <li key={`${item.id}-${removed}`} className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <span className="text-sm text-foreground">{item.quantity} × {item.name}</span>
                          {removed ? <p className="text-xs text-muted-foreground mt-0.5">{removed}</p> : null}
                        </div>
                        <span className="text-sm font-medium font-mono text-foreground shrink-0">{currency(item.lineTotal)}</span>
                      </li>
                      )
                    })}
                  </ul>
                </div>

                <Separator className="" />

                {/* Total + payment */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-muted-foreground">Payment ref</span>
                    <span className="text-sm font-mono text-foreground">{detailOrder.paymentReference || '—'}</span>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="order-status">Status</Label>
                    <Select
                      value={detailOrder.status}
                      onValueChange={(value) => void handleStatusChange(detailOrder.id, value as OrderStatus)}
                    >
                      <SelectTrigger id="order-status" className="h-8">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {statusOptions.map((status) => (
                          <SelectItem key={status} value={status}>{status}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="order-payment">Payment</Label>
                    <Select
                      value={detailOrder.paymentStatus}
                      onValueChange={(value) => void handlePaymentChange(detailOrder.id, value as PaymentStatus)}
                    >
                      <SelectTrigger id="order-payment" className="h-8">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {paymentOptions.map((status) => (
                          <SelectItem key={status} value={status}>{status}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-border">
                    <span className="text-sm text-muted-foreground">Customer paid</span>
                    <span className="text-sm font-mono text-foreground">{currency(detailOrder.total)}</span>
                  </div>
                  {(detailOrder.serviceFee ?? 0) > 0 ? (
                    <div className="flex items-center justify-between">
                      <span className="text-sm text-muted-foreground">Service fee</span>
                      <span className="text-sm font-mono text-muted-foreground">{currency(detailOrder.serviceFee ?? 0)}</span>
                    </div>
                  ) : null}
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-foreground">You receive (MoMo)</span>
                    <span className="text-sm font-bold font-mono text-foreground">{currency(merchantPayoutOf(detailOrder))}</span>
                  </div>
                </div>

                <SplitBillPanel
                  businessId={business.id}
                  orderId={detailOrder.id}
                  orderTotal={detailOrder.total}
                />
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>
    </section>
  )
}

