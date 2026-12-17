import { TableCell, TableRow } from '@/components/ui/table'
import type { RentUnit, UnitDashboardRow } from '../types'
import { money } from './format'
import { StatusBadge } from './StatusBadge'

export function UnitRow({
  row,
  currency,
  canManage,
  onShowQr,
  onEditUnit,
  onManageTenant,
}: {
  row: UnitDashboardRow
  currency: string
  canManage: boolean
  onShowQr: (unit: RentUnit) => void
  onEditUnit: (unit: RentUnit) => void
  onManageTenant: (unit: RentUnit) => void
}) {
  const { unit, currentCharge } = row
  const tenant = unit.activeTenant
  const isVacant = !tenant
  const chargeStatus = currentCharge?.status
  const rowPulse =
    isVacant ? 'vacant-unit-pulse'
    : chargeStatus === 'UNPAID' ? 'due-unit-blink border-b border-border'
    : chargeStatus === 'OVERDUE' ? 'late-unit-blink border-b border-border'
    : chargeStatus === 'PARTIAL' ? 'partial-unit-blink border-b border-border'
    : 'border-b border-border'
  
  return (
    <TableRow className={`${rowPulse} hover:bg-muted/40`}>
      <TableCell className="pl-5 py-2.5">
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span className="text-sm font-bold text-foreground">{unit.unitNumber}</span>
          {unit.floor && <span className="text-xs text-muted-foreground">· {unit.floor}</span>}
          {canManage && (
            <button type="button" onClick={() => onEditUnit(unit)} title="Edit unit" style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 2, color: 'var(--muted-foreground)', lineHeight: 1 }}>✎</button>
          )}
        </div>
      </TableCell>
      <TableCell className="py-2.5">
        {tenant ? (
          <div>
            <p className="text-sm font-medium text-foreground" style={{ margin: 0 }}>{tenant.name}</p>
            <p className="text-xs text-muted-foreground" style={{ margin: '1px 0 0' }}>
              {tenant.phone}{tenant.leaseEnd ? ` · ${tenant.leaseEnd.slice(0, 10)}` : ''}
            </p>
            {canManage && (
              <button type="button" onClick={() => onManageTenant(unit)} className="scanny-link-btn" style={{ fontSize: 11, marginTop: 2 }}>Manage</button>
            )}
          </div>
        ) : (
          <div>
            <span className="text-sm font-semibold" style={{ color: 'rgb(239, 68, 68)' }}>Vacant</span>
            {canManage && (
              <button type="button" onClick={() => onManageTenant(unit)} className="scanny-link-btn" style={{ display: 'block', fontSize: 11, marginTop: 2 }}>Add tenant</button>
            )}
          </div>
        )}
      </TableCell>
      <TableCell className="text-sm font-mono font-medium py-2.5">
        <span style={{ color: isVacant ? 'rgb(239, 68, 68)' : 'var(--foreground)' }}>
          {money(unit.monthlyAmount, currency)}
        </span>
      </TableCell>
      <TableCell className="py-2.5">
        {currentCharge ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
            <StatusBadge status={currentCharge.status} isVacant={isVacant} />
            {currentCharge.outstandingAmount > 0 && currentCharge.status !== 'PAID' && (
              <span className="text-xs text-muted-foreground">bal {money(currentCharge.outstandingAmount, currency)}</span>
            )}
          </div>
        ) : tenant ? (
          <span className="text-muted-foreground text-sm">Auto</span>
        ) : <span className="text-muted-foreground text-sm">—</span>}
      </TableCell>
      <TableCell className="pr-5 py-2.5">
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          {unit.qrCodeUrl && (
            <button type="button" onClick={() => onShowQr(unit)} className="scanny-link-btn" style={{ fontSize: 12 }}>Unit QR</button>
          )}
          {!unit.qrCodeUrl && <span className="text-muted-foreground text-sm">—</span>}
        </div>
      </TableCell>
    </TableRow>
  )
}

