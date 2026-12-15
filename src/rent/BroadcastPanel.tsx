import { type FormEvent, useCallback, useEffect, useState } from 'react'
import { Megaphone, Send, Users, AlertCircle, CheckCircle2, Clock, X } from 'lucide-react'
import { rentDashboardApi } from './api'
import { PaginationBar } from '../components/PaginationBar'
import { usePagination } from '../hooks/usePagination'
import { CenteredDanceLoader } from './dashboard/opsShared'
import type { PropertyBroadcast, BroadcastReceipt, RentUnit } from './types'
import { btnPrimaryStyle, btnSecondaryStyle, fieldInputStyle, fieldLabelStyle } from './dashboard/styles'

function PriorityBadge({ priority }: { priority: 'INFO' | 'IMPORTANT' | 'URGENT' }) {
  const styles = {
    INFO: { bg: 'color-mix(in srgb, #2563eb 16%, transparent)', color: '#2563eb', label: 'Info' },
    IMPORTANT: { bg: 'color-mix(in srgb, #d97706 18%, transparent)', color: '#d97706', label: 'Important' },
    URGENT: { bg: 'color-mix(in srgb, #dc2626 16%, transparent)', color: '#dc2626', label: 'Urgent' },
  }
  const s = styles[priority]
  return (
    <span
      style={{
        display: 'inline-block',
        padding: '2px 8px',
        borderRadius: 20,
        fontSize: 11,
        fontWeight: 700,
        background: s.bg,
        color: s.color,
      }}
    >
      {s.label}
    </span>
  )
}

function StatusBadge({ status }: { status: string }) {
  const styles: Record<string, { bg: string; color: string; icon?: React.ReactNode }> = {
    DRAFT: { bg: 'color-mix(in srgb, var(--muted-foreground) 14%, transparent)', color: 'var(--muted-foreground)' },
    SCHEDULED: { bg: 'color-mix(in srgb, #d97706 18%, transparent)', color: '#d97706', icon: <Clock size={12} /> },
    SENT: { bg: 'color-mix(in srgb, #059669 18%, transparent)', color: '#059669', icon: <CheckCircle2 size={12} /> },
    CANCELLED: { bg: 'color-mix(in srgb, #dc2626 16%, transparent)', color: '#dc2626' },
  }
  const s = styles[status] ?? styles.DRAFT
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 4,
        padding: '2px 8px',
        borderRadius: 20,
        fontSize: 11,
        fontWeight: 700,
        background: s.bg,
        color: s.color,
      }}
    >
      {s.icon}
      {status}
    </span>
  )
}

export function BroadcastPanel({ propertyId, units }: { propertyId: string; units: RentUnit[] }) {
  const [view, setView] = useState<'list' | 'create' | 'details'>('list')
  const [broadcasts, setBroadcasts] = useState<PropertyBroadcast[]>([])
  const [selectedBroadcast, setSelectedBroadcast] = useState<PropertyBroadcast | null>(null)
  const [receipts, setReceipts] = useState<BroadcastReceipt[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // Form state
  const [message, setMessage] = useState('')
  const [targetAudience, setTargetAudience] = useState<'ALL' | 'OVERDUE' | 'UNIT_IDS'>('ALL')
  const [selectedUnitIds, setSelectedUnitIds] = useState<string[]>([])
  const [channels, setChannels] = useState<('IN_APP' | 'WHATSAPP' | 'EMAIL')[]>(['IN_APP'])
  const [priority, setPriority] = useState<'INFO' | 'IMPORTANT' | 'URGENT'>('INFO')
  const [scheduledFor, setScheduledFor] = useState('')
  const [sending, setSending] = useState(false)
  const [sendError, setSendError] = useState<string | null>(null)

  const loadBroadcasts = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const response = await rentDashboardApi.listBroadcasts(propertyId) as unknown as { broadcasts: PropertyBroadcast[]; total: number }
      setBroadcasts(response.broadcasts)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load broadcasts')
    } finally {
      setLoading(false)
    }
  }, [propertyId])

  useEffect(() => {
    void loadBroadcasts()
  }, [loadBroadcasts])

  const broadcastsPg = usePagination(broadcasts, {
    initialPageSize: 10,
    resetKey: `${propertyId}|${broadcasts.length}`,
  })

  async function handleSendBroadcast(e: FormEvent) {
    e.preventDefault()
    setSendError(null)
    if (!message.trim()) {
      setSendError('Message is required')
      return
    }
    if (targetAudience === 'UNIT_IDS' && selectedUnitIds.length === 0) {
      setSendError('Select at least one unit')
      return
    }
    if (channels.length === 0) {
      setSendError('Select at least one delivery channel')
      return
    }
    setSending(true)
    try {
      await rentDashboardApi.createBroadcast(propertyId, {
        message: message.trim(),
        targetAudience,
        targetUnitIds: targetAudience === 'UNIT_IDS' ? selectedUnitIds : undefined,
        channels,
        priority,
        scheduledFor: scheduledFor || undefined,
      })
      setMessage('')
      setTargetAudience('ALL')
      setSelectedUnitIds([])
      setChannels(['IN_APP'])
      setPriority('INFO')
      setScheduledFor('')
      setView('list')
      await loadBroadcasts()
    } catch (err) {
      setSendError(err instanceof Error ? err.message : 'Failed to send broadcast')
    } finally {
      setSending(false)
    }
  }

  async function viewDetails(broadcast: PropertyBroadcast) {
    setSelectedBroadcast(broadcast)
    setView('details')
    setLoading(true)
    try {
      const receiptsResponse = await rentDashboardApi.getBroadcastReceipts(propertyId, broadcast.id) as {
        broadcastId: string
        broadcastTitle: string
        receipts: BroadcastReceipt[]
        totalSent: number
        totalRead: number
        readRate: number
      }
      setReceipts(receiptsResponse.receipts)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load details')
    } finally {
      setLoading(false)
    }
  }

  function toggleUnit(unitId: string) {
    setSelectedUnitIds((prev) =>
      prev.includes(unitId) ? prev.filter((id) => id !== unitId) : [...prev, unitId]
    )
  }

  function toggleChannel(channel: 'IN_APP' | 'WHATSAPP' | 'EMAIL') {
    setChannels((prev) =>
      prev.includes(channel) ? prev.filter((c) => c !== channel) : [...prev, channel]
    )
  }

  if (view === 'create') {
    return (
      <div>
        <button type="button" onClick={() => setView('list')} className="scanny-back" style={{ marginBottom: 16 }}>
          ← Back to broadcasts
        </button>
        <div style={{ maxWidth: 700 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 20 }}>
            <Megaphone size={24} style={{ color: 'var(--primary)' }} />
            <h2 style={{ margin: 0, fontSize: 20, fontWeight: 800 }}>Create Broadcast</h2>
          </div>

          <form onSubmit={(e) => void handleSendBroadcast(e)} style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            {sendError && (
              <div style={{ padding: 12, background: 'color-mix(in srgb, #dc2626 14%, transparent)', border: '1px solid #dc2626', borderRadius: 8, color: '#dc2626', fontSize: 13 }}>
                {sendError}
              </div>
            )}

            <label style={{ display: 'grid', gap: 6 }}>
              <span style={fieldLabelStyle}>Message</span>
              <textarea
                className="scanny-input"
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                style={{ ...fieldInputStyle, minHeight: 120, resize: 'vertical' }}
                placeholder="Enter your message to tenants..."
                disabled={sending}
              />
            </label>

            <label style={{ display: 'grid', gap: 6 }}>
              <span style={fieldLabelStyle}>Target audience</span>
              <select
                className="scanny-input"
                value={targetAudience}
                onChange={(e) => setTargetAudience(e.target.value as 'ALL' | 'OVERDUE' | 'UNIT_IDS')}
                style={fieldInputStyle}
                disabled={sending}
              >
                <option value="ALL">All tenants</option>
                <option value="OVERDUE">Overdue tenants only</option>
                <option value="UNIT_IDS">Specific units</option>
              </select>
            </label>

            {targetAudience === 'UNIT_IDS' && (
              <div style={{ display: 'grid', gap: 6 }}>
                <span style={fieldLabelStyle}>Select units</span>
                <div style={{ display: 'grid', gap: 6, maxHeight: 300, overflowY: 'auto', padding: 8, border: '1px solid var(--border)', borderRadius: 8 }}>
                  {units.filter(u => u.activeTenant).map((unit) => (
                    <label key={unit.id} style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', padding: '6px 8px', borderRadius: 6, background: selectedUnitIds.includes(unit.id) ? 'var(--muted)' : 'transparent' }}>
                      <input
                        type="checkbox"
                        checked={selectedUnitIds.includes(unit.id)}
                        onChange={() => toggleUnit(unit.id)}
                        disabled={sending}
                        style={{ width: 16, height: 16 }}
                      />
                      <div style={{ flex: 1 }}>
                        <span style={{ fontSize: 14, fontWeight: 600 }}>Unit {unit.unitNumber}</span>
                        {unit.activeTenant && <span style={{ fontSize: 12, color: 'var(--muted-foreground)', marginLeft: 8 }}>· {unit.activeTenant.name}</span>}
                      </div>
                    </label>
                  ))}
                </div>
              </div>
            )}

            <div style={{ display: 'grid', gap: 6 }}>
              <span style={fieldLabelStyle}>Delivery channels</span>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                {(['IN_APP', 'WHATSAPP', 'EMAIL'] as const).map((ch) => (
                  <label key={ch} style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', padding: '8px 12px', border: '1px solid var(--border)', borderRadius: 8, background: channels.includes(ch) ? 'var(--primary)' : 'var(--card)', color: channels.includes(ch) ? 'var(--primary-foreground)' : 'var(--foreground)' }}>
                    <input
                      type="checkbox"
                      checked={channels.includes(ch)}
                      onChange={() => toggleChannel(ch)}
                      disabled={sending}
                      style={{ width: 16, height: 16 }}
                    />
                    <span style={{ fontSize: 13, fontWeight: 600 }}>{ch.replace('_', ' ')}</span>
                  </label>
                ))}
              </div>
            </div>

            <label style={{ display: 'grid', gap: 6 }}>
              <span style={fieldLabelStyle}>Priority</span>
              <select
                className="scanny-input"
                value={priority}
                onChange={(e) => setPriority(e.target.value as 'INFO' | 'IMPORTANT' | 'URGENT')}
                style={fieldInputStyle}
                disabled={sending}
              >
                <option value="INFO">Info</option>
                <option value="IMPORTANT">Important</option>
                <option value="URGENT">Urgent</option>
              </select>
            </label>

            <label style={{ display: 'grid', gap: 6 }}>
              <span style={fieldLabelStyle}>Schedule for later (optional)</span>
              <input
                className="scanny-input"
                type="datetime-local"
                value={scheduledFor}
                onChange={(e) => setScheduledFor(e.target.value)}
                style={fieldInputStyle}
                disabled={sending}
              />
              <span style={{ fontSize: 11, color: 'var(--muted-foreground)' }}>Leave empty to send immediately</span>
            </label>

            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button type="button" onClick={() => setView('list')} style={btnSecondaryStyle} disabled={sending}>
                Cancel
              </button>
              <button type="submit" style={btnPrimaryStyle} disabled={sending}>
                {sending ? 'Sending...' : scheduledFor ? 'Schedule Broadcast' : 'Send Broadcast'}
                <Send size={16} />
              </button>
            </div>
          </form>
        </div>
      </div>
    )
  }

  if (view === 'details' && selectedBroadcast) {
    return (
      <div>
        <button type="button" onClick={() => setView('list')} className="scanny-back" style={{ marginBottom: 16 }}>
          ← Back to broadcasts
        </button>
        <div style={{ maxWidth: 900 }}>
          <div style={{ marginBottom: 20, padding: 20, border: '1px solid var(--border)', borderRadius: 12, background: 'var(--card)' }}>
            <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 12 }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                  <StatusBadge status={selectedBroadcast.status} />
                  <PriorityBadge priority={selectedBroadcast.priority} />
                </div>
                <p style={{ margin: 0, fontSize: 11, color: 'var(--muted-foreground)' }}>
                  Sent {new Date(selectedBroadcast.sentAt ?? selectedBroadcast.createdAt).toLocaleString()}
                </p>
              </div>
              <div style={{ textAlign: 'right' }}>
                <p style={{ margin: 0, fontSize: 24, fontWeight: 800, color: 'var(--primary)' }}>{selectedBroadcast.readCount}/{selectedBroadcast.recipientsCount}</p>
                <p style={{ margin: '2px 0 0', fontSize: 11, color: 'var(--muted-foreground)' }}>read rate: {selectedBroadcast.recipientsCount > 0 ? Math.round((selectedBroadcast.readCount / selectedBroadcast.recipientsCount) * 100) : 0}%</p>
              </div>
            </div>
            <div style={{ padding: 16, background: 'var(--muted)', borderRadius: 8, marginTop: 12 }}>
              <p style={{ margin: 0, fontSize: 14, lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>{selectedBroadcast.body}</p>
            </div>
          </div>

          <h3 style={{ fontSize: 14, fontWeight: 700, marginBottom: 12 }}>Recipients ({receipts.length})</h3>
          {loading ? (
            <CenteredDanceLoader label="Loading..." size={80} />
          ) : (
            <div style={{ display: 'grid', gap: 6 }}>
              {receipts.map((r) => (
                <div
                  key={r.id}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '12px 16px',
                    border: '1px solid var(--border)',
                    borderRadius: 8,
                    background: 'var(--card)',
                  }}
                >
                  <div>
                    <p style={{ margin: 0, fontSize: 14, fontWeight: 600 }}>{r.tenantName}</p>
                    <p style={{ margin: '2px 0 0', fontSize: 12, color: 'var(--muted-foreground)' }}>Unit {r.unitNumber}</p>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    {r.readAt ? (
                      <>
                        <p style={{ margin: 0, fontSize: 12, color: 'var(--primary)', display: 'flex', alignItems: 'center', gap: 4, justifyContent: 'flex-end' }}>
                          <CheckCircle2 size={14} /> Read
                        </p>
                        <p style={{ margin: '2px 0 0', fontSize: 11, color: 'var(--muted-foreground)' }}>
                          {new Date(r.readAt).toLocaleString()}
                        </p>
                      </>
                    ) : (
                      <p style={{ margin: 0, fontSize: 12, color: 'var(--muted-foreground)' }}>Unread</p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    )
  }

  // List view
  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <Megaphone size={24} style={{ color: 'var(--primary)' }} />
          <h2 style={{ margin: 0, fontSize: 20, fontWeight: 800 }}>Broadcasts</h2>
        </div>
        <button type="button" onClick={() => setView('create')} style={btnPrimaryStyle}>
          <Send size={16} />
          New Broadcast
        </button>
      </div>

      {error && (
        <div style={{ padding: 12, background: 'color-mix(in srgb, #dc2626 14%, transparent)', border: '1px solid #dc2626', borderRadius: 8, color: '#dc2626', fontSize: 13, marginBottom: 16 }}>
          {error}
        </div>
      )}

      {loading ? (
        <CenteredDanceLoader label="Loading broadcasts..." size={100} />
      ) : broadcasts.length === 0 ? (
        <div style={{ padding: 40, textAlign: 'center' }}>
          <Megaphone size={48} style={{ color: 'var(--muted-foreground)', marginBottom: 12 }} />
          <p style={{ margin: 0, fontSize: 16, fontWeight: 600, color: 'var(--muted-foreground)' }}>No broadcasts yet</p>
          <p style={{ margin: '4px 0 16px', fontSize: 13, color: 'var(--muted-foreground)' }}>Send announcements and updates to your tenants</p>
          <button type="button" onClick={() => setView('create')} style={btnPrimaryStyle}>
            <Send size={16} />
            Create First Broadcast
          </button>
        </div>
      ) : (
        <>
        <div style={{ display: 'grid', gap: 10 }}>
          {broadcastsPg.pageItems.map((b) => (
            <div
              key={b.id}
              style={{
                padding: '16px 20px',
                border: '1px solid var(--border)',
                borderRadius: 12,
                background: 'var(--card)',
                cursor: 'pointer',
                transition: 'border-color 0.2s',
              }}
              onClick={() => void viewDetails(b)}
              onMouseEnter={(e) => {
                e.currentTarget.style.borderColor = 'var(--primary)'
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.borderColor = 'var(--border)'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <StatusBadge status={b.status} />
                  <PriorityBadge priority={b.priority} />
                </div>
                <div style={{ textAlign: 'right' }}>
                  <p style={{ margin: 0, fontSize: 18, fontWeight: 800, color: 'var(--primary)' }}>{b.readCount}/{b.recipientsCount}</p>
                  <p style={{ margin: '1px 0 0', fontSize: 10, color: 'var(--muted-foreground)' }}>read</p>
                </div>
              </div>
              <p style={{ margin: '0 0 8px', fontSize: 14, lineHeight: 1.5, color: 'var(--foreground)' }}>
                {b.body.length > 150 ? `${b.body.slice(0, 150)}...` : b.body}
              </p>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, fontSize: 11, color: 'var(--muted-foreground)' }}>
                <span>{new Date(b.sentAt ?? b.createdAt).toLocaleString()}</span>
                <span>·</span>
                <span>{[b.sendWhatsApp && 'WhatsApp', b.sendEmail && 'Email'].filter(Boolean).join(', ') || 'In-App Only'}</span>
                <span>·</span>
                <span>{b.targetAudience === 'ALL' ? 'All tenants' : b.targetAudience === 'OVERDUE' ? 'Overdue tenants' : `${b.targetUnitIds.length} units`}</span>
              </div>
            </div>
          ))}
        </div>
        <PaginationBar pagination={broadcastsPg} hideWhenEmpty={false} />
        </>
      )}
    </div>
  )
}
