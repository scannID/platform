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
import { ConfirmDialog } from '../components/ConfirmDialog'
import { PaginationBar } from '../components/PaginationBar'
import { usePagination } from '../hooks/usePagination'
import {
  inventoryApi,
  type Ingredient,
  type StandaloneRecipe,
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
  tab: tabProp = 'stock',
  search: searchProp,
  movementSearch: movementSearchProp,
  showAdd: showAddProp,
  onShowAddChange,
  showAddRecipe: showAddRecipeProp,
  onShowAddRecipeChange,
  onNavigateToStockAdd,
}: {
  businessId: string
  catalogItems?: CatalogItem[]
  tab?: 'stock' | 'recipes' | 'movements'
  search?: string
  onSearchChange?: (v: string) => void
  movementSearch?: string
  onMovementSearchChange?: (v: string) => void
  showAdd?: boolean
  onShowAddChange?: (v: boolean) => void
  showAddRecipe?: boolean
  onShowAddRecipeChange?: (v: boolean) => void
  onNavigateToStockAdd?: () => void
}) {
  const [searchLocal] = useState('')
  const [movementSearchLocal] = useState('')
  const [showAddLocal, setShowAddLocal] = useState(false)
  const [showAddRecipeLocal, setShowAddRecipeLocal] = useState(false)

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
  const showAddRecipe = showAddRecipeProp ?? showAddRecipeLocal
  const setShowAddRecipe = (fn: ((v: boolean) => boolean) | boolean) => {
    const next = typeof fn === 'function' ? fn(showAddRecipe) : fn
    if (onShowAddRecipeChange) onShowAddRecipeChange(next)
    else setShowAddRecipeLocal(next)
  }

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
      ? 'Build reusable recipes from stock ingredients, then link them to menu items in Catalog.'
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
        <RecipesTab
          businessId={businessId}
          ingredients={ingredients}
          showCreate={showAddRecipe}
          onCloseCreate={() => setShowAddRecipe(false)}
          onStockChanged={reload}
          onAddIngredient={() => {
            if (onNavigateToStockAdd) {
              onNavigateToStockAdd()
            } else {
              setShowAdd(true)
            }
          }}
        />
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
  const [showStocktake, setShowStocktake] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<Ingredient | null>(null)
  const [deletingRow, setDeletingRow] = useState(false)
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

        {showStocktake ? (
          <div className="border-b border-border px-4 py-4">
            <StocktakePanel
              businessId={businessId}
              ingredients={ingredients}
              onCancel={() => setShowStocktake(false)}
              onDone={() => {
                setShowStocktake(false)
                onChanged()
              }}
            />
          </div>
        ) : null}

        <div className="p-4">
          {ingredients.length > 0 && !showStocktake ? (
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-muted-foreground">
                {ingredients.length} active ingredient{ingredients.length === 1 ? '' : 's'}
              </span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  setEditingId(null)
                  setActionFor(null)
                  setShowStocktake(true)
                }}
              >
                Physical Stocktake
              </Button>
            </div>
          ) : null}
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
                          {Number(item.qtyOnHand) < 0 ? (
                            <Badge variant="destructive" className="ml-2">
                              Negative
                            </Badge>
                          ) : item.lowStock ? (
                            <Badge variant="outline" className="ml-2">
                              Low
                            </Badge>
                          ) : null}
                          {item.avgUnitCost <= 0 ? (
                            <Badge variant="outline" className="ml-2 border-amber-500/60 text-amber-600">
                              No cost
                            </Badge>
                          ) : null}
                        </div>
                      </TableCell>
                      <TableCell className={Number(item.qtyOnHand) < 0 ? 'font-medium text-destructive' : undefined}>
                        {fmtQty(item.qtyOnHand, item.unit)}
                      </TableCell>
                      <TableCell className={item.avgUnitCost <= 0 ? 'text-amber-600' : undefined}>
                        {ugx(item.avgUnitCost)}
                      </TableCell>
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
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="text-destructive hover:text-destructive"
                          onClick={() => setDeleteTarget(item)}
                        >
                          Delete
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

      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => { if (!open) setDeleteTarget(null) }}
        title="Delete ingredient?"
        description={
          deleteTarget
            ? `Are you sure you want to delete "${deleteTarget.name}"? Ingredients used in active recipes cannot be deleted until removed from those recipes.`
            : ''
        }
        confirmLabel="Delete"
        destructive
        busy={deletingRow}
        onConfirm={async () => {
          if (!deleteTarget) return
          setDeletingRow(true)
          try {
            await inventoryApi.deleteIngredient(businessId, deleteTarget.id)
            toast.success('Ingredient deleted')
            if (editingId === deleteTarget.id) setEditingId(null)
            setDeleteTarget(null)
            onChanged()
          } catch (err) {
            toast.error(err instanceof Error ? err.message : 'Could not delete ingredient')
          } finally {
            setDeletingRow(false)
          }
        }}
      />
    </div>
  )
}

function StocktakePanel({
  businessId,
  ingredients,
  onCancel,
  onDone,
}: {
  businessId: string
  ingredients: Ingredient[]
  onCancel: () => void
  onDone: () => void
}) {
  const [counts, setCounts] = useState<Record<string, string>>({})
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)

  const enteredLines = useMemo(() => {
    return ingredients
      .map((ing) => {
        const raw = counts[ing.id]
        if (raw == null || raw.trim() === '') return null
        const counted = Number(raw)
        if (!Number.isFinite(counted) || counted < 0) return null
        const delta = Number((counted - Number(ing.qtyOnHand)).toFixed(4))
        const varianceCost = Math.round(Math.abs(delta) * ing.avgUnitCost)
        return { ing, counted, delta, varianceCost }
      })
      .filter((row): row is NonNullable<typeof row> => row !== null)
  }, [counts, ingredients])

  const changedCount = enteredLines.filter((r) => r.delta !== 0).length
  const totalVarianceCost = enteredLines.reduce((sum, r) => sum + r.varianceCost, 0)

  async function submit() {
    if (enteredLines.length === 0) {
      toast.error('Enter counted quantity for at least one ingredient')
      return
    }
    setSaving(true)
    try {
      const res = await inventoryApi.stocktake(businessId, {
        note: note.trim() || undefined,
        lines: enteredLines.map((r) => ({
          ingredientId: r.ing.id,
          countedQty: r.counted,
        })),
      })
      toast.success(
        res.adjustedCount === 0
          ? `Stocktake complete — all ${res.unchangedCount} counted item(s) matched system stock`
          : `Stocktake applied: ${res.adjustedCount} adjusted (${ugx(res.totalVarianceCost)} variance), ${res.unchangedCount} unchanged`,
      )
      onDone()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Stocktake failed')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-sm font-semibold">Physical Stocktake (Cycle Count)</h4>
          <p className="text-xs text-muted-foreground">
            Enter actual counted quantities. Leave untouched items blank to skip them.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button type="button" size="sm" variant="outline" disabled={saving} onClick={onCancel}>
            Cancel
          </Button>
          <Button type="button" size="sm" disabled={saving || enteredLines.length === 0} onClick={() => void submit()}>
            {saving ? 'Applying…' : `Apply Stocktake (${enteredLines.length})`}
          </Button>
        </div>
      </div>

      <div className="grid max-w-md gap-1.5">
        <Label htmlFor="stocktake-note">Count note (optional)</Label>
        <Input
          id="stocktake-note"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="e.g. End-of-week kitchen count"
          disabled={saving}
        />
      </div>

      <div className="max-h-96 overflow-y-auto rounded-md border border-border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Ingredient</TableHead>
              <TableHead>Expected</TableHead>
              <TableHead className="w-36">Counted</TableHead>
              <TableHead>Variance</TableHead>
              <TableHead>Variance Cost</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {ingredients.map((ing) => {
              const raw = counts[ing.id] ?? ''
              const hasValue = raw.trim() !== '' && Number.isFinite(Number(raw)) && Number(raw) >= 0
              const delta = hasValue ? Number((Number(raw) - Number(ing.qtyOnHand)).toFixed(4)) : null
              const varCost = delta != null ? Math.round(Math.abs(delta) * ing.avgUnitCost) : null
              return (
                <TableRow key={ing.id}>
                  <TableCell>
                    <strong>{ing.name}</strong>
                    <span className="ml-1.5 text-xs text-muted-foreground">({ing.unit})</span>
                  </TableCell>
                  <TableCell className={Number(ing.qtyOnHand) < 0 ? 'text-destructive' : undefined}>
                    {fmtQty(ing.qtyOnHand, ing.unit)}
                  </TableCell>
                  <TableCell>
                    <Input
                      type="number"
                      min={0}
                      step="any"
                      placeholder="Skip"
                      value={raw}
                      disabled={saving}
                      onChange={(e) => setCounts((prev) => ({ ...prev, [ing.id]: e.target.value }))}
                    />
                  </TableCell>
                  <TableCell>
                    {delta == null ? (
                      <span className="text-xs text-muted-foreground">—</span>
                    ) : delta === 0 ? (
                      <span className="text-xs text-muted-foreground">Match</span>
                    ) : (
                      <span className={delta < 0 ? 'font-medium text-destructive' : 'font-medium text-emerald-600'}>
                        {delta > 0 ? '+' : ''}
                        {fmtQty(delta, ing.unit)}
                      </span>
                    )}
                  </TableCell>
                  <TableCell>
                    {varCost != null && delta !== 0 ? ugx(varCost) : <span className="text-xs text-muted-foreground">—</span>}
                  </TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      </div>

      {enteredLines.length > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-muted/40 px-3 py-2 text-xs">
          <span>
            Counted: <strong>{enteredLines.length}</strong> · Variances: <strong>{changedCount}</strong>
          </span>
          <span>
            Total variance value: <strong>{ugx(totalVarianceCost)}</strong>
          </span>
        </div>
      ) : null}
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
  const [qty, setQty] = useState(ingredient ? String(ingredient.qtyOnHand ?? '') : '')
  const [unitCost, setUnitCost] = useState(ingredient ? String(ingredient.avgUnitCost ?? '') : '')
  const [threshold, setThreshold] = useState(ingredient ? String(ingredient.lowStockThreshold ?? '') : '')
  const [parLevel, setParLevel] = useState(ingredient ? String(ingredient.parLevel ?? '') : '')
  const [reorderQty, setReorderQty] = useState(ingredient ? String(ingredient.reorderQty ?? '') : '')
  const [active, setActive] = useState(ingredient?.active ?? true)
  const [submitted, setSubmitted] = useState(false)
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false)

  async function handleDelete() {
    if (!isEdit || !ingredient) return
    setDeleting(true)
    try {
      await inventoryApi.deleteIngredient(businessId, ingredient.id)
      toast.success('Ingredient deleted')
      setConfirmDeleteOpen(false)
      onDone()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not delete ingredient')
    } finally {
      setDeleting(false)
    }
  }

  const qtyNum = Number(qty)
  const unitCostNum = Number(unitCost)
  const thresholdNum = Number(threshold)
  const parLevelNum = Number(parLevel)
  const reorderQtyNum = Number(reorderQty)

  const errName = submitted && !name.trim()
  const errCategory = submitted && !category.trim()
  const errQty = !isEdit && submitted && (!qty.trim() || !Number.isFinite(qtyNum) || qtyNum <= 0)
  const errUnitCost = submitted && (!unitCost.trim() || !Number.isFinite(unitCostNum) || unitCostNum <= 0)
  const errThreshold = submitted && (!threshold.trim() || !Number.isFinite(thresholdNum) || thresholdNum <= 0)
  const errParLevel = submitted && (!parLevel.trim() || !Number.isFinite(parLevelNum) || parLevelNum <= 0)
  const errReorderQty = submitted && (!reorderQty.trim() || !Number.isFinite(reorderQtyNum) || reorderQtyNum <= 0)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setSubmitted(true)
    const invalid =
      !name.trim() ||
      !unit.trim() ||
      !category.trim() ||
      (!isEdit && (!qty.trim() || !Number.isFinite(qtyNum) || qtyNum <= 0)) ||
      !unitCost.trim() || !Number.isFinite(unitCostNum) || unitCostNum <= 0 ||
      !threshold.trim() || !Number.isFinite(thresholdNum) || thresholdNum <= 0 ||
      !parLevel.trim() || !Number.isFinite(parLevelNum) || parLevelNum <= 0 ||
      !reorderQty.trim() || !Number.isFinite(reorderQtyNum) || reorderQtyNum <= 0
    if (invalid) {
      toast.error('Please fill in all required fields with values greater than 0')
      return
    }
    setSaving(true)
    try {
      if (isEdit && ingredient) {
        await inventoryApi.updateIngredient(businessId, ingredient.id, {
          name: name.trim(),
          unit,
          category: category.trim(),
          avgUnitCost: Math.round(unitCostNum),
          lowStockThreshold: thresholdNum,
          parLevel: parLevelNum,
          reorderQty: reorderQtyNum,
          active,
        })
        toast.success('Ingredient updated')
      } else {
        await inventoryApi.createIngredient(businessId, {
          name: name.trim(),
          unit,
          category: category.trim(),
          qtyOnHand: qtyNum,
          avgUnitCost: Math.round(unitCostNum),
          lowStockThreshold: thresholdNum,
          parLevel: parLevelNum,
          reorderQty: reorderQtyNum,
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
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-start">
        <div className="grid content-start gap-1.5">
          <Label>Name *</Label>
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Chicken breast"
            required
            aria-invalid={errName}
            className={errName ? 'border-destructive' : undefined}
          />
          {errName && <span className="text-[11px] text-destructive">Required</span>}
        </div>
        <div className="grid content-start gap-1.5">
          <Label>Unit *</Label>
          <Select value={unit} onValueChange={setUnit}>
            <SelectTrigger className="w-full">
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
        <div className="grid content-start gap-1.5">
          <Label>Category *</Label>
          <Input
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            placeholder="Protein"
            required
            aria-invalid={errCategory}
            className={errCategory ? 'border-destructive' : undefined}
          />
          {errCategory && <span className="text-[11px] text-destructive">Required</span>}
        </div>
        {!isEdit ? (
          <div className="grid content-start gap-1.5">
            <Label>Opening qty *</Label>
            <Input
              type="number"
              min="0.001"
              step="any"
              required
              value={qty}
              onChange={(e) => setQty(e.target.value)}
              placeholder="e.g. 20"
              aria-invalid={errQty}
              className={errQty ? 'border-destructive' : undefined}
            />
            {errQty && <span className="text-[11px] text-destructive">Must be greater than 0</span>}
          </div>
        ) : (
          <div className="grid content-start gap-1.5">
            <Label>On hand</Label>
            <Input value={fmtQty(ingredient!.qtyOnHand, ingredient!.unit)} disabled />
            <p className="text-[11px] text-muted-foreground m-0">Use Receive / Adjust to change quantity.</p>
          </div>
        )}
        <div className="grid content-start gap-1.5">
          <Label>Unit cost (UGX) *</Label>
          <Input
            type="number"
            min="1"
            required
            value={unitCost}
            onChange={(e) => setUnitCost(e.target.value)}
            placeholder="e.g. 15000"
            aria-invalid={errUnitCost}
            className={errUnitCost ? 'border-destructive' : undefined}
          />
          {errUnitCost && <span className="text-[11px] text-destructive">Must be greater than 0</span>}
        </div>
        <div className="grid content-start gap-1.5">
          <Label>Low-stock at *</Label>
          <Input
            type="number"
            min="0.001"
            step="any"
            required
            value={threshold}
            onChange={(e) => setThreshold(e.target.value)}
            placeholder="e.g. 5"
            aria-invalid={errThreshold}
            className={errThreshold ? 'border-destructive' : undefined}
          />
          {errThreshold && <span className="text-[11px] text-destructive">Must be greater than 0</span>}
        </div>
        <div className="grid content-start gap-1.5">
          <Label>Par level *</Label>
          <Input
            type="number"
            min="0.001"
            step="any"
            required
            value={parLevel}
            onChange={(e) => setParLevel(e.target.value)}
            placeholder="Target on hand"
            aria-invalid={errParLevel}
            className={errParLevel ? 'border-destructive' : undefined}
          />
          <p className="text-[11px] text-muted-foreground m-0">Ideal stock you want to keep.</p>
          {errParLevel && <span className="text-[11px] text-destructive">Must be greater than 0</span>}
        </div>
        <div className="grid content-start gap-1.5">
          <Label>Reorder qty *</Label>
          <Input
            type="number"
            min="0.001"
            step="any"
            required
            value={reorderQty}
            onChange={(e) => setReorderQty(e.target.value)}
            placeholder="Order this much when low"
            aria-invalid={errReorderQty}
            className={errReorderQty ? 'border-destructive' : undefined}
          />
          <p className="text-[11px] text-muted-foreground m-0">Suggested buy qty for Purchase Orders.</p>
          {errReorderQty && <span className="text-[11px] text-destructive">Must be greater than 0</span>}
        </div>
        {isEdit ? (
          <div className="grid content-start gap-1.5">
            <Label>Status</Label>
            <Select value={active ? 'active' : 'inactive'} onValueChange={(v) => setActive(v === 'active')}>
              <SelectTrigger className="w-full">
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
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" disabled={saving || deleting}>
          {saving ? 'Saving…' : isEdit ? 'Save changes' : 'Save ingredient'}
        </Button>
        {isEdit ? (
          <Button
            type="button"
            variant="destructive"
            disabled={saving || deleting}
            onClick={() => setConfirmDeleteOpen(true)}
          >
            {deleting ? 'Deleting…' : 'Delete ingredient'}
          </Button>
        ) : null}
      </div>
      <ConfirmDialog
        open={confirmDeleteOpen}
        onOpenChange={setConfirmDeleteOpen}
        title="Delete ingredient?"
        description={
          ingredient
            ? `Are you sure you want to delete "${ingredient.name}"? Ingredients used in active recipes cannot be deleted until removed from those recipes.`
            : ''
        }
        confirmLabel="Delete"
        destructive
        busy={deleting}
        onConfirm={handleDelete}
      />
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
  ingredients,
  showCreate,
  onCloseCreate,
  onStockChanged,
  onAddIngredient,
}: {
  businessId: string
  ingredients: Ingredient[]
  showCreate: boolean
  onCloseCreate: () => void
  onStockChanged: () => void
  onAddIngredient: () => void
}) {
  const [recipes, setRecipes] = useState<StandaloneRecipe[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [produceTarget, setProduceTarget] = useState<StandaloneRecipe | null>(null)
  const [produceBatches, setProduceBatches] = useState('1')
  const [produceExpiry, setProduceExpiry] = useState('')
  const [produceNote, setProduceNote] = useState('')
  const [producing, setProducing] = useState(false)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [yieldPortions, setYieldPortions] = useState('1')
  const [outputIngredientId, setOutputIngredientId] = useState('')
  const [lines, setLines] = useState<RecipeDraftLine[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState(false)
  /** known factors keyed as `${from}:${to}` → factor (to = from × factor) */
  const [convMap, setConvMap] = useState<Record<string, number>>({})

  const selectedRecipe = useMemo(
    () => (selectedId && selectedId !== 'new' ? recipes.find((r) => r.id === selectedId) ?? null : null),
    [recipes, selectedId],
  )

  const populateForm = useCallback((recipe: StandaloneRecipe | null) => {
    if (!recipe) {
      setName('')
      setDescription('')
      setYieldPortions('1')
      setOutputIngredientId('')
      setLines(
        ingredients[0]
          ? [{ ingredientId: ingredients[0].id, qtyPerSale: '1', lineUnit: '', lineUnitsPerStockUnit: '' }]
          : [],
      )
      return
    }
    setName(recipe.name)
    setDescription(recipe.description ?? '')
    setYieldPortions(String(recipe.yieldPortions || 1))
    setOutputIngredientId(recipe.outputIngredientId ?? '')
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
  }, [ingredients])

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

  const loadRecipes = useCallback(async () => {
    setLoading(true)
    try {
      const list = await inventoryApi.listRecipes(businessId)
      setRecipes(list)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to load recipes')
    } finally {
      setLoading(false)
    }
  }, [businessId])

  useEffect(() => {
    void refreshConversions()
    void loadRecipes()
  }, [refreshConversions, loadRecipes])

  // Sync header "+ Add recipe" toggle into editor state
  useEffect(() => {
    if (showCreate) {
      setSelectedId('new')
      populateForm(null)
    } else if (selectedId === 'new') {
      setSelectedId(null)
    }
  }, [showCreate, populateForm, selectedId])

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

  function handleSelect(id: string) {
    setSelectedId(id)
    if (id === 'new') {
      populateForm(null)
    } else {
      const found = recipes.find((r) => r.id === id) ?? null
      populateForm(found)
    }
  }

  async function save() {
    const trimmedName = name.trim()
    if (!trimmedName) {
      toast.error('Recipe name is required')
      return
    }
    const portions = Math.max(1, Math.round(Number(yieldPortions) || 1))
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
    const payloadLines = lines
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
    if (payloadLines.length === 0) {
      toast.error('Add at least one ingredient with a quantity greater than 0')
      return
    }
    const zeroCostNames = payloadLines
      .map((l) => ingredients.find((i) => i.id === l.ingredientId))
      .filter((ing): ing is Ingredient => Boolean(ing && ing.avgUnitCost <= 0))
      .map((ing) => ing.name)
    if (zeroCostNames.length > 0) {
      toast.error(
        `Set a unit cost or record a purchase first for: ${zeroCostNames.join(', ')}`,
      )
      return
    }

    setSaving(true)
    try {
      if (selectedId === 'new' || !selectedId) {
        await inventoryApi.createRecipe(businessId, {
          name: trimmedName,
          description: description.trim() || undefined,
          yieldPortions: portions,
          outputIngredientId: outputIngredientId || null,
          lines: payloadLines,
        })
        toast.success('Recipe created')
      } else {
        await inventoryApi.updateRecipe(businessId, selectedId, {
          name: trimmedName,
          description: description.trim() || undefined,
          yieldPortions: portions,
          outputIngredientId: outputIngredientId || '',
          lines: payloadLines,
        })
        toast.success('Recipe updated')
      }
      await refreshConversions()
      await loadRecipes()
      setSelectedId(null)
      onCloseCreate()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not save recipe')
    } finally {
      setSaving(false)
    }
  }

  async function handleDelete(target: StandaloneRecipe | null = selectedRecipe) {
    if (!target) return
    if (target.linkedItemCount > 0) {
      toast.error(
        `Cannot delete: linked to ${target.linkedItemCount} menu item(s). Unlink them in Catalog first.`,
      )
      return
    }
    setDeleting(true)
    try {
      await inventoryApi.deleteRecipe(businessId, target.id)
      toast.success('Recipe deleted')
      if (selectedId === target.id) {
        setSelectedId(null)
        onCloseCreate()
      }
      await loadRecipes()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not delete recipe')
    } finally {
      setDeleting(false)
    }
  }

  async function handleProduceBatch() {
    if (!produceTarget) return
    const batchNum = Number(produceBatches)
    if (!Number.isFinite(batchNum) || batchNum <= 0) {
      toast.error('Enter a batch count greater than 0')
      return
    }
    setProducing(true)
    try {
      const res = await inventoryApi.producePrepBatch(businessId, produceTarget.id, {
        batches: batchNum,
        expiryDate: produceExpiry.trim() || null,
        note: produceNote.trim() || undefined,
      })
      toast.success(
        `Produced ${fmtQty(res.producedQty, res.outputUnit)} of ${res.outputIngredientName} (${ugx(res.unitCost)}/${res.outputUnit})`,
      )
      setProduceTarget(null)
      setProduceBatches('1')
      setProduceExpiry('')
      setProduceNote('')
      await loadRecipes()
      onStockChanged()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to produce prep batch')
    } finally {
      setProducing(false)
    }
  }

  const portionsNum = Math.max(1, Number(yieldPortions) || 1)
  const costPerPortion = Math.round(liveCost / portionsNum)
  const isEditing = selectedId !== null

  if (!isEditing) {
    if (loading) {
      return <p className="report-empty">Loading recipes…</p>
    }
    if (recipes.length === 0) {
      return (
        <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-border bg-card px-6 py-12 text-center">
          <p className="text-sm font-medium text-foreground">No recipes yet</p>
          <p className="max-w-md text-xs text-muted-foreground">
            Click <strong>Add recipe</strong> in the top-right header to create your first reusable recipe, then link it to food items in Catalog.
          </p>
          {ingredients.length === 0 ? (
            <Button type="button" size="sm" variant="outline" onClick={onAddIngredient}>
              <Plus size={14} className="mr-1" />
              Add ingredients in Stock first
            </Button>
          ) : null}
        </div>
      )
    }
    return (
      <div className="grid gap-3">
        {produceTarget ? (
          <div className="rounded-xl border border-border bg-card p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-semibold">
                  Produce Prep Batch — {produceTarget.name}
                </h4>
                <p className="text-xs text-muted-foreground">
                  Consumes raw ingredients and adds{' '}
                  <strong>
                    {fmtQty(
                      (Number(produceBatches) || 0) * produceTarget.yieldPortions,
                      produceTarget.outputIngredientUnit || 'pcs',
                    )}
                  </strong>{' '}
                  of <strong>{produceTarget.outputIngredientName}</strong> into stock at ~
                  <strong>{ugx(produceTarget.costPerPortion)}</strong>/{produceTarget.outputIngredientUnit || 'unit'}.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={producing}
                  onClick={() => setProduceTarget(null)}
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={producing}
                  onClick={() => void handleProduceBatch()}
                >
                  {producing ? 'Producing…' : 'Produce batch'}
                </Button>
              </div>
            </div>
            <div className="inventory-form-grid">
              <div className="grid gap-1.5">
                <Label>Batches</Label>
                <Input
                  type="number"
                  min={0.1}
                  step="any"
                  value={produceBatches}
                  disabled={producing}
                  onChange={(e) => setProduceBatches(e.target.value)}
                />
              </div>
              <div className="grid gap-1.5">
                <Label>Expiry date (optional)</Label>
                <Input
                  type="date"
                  value={produceExpiry}
                  disabled={producing}
                  onChange={(e) => setProduceExpiry(e.target.value)}
                />
              </div>
              <div className="grid gap-1.5">
                <Label>Note (optional)</Label>
                <Input
                  value={produceNote}
                  disabled={producing}
                  onChange={(e) => setProduceNote(e.target.value)}
                  placeholder="e.g. Morning prep shift"
                />
              </div>
            </div>
          </div>
        ) : null}

        <div className="overflow-hidden rounded-xl border border-border bg-card">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/40 text-left text-xs text-muted-foreground">
                <th className="px-4 py-2.5 font-medium">Recipe</th>
                <th className="px-4 py-2.5 font-medium">Ingredients</th>
                <th className="px-4 py-2.5 font-medium">Yield</th>
                <th className="px-4 py-2.5 font-medium">Cost / portion</th>
                <th className="px-4 py-2.5 font-medium">Linked items</th>
                <th className="px-4 py-2.5 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {recipes.map((r) => (
                <tr key={r.id} className="hover:bg-muted/30">
                  <td className="px-4 py-2.5">
                    <div className="flex flex-wrap items-center gap-1.5 font-medium text-foreground">
                      <span>{r.name}</span>
                      {r.outputIngredientName ? (
                        <Badge variant="outline" className="text-[11px] font-normal">
                          Prep → {r.outputIngredientName}
                        </Badge>
                      ) : null}
                    </div>
                    {r.description ? (
                      <div className="text-xs text-muted-foreground">{r.description}</div>
                    ) : null}
                  </td>
                  <td className="px-4 py-2.5 text-muted-foreground">
                    {r.lines.length > 0 ? (
                      <div className="flex flex-col gap-0.5">
                        <span className="text-foreground font-medium">
                          {r.lines.length} {r.lines.length === 1 ? 'ingredient' : 'ingredients'}
                        </span>
                        <span className="text-xs text-muted-foreground line-clamp-1">
                          {r.lines.map((l) => l.ingredientName).join(', ')}
                        </span>
                      </div>
                    ) : (
                      <span>—</span>
                    )}
                  </td>
                  <td className="px-4 py-2.5 text-muted-foreground">
                    {r.yieldPortions}
                    {r.outputIngredientUnit ? ` ${r.outputIngredientUnit}` : ''}
                  </td>
                  <td className="px-4 py-2.5 font-medium">{ugx(r.costPerPortion)}</td>
                  <td className="px-4 py-2.5">
                    <Badge variant="secondary">{r.linkedItemCount}</Badge>
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      {r.outputIngredientId ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          className="h-7 px-2.5 text-xs"
                          onClick={() => {
                            setProduceTarget(r)
                            setProduceBatches('1')
                            setProduceExpiry('')
                            setProduceNote('')
                          }}
                        >
                          Produce
                        </Button>
                      ) : null}
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-7 px-2.5 text-xs"
                        onClick={() => handleSelect(r.id)}
                      >
                        Edit
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-7 px-2 text-xs text-destructive hover:text-destructive"
                        disabled={deleting}
                        onClick={() => void handleDelete(r)}
                      >
                        Delete
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        </div>
      </div>
    )
  }

  return (
    <div className="overflow-hidden rounded-xl border border-border bg-card">
      <div className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-3">
        <h3 className="text-sm font-semibold text-foreground">
          {selectedId === 'new' ? 'New recipe' : `Edit recipe: ${selectedRecipe?.name ?? ''}`}
        </h3>
        <div className="ml-auto flex items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-8"
            onClick={() => {
              setSelectedId(null)
              onCloseCreate()
            }}
            disabled={saving || deleting}
          >
            Cancel
          </Button>
          {selectedRecipe ? (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-8 text-destructive hover:text-destructive"
              onClick={() => void handleDelete(selectedRecipe)}
              disabled={deleting || saving || loading}
            >
              {deleting ? 'Deleting…' : 'Delete'}
            </Button>
          ) : null}
          <Button
            type="button"
            size="sm"
            className="h-8"
            onClick={() => void save()}
            disabled={saving || loading || ingredients.length === 0}
          >
            {saving ? 'Saving…' : selectedId === 'new' ? 'Create recipe' : 'Save recipe'}
          </Button>
        </div>
      </div>

      <div className="inventory-panel p-4">
        {ingredients.length === 0 ? (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2.5 text-xs">
            <span className="text-foreground">
              You have no ingredients in Stock yet. Add ingredients first so you can attach them to this recipe.
            </span>
            <Button type="button" size="sm" variant="outline" className="h-7 text-xs" onClick={onAddIngredient}>
              <Plus size={12} className="mr-1" />
              Add ingredient in Stock
            </Button>
          </div>
        ) : null}
        {loading ? (
          <p className="report-empty">Loading recipes…</p>
        ) : (
          <div className="inventory-form">
            <div className="inventory-form-grid" style={{ marginBottom: 12 }}>
              <div className="grid gap-1.5">
                <Label>Recipe name</Label>
                <Input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Grilled Chicken Rolex"
                />
              </div>
              <div className="grid gap-1.5">
                <Label>Yield (portions)</Label>
                <Input
                  type="number"
                  min={1}
                  step={1}
                  value={yieldPortions}
                  onChange={(e) => setYieldPortions(e.target.value)}
                />
              </div>
              <div className="grid gap-1.5">
                <Label>Description (optional)</Label>
                <Input
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Prep notes or serving size"
                />
              </div>
              <div className="grid gap-1.5">
                <Label>Prep output ingredient (optional)</Label>
                <Select
                  value={outputIngredientId || '__none__'}
                  onValueChange={(v) => setOutputIngredientId(v === '__none__' ? '' : v)}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Menu dish recipe (no prep output)" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">Menu dish recipe (no prep output)</SelectItem>
                    {ingredients.map((row) => (
                      <SelectItem key={row.id} value={row.id}>
                        {row.name} ({row.unit})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="inventory-recipe-meta" style={{ marginTop: 4, marginBottom: 16 }}>
              <span>
                Batch cost <strong>{ugx(liveCost)}</strong>
              </span>
              <span>
                Cost / portion <strong>{ugx(costPerPortion)}</strong>
              </span>
              {selectedRecipe ? (
                <span>
                  Linked items{' '}
                  <Badge variant="secondary" className="ml-1">
                    {selectedRecipe.linkedItemCount}
                  </Badge>
                </span>
              ) : null}
            </div>

            <div className="grid gap-3 pt-2 pb-1">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Recipe ingredients ({lines.length})
                </Label>
              </div>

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
                <div
                  key={`${line.ingredientId}-${index}`}
                  className="rounded-lg border border-border bg-muted/20 p-4 grid gap-3"
                >
                  <div className="grid gap-4 sm:grid-cols-[1fr_1fr_auto] items-start">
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
                              {row.name} (stocked in {row.unit}{row.avgUnitCost <= 0 ? ' · no cost' : ''})
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      {ing && ing.avgUnitCost <= 0 ? (
                        <span className="text-xs text-amber-600 mt-0.5">
                          Unit cost is UGX 0 — record a purchase or set its unit cost before saving so COGS is accurate.
                        </span>
                      ) : null}
                    </div>

                    <div className="grid gap-1.5">
                      <Label>Qty per recipe</Label>
                      <div className="flex gap-2">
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
                        <div className="mt-1.5 rounded-md border border-dashed border-border bg-background/70 p-2.5 grid gap-1.5">
                          <Label className="text-[11px] text-muted-foreground font-normal">
                            How many {effectiveUnit} in 1 {stockUnit}?
                          </Label>
                          <div className="flex items-center gap-2">
                            <span className="text-xs text-muted-foreground whitespace-nowrap">
                              1 {stockUnit} =
                            </span>
                            <Input
                              type="number"
                              min={0}
                              step="any"
                              className="h-8 max-w-[7rem]"
                              value={line.lineUnitsPerStockUnit}
                              placeholder="e.g. 750"
                              onChange={(e) => {
                                const next = [...lines]
                                next[index] = { ...next[index], lineUnitsPerStockUnit: e.target.value }
                                setLines(next)
                              }}
                            />
                            <span className="text-xs text-muted-foreground">{effectiveUnit}</span>
                          </div>
                          <p className="m-0 text-[11px] text-muted-foreground">
                            Example: wine stocked as a bottle, poured in ml — set 1 bottle = 750 ml.
                          </p>
                        </div>
                      ) : null}
                      {convertedQty && ing ? (
                        <p className="m-0 mt-0.5 text-[11px] text-muted-foreground">
                          = {convertedQty} {ing.unit} deducted from stock
                        </p>
                      ) : null}
                    </div>

                    <div className="sm:pt-5 flex items-center justify-end">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="text-muted-foreground hover:text-destructive"
                        onClick={() => setLines(lines.filter((_, i) => i !== index))}
                      >
                        Remove
                      </Button>
                    </div>
                  </div>
                </div>
                )
              })}

              <div className="pt-2">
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
                  <Plus className="size-4 mr-1.5" />
                  Add line
                </Button>
              </div>
            </div>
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
