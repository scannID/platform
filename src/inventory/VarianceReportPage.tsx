import { useCallback, useState } from 'react'
import { BarChart3 } from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table'
import { inventoryReportsApi, type VarianceRow } from '../api/inventory'
import { PaginationBar } from '../components/PaginationBar'
import { usePagination } from '../hooks/usePagination'
import { DatePicker } from '@/components/ui/date-picker'

function ugx(n: number) { return `UGX ${Math.round(n).toLocaleString()}` }
function fmtQty(n: number, unit: string) {
  const s = Number(n)
  return `${Number.isInteger(s) ? s : s.toFixed(3)} ${unit}`
}

export function VarianceReportPage({ businessId }: { businessId: string }) {
  const defaultFrom = (() => {
    const d = new Date(); d.setDate(d.getDate() - 7)
    return d.toISOString().slice(0, 10)
  })()
  const defaultTo = new Date().toISOString().slice(0, 10)

  const [from, setFrom] = useState(defaultFrom)
  const [to, setTo] = useState(defaultTo)
  const [rows, setRows] = useState<VarianceRow[] | null>(null)
  const [loading, setLoading] = useState(false)

  const run = useCallback(async () => {
    if (!from || !to) { toast.error('Select a date range'); return }
    if (from > to) { toast.error('From date must be before To date'); return }
    setLoading(true)
    try {
      const fromIso = new Date(from + 'T00:00:00Z').toISOString()
      const toIso   = new Date(to   + 'T23:59:59Z').toISOString()
      const result  = await inventoryReportsApi.variance(businessId, fromIso, toIso)
      setRows(result)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to generate report')
    } finally {
      setLoading(false)
    }
  }, [businessId, from, to])

  const totalVarianceCost = rows ? rows.reduce((sum, r) => sum + Math.abs(r.varianceCost), 0) : 0
  const overUsed  = rows ? rows.filter(r => r.varianceQty > 0) : []
  const underUsed = rows ? rows.filter(r => r.varianceQty < 0) : []
  const pagination = usePagination(rows ?? [], {
    initialPageSize: 10,
    resetKey: `${from}|${to}|${rows?.length ?? 0}`,
  })

  return (
    <section className="inventory-page">
      <header className="branches-header">
        <div className="branches-title">
          <BarChart3 size={18} />
          <div>
            <h2>Variance report</h2>
            <p>
              Compare actual stock used to recipe-based expectations. Positive means more was used than planned.
            </p>
          </div>
        </div>
        {rows ? (
          <span className="branches-count">{rows.length} ingredient{rows.length === 1 ? '' : 's'}</span>
        ) : null}
      </header>

      <div className="inv-filters">
        <div className="grid gap-1.5">
          <Label>From</Label>
          <DatePicker value={from} onChange={setFrom} max={to} placeholder="Start date" />
        </div>
        <div className="grid gap-1.5">
          <Label>To</Label>
          <DatePicker value={to} onChange={setTo} min={from} placeholder="End date" />
        </div>
        <Button className="h-8" onClick={() => void run()} disabled={loading}>
          {loading ? 'Running…' : 'Run report'}
        </Button>
      </div>

      {rows === null && !loading && (
        <p className="text-sm text-muted-foreground">Select a date range and run the report.</p>
      )}

      {rows !== null && rows.length === 0 && (
        <p className="text-sm text-muted-foreground">No inventory movements in this period.</p>
      )}

      {rows !== null && rows.length > 0 && (
        <>
          <div className="metric-grid overview-metric-grid" aria-label="Variance summary">
            <div>
              <span>INGREDIENTS</span>
              <strong>{rows.length}</strong>
            </div>
            <div>
              <span>OVER-USED</span>
              <strong className={overUsed.length > 0 ? 'inv-tone-warn' : undefined}>{overUsed.length}</strong>
            </div>
            <div>
              <span>UNDER-USED</span>
              <strong>{underUsed.length}</strong>
            </div>
            <div>
              <span>VARIANCE COST</span>
              <strong className={totalVarianceCost > 0 ? 'inv-tone-warn' : undefined}>{ugx(totalVarianceCost)}</strong>
            </div>
          </div>

          <div className="inv-card overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Ingredient</TableHead>
                  <TableHead className="text-right">Received</TableHead>
                  <TableHead className="text-right">Theoretical</TableHead>
                  <TableHead className="text-right">Actual</TableHead>
                  <TableHead className="text-right">Waste</TableHead>
                  <TableHead className="text-right">Variance</TableHead>
                  <TableHead className="text-right">Variance cost</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pagination.pageItems.map(r => {
                  const isOver  = r.varianceQty > 0.001
                  const isUnder = r.varianceQty < -0.001
                  return (
                    <TableRow
                      key={r.ingredientId}
                      className={isOver ? 'inv-row-warn' : isUnder ? 'inv-row-info' : ''}
                    >
                      <TableCell className="font-medium">{r.ingredientName}</TableCell>
                      <TableCell className="text-right text-muted-foreground">
                        {fmtQty(r.receivedQty, r.unit)}
                      </TableCell>
                      <TableCell className="text-right">
                        {fmtQty(r.theoreticalConsumption, r.unit)}
                      </TableCell>
                      <TableCell className="text-right">
                        {fmtQty(r.actualConsumption, r.unit)}
                      </TableCell>
                      <TableCell className="text-right text-muted-foreground">
                        {fmtQty(r.recordedWaste, r.unit)}
                      </TableCell>
                      <TableCell className="text-right">
                        {isOver || isUnder ? (
                          <Badge
                            variant="secondary"
                            className={isOver ? 'inv-badge-warn' : 'inv-badge-ok'}
                          >
                            {isOver ? '+' : ''}{fmtQty(r.varianceQty, r.unit)}
                          </Badge>
                        ) : (
                          <span className="inv-tone-ok text-xs">On target</span>
                        )}
                      </TableCell>
                      <TableCell className="text-right font-medium">
                        {r.varianceCost !== 0
                          ? (
                            <span className={isOver ? 'inv-tone-warn' : 'inv-tone-ok'}>
                              {ugx(r.varianceCost)}
                            </span>
                          )
                          : '—'}
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
            <PaginationBar pagination={pagination} hideWhenEmpty={false} />
          </div>

          <p className="text-xs text-muted-foreground">
            Positive variance = used more than recipes suggest. Negative = used less than expected.
            Both can mean recording or portioning issues worth checking.
          </p>
        </>
      )}
    </section>
  )
}
