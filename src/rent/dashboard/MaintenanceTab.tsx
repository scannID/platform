import { useCallback, useEffect, useRef, useState, type DragEvent } from 'react'
import { MessageCircleQuestion, Pencil } from 'lucide-react'
import { PaginationBar } from '../../components/PaginationBar'
import { usePagination } from '../../hooks/usePagination'
import { rentDashboardApi } from '../api'
import { CenteredDanceLoader } from './opsShared'
import type { MaintenanceRequest, PatchMaintenanceRequest } from '../types'
import { fieldInputStyle } from './styles'
import { fmtDate, PropertySelect, SelectField, smallBtnStyle } from './opsShared'

export function isOpenMaintenance(status: string) {
  return status === 'OPEN' || status === 'IN_PROGRESS'
}

export function countOpenMaintenance(byProp: Record<string, MaintenanceRequest[]>) {
  return Object.values(byProp).reduce(
    (sum, items) => sum + items.filter((r) => isOpenMaintenance(r.status)).length,
    0,
  )
}

/** Same orange → blue → green as tenant query progress steps. */
const STEP_COLORS = {
  OPEN: '#d97706',
  IN_PROGRESS: '#2563eb',
  RESOLVED: '#059669',
  CLOSED: '#6b7280',
} as const

const COLUMNS: { key: keyof typeof STEP_COLORS; label: string; color: string }[] = [
  { key: 'OPEN', label: 'Open', color: STEP_COLORS.OPEN },
  { key: 'IN_PROGRESS', label: 'In progress', color: STEP_COLORS.IN_PROGRESS },
  { key: 'RESOLVED', label: 'Resolved', color: STEP_COLORS.RESOLVED },
  { key: 'CLOSED', label: 'Close & delete', color: STEP_COLORS.CLOSED },
]
const PRIORITIES = ['LOW', 'NORMAL', 'HIGH', 'URGENT']
const priorityColor = (p?: string) =>
  p === 'URGENT' ? '#dc2626' : p === 'HIGH' ? '#ea580c' : p === 'LOW' ? '#6b7280' : '#2563eb'

function statusStepColor(status: string) {
  const key = status as keyof typeof STEP_COLORS
  return STEP_COLORS[key] ?? STEP_COLORS.OPEN
}

type Card = MaintenanceRequest & { propName: string }

export function MaintenanceTab({
  properties,
  onOpenCountChange,
}: {
  properties: { id: string; name: string }[]
  onOpenCountChange?: (count: number) => void
}) {
  const [byProp, setByProp] = useState<Record<string, MaintenanceRequest[]>>({})
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [updatingId, setUpdatingId] = useState<string | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [draggingId, setDraggingId] = useState<string | null>(null)
  const [overCol, setOverCol] = useState<string | null>(null)
  const [filterProp, setFilterProp] = useState('')

  const propertyKey = properties.map((p) => p.id).join(',')
  const propertiesRef = useRef(properties)

  useEffect(() => {
    propertiesRef.current = properties
  }, [properties])

  useEffect(() => {
    onOpenCountChange?.(countOpenMaintenance(byProp))
  }, [byProp, onOpenCountChange])

  const fetchMaintenance = useCallback(async (opts?: { silent?: boolean }) => {
    const props = propertiesRef.current
    if (props.length === 0) {
      setByProp({})
      setLoading(false)
      setLoadError(null)
      return
    }
    if (!opts?.silent) {
      setLoading(true)
      setLoadError(null)
    }
    const results = await Promise.all(
      props.map((p) =>
        rentDashboardApi.listMaintenance(p.id)
          .then((items) => ({ id: p.id, items, ok: true as const }))
          .catch((err) => ({
            id: p.id,
            items: [] as MaintenanceRequest[],
            ok: false as const,
            message: err instanceof Error ? err.message : 'Failed to load',
          })),
      ),
    )
    const map: Record<string, MaintenanceRequest[]> = {}
    const failures = results.filter((r): r is { id: string; items: MaintenanceRequest[]; ok: false; message: string } => !r.ok)
    results.forEach(({ id, items }) => { map[id] = items })
    setByProp(map)
    if (failures.length > 0) {
      setLoadError(failures[0]?.message ?? 'Could not load queries')
    } else if (!opts?.silent) {
      setLoadError(null)
    }
    setLoading(false)
  }, [])

  useEffect(() => {
    let cancelled = false
    void fetchMaintenance()

    const POLL_MS = 3_000
    const tick = () => {
      if (cancelled || document.hidden) return
      void fetchMaintenance({ silent: true })
    }
    const intervalId = window.setInterval(tick, POLL_MS)
    const onVisible = () => {
      if (!document.hidden) tick()
    }
    document.addEventListener('visibilitychange', onVisible)

    return () => {
      cancelled = true
      window.clearInterval(intervalId)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [propertyKey, fetchMaintenance])

  const nameById = Object.fromEntries(properties.map((p) => [p.id, p.name]))
  const allCards: Card[] = properties
    .filter((p) => !filterProp || p.id === filterProp)
    .flatMap((p) =>
      (byProp[p.id] ?? []).map((r) => ({ ...r, propName: r.propertyName || nameById[p.id] || p.name })),
    )

  const cardsByStatus = (status: string) =>
    allCards
      .filter((c) => c.status === status)
      .sort((a, b) =>
        (a.boardOrder ?? 0) - (b.boardOrder ?? 0)
        || new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime())

  function replaceRequest(propId: string, next: MaintenanceRequest) {
    setByProp((prev) => ({
      ...prev,
      [propId]: (prev[propId] ?? []).map((r) => (r.id === next.id ? next : r)),
    }))
  }

  function removeRequest(propId: string, requestId: string) {
    setByProp((prev) => ({
      ...prev,
      [propId]: (prev[propId] ?? []).filter((r) => r.id !== requestId),
    }))
  }

  /** PATCH a card. `optimistic` previews the change immediately and rolls back on failure. */
  async function patchCard(card: MaintenanceRequest, req: PatchMaintenanceRequest, optimistic = false): Promise<boolean> {
    setActionError(null)
    // Can't start/resolve a query until someone with a phone number is assigned.
    const target = req.status?.toUpperCase()
    if (target === 'IN_PROGRESS' || target === 'RESOLVED') {
      const name = (req.assigneeName ?? card.assigneeName ?? '').trim()
      const phone = (req.assigneePhone ?? card.assigneePhone ?? '').trim()
      if (!name || !phone) {
        setActionError('Assign a team member with a phone number first, then move the query.')
        setEditingId(card.id)
        return false
      }
    }
    setUpdatingId(card.id)
    const closing = req.status?.toUpperCase() === 'CLOSED'
    if (optimistic) {
      if (closing) removeRequest(card.propertyId, card.id)
      else replaceRequest(card.propertyId, { ...card, ...(req.status ? { status: req.status } : {}) })
    }
    try {
      const updated = await rentDashboardApi.patchMaintenance(card.propertyId, card.id, req)
      if (updated.status === 'CLOSED' || closing) removeRequest(card.propertyId, card.id)
      else replaceRequest(card.propertyId, updated)
      return true
    } catch (err) {
      if (optimistic) {
        // Restore the card if we optimistically removed / mutated it.
        setByProp((prev) => {
          const list = prev[card.propertyId] ?? []
          if (list.some((r) => r.id === card.id)) {
            return { ...prev, [card.propertyId]: list.map((r) => (r.id === card.id ? card : r)) }
          }
          return { ...prev, [card.propertyId]: [card, ...list] }
        })
      }
      setActionError(err instanceof Error ? err.message : 'Could not update request')
      return false
    } finally {
      setUpdatingId(null)
    }
  }

  function handleDrop(status: string) {
    const id = draggingId
    setDraggingId(null)
    setOverCol(null)
    if (!id) return
    const card = allCards.find((c) => c.id === id)
    if (card && card.status !== status) void patchCard(card, { status }, true)
  }

  if (loading) return (
    <CenteredDanceLoader label="Loading queries…" size={100} />
  )

  const totalRequests = Object.values(byProp).reduce((n, list) => n + list.length, 0)
  if (totalRequests === 0) {
    return (
      <div className="overflow-hidden rounded-xl border border-border bg-card" style={{ padding: '60px 20px', textAlign: 'center' }}>
        <MessageCircleQuestion size={32} style={{ opacity: 0.2, display: 'block', margin: '0 auto 12px' }} />
        <p style={{ margin: '0 0 4px', fontSize: 15, fontWeight: 700 }}>No queries yet</p>
        <p style={{ margin: 0, fontSize: 13, color: 'var(--muted-foreground)' }}>
          {loadError ?? 'New tenant queries appear here automatically.'}
        </p>
      </div>
    )
  }

  return (
    <div>
      {properties.length > 1 && (
        <div style={{ maxWidth: 260, marginBottom: 12 }}>
          <PropertySelect properties={properties} value={filterProp} onChange={setFilterProp} allLabel="All properties" />
        </div>
      )}
      {(loadError || actionError) && (
        <p className="scanny-error" style={{ margin: '0 0 12px' }}>{actionError ?? loadError}</p>
      )}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: 12, alignItems: 'start' }}>
        {COLUMNS.map((col) => (
          <KanbanColumn
            key={col.key}
            col={col}
            cards={cardsByStatus(col.key)}
            filterProp={filterProp}
            isOver={overCol === col.key && draggingId != null}
            updatingId={updatingId}
            editingId={editingId}
            draggingId={draggingId}
            onDragOver={(e) => { e.preventDefault(); if (overCol !== col.key) setOverCol(col.key) }}
            onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOverCol(null) }}
            onDrop={(e) => { e.preventDefault(); handleDrop(col.key) }}
            onDragStart={(id) => setDraggingId(id)}
            onDragEnd={() => { setDraggingId(null); setOverCol(null) }}
            onPatchCard={patchCard}
            onEditId={setEditingId}
          />
        ))}
      </div>
    </div>
  )
}

function KanbanColumn({
  col,
  cards,
  filterProp,
  isOver,
  updatingId,
  editingId,
  draggingId,
  onDragOver,
  onDragLeave,
  onDrop,
  onDragStart,
  onDragEnd,
  onPatchCard,
  onEditId,
}: {
  col: (typeof COLUMNS)[number]
  cards: Card[]
  filterProp: string
  isOver: boolean
  updatingId: string | null
  editingId: string | null
  draggingId: string | null
  onDragOver: (e: DragEvent) => void
  onDragLeave: (e: DragEvent) => void
  onDrop: (e: DragEvent) => void
  onDragStart: (id: string) => void
  onDragEnd: () => void
  onPatchCard: (card: MaintenanceRequest, req: PatchMaintenanceRequest, optimistic?: boolean) => Promise<boolean>
  onEditId: (id: string | null) => void
}) {
  const pg = usePagination(cards, { initialPageSize: 10, resetKey: `${col.key}:${filterProp}` })

  return (
    <div
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      className="rounded-xl border bg-card"
      style={{
        borderColor: isOver ? col.color : 'var(--border)',
        background: isOver ? `color-mix(in srgb, ${col.color} 6%, var(--card))` : undefined,
        minHeight: 140,
        transition: 'background 0.12s, border-color 0.12s',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 12px', borderBottom: '1px solid var(--border)' }}>
        <span style={{ width: 8, height: 8, borderRadius: '50%', background: col.color }} />
        <span style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em' }}>{col.label}</span>
        <span style={{ marginLeft: 'auto', fontSize: 11, fontWeight: 700, color: 'var(--muted-foreground)' }}>{cards.length}</span>
      </div>
      <div style={{ display: 'grid', gap: 8, padding: 10 }}>
        {cards.length === 0 && (
          <p style={{ margin: '12px 0', textAlign: 'center', fontSize: 12, color: 'var(--muted-foreground)' }}>
            {col.key === 'CLOSED' ? 'Drop here to delete' : 'Drop a card here'}
          </p>
        )}
        {pg.pageItems.map((c) => (
          <KanbanCard
            key={c.id}
            card={c}
            busy={updatingId === c.id}
            dragging={draggingId === c.id}
            editing={editingId === c.id}
            onDragStart={() => onDragStart(c.id)}
            onDragEnd={onDragEnd}
            onStatus={(status) => void onPatchCard(c, { status }, true)}
            onEdit={() => onEditId(editingId === c.id ? null : c.id)}
            onSave={async (priority, assigneeName, assigneePhone) => {
              const ok = await onPatchCard(c, { priority, assigneeName, assigneePhone })
              if (ok) onEditId(null)
            }}
          />
        ))}
      </div>
      {pg.totalPages > 1 ? <PaginationBar pagination={pg} /> : null}
    </div>
  )
}

function KanbanCard({
  card,
  busy,
  dragging,
  editing,
  onDragStart,
  onDragEnd,
  onStatus,
  onEdit,
  onSave,
}: {
  card: Card
  busy: boolean
  dragging: boolean
  editing: boolean
  onDragStart: () => void
  onDragEnd: () => void
  onStatus: (status: string) => void
  onEdit: () => void
  onSave: (priority: string, assigneeName: string, assigneePhone: string) => Promise<void>
}) {
  const [priority, setPriority] = useState(card.priority || 'NORMAL')
  const [assignee, setAssignee] = useState(card.assigneeName ?? '')
  const [assigneePhone, setAssigneePhone] = useState(card.assigneePhone ?? '')
  const [assignHint, setAssignHint] = useState<string | null>(null)

  // Re-seed the draft whenever the editor is (re)opened.
  useEffect(() => {
    if (editing) {
      setPriority(card.priority || 'NORMAL')
      setAssignee(card.assigneeName ?? '')
      setAssigneePhone(card.assigneePhone ?? '')
      setAssignHint(null)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing])

  const nameTrim = assignee.trim()
  const phoneTrim = assigneePhone.trim()
  const assignNeedsPhone = Boolean(nameTrim) && !phoneTrim
  const assignNeedsName = Boolean(phoneTrim) && !nameTrim
  const assignBlocked = assignNeedsPhone || assignNeedsName

  const pc = priorityColor(card.priority)
  const stepColor = statusStepColor(card.status)
  const stepLabel =
    card.status === 'IN_PROGRESS' ? 'Working'
      : card.status === 'RESOLVED' ? 'Done'
        : card.status === 'CLOSED' ? 'Closed'
          : 'Submitted'

  return (
    <div
      draggable={!editing && !busy}
      onDragStart={(e) => { e.dataTransfer.setData('text/plain', card.id); e.dataTransfer.effectAllowed = 'move'; onDragStart() }}
      onDragEnd={onDragEnd}
      style={{
        border: `1px solid color-mix(in srgb, ${stepColor} 28%, var(--border))`,
        borderLeft: `4px solid ${stepColor}`,
        borderRadius: 9,
        background: `color-mix(in srgb, ${stepColor} 8%, var(--card))`,
        padding: '10px 12px',
        opacity: dragging ? 0.4 : busy ? 0.7 : 1,
        cursor: editing ? 'default' : 'grab',
        transition: 'background 0.2s, border-color 0.2s',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
        <p style={{ margin: 0, flex: 1, fontSize: 13, fontWeight: 700, lineHeight: 1.3 }}>{card.title}</p>
        <span
          style={{
            fontSize: 10,
            fontWeight: 700,
            color: stepColor,
            background: `color-mix(in srgb, ${stepColor} 16%, transparent)`,
            borderRadius: 999,
            padding: '3px 8px',
            whiteSpace: 'nowrap',
          }}
        >
          {stepLabel}
        </span>
        <button type="button" onClick={onEdit} aria-label="Edit priority and assignee" title="Edit priority & assignee" style={{ background: 'none', border: 'none', padding: 2, cursor: 'pointer', color: 'var(--muted-foreground)' }}>
          <Pencil size={13} />
        </button>
      </div>
      {card.description && (
        <p style={{ margin: '4px 0 0', fontSize: 12, color: 'var(--muted-foreground)', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
          {card.description}
        </p>
      )}
      <p style={{ margin: '6px 0 0', fontSize: 11, color: 'var(--muted-foreground)' }}>
        {[card.unitNumber ? `Unit ${card.unitNumber}` : null, card.tenantName, card.propName].filter(Boolean).join(' · ')}
      </p>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
        <span style={{ fontSize: 10, fontWeight: 700, color: pc, background: `color-mix(in srgb, ${pc} 12%, transparent)`, borderRadius: 5, padding: '2px 6px' }}>
          {card.priority || 'NORMAL'}
        </span>
        <span style={{ fontSize: 11, color: card.assigneeName ? 'var(--foreground)' : 'var(--muted-foreground)' }}>
          {card.assigneeName
            ? `→ ${card.assigneeName}${card.assigneePhone ? ` · ${card.assigneePhone}` : ''}`
            : 'Unassigned'}
        </span>
        <span style={{ marginLeft: 'auto', fontSize: 11, color: 'var(--muted-foreground)' }}>{fmtDate(card.submittedAt, false)}</span>
      </div>

      {editing ? (
        <div style={{ display: 'grid', gap: 8, marginTop: 10, paddingTop: 10, borderTop: '1px solid var(--border)' }}>
          <SelectField value={priority} onChange={setPriority} disabled={busy} ariaLabel="Priority">
            {PRIORITIES.map((p) => <option key={p} value={p}>{p}</option>)}
          </SelectField>
          <input
            className="scanny-input"
            value={assignee}
            onChange={(e) => { setAssignee(e.target.value); setAssignHint(null) }}
            maxLength={255}
            placeholder="Team member name"
            style={{ ...fieldInputStyle, fontSize: 13, padding: '7px 10px' }}
            disabled={busy}
          />
          <input
            className="scanny-input"
            value={assigneePhone}
            onChange={(e) => { setAssigneePhone(e.target.value); setAssignHint(null) }}
            maxLength={32}
            placeholder="Contact phone (required with name)"
            inputMode="tel"
            required={Boolean(nameTrim)}
            aria-invalid={assignNeedsPhone || undefined}
            style={{
              ...fieldInputStyle,
              fontSize: 13,
              padding: '7px 10px',
              ...(assignNeedsPhone ? { border: '1.5px solid #dc2626' } : {}),
            }}
            disabled={busy}
          />
          {(assignHint || assignBlocked) && (
            <p style={{ margin: 0, fontSize: 11, color: '#dc2626' }}>
              {assignHint
                ?? (assignNeedsPhone
                  ? 'Add a phone number — tenants need a way to reach the assignee.'
                  : 'Add a name when setting a contact phone.')}
            </p>
          )}
          <div style={{ display: 'flex', gap: 6 }}>
            <button type="button" style={{ ...smallBtnStyle, flex: 1, padding: '6px 8px' }} disabled={busy} onClick={onEdit}>Cancel</button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                if (assignNeedsPhone) {
                  setAssignHint('Add a phone number — tenants need a way to reach the assignee.')
                  return
                }
                if (assignNeedsName) {
                  setAssignHint('Add a name when setting a contact phone.')
                  return
                }
                void onSave(priority, nameTrim, phoneTrim)
              }}
              style={{ ...smallBtnStyle, flex: 1, padding: '6px 8px', background: 'var(--primary)', color: 'var(--primary-foreground)', borderColor: 'var(--primary)', fontWeight: 700 }}
            >
              {busy ? 'Saving…' : 'Save'}
            </button>
          </div>
        </div>
      ) : (
        <div style={{ marginTop: 8 }}>
          <SelectField value={card.status} onChange={onStatus} disabled={busy} ariaLabel="Move to status">
            {COLUMNS.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
          </SelectField>
        </div>
      )}
    </div>
  )
}
