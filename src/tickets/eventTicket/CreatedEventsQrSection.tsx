import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Pencil, Trash2, TrendingUp } from 'lucide-react'
import { buildEventManagerGateUrl } from '../../lib/scanBase'
import { loadAllCreatedEvents, removeCreatedEvent, type LocalCreatedEvent } from '../createdEventsLocal'
import { MONO, CREATE } from './tokens'
import { makeEventQrDataUrl } from './format'
import { PaginationBar } from '../../components/PaginationBar'
import { usePagination } from '../../hooks/usePagination'

/* ─── Created events QR section ─────────────────────────────────────── */
export function CreatedEventsQrSection({
  onTrack,
  onEdit,
}: {
  onTrack: (event: LocalCreatedEvent) => void
  onEdit: (event: LocalCreatedEvent) => void
}) {
  const [events, setEvents] = useState<LocalCreatedEvent[]>(() => loadAllCreatedEvents())
  const [managerQrMap, setManagerQrMap] = useState<Record<string, string>>({})
  const eventsPagination = usePagination(events, { initialPageSize: 10 })

  useEffect(() => {
    const refresh = () => setEvents(loadAllCreatedEvents())
    refresh()
    window.addEventListener('focus', refresh)
    window.addEventListener('kodte-created-events', refresh)
    return () => {
      window.removeEventListener('focus', refresh)
      window.removeEventListener('kodte-created-events', refresh)
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    const missing = events.filter((e) => !managerQrMap[e.eventId])
    if (missing.length === 0) return
    void Promise.all(
      missing.map(async (event) => {
        try {
          const managerLink = event.managerUrl || buildEventManagerGateUrl(event.eventId)
          const managerQr = await makeEventQrDataUrl(managerLink, 320, '#B91C1C')
          return { eventId: event.eventId, managerQr }
        } catch {
          return null
        }
      }),
    ).then((rows) => {
      if (cancelled) return
      setManagerQrMap((prev) => {
        const next = { ...prev }
        for (const row of rows) {
          if (row?.managerQr) next[row.eventId] = row.managerQr
        }
        return next
      })
    })
    return () => {
      cancelled = true
    }
  }, [events, managerQrMap])

  if (events.length === 0) return null

  return (
    <section
      style={{
        flexShrink: 0,
        margin: '0 0 24px',
        padding: 18,
        borderRadius: 16,
        border: `1px solid ${CREATE.line}`,
        background: CREATE.card,
      }}
    >
      <div style={{ marginBottom: 14 }}>
        <h2 style={{ margin: 0, fontSize: 15, fontWeight: 700, letterSpacing: '-0.01em', color: CREATE.ink }}>
          Created events
        </h2>
        <p style={{ margin: '5px 0 0', fontSize: 12.5, color: CREATE.muted }}>
          Tap the red QR to track tickets for that event. Use the edit icon to edit event details.
        </p>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(184px, 1fr))', gap: 12 }}>
        {eventsPagination.pageItems.map((event) => {
          const managerQr = managerQrMap[event.eventId]
          return (
            <div
              key={event.eventId}
              className="et-fade-in"
              style={{
                borderRadius: 14,
                border: `1px solid ${CREATE.line}`,
                background: 'var(--background)',
                overflow: 'hidden',
              }}
            >
              <button
                type="button"
                onClick={() => onTrack(event)}
                title={event.eventName}
                aria-label={`Track ${event.eventName}`}
                style={{
                  display: 'block',
                  width: '100%',
                  padding: 14,
                  paddingBottom: 8,
                  border: 'none',
                  background: 'transparent',
                  cursor: 'pointer',
                  font: 'inherit',
                  color: 'inherit',
                }}
              >
                {managerQr ? (
                  <div>
                    <img
                      src={managerQr}
                      alt=""
                      style={{
                        width: '100%',
                        aspectRatio: '1',
                        borderRadius: 12,
                        display: 'block',
                        background: '#fff',
                        border: '2px solid #B91C1C',
                      }}
                    />
                    <p
                      style={{
                        margin: '7px 0 0',
                        fontSize: 10,
                        fontWeight: 700,
                        letterSpacing: '0.06em',
                        textTransform: 'uppercase',
                        color: '#B91C1C',
                        textAlign: 'center',
                      }}
                    >
                      Manager
                    </p>
                  </div>
                ) : (
                  <div
                    className="et-shimmer"
                    style={{ width: '100%', aspectRatio: '1', borderRadius: 12 }}
                  />
                )}
              </button>
              <div style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '0 8px 10px' }}>
                <span
                  style={{
                    flex: 1,
                    minWidth: 0,
                    fontFamily: MONO,
                    fontSize: 10.5,
                    fontWeight: 600,
                    color: CREATE.muted,
                    textAlign: 'center',
                    wordBreak: 'break-all',
                    lineHeight: 1.3,
                  }}
                >
                  {event.eventId}
                </span>
                <button
                  type="button"
                  onClick={() => onTrack(event)}
                  title="Track event"
                  aria-label={`Track ${event.eventName || event.eventId}`}
                  className="et-hover"
                  style={{
                    flexShrink: 0,
                    width: 28,
                    height: 28,
                    display: 'grid',
                    placeItems: 'center',
                    border: 'none',
                    borderRadius: 8,
                    background: 'transparent',
                    color: CREATE.muted,
                    cursor: 'pointer',
                    padding: 0,
                  }}
                >
                  <TrendingUp size={14} />
                </button>
                <button
                  type="button"
                  onClick={() => onEdit(event)}
                  title="Edit event"
                  aria-label={`Edit ${event.eventName || event.eventId}`}
                  className="et-hover"
                  style={{
                    flexShrink: 0,
                    width: 28,
                    height: 28,
                    display: 'grid',
                    placeItems: 'center',
                    border: 'none',
                    borderRadius: 8,
                    background: 'transparent',
                    color: CREATE.muted,
                    cursor: 'pointer',
                    padding: 0,
                  }}
                >
                  <Pencil size={13} />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const next = removeCreatedEvent(event.eventId)
                    setEvents(next)
                    setManagerQrMap((prev) => {
                      const copy = { ...prev }
                      delete copy[event.eventId]
                      return copy
                    })
                    try {
                      window.dispatchEvent(new Event('kodte-created-events'))
                    } catch {
                      // ignore
                    }
                    toast.message(`Removed ${event.eventName || event.eventId}`)
                  }}
                  title="Remove from this device"
                  aria-label={`Delete ${event.eventName || event.eventId}`}
                  className="et-hover"
                  style={{
                    flexShrink: 0,
                    width: 28,
                    height: 28,
                    display: 'grid',
                    placeItems: 'center',
                    border: 'none',
                    borderRadius: 8,
                    background: 'transparent',
                    color: CREATE.red,
                    cursor: 'pointer',
                    padding: 0,
                  }}
                >
                  <Trash2 size={13} />
                </button>
              </div>
            </div>
          )
        })}
      </div>
      <PaginationBar pagination={eventsPagination} hideWhenEmpty={false} />
    </section>
  )
}
