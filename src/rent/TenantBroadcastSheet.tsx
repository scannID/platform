import { useEffect, useState } from 'react'
import { Megaphone, X, AlertCircle, Info, AlertTriangle } from 'lucide-react'
import { PaginationBar } from '../components/PaginationBar'
import { usePagination } from '../hooks/usePagination'
import { tenantBroadcastApi } from './api'
import { CenteredDanceLoader } from './dashboard/opsShared'
import type { TenantBroadcastMessage } from './types'

interface TenantBroadcastSheetProps {
  /** Pay QR token (not raw tenant id). */
  token: string
  isOpen: boolean
  onClose: () => void
  onUnreadChange?: (count: number) => void
}

function PriorityIcon({ priority }: { priority: 'INFO' | 'IMPORTANT' | 'URGENT' }) {
  if (priority === 'URGENT') return <AlertCircle size={18} style={{ color: '#dc2626' }} />
  if (priority === 'IMPORTANT') return <AlertTriangle size={18} style={{ color: '#ea580c' }} />
  return <Info size={18} style={{ color: '#3b82f6' }} />
}

export function TenantBroadcastSheet({ token, isOpen, onClose, onUnreadChange }: TenantBroadcastSheetProps) {
  const [broadcasts, setBroadcasts] = useState<TenantBroadcastMessage[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const broadcastsPg = usePagination(broadcasts, { initialPageSize: 10, resetKey: token })

  useEffect(() => {
    if (!isOpen) return

    async function load() {
      setLoading(true)
      setError(null)
      try {
        const data = await tenantBroadcastApi.listBroadcasts(token)
        const list = data.broadcasts ?? []
        setBroadcasts(list)
        onUnreadChange?.(data.unreadCount ?? list.length)
        // Showing them counts as seen, even if the tenant never dismisses them.
        for (const b of list) {
          if (!b.readAt) void tenantBroadcastApi.markRead(token, b.id).catch(() => {})
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load messages')
      } finally {
        setLoading(false)
      }
    }

    void load()
  }, [token, isOpen, onUnreadChange])

  async function markAsRead(id: string) {
    // Optimistic vanish — same idea as acknowledging a notice
    setBroadcasts((prev) => {
      const next = prev.filter((b) => b.id !== id)
      onUnreadChange?.(next.length)
      return next
    })
    try {
      await tenantBroadcastApi.dismiss(token, id)
    } catch {
      // Reload on failure so the message can reappear
      try {
        const data = await tenantBroadcastApi.listBroadcasts(token)
        const list = data.broadcasts ?? []
        setBroadcasts(list)
        onUnreadChange?.(data.unreadCount ?? list.length)
      } catch {
        /* keep optimistic state */
      }
    }
  }

  if (!isOpen) return null

  return (
    <>
      <div
        onClick={onClose}
        style={{
          position: 'fixed',
          inset: 0,
          background: 'rgba(0, 0, 0, 0.5)',
          zIndex: 999,
          animation: 'fadeIn 0.2s ease-out',
        }}
      />

      <div
        style={{
          position: 'fixed',
          bottom: 0,
          left: 0,
          right: 0,
          maxHeight: '85vh',
          background: 'var(--card)',
          borderTopLeftRadius: 20,
          borderTopRightRadius: 20,
          boxShadow: '0 -4px 24px rgba(0, 0, 0, 0.15)',
          zIndex: 1000,
          display: 'flex',
          flexDirection: 'column',
          animation: 'slideUp 0.3s ease-out',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '16px 20px',
            borderBottom: '1px solid var(--border)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Megaphone size={20} style={{ color: 'var(--primary)' }} />
            <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>Announcements</h3>
            {broadcasts.length > 0 && (
              <span
                style={{
                  display: 'inline-block',
                  padding: '2px 8px',
                  borderRadius: 20,
                  fontSize: 11,
                  fontWeight: 700,
                  background: 'var(--muted)',
                  color: 'var(--muted-foreground)',
                }}
              >
                {broadcasts.length}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              padding: 4,
              borderRadius: 6,
              display: 'flex',
              color: 'var(--muted-foreground)',
            }}
          >
            <X size={20} />
          </button>
        </div>

        <div style={{ flex: 1, overflowY: 'auto', padding: '16px 20px' }}>
          {loading ? (
            <CenteredDanceLoader label="Loading messages..." size={80} />
          ) : error ? (
            <div
              style={{
                padding: 16,
                background: 'color-mix(in srgb, #dc2626 14%, transparent)',
                border: '1px solid #dc2626',
                borderRadius: 8,
                color: '#dc2626',
                fontSize: 13,
              }}
            >
              {error}
            </div>
          ) : broadcasts.length === 0 ? (
            <div style={{ padding: 40, textAlign: 'center' }}>
              <Megaphone size={48} style={{ color: 'var(--muted-foreground)', marginBottom: 12 }} />
              <p style={{ margin: 0, fontSize: 14, color: 'var(--muted-foreground)' }}>All caught up</p>
              <p style={{ margin: '4px 0 0', fontSize: 12, color: 'var(--muted-foreground)' }}>
                Read announcements disappear from your inbox
              </p>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {broadcastsPg.pageItems.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => void markAsRead(b.id)}
                  style={{
                    padding: 16,
                    border: '1.5px solid var(--primary)',
                    borderRadius: 12,
                    background: 'var(--muted)',
                    cursor: 'pointer',
                    transition: 'all 0.2s',
                    textAlign: 'left',
                    fontFamily: 'inherit',
                    color: 'inherit',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12, marginBottom: 8 }}>
                    <PriorityIcon priority={b.priority} />
                    <div style={{ flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                        {b.title && (
                          <span style={{ fontSize: 13, fontWeight: 700 }}>{b.title}</span>
                        )}
                        <span
                          style={{
                            fontSize: 11,
                            fontWeight: 700,
                            padding: '2px 8px',
                            borderRadius: 20,
                            background:
                              b.priority === 'URGENT'
                                ? 'color-mix(in srgb, #dc2626 16%, transparent)'
                                : b.priority === 'IMPORTANT'
                                  ? 'color-mix(in srgb, #d97706 18%, transparent)'
                                  : 'color-mix(in srgb, #2563eb 16%, transparent)',
                            color:
                              b.priority === 'URGENT'
                                ? '#dc2626'
                                : b.priority === 'IMPORTANT'
                                  ? '#d97706'
                                  : '#2563eb',
                          }}
                        >
                          {b.priority}
                        </span>
                        <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--primary)' }}>
                          Tap to dismiss
                        </span>
                      </div>
                      <p
                        style={{
                          margin: 0,
                          fontSize: 14,
                          lineHeight: 1.5,
                          color: 'var(--foreground)',
                          whiteSpace: 'pre-wrap',
                        }}
                      >
                        {b.body}
                      </p>
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 8,
                          marginTop: 8,
                          fontSize: 11,
                          color: 'var(--muted-foreground)',
                        }}
                      >
                        <span>{b.propertyName}</span>
                        <span>·</span>
                        <span>{new Date(b.sentAt).toLocaleString()}</span>
                      </div>
                    </div>
                  </div>
                </button>
              ))}
              <PaginationBar pagination={broadcastsPg} hideWhenEmpty={false} />
            </div>
          )}
        </div>
      </div>

      <style>{`
        @keyframes fadeIn {
          from { opacity: 0; }
          to { opacity: 1; }
        }
        @keyframes slideUp {
          from { transform: translateY(100%); }
          to { transform: translateY(0); }
        }
      `}</style>
    </>
  )
}
