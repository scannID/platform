import { type FormEvent, useCallback, useEffect, useState } from 'react'
import { ChevronDown, Megaphone, Plus } from 'lucide-react'
import { rentDashboardApi } from '../api'
import { CenteredDanceLoader, fmtDate } from './opsShared'
import { DatePicker } from '../../components/ui/date-picker'
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import { PaginationBar } from '../../components/PaginationBar'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { usePagination } from '../../hooks/usePagination'
import type { PropertyDashboard, RentUnit, TenantSummary } from '../types'
import AddTenantModal from '../AddTenantModal'
import { BroadcastPanel } from '../BroadcastPanel'
import { currentPeriod, money, periodDisplay } from './format'
import {
  btnPrimaryStyle,
  btnSecondaryStyle,
  fieldInputStyle,
  fieldLabelStyle,
} from './styles'
import { QRCodePanel } from './QRCodePanel'
import { UnitRow } from './UnitRow'

function paymentStatusLabel(status: string) {
  if (status === 'Completed') return { text: 'Paid', tone: 'ok' as const }
  if (status === 'Pending') return { text: 'Waiting', tone: 'warn' as const }
  if (status === 'Failed') return { text: 'Failed', tone: 'bad' as const }
  return { text: status, tone: 'muted' as const }
}

function paymentStatusStyle(tone: 'ok' | 'warn' | 'bad' | 'muted') {
  if (tone === 'ok') return { color: '#15803d', background: '#dcfce7', border: '1px solid #bbf7d0' }
  if (tone === 'warn') return { color: '#a16207', background: '#fef9c3', border: '1px solid #fde68a' }
  if (tone === 'bad') return { color: '#b91c1c', background: '#fee2e2', border: '1px solid #fecaca' }
  return { color: 'var(--muted-foreground)', background: 'var(--muted)', border: '1px solid var(--border)' }
}
type PropertyViewTab = 'units' | 'broadcasts'

export function PropertyView({ propertyId, role, onBack, onDataChanged, initialTab }: { propertyId: string; role: string; onBack: () => void; onDataChanged?: () => void; initialTab?: PropertyViewTab }) {
  const canManage = role === 'MANAGER' || role === 'OWNER_MANAGER'

  const [dashboard, setDashboard] = useState<PropertyDashboard | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [period, setPeriod] = useState<string>(currentPeriod())
  const [activeTab, setActiveTab] = useState<PropertyViewTab>(initialTab ?? 'units')
  // Add unit inline form
  const [showAddUnit, setShowAddUnit] = useState(false)
  const [addUnitNum, setAddUnitNum] = useState('')
  const [addUnitFloor, setAddUnitFloor] = useState('')
  const [addUnitAmount, setAddUnitAmount] = useState('')
  const [addUnitBedrooms, setAddUnitBedrooms] = useState('')
  const [addUnitBathrooms, setAddUnitBathrooms] = useState('')
  const [addUnitAmenities, setAddUnitAmenities] = useState('')
  const [addUnitSecurityDeposit, setAddUnitSecurityDeposit] = useState(false)
  const [addingUnit, setAddingUnit] = useState(false)
  const [addUnitError, setAddUnitError] = useState<string | null>(null)

  // Edit unit modal
  const [editUnit, setEditUnit] = useState<RentUnit | null>(null)
  const [editUnitNum, setEditUnitNum] = useState('')
  const [editUnitFloor, setEditUnitFloor] = useState('')
  const [editUnitAmount, setEditUnitAmount] = useState('')
  const [editUnitBedrooms, setEditUnitBedrooms] = useState('')
  const [editUnitBathrooms, setEditUnitBathrooms] = useState('')
  const [editUnitAmenities, setEditUnitAmenities] = useState('')
  const [savingUnit, setSavingUnit] = useState(false)
  const [editUnitError, setEditUnitError] = useState<string | null>(null)

  // Tenant management modal (view / edit occupied units)
  const [manageTenantUnit, setManageTenantUnit] = useState<RentUnit | null>(null)
  const [tenantPanel, setTenantPanel] = useState<'view' | 'edit'>('view')
  const [addTenantUnit, setAddTenantUnit] = useState<RentUnit | null>(null)
  const [editTenantPhone, setEditTenantPhone] = useState('')
  const [editTenantEmail, setEditTenantEmail] = useState('')
  const [editTenantLeaseEnd, setEditTenantLeaseEnd] = useState('')
  const [tenantOpBusy, setTenantOpBusy] = useState(false)
  const [tenantOpError, setTenantOpError] = useState<string | null>(null)

  // Unit QR modal
  const [activeQrUnit, setActiveQrUnit] = useState<RentUnit | null>(null)

  const units = dashboard?.units ?? []
  const unitsPg = usePagination(units, {
    initialPageSize: 10,
    resetKey: `${propertyId}:${units.length}:${period}`,
  })

  const recentPayments = dashboard?.recentPayments ?? []
  const paymentsPg = usePagination(recentPayments, {
    initialPageSize: 10,
    resetKey: `${propertyId}:${recentPayments.length}:${period}`,
  })

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const d = await rentDashboardApi.getPropertyDashboard(propertyId, period)
      setDashboard(d)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load property')
    } finally {
      setLoading(false)
    }
  }, [propertyId, period])

  useEffect(() => {
    void load()
  }, [load])

  const currency = dashboard?.property.currency ?? 'UGX'

  async function handleAddUnit(e: FormEvent) {
    e.preventDefault()
    setAddUnitError(null)
    if (!addUnitNum.trim()) {
      setAddUnitError('Unit number is required')
      return
    }
    const monthly = Number(addUnitAmount)
    if (!addUnitAmount || Number.isNaN(monthly)) {
      setAddUnitError('Monthly rent is required')
      return
    }
    setAddingUnit(true)
    try {
      // Add security deposit marker to amenities if checked
      let amenitiesStr = addUnitAmenities.trim()
      if (addUnitSecurityDeposit && !amenitiesStr.includes('[SECURITY_DEPOSIT_REQUIRED]')) {
        amenitiesStr = amenitiesStr ? `${amenitiesStr}, [SECURITY_DEPOSIT_REQUIRED]` : '[SECURITY_DEPOSIT_REQUIRED]'
      }
      
      const created = await rentDashboardApi.addUnit(propertyId, {
        unitNumber: addUnitNum.trim(),
        floor: addUnitFloor.trim() || undefined,
        monthlyAmount: monthly,
        bedrooms: addUnitBedrooms ? Number(addUnitBedrooms) : undefined,
        bathrooms: addUnitBathrooms ? Number(addUnitBathrooms) : undefined,
        amenities: amenitiesStr || undefined,
      })
      setAddUnitNum('')
      setAddUnitFloor('')
      setAddUnitAmount('')
      setAddUnitBedrooms('')
      setAddUnitBathrooms('')
      setAddUnitAmenities('')
      setAddUnitSecurityDeposit(false)
      setShowAddUnit(false)
      await load()
      // Notify parent to refresh overview
      if (onDataChanged) onDataChanged()
      // Immediately show the unit QR that was generated on create
      if (created?.qrCodeUrl) setActiveQrUnit(created)
    } catch (err) {
      setAddUnitError(err instanceof Error ? err.message : 'Could not add unit')
    } finally {
      setAddingUnit(false)
    }
  }

  function openEditUnit(unit: RentUnit) {
    setEditUnit(unit)
    setEditUnitNum(unit.unitNumber)
    setEditUnitFloor(unit.floor)
    setEditUnitAmount(String(unit.monthlyAmount))
    setEditUnitBedrooms(unit.bedrooms != null ? String(unit.bedrooms) : '')
    setEditUnitBathrooms(unit.bathrooms != null ? String(unit.bathrooms) : '')
    setEditUnitAmenities(unit.amenities || '')
    setEditUnitError(null)
  }

  async function handleSaveUnit(e: FormEvent) {
    e.preventDefault()
    if (!editUnit) return
    setEditUnitError(null)
    const monthly = Number(editUnitAmount)
    if (Number.isNaN(monthly)) {
      setEditUnitError('Monthly rent must be a number')
      return
    }
    setSavingUnit(true)
    try {
      await rentDashboardApi.updateUnit(propertyId, editUnit.id, {
        unitNumber: editUnitNum.trim(),
        floor: editUnitFloor.trim() || undefined,
        monthlyAmount: monthly,
        bedrooms: editUnitBedrooms ? Number(editUnitBedrooms) : undefined,
        bathrooms: editUnitBathrooms ? Number(editUnitBathrooms) : undefined,
        amenities: editUnitAmenities.trim() || undefined,
      })
      setEditUnit(null)
      await load()
      // Notify parent to refresh overview
      if (onDataChanged) onDataChanged()
    } catch (err) {
      setEditUnitError(err instanceof Error ? err.message : 'Could not save unit')
    } finally {
      setSavingUnit(false)
    }
  }

  function openManageTenant(unit: RentUnit) {
    if (!unit.activeTenant) {
      setAddTenantUnit(unit)
      return
    }
    setManageTenantUnit(unit)
    setTenantPanel('view')
    setTenantOpError(null)
  }

  function openEditTenant(tenant: TenantSummary) {
    setEditTenantPhone(tenant.phone)
    setEditTenantEmail(tenant.email)
    setEditTenantLeaseEnd(tenant.leaseEnd ? tenant.leaseEnd.slice(0, 10) : '')
    setTenantPanel('edit')
    setTenantOpError(null)
  }

  async function handleUpdateTenant(e: FormEvent) {
    e.preventDefault()
    if (!manageTenantUnit?.activeTenant) return
    setTenantOpError(null)
    setTenantOpBusy(true)
    try {
      await rentDashboardApi.updateTenant(propertyId, manageTenantUnit.id, manageTenantUnit.activeTenant.id, {
        phone: editTenantPhone.trim() || undefined,
        email: editTenantEmail.trim() || undefined,
        leaseEnd: editTenantLeaseEnd || '',
      })
      setTenantPanel('view')
      await load()
      if (onDataChanged) onDataChanged()
    } catch (err) {
      setTenantOpError(err instanceof Error ? err.message : 'Could not update tenant')
    } finally {
      setTenantOpBusy(false)
    }
  }

  const [deactivateTarget, setDeactivateTarget] = useState<{ unitId: string; tenantId: string } | null>(null)

  function handleDeactivateTenant(unitId: string, tenantId: string) {
    setDeactivateTarget({ unitId, tenantId })
  }

  async function confirmDeactivateTenant() {
    if (!deactivateTarget) return
    const { unitId, tenantId } = deactivateTarget
    setTenantOpBusy(true)
    try {
      await rentDashboardApi.deactivateTenant(propertyId, unitId, tenantId)
      setManageTenantUnit(null)
      setDeactivateTarget(null)
      await load()
      if (onDataChanged) onDataChanged()
    } catch (err) {
      setTenantOpError(err instanceof Error ? err.message : 'Could not deactivate tenant')
    } finally {
      setTenantOpBusy(false)
    }
  }


  // ── Render ─────────────────────────────────────────────────────────────────

  if (loading && !dashboard) {
    return (
      <div className="scanny-page" style={{ padding: '16px 12px 60px' }}>
        <button type="button" onClick={onBack} className="scanny-back">
          ← Portfolio
        </button>
        <CenteredDanceLoader label="Opening property…" size={100} />
      </div>
    )
  }

  if (error && !dashboard) {
    return (
      <div className="scanny-page" style={{ padding: '16px 12px 60px' }}>
        <button type="button" onClick={onBack} className="scanny-back">
          ← Portfolio
        </button>
        <p className="scanny-error" style={{ padding: 16 }}>
          {error}
        </p>
      </div>
    )
  }

  const d = dashboard!
  const tabs: { key: PropertyViewTab; label: string; icon?: React.ReactNode }[] = [
    { key: 'units',  label: 'Units'  },
    { key: 'broadcasts', label: 'Broadcasts', icon: <Megaphone size={14} /> },
  ]

  return (
    <div className="scanny-page" style={{ padding: '16px 12px 60px' }}>
      {/* Back button and Header with Property QR on the right */}
      <div style={{ display: 'flex', gap: 20, marginBottom: 16 }}>
        <div style={{ flex: 1 }}>
          <button type="button" onClick={onBack} className="scanny-back">
            ← Portfolio
          </button>

          <div style={{ marginTop: 16 }}>
            <span
              style={{
                fontSize: 11,
                fontWeight: 700,
                padding: '2px 8px',
                borderRadius: 10,
                background: 'var(--muted)',
                color: 'var(--muted-foreground)',
              }}
            >
              {role}
            </span>
            <h1 style={{ margin: '8px 0 2px', fontSize: 22, fontWeight: 800 }}>{d.property.name}</h1>
            <p style={{ margin: 0, fontSize: 13, color: 'var(--muted-foreground)' }}>
              {[d.property.address, d.property.city].filter(Boolean).join(', ')}
            </p>
          </div>
        </div>

        {/* Property QR - always visible on the right */}
        <div style={{ flexShrink: 0 }}>
          <div style={{ border: '1px solid var(--border)', borderRadius: 12, background: 'var(--card)', padding: '14px', width: 220 }}>
            <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--foreground)', display: 'block', marginBottom: 8 }}>Property QR</span>
            <QRCodePanel
              url={d.property.qrCodeUrl}
              label={d.property.name}
              sublabel="All units"
              defaultExpanded={true}
              size={140}
            />
            {canManage && (
              <button
                type="button"
                onClick={() => rentDashboardApi.downloadBulkQrPdf(propertyId, d.property.name)}
                style={{ ...btnSecondaryStyle, marginTop: 10, width: '100%', justifyContent: 'center' }}
              >
                Bulk PDF
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div style={{ display: 'flex', gap: 4, borderBottom: '1px solid var(--border)', marginBottom: 16 }}>
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setActiveTab(t.key)}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '10px 16px',
              fontSize: 14,
              fontWeight: 700,
              background: 'none',
              border: 'none',
              borderBottom: activeTab === t.key ? '2px solid var(--primary)' : '2px solid transparent',
              color: activeTab === t.key ? 'var(--primary)' : 'var(--muted-foreground)',
              cursor: 'pointer',
              fontFamily: 'inherit',
              marginBottom: -1,
            }}
          >
            {t.icon}
            {t.label}
          </button>
        ))}
      </div>

      {error && (
        <p className="scanny-error" style={{ marginBottom: 16 }}>
          {error}
        </p>
      )}

      {/* ── Units tab ─────────────────────────────────────────────────────── */}
      {activeTab === 'units' && (
        <div>
          {/* Period controls row */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
              Billing period
              <input
                type="month"
                value={period}
                onChange={(e) => setPeriod(e.target.value)}
                style={{ ...fieldInputStyle, width: 'auto', padding: '6px 8px' }}
              />
            </label>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                onClick={() => rentDashboardApi.triggerCsvExport(propertyId, period)}
                style={btnSecondaryStyle}
              >
                Export CSV
              </button>
              {canManage && (
                <button type="button" onClick={() => setShowAddUnit(true)} style={btnSecondaryStyle}>
                  <Plus size={16} /> Add unit
                </button>
              )}
            </div>
          </div>

          {/* Stats row — compact single-row card */}
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(6, 1fr)',
            gap: 0,
            border: '1px solid var(--border)',
            borderRadius: 12,
            overflow: 'hidden',
            marginBottom: 16,
            background: 'var(--card)',
          }}>
            {[
              { label: 'Units',     value: String(d.totalUnits) },
              { label: 'Occupied',  value: String(d.occupiedUnits) },
              { label: 'Paid',      value: String(d.paidThisPeriod),    color: 'var(--primary)' },
              { label: 'Unpaid',    value: String(d.unpaidThisPeriod) },
              { label: 'Late',   value: String(d.overdueCount),      color: d.overdueCount > 0 ? 'var(--destructive)' : undefined },
              { label: 'Collected', value: money(d.totalCollectedThisPeriod, currency), color: 'var(--primary)' },
            ].map((s, i) => (
              <div key={s.label} style={{ padding: '14px 16px', borderRight: i < 5 ? '1px solid var(--border)' : undefined }}>
                <p style={{ margin: 0, fontSize: 11, color: 'var(--muted-foreground)', fontWeight: 500 }}>{s.label}</p>
                <p style={{ margin: '4px 0 0', fontSize: 20, fontWeight: 700, color: s.color ?? 'var(--foreground)' }}>{s.value}</p>
              </div>
            ))}
          </div>

          {/* Units table + add unit */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="overflow-hidden rounded-xl border border-border bg-card">
              <div style={{ padding: '14px 20px', borderBottom: '1px solid var(--border)' }}>
                <h3 style={{ margin: 0, fontSize: 14, fontWeight: 700 }}>Units</h3>
                <p style={{ margin: '2px 0 0', fontSize: 12, color: 'var(--muted-foreground)' }}>Rent, tenants and payment status for the period</p>
              </div>
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent border-b border-border">
                    <TableHead className="pl-5 text-[10px] font-medium tracking-widest text-muted-foreground uppercase">Unit</TableHead>
                    <TableHead className="text-[10px] font-medium tracking-widest text-muted-foreground uppercase">Tenant</TableHead>
                    <TableHead className="text-[10px] font-medium tracking-widest text-muted-foreground uppercase">Monthly rent</TableHead>
                    <TableHead className="text-[10px] font-medium tracking-widest text-muted-foreground uppercase">Status</TableHead>
                    <TableHead className="pr-5 text-[10px] font-medium tracking-widest text-muted-foreground uppercase">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {unitsPg.pageItems.length === 0 ? (
                    <TableRow className="hover:bg-transparent">
                      <td colSpan={5} style={{ padding: '20px 16px', color: 'var(--muted-foreground)', fontSize: 13 }}>
                        No units yet.
                      </td>
                    </TableRow>
                  ) : (
                    unitsPg.pageItems.map((row) => (
                      <UnitRow
                        key={row.unit.id}
                        row={row}
                        currency={currency}
                        canManage={canManage}
                        onShowQr={setActiveQrUnit}
                        onEditUnit={openEditUnit}
                        onManageTenant={openManageTenant}
                      />
                    ))
                  )}
                </TableBody>
              </Table>
              <PaginationBar pagination={unitsPg} hideWhenEmpty={false} />
            </div>

              {/* Recent payments */}
              {recentPayments.length > 0 && (
                <section className="overflow-hidden rounded-xl border border-border bg-card">
                  <div style={{ padding: '14px 20px', borderBottom: '1px solid var(--border)' }}>
                    <h3 style={{ margin: 0, fontSize: 14, fontWeight: 700 }}>Money received lately</h3>
                    <p style={{ margin: '2px 0 0', fontSize: 12, color: 'var(--muted-foreground)' }}>
                      Simple list of rent payments that came in for this property
                    </p>
                  </div>
                  <Table>
                    <TableHeader>
                      <TableRow className="hover:bg-transparent border-b border-border">
                        <TableHead className="pl-5 text-[10px] font-medium tracking-widest text-muted-foreground uppercase">When</TableHead>
                        <TableHead className="text-[10px] font-medium tracking-widest text-muted-foreground uppercase">Amount</TableHead>
                        <TableHead className="text-[10px] font-medium tracking-widest text-muted-foreground uppercase">For month</TableHead>
                        <TableHead className="text-[10px] font-medium tracking-widest text-muted-foreground uppercase">How paid</TableHead>
                        <TableHead className="pr-5 text-[10px] font-medium tracking-widest text-muted-foreground uppercase">Status</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {paymentsPg.pageItems.map((p) => {
                        const status = paymentStatusLabel(p.status)
                        const when = p.paidAt || p.createdAt
                        return (
                          <TableRow key={p.id} className="border-b border-border">
                            <TableCell className="pl-5 py-3">
                              <p className="text-sm font-medium text-foreground m-0">{fmtDate(when)}</p>
                              <p className="text-xs text-muted-foreground m-0 mt-0.5">
                                Ref {p.transactionRef}
                              </p>
                            </TableCell>
                            <TableCell className="text-sm font-semibold tabular-nums text-foreground">
                              {money(p.amount, p.currency || currency)}
                            </TableCell>
                            <TableCell className="text-sm text-foreground">
                              {p.periodLabel ? periodDisplay(p.periodLabel) : '—'}
                            </TableCell>
                            <TableCell className="text-sm text-foreground">
                              {p.paymentMethod || 'Mobile money'}
                            </TableCell>
                            <TableCell className="pr-5">
                              <span
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  fontSize: 11,
                                  fontWeight: 700,
                                  borderRadius: 999,
                                  padding: '3px 9px',
                                  ...paymentStatusStyle(status.tone),
                                }}
                              >
                                {status.text}
                              </span>
                              {p.status === 'Failed' && p.failureReason ? (
                                <p className="text-xs text-muted-foreground m-0 mt-1">{p.failureReason}</p>
                              ) : null}
                            </TableCell>
                          </TableRow>
                        )
                      })}
                    </TableBody>
                  </Table>
                  <PaginationBar pagination={paymentsPg} hideWhenEmpty={false} />
                </section>
              )}
            </div>
        </div>
      )}

      {/* ── Broadcasts tab ────────────────────────────────────────────────── */}
      {activeTab === 'broadcasts' && (
        <BroadcastPanel propertyId={propertyId} units={d.units.map(row => row.unit)} />
      )}

      {/* ── Add unit sheet ───────────────────────────────────────────────── */}
      <Sheet open={showAddUnit} onOpenChange={(open) => { if (!open) setShowAddUnit(false) }}>
        <SheetContent side="right" className="w-full sm:max-w-xl flex flex-col gap-0 p-0">
          <SheetHeader className="border-b border-border px-6 py-4 pr-12 text-left">
            <SheetTitle className="text-lg font-bold">Add unit</SheetTitle>
            <SheetDescription>Create a new unit for this property</SheetDescription>
          </SheetHeader>
          <form onSubmit={handleAddUnit} className="flex-1 overflow-y-auto px-6 py-5" style={{ display: 'grid', gap: 16, alignContent: 'start' }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <label style={{ display: 'grid' }}>
                <span style={fieldLabelStyle}>Unit number *</span>
                <input className="scanny-input" value={addUnitNum} onChange={(e) => setAddUnitNum(e.target.value)} style={fieldInputStyle} placeholder="A1" disabled={addingUnit} required />
              </label>
              <label style={{ display: 'grid' }}>
                <span style={fieldLabelStyle}>Floor</span>
                <input className="scanny-input" value={addUnitFloor} onChange={(e) => setAddUnitFloor(e.target.value)} style={fieldInputStyle} placeholder="Ground Floor" disabled={addingUnit} />
              </label>
              <label style={{ display: 'grid' }}>
                <span style={fieldLabelStyle}>Monthly rent *</span>
                <input className="scanny-input" type="number" value={addUnitAmount} onChange={(e) => setAddUnitAmount(e.target.value)} style={fieldInputStyle} placeholder="500000" disabled={addingUnit} required />
              </label>
              <label style={{ display: 'grid' }}>
                <span style={fieldLabelStyle}>Bedrooms</span>
                <input className="scanny-input" type="number" min="0" value={addUnitBedrooms} onChange={(e) => setAddUnitBedrooms(e.target.value)} style={fieldInputStyle} placeholder="2" disabled={addingUnit} />
              </label>
              <label style={{ display: 'grid' }}>
                <span style={fieldLabelStyle}>Bathrooms</span>
                <input className="scanny-input" type="number" min="0" value={addUnitBathrooms} onChange={(e) => setAddUnitBathrooms(e.target.value)} style={fieldInputStyle} placeholder="1" disabled={addingUnit} />
              </label>
            </div>
            <label style={{ display: 'grid' }}>
              <span style={fieldLabelStyle}>Amenities</span>
              <textarea className="scanny-input" value={addUnitAmenities} onChange={(e) => setAddUnitAmenities(e.target.value)} style={{...fieldInputStyle, minHeight: 70, resize: 'vertical'}} placeholder="WiFi, AC, Parking, Furnished, Balcony..." disabled={addingUnit} />
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 14px', border: '1px solid var(--border)', borderRadius: 10, cursor: 'pointer', background: addUnitSecurityDeposit ? 'rgba(234, 88, 12, 0.05)' : 'transparent' }}>
              <input
                type="checkbox"
                checked={addUnitSecurityDeposit}
                onChange={(e) => setAddUnitSecurityDeposit(e.target.checked)}
                disabled={addingUnit}
                style={{ width: 18, height: 18, cursor: 'pointer', accentColor: 'var(--primary)' }}
              />
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--foreground)' }}>Security Deposit Required</div>
                <div style={{ fontSize: 12, color: 'var(--muted-foreground)', marginTop: 2 }}>
                  One of the months a tenant pays is held as a security deposit — e.g. 5 months paid = 4 months rent + 1 month deposit.
                  It is refunded when they vacate, minus any damage to the house. Shown on the vacant units page.
                </div>
              </div>
            </label>
            {addUnitError && <p className="scanny-error" style={{ fontSize: 13, margin: 0 }}>{addUnitError}</p>}
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button type="button" onClick={() => setShowAddUnit(false)} disabled={addingUnit} style={btnSecondaryStyle}>
                Cancel
              </button>
              <button type="submit" disabled={addingUnit} style={btnPrimaryStyle}>
                {addingUnit ? 'Adding…' : 'Add unit'}
              </button>
            </div>
          </form>
        </SheetContent>
      </Sheet>

      {/* ── Edit unit sheet ─────────────────────────────────────────────── */}
      <Sheet open={!!editUnit} onOpenChange={(open) => { if (!open) setEditUnit(null) }}>
        <SheetContent side="right" className="w-full sm:max-w-md flex flex-col gap-0 p-0">
          <SheetHeader className="border-b border-border px-6 py-4 pr-12 text-left">
            <SheetTitle className="text-lg font-bold">Edit unit {editUnit?.unitNumber}</SheetTitle>
            <SheetDescription>Update rent and unit details</SheetDescription>
          </SheetHeader>
          <form onSubmit={handleSaveUnit} className="flex-1 overflow-y-auto px-6 py-5" style={{ display: 'grid', gap: 12, alignContent: 'start' }} noValidate>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <label style={{ display: 'grid' }}>
                <span style={fieldLabelStyle}>Unit number</span>
                <input className="scanny-input" value={editUnitNum} onChange={(e) => setEditUnitNum(e.target.value)} style={fieldInputStyle} disabled={savingUnit} />
              </label>
              <label style={{ display: 'grid' }}>
                <span style={fieldLabelStyle}>Floor</span>
                <input className="scanny-input" value={editUnitFloor} onChange={(e) => setEditUnitFloor(e.target.value)} style={fieldInputStyle} disabled={savingUnit} />
              </label>
              <label style={{ display: 'grid' }}>
                <span style={fieldLabelStyle}>Monthly rent</span>
                <input className="scanny-input" type="number" value={editUnitAmount} onChange={(e) => setEditUnitAmount(e.target.value)} style={fieldInputStyle} disabled={savingUnit} />
              </label>
              <label style={{ display: 'grid' }}>
                <span style={fieldLabelStyle}>Bedrooms</span>
                <input className="scanny-input" type="number" min="0" value={editUnitBedrooms} onChange={(e) => setEditUnitBedrooms(e.target.value)} style={fieldInputStyle} disabled={savingUnit} />
              </label>
              <label style={{ display: 'grid' }}>
                <span style={fieldLabelStyle}>Bathrooms</span>
                <input className="scanny-input" type="number" min="0" value={editUnitBathrooms} onChange={(e) => setEditUnitBathrooms(e.target.value)} style={fieldInputStyle} disabled={savingUnit} />
              </label>
            </div>
            <label style={{ display: 'grid' }}>
              <span style={fieldLabelStyle}>Amenities</span>
              <textarea className="scanny-input" value={editUnitAmenities} onChange={(e) => setEditUnitAmenities(e.target.value)} style={{...fieldInputStyle, minHeight: 60, resize: 'vertical'}} placeholder="WiFi, AC, Parking, Furnished, Balcony..." disabled={savingUnit} />
            </label>
            {editUnitError && <p className="scanny-error">{editUnitError}</p>}
            <button type="submit" disabled={savingUnit} style={btnPrimaryStyle}>
              {savingUnit ? 'Saving…' : 'Save unit'}
            </button>
          </form>
        </SheetContent>
      </Sheet>

      {/* ── Tenant management modal ─────────────────────────────────────── */}
      <Dialog open={!!manageTenantUnit} onOpenChange={(open) => { if (!open) setManageTenantUnit(null) }}>
        <DialogContent className="w-full sm:max-w-md max-h-[min(92vh,900px)] flex flex-col gap-0 p-0 overflow-hidden" showCloseButton>
          <DialogHeader className="border-b border-border px-6 py-4 pr-12 text-left shrink-0">
            <DialogTitle className="text-lg font-bold">
              {tenantPanel === 'view' ? 'Tenant' : 'Edit tenant'}
              {manageTenantUnit ? ` — Unit ${manageTenantUnit.unitNumber}` : ''}
            </DialogTitle>
            <DialogDescription>
              {tenantPanel === 'view' ? 'Who lives here and their lease details' : 'Update phone, email, or lease end'}
            </DialogDescription>
          </DialogHeader>
          <div className="flex-1 overflow-y-auto px-6 py-5 min-h-0">
            {tenantOpError && <p className="scanny-error" style={{ marginBottom: 12 }}>{tenantOpError}</p>}

            {tenantPanel === 'view' && manageTenantUnit?.activeTenant && (
              <div style={{ display: 'grid', gap: 10 }}>
                <div>
                  <p style={{ margin: 0, fontSize: 11, fontWeight: 700, color: 'var(--muted-foreground)', textTransform: 'uppercase' }}>Name</p>
                  <p style={{ margin: '2px 0 0', fontWeight: 600 }}>{manageTenantUnit.activeTenant.name}</p>
                </div>
                <div>
                  <p style={{ margin: 0, fontSize: 11, fontWeight: 700, color: 'var(--muted-foreground)', textTransform: 'uppercase' }}>Phone</p>
                  <p style={{ margin: '2px 0 0' }}>{manageTenantUnit.activeTenant.phone}</p>
                </div>
                <div>
                  <p style={{ margin: 0, fontSize: 11, fontWeight: 700, color: 'var(--muted-foreground)', textTransform: 'uppercase' }}>Email</p>
                  <p style={{ margin: '2px 0 0' }}>{manageTenantUnit.activeTenant.email || '—'}</p>
                </div>
                <div>
                  <p style={{ margin: 0, fontSize: 11, fontWeight: 700, color: 'var(--muted-foreground)', textTransform: 'uppercase' }}>Move-in</p>
                  <p style={{ margin: '2px 0 0' }}>{manageTenantUnit.activeTenant.moveInDate ? manageTenantUnit.activeTenant.moveInDate.slice(0, 10) : '—'}</p>
                </div>
                <div>
                  <p style={{ margin: 0, fontSize: 11, fontWeight: 700, color: 'var(--muted-foreground)', textTransform: 'uppercase' }}>Lease end</p>
                  <p style={{ margin: '2px 0 0' }}>{manageTenantUnit.activeTenant.leaseEnd ? manageTenantUnit.activeTenant.leaseEnd.slice(0, 10) : 'Open-ended'}</p>
                </div>
                <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
                  <button type="button" onClick={() => openEditTenant(manageTenantUnit.activeTenant!)} style={btnSecondaryStyle}>
                    Edit
                  </button>
                  <button
                    type="button"
                    disabled={tenantOpBusy}
                    onClick={() => handleDeactivateTenant(manageTenantUnit.id, manageTenantUnit.activeTenant!.id)}
                    style={{ ...btnSecondaryStyle, color: 'var(--destructive)', borderColor: 'var(--destructive)' }}
                  >
                    Deactivate
                  </button>
                </div>
              </div>
            )}

            {tenantPanel === 'edit' && (
              <form onSubmit={handleUpdateTenant} style={{ display: 'grid', gap: 12 }} noValidate>
                <label style={{ display: 'grid' }}>
                  <span style={fieldLabelStyle}>Phone</span>
                  <input className="scanny-input" type="tel" value={editTenantPhone} onChange={(e) => setEditTenantPhone(e.target.value)} style={fieldInputStyle} disabled={tenantOpBusy} />
                </label>
                <label style={{ display: 'grid' }}>
                  <span style={fieldLabelStyle}>Email</span>
                  <input className="scanny-input" type="email" value={editTenantEmail} onChange={(e) => setEditTenantEmail(e.target.value)} style={fieldInputStyle} disabled={tenantOpBusy} />
                </label>
                <label style={{ display: 'grid' }}>
                  <span style={fieldLabelStyle}>Lease end</span>
                  <DatePicker
                    value={editTenantLeaseEnd}
                    onChange={setEditTenantLeaseEnd}
                    disabled={tenantOpBusy}
                    placeholder="Select lease end date"
                  />
                </label>
                <button type="submit" disabled={tenantOpBusy} style={btnPrimaryStyle}>
                  {tenantOpBusy ? 'Saving…' : 'Save tenant'}
                </button>
                <button type="button" onClick={() => setTenantPanel('view')} style={btnSecondaryStyle}>
                  Back
                </button>
              </form>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* ── Unit QR sheet ────────────────────────────────────────────────── */}
      <Sheet open={!!activeQrUnit} onOpenChange={(open) => { if (!open) setActiveQrUnit(null) }}>
        <SheetContent side="right" className="w-full sm:max-w-md flex flex-col gap-0 p-0">
          <SheetHeader className="border-b border-border px-6 py-4 pr-12 text-left">
            <SheetTitle className="text-lg font-bold">QR — Unit {activeQrUnit?.unitNumber}</SheetTitle>
            <SheetDescription>
              Give this QR to the tenant — they can view activity and pay rent for this unit.
            </SheetDescription>
          </SheetHeader>
          <div className="flex-1 overflow-y-auto px-6 py-5">
            {activeQrUnit && (
              <>
                <QRCodePanel
                  url={activeQrUnit.qrCodeUrl ?? ''}
                  label={`Unit ${activeQrUnit.unitNumber}`}
                  sublabel={activeQrUnit.activeTenant?.name ?? 'Door sticker / tenant QR'}
                  defaultExpanded
                />
                {canManage && (
                  <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      onClick={() => rentDashboardApi.downloadUnitQr(propertyId, activeQrUnit.id, activeQrUnit.unitNumber)}
                      style={btnSecondaryStyle}
                    >
                      Download QR
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </SheetContent>
      </Sheet>

      {addTenantUnit && (
        <AddTenantModal
          propertyId={propertyId}
          unit={addTenantUnit}
          currency={currency}
          onClose={() => setAddTenantUnit(null)}
          onAdded={async () => {
            await load()
            if (onDataChanged) onDataChanged()
          }}
        />
      )}

      <ConfirmDialog
        open={deactivateTarget !== null}
        onOpenChange={(open) => { if (!open) setDeactivateTarget(null) }}
        title="Deactivate tenant?"
        description="They will no longer be able to pay via their link."
        confirmLabel="Deactivate"
        destructive
        busy={tenantOpBusy}
        onConfirm={confirmDeactivateTenant}
      />
    </div>
  )
}
