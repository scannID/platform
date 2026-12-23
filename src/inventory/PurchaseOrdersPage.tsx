import { useCallback, useEffect, useState } from 'react'
import { Plus, RefreshCw, AlertTriangle, Package, PackageCheck, X } from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select'
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle,
} from '@/components/ui/dialog'
import {
  Sheet, SheetContent, SheetHeader, SheetTitle,
} from '@/components/ui/sheet'
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table'
import {
  purchaseOrdersApi, suppliersApi,
  type PurchaseOrder, type PurchaseOrderStatus,
  type Supplier, type Ingredient, type ReorderSuggestion, type IngredientBatch,
} from '../api/inventory'
import { PaginationBar } from '../components/PaginationBar'
import { AttachmentList } from '../components/AttachmentList'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { usePagination } from '../hooks/usePagination'

const STATUS_BADGE: Record<PurchaseOrderStatus, string> = {
  DRAFT: 'inv-badge-muted',
  SENT: 'inv-badge-ok',
  PARTIALLY_RECEIVED: 'inv-badge-warn',
  RECEIVED: 'inv-badge-ok',
  CANCELLED: 'inv-badge-danger',
}

function ugx(n: number) { return `UGX ${Math.round(n).toLocaleString()}` }
function fmtDate(iso: string | null | undefined) {
  if (!iso) return '—'
  return new Date(iso).toLocaleDateString('en-UG', { day: 'numeric', month: 'short', year: 'numeric' })
}

type SubTab = 'orders' | 'reorder' | 'batches'

export function PurchaseOrdersPage({
  businessId,
  ingredients,
  suppliers: initialSuppliers,
}: {
  businessId: string
  ingredients: Ingredient[]
  suppliers: Supplier[]
}) {
  const [subTab, setSubTab] = useState<SubTab>('orders')
  const [orders, setOrders] = useState<PurchaseOrder[]>([])
  const [suggestions, setSuggestions] = useState<ReorderSuggestion[]>([])
  const [batches, setBatches] = useState<IngredientBatch[]>([])
  const [suppliers, setSuppliers] = useState<Supplier[]>(initialSuppliers)
  const [loading, setLoading] = useState(true)
  const [selected, setSelected] = useState<PurchaseOrder | null>(null)
  const [showCreate, setShowCreate] = useState(false)
  const [actionLoading, setActionLoading] = useState<string | null>(null)

  // Create form
  const [newSupplierId, setNewSupplierId] = useState('')
  const [newSupplierName, setNewSupplierName] = useState('')
  const [newNotes, setNewNotes] = useState('')
  const [newLines, setNewLines] = useState<Array<{ ingredientId: string; qtyOrdered: string; unitCost: string }>>([
    { ingredientId: '', qtyOrdered: '', unitCost: '' },
  ])

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [ords, sups, sugg, batchList] = await Promise.all([
        purchaseOrdersApi.list(businessId),
        suppliersApi.list(businessId),
        purchaseOrdersApi.reorderSuggestions(businessId),
        purchaseOrdersApi.batches(businessId),
      ])
      setOrders(ords)
      setSuppliers(sups)
      setSuggestions(sugg)
      setBatches(batchList)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to load purchase orders')
    } finally {
      setLoading(false)
    }
  }, [businessId])

  useEffect(() => { void load() }, [load])

  const ordersPg = usePagination(orders, { initialPageSize: 10, resetKey: orders.length })
  const suggestionsPg = usePagination(suggestions, { initialPageSize: 10, resetKey: suggestions.length })
  const batchesPg = usePagination(batches, { initialPageSize: 10, resetKey: batches.length })

  async function handleCreate() {
    const validLines = newLines.filter(l => l.ingredientId && Number(l.qtyOrdered) > 0)
    if (validLines.length === 0) { toast.error('Add at least one ingredient line'); return }
    setActionLoading('create')
    try {
      const created = await purchaseOrdersApi.create(businessId, {
        supplierId: newSupplierId || undefined,
        supplierName: newSupplierName || undefined,
        notes: newNotes,
        lines: validLines.map(l => ({
          ingredientId: l.ingredientId,
          qtyOrdered: Number(l.qtyOrdered),
          unitCost: Number(l.unitCost) || 0,
        })),
      })
      setOrders(prev => [created, ...prev])
      setShowCreate(false)
      setNewSupplierId('')
      setNewSupplierName('')
      setNewNotes('')
      setNewLines([{ ingredientId: '', qtyOrdered: '', unitCost: '' }])
      setSelected(created)
      toast.success(`PO ${created.id} created (${created.reference})`)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to create PO')
    } finally {
      setActionLoading(null)
    }
  }

  async function handleSend(po: PurchaseOrder) {
    setActionLoading(po.id + ':send')
    try {
      const updated = await purchaseOrdersApi.send(businessId, po.id)
      setOrders(prev => prev.map(p => p.id === updated.id ? updated : p))
      if (selected?.id === po.id) setSelected(updated)
      toast.success('PO marked as sent')
    } catch (err) { toast.error(err instanceof Error ? err.message : 'Failed') }
    finally { setActionLoading(null) }
  }

  const [cancelTarget, setCancelTarget] = useState<PurchaseOrder | null>(null)
  const [receiveTarget, setReceiveTarget] = useState<PurchaseOrder | null>(null)
  const [receiveLines, setReceiveLines] = useState<Array<{
    ingredientId: string
    ingredientName: string
    unit: string
    remaining: number
    qtyReceived: string
    unitCost: string
    batchNumber: string
    expiryDate: string
  }>>([])

  function handleCancel(po: PurchaseOrder) {
    setCancelTarget(po)
  }

  function openReceiveSheet(po: PurchaseOrder) {
    setReceiveTarget(po)
    setReceiveLines(
      po.lines.map((l) => {
        const remaining = Math.max(0, Number(l.qtyOrdered) - Number(l.qtyReceived || 0))
        return {
          ingredientId: l.ingredientId,
          ingredientName: l.ingredientName,
          unit: l.unit,
          remaining,
          qtyReceived: remaining > 0 ? String(remaining) : '0',
          unitCost: String(l.unitCost ?? 0),
          batchNumber: '',
          expiryDate: '',
        }
      })
    )
  }

  async function handleReceiveSubmit() {
    if (!receiveTarget) return
    const validLines = receiveLines
      .map((l) => ({
        ingredientId: l.ingredientId,
        qtyReceived: Number(l.qtyReceived),
        unitCost: Number(l.unitCost) || 0,
        batchNumber: l.batchNumber.trim() || undefined,
        expiryDate: l.expiryDate.trim() || null,
      }))
      .filter((l) => l.qtyReceived > 0)

    if (validLines.length === 0) {
      toast.error('Enter a received quantity greater than 0 for at least one line')
      return
    }

    setActionLoading(receiveTarget.id + ':receive')
    try {
      const updated = await purchaseOrdersApi.receive(businessId, receiveTarget.id, {
        lines: validLines,
      })
      setOrders((prev) => prev.map((p) => (p.id === updated.id ? updated : p)))
      if (selected?.id === updated.id) setSelected(updated)
      setReceiveTarget(null)
      toast.success(
        updated.status === 'RECEIVED'
          ? 'PO fully received — stock and batches updated'
          : 'Partial delivery recorded — stock and batches updated'
      )
      await load()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to receive stock')
    } finally {
      setActionLoading(null)
    }
  }

  async function confirmCancel() {
    if (!cancelTarget) return
    const po = cancelTarget
    setActionLoading(po.id + ':cancel')
    try {
      const updated = await purchaseOrdersApi.cancel(businessId, po.id)
      setOrders(prev => prev.map(p => p.id === updated.id ? updated : p))
      if (selected?.id === po.id) setSelected(updated)
      toast.success('PO cancelled')
      setCancelTarget(null)
    } catch (err) { toast.error(err instanceof Error ? err.message : 'Failed') }
    finally { setActionLoading(null) }
  }

  async function handleCreateFromSuggestions() {
    if (suggestions.length === 0) return
    setActionLoading('from-suggestions')
    try {
      const created = await purchaseOrdersApi.create(businessId, {
        notes: 'Auto-generated from reorder suggestions',
        lines: suggestions.map(s => ({
          ingredientId: s.ingredientId,
          qtyOrdered: Number(s.reorderQty),
          unitCost: s.avgUnitCost,
        })),
      })
      setOrders(prev => [created, ...prev])
      setSubTab('orders')
      setSelected(created)
      toast.success(`Draft PO created with ${suggestions.length} items`)
    } catch (err) { toast.error(err instanceof Error ? err.message : 'Failed') }
    finally { setActionLoading(null) }
  }

  const SUB_TABS: Array<{ id: SubTab; label: string; count?: number }> = [
    { id: 'reorder', label: 'Reorder Alerts', count: suggestions.length },
    { id: 'orders', label: 'Purchase Orders', count: orders.length },
    { id: 'batches', label: 'Batches & Expiry', count: batches.filter(b => b.expiringSoon || b.expired).length || undefined },
  ]

  return (
    <section className="inventory-page">
      <header className="branches-header">
        <div className="branches-title">
          <Package size={18} />
          <div>
            <h2>Purchase orders</h2>
            <p>Order from suppliers, track receipts, and watch batch expiry.</p>
          </div>
        </div>
        <div className="roles-hub-actions">
          <Button variant="outline" size="icon" className="h-8 w-8" onClick={() => void load()}>
            <RefreshCw className="size-3.5" />
          </Button>
          {subTab === 'orders' && (
            <Button size="sm" className="h-8" onClick={() => setShowCreate(true)}>
              <Plus className="size-3.5 mr-1" /> New PO
            </Button>
          )}
        </div>
      </header>

      <div className="range-tabs" aria-label="Purchase order sections">
        {SUB_TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            className={subTab === t.id ? 'active' : ''}
            onClick={() => setSubTab(t.id)}
          >
            {t.label}
            {t.count != null && t.count > 0 ? ` · ${t.count}` : ''}
          </button>
        ))}
      </div>

      {/* ── Orders ── */}
      {subTab === 'orders' && (
        <div className={`grid grid-cols-1 gap-4 ${selected ? 'lg:grid-cols-[1fr_380px]' : ''}`}>
          <div className="inv-card w-full overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>PO</TableHead>
                  <TableHead>Supplier</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead>Created</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {orders.length === 0 && !loading ? (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center text-sm text-muted-foreground py-8">
                      No purchase orders yet. Create one to track supplier deliveries.
                    </TableCell>
                  </TableRow>
                ) : ordersPg.pageItems.map(po => (
                  <TableRow key={po.id} className={`cursor-pointer ${selected?.id === po.id ? 'bg-muted/50' : ''}`}
                    onClick={() => setSelected(po)}>
                    <TableCell className="font-mono text-xs">{po.id}</TableCell>
                    <TableCell>{po.supplierName || '—'}</TableCell>
                    <TableCell>
                      <Badge variant="secondary" className={STATUS_BADGE[po.status] ?? ''}>
                        {po.status.replace('_', ' ')}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right font-medium">{ugx(po.totalCost)}</TableCell>
                    <TableCell className="text-sm">{fmtDate(po.createdAt)}</TableCell>
                    <TableCell>
                      {po.status === 'DRAFT' && (
                        <Button variant="outline" size="sm" className="h-6 text-xs"
                          disabled={actionLoading === po.id + ':send'}
                          onClick={e => { e.stopPropagation(); void handleSend(po) }}>
                          Send
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <PaginationBar pagination={ordersPg} hideWhenEmpty={false} />
          </div>

          {/* PO detail panel */}
          {selected && (
            <div className="inv-card p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="font-mono text-sm font-medium">{selected.id}</p>
                <div className="flex items-center gap-1.5">
                  <Badge variant="secondary" className={STATUS_BADGE[selected.status] ?? ''}>
                    {selected.status.replace('_', ' ')}
                  </Badge>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-6 w-6"
                    aria-label="Close PO details"
                    onClick={() => setSelected(null)}
                  >
                    <X className="size-3.5" />
                  </Button>
                </div>
              </div>
              {selected.supplierName && <p className="text-sm text-muted-foreground">Supplier: {selected.supplierName}</p>}
              {selected.reference && <p className="text-sm text-muted-foreground">Ref: {selected.reference}</p>}

              <div className="border-t pt-2 space-y-1">
                {selected.lines.map(l => (
                  <div key={l.id} className="flex justify-between text-sm">
                    <span>{l.ingredientName} <span className="text-muted-foreground">×{l.qtyOrdered} {l.unit}</span></span>
                    <span className="text-muted-foreground">{ugx(l.lineTotal)}</span>
                  </div>
                ))}
              </div>
              <div className="flex justify-between border-t pt-2 font-medium text-sm">
                <span>Total</span><span>{ugx(selected.totalCost)}</span>
              </div>

              <div className="flex gap-2 pt-1 flex-wrap">
                {(selected.status === 'SENT' || selected.status === 'PARTIALLY_RECEIVED') && (
                  <Button size="sm" className="h-7" onClick={() => openReceiveSheet(selected)}>
                    <PackageCheck className="size-3.5 mr-1" /> Receive stock
                  </Button>
                )}
                {selected.status !== 'CANCELLED' && selected.status !== 'RECEIVED' && (
                  <Button variant="outline" size="sm" className="h-7 text-destructive"
                    disabled={actionLoading === selected.id + ':cancel'}
                    onClick={() => void handleCancel(selected)}>
                    Cancel PO
                  </Button>
                )}
              </div>

              <div className="border-t pt-3">
                <AttachmentList
                  entityType="PURCHASE_ORDER"
                  entityId={selected.id}
                  allowedTypes={['INVOICE', 'DELIVERY_NOTE', 'CREDIT_NOTE', 'DEBIT_NOTE', 'RECEIPT', 'OTHER']}
                  title="PO Documents"
                  compact
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* ── Reorder alerts ── */}
      {subTab === 'reorder' && (
        <div className="space-y-4">
          {suggestions.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No reorder alerts. Set a par level and reorder quantity on each ingredient to get suggestions when stock runs low.
            </p>
          ) : (
            <>
              <div className="flex items-center justify-between">
                <p className="text-sm text-muted-foreground">
                  {suggestions.length} ingredient{suggestions.length !== 1 ? 's' : ''} need restocking.
                </p>
                <Button size="sm" className="h-7" disabled={actionLoading === 'from-suggestions'}
                  onClick={() => void handleCreateFromSuggestions()}>
                  <Plus className="size-3.5 mr-1" /> Create draft PO from all
                </Button>
              </div>
              <div className="inv-card overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Ingredient</TableHead>
                      <TableHead className="text-right">On hand</TableHead>
                      <TableHead className="text-right">Par level</TableHead>
                      <TableHead className="text-right">Reorder qty</TableHead>
                      <TableHead className="text-right">Est. cost</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {suggestionsPg.pageItems.map(s => (
                      <TableRow key={s.ingredientId}>
                        <TableCell>
                          <div className="flex items-center gap-1.5">
                            <AlertTriangle className="size-3.5 inv-tone-warn shrink-0" />
                            <span className="font-medium">{s.ingredientName}</span>
                          </div>
                        </TableCell>
                        <TableCell className="text-right inv-tone-danger">
                          {Number(s.qtyOnHand).toFixed(2)} {s.unit}
                        </TableCell>
                        <TableCell className="text-right text-muted-foreground">
                          {Number(s.parLevel).toFixed(2)} {s.unit}
                        </TableCell>
                        <TableCell className="text-right font-medium">
                          {Number(s.reorderQty).toFixed(2)} {s.unit}
                        </TableCell>
                        <TableCell className="text-right">
                          {ugx(Number(s.reorderQty) * s.avgUnitCost)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
                <PaginationBar pagination={suggestionsPg} hideWhenEmpty={false} />
              </div>
            </>
          )}
        </div>
      )}

      {/* ── Batches / expiry ── */}
      {subTab === 'batches' && (
        <div className="space-y-3">
          {batches.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No batch records yet. Batch tracking is created automatically when you receive a purchase order with batch/expiry details.
            </p>
          ) : (
            <div className="inv-card overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Ingredient</TableHead>
                    <TableHead>Batch</TableHead>
                    <TableHead className="text-right">Remaining</TableHead>
                    <TableHead>Expiry</TableHead>
                    <TableHead>Received</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {batchesPg.pageItems.map(b => (
                    <TableRow key={b.id}
                      className={b.expired ? 'inv-row-danger' : b.expiringSoon ? 'inv-row-warn' : ''}>
                      <TableCell className="font-medium">{b.ingredientName}</TableCell>
                      <TableCell className="font-mono text-xs">{b.batchNumber || '—'}</TableCell>
                      <TableCell className="text-right">
                        {Number(b.qtyRemaining).toFixed(2)} {b.unit}
                      </TableCell>
                      <TableCell>
                        {b.expiryDate ? (
                          <span className={b.expired ? 'inv-tone-danger font-medium' : b.expiringSoon ? 'inv-tone-warn font-medium' : ''}>
                            {fmtDate(b.expiryDate)}
                            {b.expired && ' · EXPIRED'}
                            {!b.expired && b.expiringSoon && ' · Soon'}
                          </span>
                        ) : '—'}
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">{fmtDate(b.receivedAt)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              <PaginationBar pagination={batchesPg} hideWhenEmpty={false} />
            </div>
          )}
        </div>
      )}

      {/* Create PO modal */}
      <Dialog open={showCreate} onOpenChange={setShowCreate}>
        <DialogContent className="sm:max-w-xl p-0 gap-0 overflow-hidden flex flex-col max-h-[90vh]">
          <DialogHeader className="border-b px-6 py-4 pr-12 shrink-0">
            <DialogTitle>New purchase order</DialogTitle>
            <DialogDescription>
              Select a supplier and add ingredient lines. Invoice number is generated automatically.
            </DialogDescription>
          </DialogHeader>
          <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="grid gap-1.5">
                <Label>Supplier</Label>
                <Select value={newSupplierId} onValueChange={v => {
                  setNewSupplierId(v)
                  setNewSupplierName(suppliers.find(s => s.id === v)?.name ?? '')
                }}>
                  <SelectTrigger className="h-9 w-full"><SelectValue placeholder="Select supplier" /></SelectTrigger>
                  <SelectContent>
                    {suppliers.map(s => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid gap-1.5">
                <Label>Invoice / reference no.</Label>
                <div className="h-9 rounded-lg border border-dashed border-input bg-muted/40 px-3 flex items-center justify-between text-xs text-muted-foreground">
                  <span className="font-mono">INV-YYYYMMDD-XXXX</span>
                  <Badge variant="secondary" className="text-[10px]">Auto-generated</Badge>
                </div>
              </div>
            </div>
            <div className="grid gap-1.5">
              <Label>Notes</Label>
              <Textarea value={newNotes} onChange={e => setNewNotes(e.target.value)} rows={2}
                placeholder="Delivery instructions, payment terms…" />
            </div>

            <div>
              <Label className="mb-2 block">Order lines</Label>
              <div className="space-y-2">
                {newLines.map((line, i) => (
                  <div key={i} className="flex gap-2 items-start">
                    <Select value={line.ingredientId} onValueChange={v => {
                      const picked = ingredients.find(ing => ing.id === v)
                      setNewLines(prev => prev.map((l, j) => j === i ? {
                        ...l,
                        ingredientId: v,
                        unitCost: l.unitCost || (picked ? String(picked.avgUnitCost ?? '') : ''),
                      } : l))
                    }}>
                      <SelectTrigger className="h-9 flex-1"><SelectValue placeholder="Ingredient" /></SelectTrigger>
                      <SelectContent>
                        {ingredients.map(ing => <SelectItem key={ing.id} value={ing.id}>{ing.name}</SelectItem>)}
                      </SelectContent>
                    </Select>
                    <Input className="h-9 w-24" placeholder="Qty" type="number" min="0.001" step="any"
                      value={line.qtyOrdered}
                      onChange={e => setNewLines(prev => prev.map((l, j) => j === i ? { ...l, qtyOrdered: e.target.value } : l))} />
                    <Input className="h-9 w-28" placeholder="Unit cost" type="number" min="0"
                      value={line.unitCost}
                      onChange={e => setNewLines(prev => prev.map((l, j) => j === i ? { ...l, unitCost: e.target.value } : l))} />
                    <Button variant="ghost" size="icon" className="h-9 w-9 shrink-0 text-muted-foreground"
                      onClick={() => setNewLines(prev => prev.filter((_, j) => j !== i))}>×</Button>
                  </div>
                ))}
                <Button variant="outline" size="sm" className="h-8"
                  onClick={() => setNewLines(prev => [...prev, { ingredientId: '', qtyOrdered: '', unitCost: '' }])}>
                  <Plus className="size-3.5 mr-1" /> Add line
                </Button>
              </div>
            </div>
          </div>
          <div className="border-t bg-muted/30 px-6 py-3.5 shrink-0 flex items-center justify-between gap-2">
            <div className="text-xs text-muted-foreground">
              Estimated total:{' '}
              <strong className="text-foreground">
                {ugx(newLines.reduce((sum, l) => sum + (Number(l.qtyOrdered) || 0) * (Number(l.unitCost) || 0), 0))}
              </strong>
            </div>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setShowCreate(false)}
                disabled={actionLoading === 'create'}>Cancel</Button>
              <Button onClick={() => void handleCreate()} disabled={actionLoading === 'create'}>
                {actionLoading === 'create' ? 'Creating…' : 'Create PO'}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Receive PO Sheet */}
      <Sheet open={receiveTarget !== null} onOpenChange={(open) => { if (!open) setReceiveTarget(null) }}>
        <SheetContent side="right" className="w-full sm:max-w-lg flex flex-col gap-0 p-0">
          <SheetHeader className="border-b px-6 py-4">
            <SheetTitle>Receive stock · {receiveTarget?.id}</SheetTitle>
          </SheetHeader>
          <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
            <p className="text-xs text-muted-foreground">
              Enter actual quantities delivered. Each received line updates stock, recalculates
              weighted average cost, and logs a batch for expiry tracking.
            </p>
            {receiveLines.map((line, i) => (
              <div key={line.ingredientId} className="rounded-lg border p-3.5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium">{line.ingredientName}</span>
                  <span className="text-xs text-muted-foreground">
                    Remaining: {line.remaining} {line.unit}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="space-y-1">
                    <Label className="text-xs">Qty received ({line.unit})</Label>
                    <Input
                      className="h-8"
                      type="number"
                      min="0"
                      step="any"
                      value={line.qtyReceived}
                      onChange={(e) =>
                        setReceiveLines((prev) =>
                          prev.map((l, j) => (j === i ? { ...l, qtyReceived: e.target.value } : l))
                        )
                      }
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Unit cost (UGX)</Label>
                    <Input
                      className="h-8"
                      type="number"
                      min="0"
                      value={line.unitCost}
                      onChange={(e) =>
                        setReceiveLines((prev) =>
                          prev.map((l, j) => (j === i ? { ...l, unitCost: e.target.value } : l))
                        )
                      }
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Batch # (optional)</Label>
                    <Input
                      className="h-8"
                      placeholder="e.g. B-2026-12"
                      value={line.batchNumber}
                      onChange={(e) =>
                        setReceiveLines((prev) =>
                          prev.map((l, j) => (j === i ? { ...l, batchNumber: e.target.value } : l))
                        )
                      }
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Expiry date (optional)</Label>
                    <Input
                      className="h-8"
                      type="date"
                      value={line.expiryDate}
                      onChange={(e) =>
                        setReceiveLines((prev) =>
                          prev.map((l, j) => (j === i ? { ...l, expiryDate: e.target.value } : l))
                        )
                      }
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
          <div className="border-t px-6 py-4 flex justify-end gap-2">
            <Button
              variant="outline"
              onClick={() => setReceiveTarget(null)}
              disabled={actionLoading === receiveTarget?.id + ':receive'}
            >
              Cancel
            </Button>
            <Button
              onClick={() => void handleReceiveSubmit()}
              disabled={actionLoading === receiveTarget?.id + ':receive'}
            >
              {actionLoading === receiveTarget?.id + ':receive' ? 'Receiving…' : 'Confirm receipt'}
            </Button>
          </div>
        </SheetContent>
      </Sheet>

      <ConfirmDialog
        open={cancelTarget !== null}
        onOpenChange={(open) => { if (!open) setCancelTarget(null) }}
        title={cancelTarget ? `Cancel PO ${cancelTarget.id}?` : 'Cancel purchase order?'}
        description="This will cancel the purchase order so it can no longer be received."
        confirmLabel="Cancel PO"
        destructive
        busy={cancelTarget !== null && actionLoading === cancelTarget.id + ':cancel'}
        onConfirm={confirmCancel}
      />
    </section>
  )
}
