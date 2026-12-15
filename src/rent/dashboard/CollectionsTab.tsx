import { useCallback, useEffect, useState } from 'react'
import { AlertTriangle, CheckCircle2, Megaphone } from 'lucide-react'
import { rentDashboardApi } from '../api'
import { PaginationBar } from '../../components/PaginationBar'
import { usePagination } from '../../hooks/usePagination'
import { CenteredDanceLoader } from './opsShared'
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table'
import type { CollectionItem } from '../types'
import { money } from './format'
import { btnPrimaryStyle, btnSecondaryStyle, fieldInputStyle, fieldLabelStyle } from './styles'
import { StatusBadge } from './StatusBadge'
import {
  EmptyState, errMsg, fmtDate, ModalShell, PageHeader, Pill, PropertySelect, smallBtnStyle, TH_CLASS,
  type PropertyOption,
} from './opsShared'

function ageColor(days: number) {
  return days > 60 ? '#dc2626' : days > 30 ? '#ea580c' : '#d97706'
}

export function CollectionsTab({
  properties,
  onBroadcastOverdue,
}: {
  properties: PropertyOption[]
  /** Open the property's broadcast composer (target: overdue tenants). */
  onBroadcastOverdue?: (propertyId: string) => void
}) {
  const [propertyId, setPropertyId] = useState('')
  const [items, setItems] = useState<CollectionItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [touching, setTouching] = useState<CollectionItem | null>(null)
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const list = await rentDashboardApi.getCollections(propertyId || undefined)
      setItems([...list].sort((a, b) => b.daysPastDue - a.daysPastDue))
    } catch (e) {
      setError(errMsg(e, 'Could not load collections'))
    } finally {
      setLoading(false)
    }
  }, [propertyId])

  useEffect(() => { void load() }, [load])

  const pg = usePagination(items, {
    initialPageSize: 10,
    resetKey: propertyId ? `${propertyId}|${items.length}` : items.length,
  })

  async function markContacted() {
    if (!touching) return
    setSaving(true)
    setError(null)
    try {
      const updated = await rentDashboardApi.collectionsTouch(touching.propertyId, touching.chargeId, note.trim() || undefined)
      setItems((prev) => prev.map((i) => (i.chargeId === updated.chargeId ? updated : i)))
      setTouching(null)
      setNote('')
    } catch (e) {
      setError(errMsg(e, 'Could not update'))
    } finally {
      setSaving(false)
    }
  }

  const totalOutstanding = items.reduce((s, i) => s + i.outstandingAmount, 0)
  const cur = items[0]?.currency ?? 'UGX'
  const mixedCur = items.some((i) => i.currency !== cur)
  const broadcastTarget = propertyId || (properties.length === 1 ? properties[0].id : '')

  return (
    <div>
      <PageHeader
        title="Collections"
        subtitle={
          loading ? 'Loading…' : (
            <>
              {items.length} overdue {items.length === 1 ? 'charge' : 'charges'}
              {items.length > 0 && !mixedCur && <> · <strong style={{ color: '#dc2626' }}>{money(totalOutstanding, cur)}</strong> outstanding</>}
            </>
          )
        }
        right={
          properties.length > 1 ? (
            <div style={{ width: 240 }}>
              <PropertySelect properties={properties} value={propertyId} onChange={setPropertyId} allLabel="All properties" />
            </div>
          ) : undefined
        }
      />

      {items.length > 0 && onBroadcastOverdue && (
        <div
          style={{
            display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', padding: '10px 14px', marginBottom: 14,
            borderRadius: 10, border: '1px solid var(--border)', background: 'var(--muted)', fontSize: 13,
          }}
        >
          <Megaphone size={16} style={{ color: 'var(--primary)', flexShrink: 0 }} />
          <span style={{ flex: 1, minWidth: 200, color: 'var(--muted-foreground)' }}>
            Remind everyone at once — broadcast to overdue tenants via in-app, WhatsApp or email.
          </span>
          {broadcastTarget ? (
            <button type="button" style={{ ...btnSecondaryStyle, padding: '6px 12px', fontSize: 12 }} onClick={() => onBroadcastOverdue(broadcastTarget)}>
              Broadcast overdue
            </button>
          ) : (
            <span style={{ fontSize: 12, color: 'var(--muted-foreground)' }}>Pick a property to broadcast.</span>
          )}
        </div>
      )}

      {error && <p className="scanny-error" style={{ marginBottom: 12 }}>{error}</p>}

      {loading ? (
        <CenteredDanceLoader label="Loading collections…" size={100} />
      ) : items.length === 0 ? (
        <EmptyState icon={<CheckCircle2 size={32} />} title="All clear" hint="No overdue charges right now." />
      ) : (
        <div className="overflow-hidden rounded-xl border border-border bg-card">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent border-b border-border">
                <TableHead className={`pl-5 ${TH_CLASS}`}>Tenant</TableHead>
                <TableHead className={TH_CLASS}>Unit</TableHead>
                <TableHead className={TH_CLASS}>Property</TableHead>
                <TableHead className={TH_CLASS}>Charge</TableHead>
                <TableHead className={TH_CLASS}>Outstanding</TableHead>
                <TableHead className={TH_CLASS}>Past due</TableHead>
                <TableHead className={TH_CLASS}>Status</TableHead>
                <TableHead className={TH_CLASS}>Last contact</TableHead>
                <TableHead className={`pr-5 ${TH_CLASS}`}>Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {pg.pageItems.map((i) => (
                <TableRow key={i.chargeId} className="border-b border-border hover:bg-muted/40">
                  <TableCell className="pl-5 py-2.5">
                    <p className="text-sm font-medium text-foreground">{i.tenantName}</p>
                    {i.tenantPhone && <p className="text-xs text-muted-foreground mt-0.5">{i.tenantPhone}</p>}
                  </TableCell>
                  <TableCell className="text-sm text-foreground">{i.unitNumber}</TableCell>
                  <TableCell className="text-sm text-foreground">{i.propertyName}</TableCell>
                  <TableCell className="text-sm text-foreground">
                    {i.label || i.chargeType}
                    <span className="text-xs text-muted-foreground"> · {i.periodLabel}</span>
                  </TableCell>
                  <TableCell className="text-sm font-mono font-medium text-foreground">{money(i.outstandingAmount, i.currency)}</TableCell>
                  <TableCell>
                    <Pill color={ageColor(i.daysPastDue)}>
                      <AlertTriangle size={10} style={{ display: 'inline', marginRight: 3, verticalAlign: '-1px' }} />
                      {i.daysPastDue}d
                    </Pill>
                  </TableCell>
                  <TableCell><StatusBadge status={i.status} /></TableCell>
                  <TableCell className="text-sm text-foreground">
                    {i.lastContactedAt ? fmtDate(i.lastContactedAt, false) : <span className="text-muted-foreground">Never</span>}
                    {i.collectionsNote && (
                      <p className="text-xs text-muted-foreground" title={i.collectionsNote} style={{ maxWidth: 160, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', margin: 0 }}>
                        {i.collectionsNote}
                      </p>
                    )}
                  </TableCell>
                  <TableCell className="pr-5">
                    <button type="button" style={smallBtnStyle} onClick={() => { setTouching(i); setNote(i.collectionsNote ?? '') }}>
                      Mark contacted
                    </button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <PaginationBar pagination={pg} hideWhenEmpty={false} />
        </div>
      )}

      {touching && (
        <ModalShell
          title="Mark contacted"
          subtitle={`${touching.tenantName} · Unit ${touching.unitNumber} · ${money(touching.outstandingAmount, touching.currency)} overdue`}
          onClose={() => !saving && setTouching(null)}
        >
          <label style={{ display: 'grid', gap: 6, marginBottom: 14 }}>
            <span style={fieldLabelStyle}>Note (optional)</span>
            <textarea
              className="scanny-input"
              rows={3}
              maxLength={2000}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. Called — promised to pay Friday"
              style={{ ...fieldInputStyle, resize: 'vertical' }}
              disabled={saving}
            />
          </label>
          <div style={{ display: 'flex', gap: 10 }}>
            <button type="button" disabled={saving} onClick={() => setTouching(null)} style={{ ...btnSecondaryStyle, flex: 1, justifyContent: 'center' }}>Cancel</button>
            <button type="button" disabled={saving} onClick={() => void markContacted()} style={{ ...btnPrimaryStyle, flex: 1, justifyContent: 'center' }}>
              {saving ? 'Saving…' : 'Mark contacted'}
            </button>
          </div>
        </ModalShell>
      )}
    </div>
  )
}
