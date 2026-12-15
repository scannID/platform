import { type FormEvent, useCallback, useEffect, useMemo, useState } from 'react'
import { Home, PauseCircle, Plus } from 'lucide-react'
import { rentDashboardApi } from '../api'
import { PaginationBar } from '../../components/PaginationBar'
import { usePagination } from '../../hooks/usePagination'
import { CenteredDanceLoader } from './opsShared'
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table'
import type { PropertyDashboard, ViewingLead } from '../types'
import { btnPrimaryStyle, btnSecondaryStyle, fieldInputStyle, fieldLabelStyle } from './styles'
import { EmptyState, errMsg, fmtDate, ModalShell, PageHeader, PropertySelect, SelectField, TH_CLASS } from './opsShared'

const STATUSES: { key: string; label: string; color: string }[] = [
  { key: 'INTERESTED', label: 'Interested', color: '#2563eb' },
  { key: 'PAID_VIEW', label: 'Paid view', color: '#0ea5e9' },
  { key: 'SCHEDULED', label: 'Scheduled', color: '#d97706' },
  { key: 'APPLIED', label: 'Applied', color: '#0891b2' },
  { key: 'ACCEPTED', label: 'Accepted', color: '#059669' },
  { key: 'REJECTED', label: 'Rejected', color: '#6b7280' },
]
const statusColor = (s: string) => STATUSES.find((x) => x.key === s)?.color ?? '#6b7280'

type LeadRow = ViewingLead & { propertyName: string }

export function VacancyPipelineTab({ dashboards }: { dashboards: PropertyDashboard[] }) {
  const properties = useMemo(
    () => dashboards.map((d) => ({ id: d.property.id, name: d.property.name })),
    [dashboards],
  )
  const propKey = properties.map((p) => p.id).join(',')

  const [propertyId, setPropertyId] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [leads, setLeads] = useState<LeadRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [updatingId, setUpdatingId] = useState<string | null>(null)

  // Create form
  const [showForm, setShowForm] = useState(false)
  const [fProperty, setFProperty] = useState('')
  const [fPhone, setFPhone] = useState('')
  const [fName, setFName] = useState('')
  const [fUnit, setFUnit] = useState('')
  const [fStatus, setFStatus] = useState('INTERESTED')
  const [fNotes, setFNotes] = useState('')
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  const load = useCallback(async () => {
    const targets = propertyId ? properties.filter((p) => p.id === propertyId) : properties
    if (targets.length === 0) {
      setLeads([])
      setLoading(false)
      return
    }
    setLoading(true)
    setError(null)
    let firstError: string | null = null
    const lists = await Promise.all(
      targets.map((p) =>
        rentDashboardApi.listViewingLeads(p.id)
          .then((list): LeadRow[] => list.map((l) => ({ ...l, propertyName: p.name })))
          .catch((e): LeadRow[] => {
            firstError ??= errMsg(e, 'Could not load leads')
            return []
          }),
      ),
    )
    setError(firstError)
    setLeads(
      lists
        .flat()
        .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()),
    )
    setLoading(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [propertyId, propKey])

  useEffect(() => { void load() }, [load])

  const pausedProps = dashboards.filter((d) => d.property.viewingsPaused && (!propertyId || d.property.id === propertyId))
  const unitsFor = (pid: string) => dashboards.find((d) => d.property.id === pid)?.units.map((u) => u.unit) ?? []
  const unitLabel = (pid: string, unitId: string | null) =>
    unitId ? unitsFor(pid).find((u) => u.id === unitId)?.unitNumber ?? '—' : '—'

  const counts = STATUSES.map((s) => ({ ...s, n: leads.filter((l) => l.status === s.key).length }))
  const visible = statusFilter ? leads.filter((l) => l.status === statusFilter) : leads
  const pg = usePagination(visible, {
    initialPageSize: 10,
    resetKey: `${propertyId}|${statusFilter}`,
  })

  function openForm() {
    setFProperty(propertyId || properties[0]?.id || '')
    setFPhone(''); setFName(''); setFUnit(''); setFStatus('INTERESTED'); setFNotes('')
    setFormError(null)
    setShowForm(true)
  }

  async function createLead(e: FormEvent) {
    e.preventDefault()
    if (!fProperty) { setFormError('Choose a property'); return }
    if (!fPhone.trim()) { setFormError('Phone is required'); return }
    setSaving(true)
    setFormError(null)
    try {
      await rentDashboardApi.createViewingLead(fProperty, {
        phone: fPhone.trim(),
        name: fName.trim() || undefined,
        unitId: fUnit || undefined,
        status: fStatus,
        notes: fNotes.trim() || undefined,
      })
      setShowForm(false)
      await load()
    } catch (err) {
      setFormError(errMsg(err, 'Could not create lead'))
    } finally {
      setSaving(false)
    }
  }

  async function changeStatus(lead: LeadRow, status: string) {
    if (status === lead.status) return
    setUpdatingId(lead.id)
    setError(null)
    try {
      const updated = await rentDashboardApi.patchViewingLead(lead.propertyId, lead.id, { status })
      setLeads((prev) => prev.map((l) => (l.id === lead.id ? { ...l, ...updated } : l)))
    } catch (err) {
      setError(errMsg(err, 'Could not update lead'))
    } finally {
      setUpdatingId(null)
    }
  }

  const vacantTotal = dashboards
    .filter((d) => !propertyId || d.property.id === propertyId)
    .reduce((s, d) => s + d.units.filter((r) => !r.unit.activeTenant).length, 0)

  return (
    <div>
      <PageHeader
        title="Vacancy pipeline"
        subtitle={`${vacantTotal} vacant ${vacantTotal === 1 ? 'unit' : 'units'} · ${leads.length} ${leads.length === 1 ? 'lead' : 'leads'}`}
        right={
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            {properties.length > 1 && (
              <div style={{ width: 220 }}>
                <PropertySelect properties={properties} value={propertyId} onChange={setPropertyId} allLabel="All properties" />
              </div>
            )}
            <button type="button" onClick={openForm} disabled={properties.length === 0} style={btnPrimaryStyle}>
              <Plus size={15} /> New lead
            </button>
          </div>
        }
      />

      {pausedProps.length > 0 && (
        <div
          role="status"
          style={{
            display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', marginBottom: 14, borderRadius: 10,
            border: '1px solid color-mix(in srgb, #d97706 40%, transparent)',
            background: 'color-mix(in srgb, #d97706 10%, transparent)', fontSize: 13,
          }}
        >
          <PauseCircle size={16} style={{ color: '#d97706', flexShrink: 0 }} />
          <span>
            Public viewings are <strong>paused</strong> for {pausedProps.map((d) => d.property.name).join(', ')}. New viewing-fee payments are blocked until you resume them in Config.
          </span>
        </div>
      )}

      {/* Stage chips */}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
        <button
          type="button"
          onClick={() => setStatusFilter('')}
          style={{
            ...btnSecondaryStyle, padding: '5px 12px', fontSize: 12,
            background: statusFilter === '' ? 'var(--primary)' : 'var(--card)',
            color: statusFilter === '' ? 'var(--primary-foreground)' : 'var(--foreground)',
          }}
        >
          All · {leads.length}
        </button>
        {counts.map((c) => (
          <button
            key={c.key}
            type="button"
            onClick={() => setStatusFilter(statusFilter === c.key ? '' : c.key)}
            style={{
              ...btnSecondaryStyle, padding: '5px 12px', fontSize: 12,
              borderColor: statusFilter === c.key ? c.color : 'var(--border)',
              color: c.color,
              background: statusFilter === c.key ? `color-mix(in srgb, ${c.color} 12%, transparent)` : 'var(--card)',
            }}
          >
            {c.label} · {c.n}
          </button>
        ))}
      </div>

      {error && <p className="scanny-error" style={{ marginBottom: 12 }}>{error}</p>}

      {loading ? (
        <CenteredDanceLoader label="Loading pipeline…" size={100} />
      ) : visible.length === 0 ? (
        <EmptyState
          icon={<Home size={32} />}
          title="No leads yet"
          hint="Add prospects who want to view a vacant unit — paid public viewings also land here."
        />
      ) : (
        <div className="overflow-hidden rounded-xl border border-border bg-card">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent border-b border-border">
                <TableHead className={`pl-5 ${TH_CLASS}`}>Prospect</TableHead>
                <TableHead className={TH_CLASS}>Property</TableHead>
                <TableHead className={TH_CLASS}>Unit</TableHead>
                <TableHead className={TH_CLASS}>Stage</TableHead>
                <TableHead className={TH_CLASS}>Notes</TableHead>
                <TableHead className={`pr-5 ${TH_CLASS}`}>Updated</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {pg.pageItems.map((l) => (
                <TableRow key={l.id} className="border-b border-border hover:bg-muted/40">
                  <TableCell className="pl-5 py-2.5">
                    <p className="text-sm font-medium text-foreground">{l.name || l.phone}</p>
                    {l.name && <p className="text-xs text-muted-foreground mt-0.5">{l.phone}</p>}
                  </TableCell>
                  <TableCell className="text-sm text-foreground">{l.propertyName}</TableCell>
                  <TableCell className="text-sm text-foreground">{unitLabel(l.propertyId, l.unitId)}</TableCell>
                  <TableCell>
                    <div style={{ width: 140, color: statusColor(l.status), opacity: updatingId === l.id ? 0.5 : 1 }}>
                      <SelectField value={l.status} onChange={(v) => void changeStatus(l, v)} disabled={updatingId === l.id} ariaLabel="Lead stage">
                        {STATUSES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
                      </SelectField>
                    </div>
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground" style={{ maxWidth: 220 }}>
                    <span title={l.notes ?? ''} style={{ display: 'block', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{l.notes || '—'}</span>
                  </TableCell>
                  <TableCell className="pr-5 text-sm text-foreground">{fmtDate(l.updatedAt, false)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <PaginationBar pagination={pg} hideWhenEmpty={false} />
        </div>
      )}

      {showForm && (
        <ModalShell title="New viewing lead" onClose={() => !saving && setShowForm(false)}>
          <form onSubmit={(e) => void createLead(e)} style={{ display: 'grid', gap: 12 }}>
            {properties.length > 1 && (
              <label style={{ display: 'grid', gap: 6 }}>
                <span style={fieldLabelStyle}>Property</span>
                <PropertySelect properties={properties} value={fProperty} onChange={(v) => { setFProperty(v); setFUnit('') }} disabled={saving} />
              </label>
            )}
            {dashboards.find((d) => d.property.id === fProperty)?.property.viewingsPaused && (
              <p style={{ margin: 0, fontSize: 12, color: '#d97706' }}>Public viewings are paused for this property — manual leads still work.</p>
            )}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <label style={{ display: 'grid', gap: 6 }}>
                <span style={fieldLabelStyle}>Phone *</span>
                <input className="scanny-input" value={fPhone} onChange={(e) => setFPhone(e.target.value)} maxLength={32} style={fieldInputStyle} placeholder="+2567…" disabled={saving} />
              </label>
              <label style={{ display: 'grid', gap: 6 }}>
                <span style={fieldLabelStyle}>Name</span>
                <input className="scanny-input" value={fName} onChange={(e) => setFName(e.target.value)} maxLength={255} style={fieldInputStyle} disabled={saving} />
              </label>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <label style={{ display: 'grid', gap: 6 }}>
                <span style={fieldLabelStyle}>Unit of interest</span>
                <SelectField value={fUnit} onChange={setFUnit} disabled={saving} ariaLabel="Unit">
                  <option value="">Any</option>
                  {unitsFor(fProperty).filter((u) => !u.activeTenant).map((u) => (
                    <option key={u.id} value={u.id}>{u.unitNumber}</option>
                  ))}
                </SelectField>
              </label>
              <label style={{ display: 'grid', gap: 6 }}>
                <span style={fieldLabelStyle}>Stage</span>
                <SelectField value={fStatus} onChange={setFStatus} disabled={saving} ariaLabel="Stage">
                  {STATUSES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
                </SelectField>
              </label>
            </div>
            <label style={{ display: 'grid', gap: 6 }}>
              <span style={fieldLabelStyle}>Notes</span>
              <textarea className="scanny-input" rows={2} maxLength={2000} value={fNotes} onChange={(e) => setFNotes(e.target.value)} style={{ ...fieldInputStyle, resize: 'vertical' }} disabled={saving} />
            </label>
            {formError && <p className="scanny-error" style={{ margin: 0 }}>{formError}</p>}
            <div style={{ display: 'flex', gap: 10 }}>
              <button type="button" disabled={saving} onClick={() => setShowForm(false)} style={{ ...btnSecondaryStyle, flex: 1, justifyContent: 'center' }}>Cancel</button>
              <button type="submit" disabled={saving} style={{ ...btnPrimaryStyle, flex: 1, justifyContent: 'center' }}>{saving ? 'Saving…' : 'Add lead'}</button>
            </div>
          </form>
        </ModalShell>
      )}
    </div>
  )
}
