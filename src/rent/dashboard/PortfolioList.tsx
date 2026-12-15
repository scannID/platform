import { Building2, Plus } from 'lucide-react'
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table'
import { PaginationBar } from '../../components/PaginationBar'
import { usePagination } from '../../hooks/usePagination'
import type { PortfolioEntry } from '../types'
import { money } from './format'

export function PortfolioList({
  portfolio,
  onSelect,
  onAddProperty,
}: {
  portfolio: PortfolioEntry[]
  onSelect: (id: string, role: string) => void
  onAddProperty: () => void
}) {
  const pg = usePagination(portfolio, {
    initialPageSize: 10,
    resetKey: portfolio.length,
  })

  if (portfolio.length === 0) {
    return (
      <div style={{ padding: '40px 20px', textAlign: 'center', color: 'var(--muted-foreground)' }}>
        <Building2 size={36} style={{ opacity: 0.3, marginBottom: 12 }} />
        <p style={{ marginTop: 0, fontSize: 14 }}>No properties yet.</p>
        <button type="button" onClick={onAddProperty} style={{ marginTop: 16, padding: '8px 18px', borderRadius: 8, border: 'none', background: 'var(--primary)', color: 'var(--primary-foreground)', fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit', fontSize: 13 }}>
          Add property
        </button>
      </div>
    )
  }

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 22, fontWeight: 800 }}>Properties</h1>
          <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--muted-foreground)' }}>{portfolio.length} {portfolio.length === 1 ? 'property' : 'properties'}</p>
        </div>
        <button type="button" onClick={onAddProperty} style={{ padding: '7px 14px', borderRadius: 8, border: 'none', background: 'var(--primary)', color: 'var(--primary-foreground)', fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit', fontSize: 13, display: 'flex', alignItems: 'center', gap: 6 }}>
          <Plus size={14} /> Add property
        </button>
      </div>
      <div className="overflow-hidden rounded-xl border border-border bg-card">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent border-b border-border">
              <TableHead className="pl-5 text-[10px] font-medium tracking-widest text-muted-foreground uppercase">Property</TableHead>
              <TableHead className="text-[10px] font-medium tracking-widest text-muted-foreground uppercase">City</TableHead>
              <TableHead className="text-[10px] font-medium tracking-widest text-muted-foreground uppercase">Units</TableHead>
              <TableHead className="text-[10px] font-medium tracking-widest text-muted-foreground uppercase">Occupied</TableHead>
              <TableHead className="text-[10px] font-medium tracking-widest text-muted-foreground uppercase">Collected</TableHead>
              <TableHead className="text-[10px] font-medium tracking-widest text-muted-foreground uppercase">Overdue</TableHead>
              <TableHead className="pr-5 text-[10px] font-medium tracking-widest text-muted-foreground uppercase">Role</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {pg.pageItems.map((p) => (
              <TableRow
                key={p.propertyId}
                className="border-b border-border hover:bg-muted/40 cursor-pointer"
                onClick={() => onSelect(p.propertyId, p.role)}
              >
                <TableCell className="pl-5 py-3">
                  <p className="text-sm font-medium text-foreground">{p.propertyName}</p>
                </TableCell>
                <TableCell className="text-sm text-foreground">{p.city || <span className="text-muted-foreground">—</span>}</TableCell>
                <TableCell className="text-sm text-foreground">{p.totalUnits}</TableCell>
                <TableCell className="text-sm text-foreground">{p.occupiedUnits}</TableCell>
                <TableCell className="text-sm font-mono font-medium text-foreground">{p.totalCollectedThisMonth > 0 ? money(p.totalCollectedThisMonth, p.currency) : <span className="text-muted-foreground">—</span>}</TableCell>
                <TableCell>
                  {p.overdueCount > 0
                    ? <span style={{ fontSize: 11, fontWeight: 700, color: '#dc2626', background: '#dc262618', border: '1px solid #dc262633', borderRadius: 5, padding: '2px 7px' }}>! {p.overdueCount}</span>
                    : <span className="text-xs text-muted-foreground">—</span>}
                </TableCell>
                <TableCell className="pr-5">
                  <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--muted-foreground)', background: 'var(--muted)', borderRadius: 5, padding: '2px 7px' }}>{p.role}</span>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        <PaginationBar pagination={pg} hideWhenEmpty={false} />
      </div>
    </div>
  )
}
