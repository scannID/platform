import { useCallback, useEffect, useMemo, useState } from 'react'
import { Plus, Warehouse } from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { PaginationBar } from '../components/PaginationBar'
import { usePagination } from '../hooks/usePagination'
import {
  inventoryApi,
  type Ingredient,
  type StockMovement,
} from '../api/inventory'
import { operationsApi, type Branch } from '../api/operations'
import type { CatalogItem } from '../api/types'
import {
  UNIT_GROUPS,
  UNIT_OPTIONS,
  allRecipeUnits,
  builtInFactor,
  needsCustomConversion,
} from './units'

function ugx(amount: number) {
  return `UGX ${Math.round(amount).toLocaleString()}`
}

function fmtQty(qty: number, unit: string) {
  const n = Number(qty)
  const text = Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/\.?0+$/, '')
  return `${text} ${unit}`
}

export function InventoryPage({
  businessId,
  catalogItems,
  tab: tabProp = 'stock',
  search: searchProp,
  movementSearch: movementSearchProp,
  showAdd: showAddProp,
  onShowAddChange,
}: {
  businessId: string
  catalogItems: CatalogItem[]
  tab?: 'stock' | 'recipes' | 'movements'
  search?: string
  onSearchChange?: (v: string) => void
  movementSearch?: string
  onMovementSearchChange?: (v: string) => void
  showAdd?: boolean
  onShowAddChange?: (v: boolean) => void
}) {
  const [searchLocal] = useState('')
  const [movementSearchLocal] = useState('')
  const [showAddLocal, setShowAddLocal] = useState(false)

  // Data states
  const [ingredients, setIngredients] = useState<Ingredient[]>([])
  const [movements, setMovements] = useState<StockMovement[]>([])
  const [branches, setBranches] = useState<Branch[]>([])
  const [summary, setSummary] = useState<{ ingredientCount: number; lowStockCount: number; stockValueTotal: number } | null>(null)
  const [loading, setLoading] = useState(true)

  const tab = tabProp
  const search = searchProp ?? searchLocal
  const movementSearch = movementSearchProp ?? movementSearchLocal
  const showAdd = showAddProp ?? showAddLocal
  const setShowAdd = (fn: ((v: boolean) => boolean) | boolean) => {
    const next = typeof fn === 'function' ? fn(showAdd) : fn
    if (onShowAddChange) onShowAddChange(next)
    else setShowAddLocal(next)
  }

  const foodItems = useMemo(
    () => catalogItems.filter((item) => !item.itemKind || item.itemKind === 'FOOD'),
    [catalogItems],
  )

  const reload = useCallback(async () => {
    setLoading(true)
    try {
      const [items, sum, moves, branchList] = await Promise.all([
        inventoryApi.listIngredients(businessId),
        inventoryApi.summary(businessId),
        inventoryApi.listMovements(businessId, 200),
        operationsApi.listBranches(businessId).catch(() => [] as Branch[]),
      ])
      setIngredients(items)
      setSummary(sum)
      setMovements(moves)
      setBranches(branchList)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to load inventory')
    } finally {
      setLoading(false)
    }
  }, [businessId])

  useEffect(() => {
    void reload()
  }, [reload])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return ingredients
    return ingredients.filter(
      (i) =>
        i.name.toLowerCase().includes(q) ||
        i.category.toLowerCase().includes(q) ||
        i.sku.toLowerCase().includes(q),
    )
  }, [ingredients, search])

  const pageTitle =
    tab === 'recipes' ? 'Recipes' : tab === 'movements' ? 'Movements' : 'Stock'
  const pageSubtitle =
    tab === 'recipes'
      ? 'Link dishes to ingredients so sales deduct the right stock.'
      : tab === 'movements'
        ? 'Audit trail of receives, transfers, waste, and consumption.'
        : 'Track ingredients and on-hand stock for this branch.'

  return (
    <section className="inventory-page">
      <header className="branches-header">
        <div className="branches-title">
          <Warehouse size={18} />
          <div>
            <h2>{pageTitle}</h2>
            <p>{pageSubtitle}</p>
          </div>
        </div>
        {tab === 'stock' ? (
          (summary?.lowStockCount ?? 0) > 0 ? (
            <span className="busy-status-pill busy-status-pill--active">
              {summary?.lowStockCount} low stock
            </span>
          ) : (
            <span className="branches-count">{summary?.ingredientCount ?? 0} ingredients</span>
          )
        ) : null}
      </header>

      {tab === 'stock' ? (
        <div className="inventory-metrics-row">
          <div className="metric-grid overview-metric-grid" aria-label="Inventory summary">
            <div>
              <span>INGREDIENTS</span>
              <strong>{summary?.ingredientCount ?? '—'}</strong>
            </div>
            <div>
              <span>STOCK VALUE</span>
              <strong>{summary ? ugx(summary.stockValueTotal) : '—'}</strong>
            </div>
            <div>
              <span>LOW STOCK</span>
              <strong className={(summary?.lowStockCount ?? 0) > 0 ? 'inv-tone-warn' : undefined}>
                {summary?.lowStockCount ?? '—'}
              </strong>
            </div>
          </div>
        </div>
      ) : null}

      {loading ? (
        <p className="report-empty">Loading inventory…</p>
      ) : tab === 'stock' ? (
        <StockTab
          businessId={businessId}
          ingredients={filtered}
          search={search}
          showAdd={showAdd}
          onCloseAdd={() => setShowAdd(false)}
          onChanged={reload}
        />
      ) : tab === 'recipes' ? (
        <RecipesTab businessId={businessId} foodItems={foodItems} ingredients={ingredients} />
      ) : (
        <MovementsTab movements={movements} branches={branches} search={movementSearch} />
      )}
    </section>
  )
}

function StockTab({
  businessId,
  ingredients,
  search,
  showAdd,
  onCloseAdd,
  onChanged,
}: {
  businessId: string
  ingredients: Ingredient[]
  search: string
  showAdd: boolean
  onCloseAdd: () => void
  onChanged: () => void
}) {
  const [actionFor, setActionFor] = useState<{
    id: string
    mode: 'receive'
  } | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const pagination = usePagination(ingredients, {
    initialPageSize: 10,
    resetKey: `${businessId}|${search}`,
  })
  const { pageItems } = pagination
  const editingItem = editingId ? ingredients.find((i) => i.id === editingId) ?? null : null

  return (
    <div className="inventory-panel">
      <div className="overflow-hidden rounded-xl border border-border bg-card">
        {showAdd ? (
          <div className="border-b border-border px-4 py-4">
            <IngredientForm
              businessId={businessId}
              onDone={() => {
                onCloseAdd()
                onChanged()
              }}
              onCancel={onCloseAdd}
            />
          </div>
        ) : null}

        {editingItem ? (
          <div className="border-b border-border px-4 py-4">
            <IngredientForm
              businessId={businessId}
              ingredient={editingItem}
              onDone={() => {
                setEditingId(null)
                onChanged()
              }}
              onCancel={() => setEditingId(null)}
            />
          </div>
        ) : null}

        {actionFor ? (
          <div className="border-b border-border px-4 py-4">
            <StockActionForm
              businessId={businessId}
              ingredient={ingredients.find((i) => i.id === actionFor.id)}
              mode="receive"
              siblingBranches={[]}
              onCancel={() => setActionFor(null)}
              onDone={() => {
                setActionFor(null)
                onChanged()
              }}
            />
          </div>
        ) : null}

        <div className="p-4">
          {ingredients.length === 0 ? (
            <p className="report-empty">No ingredients yet. Add stock to track cost and profit.</p>
          ) : (
            <>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Ingredient</TableHead>
                    <TableHead>On hand</TableHead>
                    <TableHead>Unit cost</TableHead>
                    <TableHead>Par / Reorder</TableHead>
                    <TableHead>Value</TableHead>
                    <TableHead />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {pageItems.map((item) => (
                    <TableRow key={item.id} className={editingId === item.id ? 'inv-row-info' : undefined}>
                      <TableCell>
                        <strong>{item.name}</strong>
                        <div className="text-xs text-muted-foreground">
                          {item.category || 'Uncategorized'} · {item.unit}
                          {item.lowStock ? (
                            <Badge variant="outline" className="ml-2">
                              Low
                            </Badge>
                          ) : null}
                        </div>
                      </TableCell>
                      <TableCell>{fmtQty(item.qtyOnHand, item.unit)}</TableCell>
                      <TableCell>{ugx(item.avgUnitCost)}</TableCell>
                      <TableCell>
                        {Number(item.parLevel) > 0 || Number(item.reorderQty) > 0 ? (
                          <div className="text-xs">
                            {Number(item.parLevel) > 0 ? (
                              <>
                                <span className="text-muted-foreground">Par: </span>
                                {fmtQty(Number(item.parLevel), item.unit)}
                              </>
                            ) : (
                              <span className="text-muted-foreground">Par: —</span>
                            )}
                            {Number(item.reorderQty) > 0 ? (
                              <span className="text-muted-foreground ml-1">
                                · Reorder: {fmtQty(Number(item.reorderQty), item.unit)}
                              </span>
                            ) : null}
                            {item.needsReorder ? (
                              <Badge variant="outline" className="ml-1 inv-badge-warn">Reorder</Badge>
                            ) : null}
                          </div>
                        ) : (
                          <span className="text-xs text-muted-foreground" title="Target stock level + how much to order when low">
                            Not set
                          </span>
                        )}
                      </TableCell>
                      <TableCell>{ugx(item.stockValue)}</TableCell>
                      <TableCell className="text-right whitespace-nowrap">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setActionFor(null)
                            onCloseAdd()
                            setEditingId(item.id)
                          }}
                        >
                          Edit
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setEditingId(null)
                            setActionFor({ id: item.id, mode: 'receive' })
                          }}
                        >
                          Receive
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              <PaginationBar pagination={pagination} hideWhenEmpty={false} />
            </>
          )}
        </div>
      </div>
    </div>
  )
}

function IngredientForm({
  businessId,
  ingredient,
  onDone,
  onCancel,
}: {
  businessId: string
  ingredient?: Ingredient
  onDone: () => void
  onCancel?: () => void
}) {
  const isEdit = Boolean(ingredient)
  const [name, setName] = useState(ingredient?.name ?? '')
  const [unit, setUnit] = useState<string>(ingredient?.unit ?? 'kg')
  const [category, setCategory] = useState(ingredient?.category ?? '')
  const [qty, setQty] = useState(String(ingredient?.qtyOnHand ?? 0))
  const [unitCost, setUnitCost] = useState(String(ingredient?.avgUnitCost ?? 0))
  const [threshold, setThreshold] = useState(String(ingredient?.lowStockThreshold ?? 0))
  const [parLevel, setParLevel] = useState(String(ingredient?.parLevel ?? 0))
  const [reorderQty, setReorderQty] = useState(String(ingredient?.reorderQty ?? 0))
  const [sku, setSku] = useState(ingredient?.sku ?? '')
  const [active, setActive] = useState(ingredient?.active ?? true)
  const [saving, setSaving] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!name.trim()) return
    setSaving(true)
    try {
      if (isEdit && ingredient) {
        await inventoryApi.updateIngredient(businessId, ingredient.id, {
          name: name.trim(),
          unit,
          category: category.trim() || '',
          avgUnitCost: Math.max(0, Math.round(Number(unitCost) || 0)),
          lowStockThreshold: Number(threshold) || 0,
          parLevel: Number(parLevel) || 0,
          reorderQty: Number(reorderQty) || 0,
          sku: sku.trim() || '',
          active,
        })
        toast.success('Ingredient updated')
      } else {
        await inventoryApi.createIngredient(businessId, {
          name: name.trim(),
          unit,
          category: category.trim() || undefined,
          qtyOnHand: Number(qty) || 0,
          avgUnitCost: Math.max(0, Math.round(Number(unitCost) || 0)),
          lowStockThreshold: Number(threshold) || 0,
          parLevel: Number(parLevel) || 0,
          reorderQty: Number(reorderQty) || 0,
          sku: sku.trim() || undefined,
        })
        toast.success('Ingredient added')
      }
      onDone()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : isEdit ? 'Could not update ingredient' : 'Could not add ingredient')
    } finally {
      setSaving(false)
    }
  }

  return (
    <form className="inventory-form" onSubmit={submit} noValidate>
      <div className="flex flex-wrap items-center gap-2">
        <h3 style={{ margin: 0 }}>{isEdit ? 'Edit ingredient' : 'New ingredient'}</h3>
        {onCancel ? (
          <Button type="button" variant="ghost" size="sm" className="ml-auto h-7" onClick={onCancel}>
            Cancel
          </Button>
        ) : null}
      </div>
      <div className="inventory-form-grid">
        <div className="grid gap-1.5">
          <Label>Name</Label>
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Chicken breast" required />
        </div>
        <div className="grid gap-1.5">
          <Label>Unit</Label>
          <Select value={unit} onValueChange={setUnit}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {UNIT_GROUPS.map((group) => (
                <SelectGroup key={group}>
                  <SelectLabel>{group}</SelectLabel>
                  {UNIT_OPTIONS.filter((u) => u.group === group).map((u) => (
                    <SelectItem key={u.code} value={u.code}>
                      {u.label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="grid gap-1.5">
          <Label>Category</Label>
          <Input value={category} onChange={(e) => setCategory(e.target.value)} placeholder="Protein" />
        </div>
        {!isEdit ? (
          <div className="grid gap-1.5">
            <Label>Opening qty</Label>
            <Input type="number" min={0} step="any" value={qty} onChange={(e) => setQty(e.target.value)} />
          </div>
        ) : (
          <div className="grid gap-1.5">
            <Label>On hand</Label>
            <Input value={fmtQty(ingredient!.qtyOnHand, ingredient!.unit)} disabled />
            <p className="text-[11px] text-muted-foreground m-0">Use Receive / Adjust to change quantity.</p>
          </div>
        )}
        <div className="grid gap-1.5">
          <Label>Unit cost (UGX)</Label>
          <Input type="number" min={0} value={unitCost} onChange={(e) => setUnitCost(e.target.value)} />
        </div>
        <div className="grid gap-1.5">
          <Label>Low-stock at</Label>
          <Input type="number" min={0} step="any" value={threshold} onChange={(e) => setThreshold(e.target.value)} />
        </div>
        <div className="grid gap-1.5">
          <Label>Par level</Label>
          <Input
            type="number"
            min={0}
            step="any"
            value={parLevel}
            onChange={(e) => setParLevel(e.target.value)}
            placeholder="Target on hand"
          />
          <p className="text-[11px] text-muted-foreground m-0">Ideal stock you want to keep.</p>
        </div>
        <div className="grid gap-1.5">
          <Label>Reorder qty</Label>
          <Input
            type="number"
            min={0}
            step="any"
            value={reorderQty}
            onChange={(e) => setReorderQty(e.target.value)}
            placeholder="Order this much when low"
          />
          <p className="text-[11px] text-muted-foreground m-0">Suggested buy qty for Purchase Orders.</p>
        </div>
        <div className="grid gap-1.5">
          <Label>SKU</Label>
          <Input value={sku} onChange={(e) => setSku(e.target.value)} placeholder="Optional" />
        </div>
        {isEdit ? (
          <div className="grid gap-1.5">
            <Label>Status</Label>
            <Select value={active ? 'active' : 'inactive'} onValueChange={(v) => setActive(v === 'active')}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="active">Active</SelectItem>
                <SelectItem value="inactive">Inactive</SelectItem>
              </SelectContent>
            </Select>
          </div>
        ) : null}
      </div>
      <Button type="submit" disabled={saving}>
        {saving ? 'Saving…' : isEdit ? 'Save changes' : 'Save ingredient'}
      </Button>
    </form>
  )
}

function StockActionForm({
  businessId,
  ingredient,
  mode,
  siblingBranches,
  onCancel,
  onDone,
}: {
  businessId: string
  ingredient?: Ingredient
  mode: 'receive' | 'adjust' | 'waste' | 'transfer'
  siblingBranches: Branch[]
  onCancel: () => void
  onDone: () => void
}) {
  const [qty, setQty] = useState('')
  const [unitCost, setUnitCost] = useState(String(ingredient?.avgUnitCost ?? 0))
  const [supplierRef, setSupplierRef] = useState('')
  const [poNumber, setPoNumber] = useState('')
  const [note, setNote] = useState('')
  const [toBusinessId, setToBusinessId] = useState(siblingBranches[0]?.id ?? '')
  const [saving, setSaving] = useState(false)

  if (!ingredient) return null

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    const amount = Number(qty)
    if (!Number.isFinite(amount) || amount === 0) return
    setSaving(true)
    try {
      if (mode === 'receive') {
        await inventoryApi.receive(businessId, ingredient!.id, {
          qty: Math.abs(amount),
          unitCost: Math.max(0, Math.round(Number(unitCost) || 0)),
          supplierRef: supplierRef.trim() || undefined,
          poNumber: poNumber.trim() || undefined,
          note: note.trim() || undefined,
        })
      } else if (mode === 'adjust') {
        await inventoryApi.adjust(businessId, ingredient!.id, {
          qtyDelta: amount,
          note: note.trim() || undefined,
        })
      } else if (mode === 'transfer') {
        if (!toBusinessId) {
          toast.error('Pick a destination branch')
          setSaving(false)
          return
        }
        const result = await inventoryApi.transfer(businessId, ingredient!.id, {
          toBusinessId,
          qty: Math.abs(amount),
          note: note.trim() || undefined,
        })
        toast.success(
          `Transferred ${result.qty} ${ingredient!.unit} → ${result.toBranchLabel} (${result.transferGroupId})`,
        )
        onDone()
        return
      } else {
        await inventoryApi.waste(businessId, ingredient!.id, {
          qty: Math.abs(amount),
          note: note.trim() || undefined,
        })
      }
      toast.success('Stock updated')
      onDone()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Stock update failed')
    } finally {
      setSaving(false)
    }
  }

  const title =
    mode === 'receive'
      ? `Receive · ${ingredient.name}`
      : mode === 'adjust'
        ? `Adjust (this branch) · ${ingredient.name}`
        : mode === 'transfer'
          ? `Transfer · ${ingredient.name}`
          : `Waste · ${ingredient.name}`

  return (
    <form className="inventory-form" onSubmit={submit} noValidate>
      <h3 style={{ margin: 0 }}>{title}</h3>
      <p className="text-sm text-muted-foreground" style={{ margin: 0 }}>
        On hand: {fmtQty(ingredient.qtyOnHand, ingredient.unit)}
        {mode === 'adjust' ? ' · Use Transfer to move stock to another branch.' : null}
      </p>
      <div className="inventory-form-grid">
        {mode === 'transfer' ? (
          <div className="grid gap-1.5">
            <Label>To branch</Label>
            <Select value={toBusinessId} onValueChange={setToBusinessId}>
              <SelectTrigger>
                <SelectValue placeholder="Select branch" />
              </SelectTrigger>
              <SelectContent>
                {siblingBranches.map((b) => (
                  <SelectItem key={b.id} value={b.id}>
                    {b.branchLabel || b.name}
                    {b.primary ? ' (Main)' : ''}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ) : null}
        <div className="grid gap-1.5">
          <Label>{mode === 'adjust' ? 'Qty change (+/−)' : 'Quantity'}</Label>
          <Input type="number" step="any" value={qty} onChange={(e) => setQty(e.target.value)} required />
        </div>
        {mode === 'receive' ? (
          <>
            <div className="grid gap-1.5">
              <Label>Unit cost (UGX)</Label>
              <Input type="number" min={0} value={unitCost} onChange={(e) => setUnitCost(e.target.value)} />
            </div>
            <div className="grid gap-1.5">
              <Label>Supplier ref <span className="text-muted-foreground font-normal">(optional)</span></Label>
              <Input value={supplierRef} onChange={(e) => setSupplierRef(e.target.value)} placeholder="e.g. INV-2024-001" />
            </div>
            <div className="grid gap-1.5">
              <Label>PO number <span className="text-muted-foreground font-normal">(optional)</span></Label>
              <Input value={poNumber} onChange={(e) => setPoNumber(e.target.value)} placeholder="e.g. PO-ABC123" />
            </div>
          </>
        ) : null}
        <div className="grid gap-1.5">
          <Label>Note</Label>
          <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional" />
        </div>
      </div>
      <div className="flex gap-2">
        <Button type="submit" disabled={saving}>
          {saving ? 'Saving…' : mode === 'transfer' ? 'Transfer stock' : 'Save'}
        </Button>
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  )
}

type RecipeDraftLine = {
  ingredientId: string
  qtyPerSale: string
  lineUnit: string
  /** 1 stockUnit = this many lineUnits (e.g. 1 bunch = 25 pcs). */
  lineUnitsPerStockUnit: string
}

function RecipesTab({
  businessId,
  foodItems,
  ingredients,
}: {
  businessId: string
  foodItems: CatalogItem[]
  ingredients: Ingredient[]
}) {
  const [selectedId, setSelectedId] = useState(foodItems[0]?.id ?? '')
  const [lines, setLines] = useState<RecipeDraftLine[]>([])
  const [meta, setMeta] = useState<{ sellPrice: number; estimatedCost: number; marginPercent: number | null; name: string } | null>(null)
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  /** known factors keyed as `${from}:${to}` → factor (to = from × factor) */
  const [convMap, setConvMap] = useState<Record<string, number>>({})

  const refreshConversions = useCallback(async () => {
    try {
      const rows = await inventoryApi.listUnitConversions(businessId)
      const next: Record<string, number> = {}
      for (const row of rows) {
        next[`${row.fromUnit}:${row.toUnit}`] = Number(row.factor)
      }
      setConvMap(next)
    } catch {
      // keep last known map
    }
  }, [businessId])

  useEffect(() => {
    void refreshConversions()
  }, [refreshConversions])

  useEffect(() => {
    if (!selectedId) return
    let cancelled = false
    setLoading(true)
    inventoryApi
      .getRecipe(businessId, selectedId)
      .then((recipe) => {
        if (cancelled) return
        setLines(
          recipe.lines.map((l) => {
            const stock = l.unit
            return {
              ingredientId: l.ingredientId,
              qtyPerSale: String(l.qtyPerSale),
              lineUnit: l.lineUnit && l.lineUnit !== stock ? l.lineUnit : '',
              lineUnitsPerStockUnit: '',
            }
          }),
        )
        setMeta({
          sellPrice: recipe.sellPrice,
          estimatedCost: recipe.estimatedCost,
          marginPercent: recipe.marginPercent,
          name: recipe.catalogItemName,
        })
      })
      .catch((err) => toast.error(err instanceof Error ? err.message : 'Failed to load recipe'))
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [businessId, selectedId])

  // Prefill empty “1 stock = N recipe units” from saved conversions (does not overwrite edits).
  useEffect(() => {
    setLines((prev) =>
      prev.map((l) => {
        if (l.lineUnitsPerStockUnit.trim()) return l
        const ing = ingredients.find((i) => i.id === l.ingredientId)
        if (!ing || !l.lineUnit || l.lineUnit === ing.unit) return l
        const stockToLine = convMap[`${ing.unit}:${l.lineUnit}`]
        if (!(stockToLine > 0)) return l
        return { ...l, lineUnitsPerStockUnit: String(stockToLine) }
      }),
    )
  }, [convMap, ingredients])

  const factorToStock = useCallback(
    (lineUnit: string, stockUnit: string, customPerStock: string) => {
      if (!lineUnit || lineUnit === stockUnit) return 1
      const builtIn = builtInFactor(lineUnit, stockUnit)
      if (builtIn != null) return builtIn
      const fromMap = convMap[`${lineUnit}:${stockUnit}`]
      if (typeof fromMap === 'number' && fromMap > 0) return fromMap
      const perStock = Number(customPerStock)
      if (Number.isFinite(perStock) && perStock > 0) return 1 / perStock
      return null
    },
    [convMap],
  )

  const liveCost = useMemo(() => {
    return lines.reduce((sum, line) => {
      const ing = ingredients.find((i) => i.id === line.ingredientId)
      const qty = Number(line.qtyPerSale) || 0
      if (!ing || qty <= 0) return sum
      const effective = line.lineUnit || ing.unit
      const factor = factorToStock(effective, ing.unit, line.lineUnitsPerStockUnit)
      if (factor == null) return sum
      return sum + Math.round(qty * factor * ing.avgUnitCost)
    }, 0)
  }, [lines, ingredients, factorToStock])

  async function save() {
    if (!selectedId) return
    for (const l of lines) {
      if (!l.ingredientId || !(Number(l.qtyPerSale) > 0)) continue
      const ing = ingredients.find((i) => i.id === l.ingredientId)
      if (!ing) continue
      const effective = l.lineUnit || ing.unit
      if (needsCustomConversion(effective, ing.unit) && !(Number(l.lineUnitsPerStockUnit) > 0) && !convMap[`${effective}:${ing.unit}`]) {
        toast.error(
          `${ing.name}: set how many ${effective} are in 1 ${ing.unit} (e.g. plate pcs from a bunch).`,
        )
        return
      }
    }
    const payload = lines
      .filter((l) => l.ingredientId && Number(l.qtyPerSale) > 0)
      .map((l) => {
        const ing = ingredients.find((i) => i.id === l.ingredientId)
        const stock = ing?.unit ?? ''
        const effective = l.lineUnit || stock
        const needs = Boolean(ing && needsCustomConversion(effective, stock))
        const perStock = Number(l.lineUnitsPerStockUnit)
        return {
          ingredientId: l.ingredientId,
          qtyPerSale: Number(l.qtyPerSale),
          lineUnit: l.lineUnit || undefined,
          lineUnitsPerStockUnit:
            needs && Number.isFinite(perStock) && perStock > 0 ? perStock : undefined,
        }
      })
    setSaving(true)
    try {
      const recipe = await inventoryApi.setRecipe(businessId, selectedId, payload)
      setMeta({
        sellPrice: recipe.sellPrice,
        estimatedCost: recipe.estimatedCost,
        marginPercent: recipe.marginPercent,
        name: recipe.catalogItemName,
      })
      await refreshConversions()
      toast.success('Recipe saved')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not save recipe')
    } finally {
      setSaving(false)
    }
  }

  if (foodItems.length === 0) {
    return <p className="report-empty">Add food items in Catalog first, then link recipes here.</p>
  }

  if (ingredients.length === 0) {
    return <p className="report-empty">Add ingredients in Stock before building recipes.</p>
  }

  return (
    <div className="overflow-hidden rounded-xl border border-border bg-card">
      <div className="flex flex-wrap items-center gap-3 border-b border-border px-4 py-3">
        <Select value={selectedId} onValueChange={setSelectedId}>
          <SelectTrigger className="h-8 max-w-sm text-sm">
            <SelectValue placeholder="Select menu item" />
          </SelectTrigger>
          <SelectContent>
            {foodItems.map((item) => (
              <SelectItem key={item.id} value={item.id}>
                {item.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button
          type="button"
          size="sm"
          className="h-8 ml-auto"
          onClick={() => void save()}
          disabled={saving || loading}
        >
          {saving ? 'Saving…' : 'Save recipe'}
        </Button>
      </div>

      <div className="inventory-panel p-4">
        {meta ? (() => {
          const cost = liveCost || meta.estimatedCost
          const profit = meta.sellPrice - cost
          const margin = meta.sellPrice > 0
            ? Math.round((profit * 100) / meta.sellPrice)
            : null
          const isLoss = margin !== null && margin < 0
          const isLow  = margin !== null && margin >= 0 && margin < 20
          return (
            <div className="inventory-recipe-meta">
              <span>
                Sell <strong>{ugx(meta.sellPrice)}</strong>
              </span>
              <span>
                Est. cost <strong className={isLoss ? 'inv-tone-danger' : undefined}>{ugx(cost)}</strong>
              </span>
              <span>
                Margin{' '}
                <strong className={isLoss ? 'inv-tone-danger' : isLow ? 'inv-tone-warn' : 'inv-tone-ok'}>
                  {margin !== null ? `${margin}%` : '—'}
                </strong>
              </span>
              {isLoss && (
                <span className="inv-alert inv-alert--danger">
                  You are selling this dish at a loss of {ugx(Math.abs(profit))} per portion.
                  Raise the menu price or reduce ingredient quantities.
                </span>
              )}
              {isLow && (
                <span className="inv-alert inv-alert--warn">
                  Low margin — only {margin}% profit on this dish.
                </span>
              )}
            </div>
          )
        })() : null}

        {loading ? (
          <p className="report-empty">Loading recipe…</p>
        ) : (
          <div className="inventory-form">
            {lines.map((line, index) => {
              const ing = ingredients.find((i) => i.id === line.ingredientId)
              const stockUnit = ing?.unit || ''
              const effectiveUnit = line.lineUnit || stockUnit
              const customNeeded = Boolean(ing && needsCustomConversion(effectiveUnit, stockUnit))
              const factor = ing
                ? factorToStock(effectiveUnit, stockUnit, line.lineUnitsPerStockUnit)
                : null
              const convertedQty =
                factor != null && Number(line.qtyPerSale) > 0
                  ? (Number(line.qtyPerSale) * factor).toFixed(4).replace(/\.?0+$/, '')
                  : null
              const recipeUnits = allRecipeUnits()

              return (
              <div key={`${line.ingredientId}-${index}`} style={{ display: 'grid', gap: 8, paddingBottom: 12, borderBottom: '1px solid var(--border)' }}>
                <div className="inventory-form-grid">
                  <div className="grid gap-1.5">
                    <Label>Ingredient</Label>
                    <Select
                      value={line.ingredientId}
                      onValueChange={(value) => {
                        const next = [...lines]
                        next[index] = {
                          ...next[index],
                          ingredientId: value,
                          lineUnit: '',
                          lineUnitsPerStockUnit: '',
                        }
                        setLines(next)
                      }}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Pick ingredient" />
                      </SelectTrigger>
                      <SelectContent>
                        {ingredients.map((row) => (
                          <SelectItem key={row.id} value={row.id}>
                            {row.name} (stocked in {row.unit})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="grid gap-1.5">
                    <Label>Qty per portion</Label>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <Input
                        type="number"
                        min={0}
                        step="any"
                        value={line.qtyPerSale}
                        onChange={(e) => {
                          const next = [...lines]
                          next[index] = { ...next[index], qtyPerSale: e.target.value }
                          setLines(next)
                        }}
                      />
                      <Select
                        value={effectiveUnit}
                        onValueChange={(v) => {
                          const next = [...lines]
                          const stockToLine = ing ? convMap[`${ing.unit}:${v}`] : undefined
                          next[index] = {
                            ...next[index],
                            lineUnit: v === stockUnit ? '' : v,
                            lineUnitsPerStockUnit:
                              stockToLine && stockToLine > 0 ? String(stockToLine) : '',
                          }
                          setLines(next)
                        }}
                      >
                        <SelectTrigger style={{ width: 96, flexShrink: 0 }}>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {UNIT_GROUPS.map((group) => (
                            <SelectGroup key={group}>
                              <SelectLabel>{group}</SelectLabel>
                              {UNIT_OPTIONS.filter((u) => u.group === group).map((u) => (
                                <SelectItem key={u.code} value={u.code}>
                                  {u.code}
                                  {u.code === stockUnit ? ' (stock)' : ''}
                                </SelectItem>
                              ))}
                            </SelectGroup>
                          ))}
                          {/* Ensure current code is listed even if somehow missing */}
                          {effectiveUnit && !recipeUnits.includes(effectiveUnit) ? (
                            <SelectItem value={effectiveUnit}>{effectiveUnit}</SelectItem>
                          ) : null}
                        </SelectContent>
                      </Select>
                    </div>
                    {customNeeded ? (
                      <div className="grid gap-1">
                        <Label className="text-[11px] text-muted-foreground font-normal">
                          How many {effectiveUnit} in 1 {stockUnit}?
                        </Label>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span style={{ fontSize: 12, color: 'var(--muted-foreground)', whiteSpace: 'nowrap' }}>
                            1 {stockUnit} =
                          </span>
                          <Input
                            type="number"
                            min={0}
                            step="any"
                            className="h-8 max-w-[7rem]"
                            value={line.lineUnitsPerStockUnit}
                            placeholder="e.g. 25"
                            onChange={(e) => {
                              const next = [...lines]
                              next[index] = { ...next[index], lineUnitsPerStockUnit: e.target.value }
                              setLines(next)
                            }}
                          />
                          <span style={{ fontSize: 12, color: 'var(--muted-foreground)' }}>{effectiveUnit}</span>
                        </div>
                        <p style={{ margin: 0, fontSize: 11, color: 'var(--muted-foreground)' }}>
                          Example: matooke bought as a bunch, plated as pcs — set how many pcs you get from 1 bunch.
                        </p>
                      </div>
                    ) : null}
                    {convertedQty && ing ? (
                      <p style={{ margin: 0, fontSize: 11, color: 'var(--muted-foreground)' }}>
                        = {convertedQty} {ing.unit} deducted from stock
                      </p>
                    ) : null}
                  </div>

                  <div className="flex items-end">
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() => setLines(lines.filter((_, i) => i !== index))}
                    >
                      Remove
                    </Button>
                  </div>
                </div>
              </div>
              )
            })}
            <Button
              type="button"
              variant="outline"
              onClick={() =>
                setLines([
                  ...lines,
                  {
                    ingredientId: ingredients[0]?.id ?? '',
                    qtyPerSale: '1',
                    lineUnit: '',
                    lineUnitsPerStockUnit: '',
                  },
                ])
              }
            >
              Add line
            </Button>
          </div>
        )}
      </div>
    </div>
  )
}

function MovementsTab({
  movements,
  branches,
  search,
}: {
  movements: StockMovement[]
  branches: Branch[]
  search: string
}) {
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return movements
    return movements.filter(
      (m) =>
        m.ingredientName.toLowerCase().includes(q) ||
        m.movementType.toLowerCase().includes(q) ||
        (m.note || '').toLowerCase().includes(q) ||
        (m.transferGroupId || '').toLowerCase().includes(q),
    )
  }, [movements, search])

  const pagination = usePagination(filtered, {
    initialPageSize: 10,
    resetKey: `${search}|${filtered.length}`,
  })
  const { pageItems } = pagination

  const branchName = (id?: string | null) => {
    if (!id) return null
    const b = branches.find((x) => x.id === id)
    return b ? b.branchLabel || b.name : id
  }

  return (
    <div className="overflow-hidden rounded-xl border border-border bg-card">
      <div className="p-4">
        {movements.length === 0 ? (
          <p className="report-empty">No stock movements yet.</p>
        ) : filtered.length === 0 ? (
          <p className="report-empty">No movements match your search.</p>
        ) : (
          <>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>When</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Ingredient</TableHead>
                  <TableHead>Qty</TableHead>
                  <TableHead>Match / note</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pageItems.map((m) => {
                  const other = branchName(m.relatedBusinessId)
                  const matchLabel =
                    m.transferGroupId && other
                      ? `${m.transferGroupId} · ${m.movementType === 'TRANSFER_OUT' ? '→' : '←'} ${other}`
                      : m.transferGroupId || m.note || m.orderId || '—'
                  return (
                    <TableRow key={m.id}>
                      <TableCell className="whitespace-nowrap text-xs">
                        {new Date(m.createdAt).toLocaleString()}
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline">{m.movementType}</Badge>
                      </TableCell>
                      <TableCell>{m.ingredientName}</TableCell>
                      <TableCell>
                        {m.qtyDelta > 0 ? '+' : ''}
                        {m.qtyDelta}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {matchLabel}
                        {m.note && m.transferGroupId ? (
                          <div>{m.note}</div>
                        ) : null}
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
            <PaginationBar pagination={pagination} hideWhenEmpty={false} />
          </>
        )}
      </div>
    </div>
  )
}
