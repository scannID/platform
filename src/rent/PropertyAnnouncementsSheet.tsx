import { Megaphone, X } from 'lucide-react'
import { PaginationBar } from '../components/PaginationBar'
import { usePagination } from '../hooks/usePagination'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import { CenteredDanceLoader } from './dashboard/opsShared'
import type { PlatformBroadcastItem } from './types'

function severityStyle(severity: PlatformBroadcastItem['severity']) {
  if (severity === 'CRITICAL') {
    return { bg: 'oklch(0.96 0.02 30)', label: 'Urgent' }
  }
  if (severity === 'WARNING') {
    return { bg: 'oklch(0.96 0.04 75)', label: 'Important' }
  }
  return { bg: 'oklch(0.94 0.04 250)', label: 'Info' }
}

export function PropertyAnnouncementsSheet({
  open,
  onOpenChange,
  broadcasts,
  unread,
  loading,
  error,
  onMarkRead,
  onDismiss,
  onMarkAllRead,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  broadcasts: PlatformBroadcastItem[]
  unread: number
  loading: boolean
  error: string | null
  onMarkRead: (id: string) => void
  onDismiss: (id: string) => void
  onMarkAllRead: () => void
}) {
  const pg = usePagination(broadcasts, {
    initialPageSize: 10,
    resetKey: broadcasts.length,
  })

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full sm:max-w-sm flex flex-col gap-0 p-0">
        <SheetHeader className="border-b border-border px-6 py-4 pr-12 text-left">
          <SheetTitle>Announcements</SheetTitle>
          <SheetDescription>
            Messages from Koddly about your properties
          </SheetDescription>
        </SheetHeader>

        <div
          style={{
            padding: '14px 20px 10px',
            borderBottom: '1px solid var(--border)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <span style={{ fontSize: 13, color: 'var(--muted-foreground)' }}>
            {broadcasts.length === 0
              ? 'No announcements'
              : unread > 0
                ? <><strong style={{ color: 'var(--foreground)' }}>{unread}</strong> unread</>
                : 'All caught up'}
          </span>
          {unread > 0 ? (
            <button
              type="button"
              onClick={onMarkAllRead}
              style={{
                fontSize: 12,
                color: 'var(--primary)',
                background: 'none',
                border: 'none',
                cursor: 'pointer',
                fontWeight: 500,
              }}
            >
              Mark all read
            </button>
          ) : null}
        </div>

        <div className="flex-1 overflow-y-auto">
          {loading ? (
            <div style={{ padding: 24 }}>
              <CenteredDanceLoader label="Loading announcements…" size={80} />
            </div>
          ) : error ? (
            <p style={{ padding: '16px 20px', fontSize: 13, color: 'var(--destructive)' }}>{error}</p>
          ) : broadcasts.length === 0 ? (
            <div style={{ padding: '40px 20px', textAlign: 'center' }}>
              <Megaphone size={36} style={{ opacity: 0.25, marginBottom: 10 }} />
              <p style={{ margin: 0, fontSize: 14, fontWeight: 600 }}>Nothing new</p>
              <p style={{ margin: '4px 0 0', fontSize: 12, color: 'var(--muted-foreground)' }}>
                When Koddly sends an announcement, it shows up here
              </p>
            </div>
          ) : (
            <>
              {pg.pageItems.map((b) => {
                const sev = severityStyle(b.severity)
                return (
                  <div
                    key={b.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => onMarkRead(b.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault()
                        onMarkRead(b.id)
                      }
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: 12,
                      padding: '12px 20px',
                      borderBottom: '1px solid var(--border)',
                      cursor: 'pointer',
                      background: b.unread ? 'oklch(from var(--primary) l c h / 3%)' : 'transparent',
                    }}
                  >
                    <div
                      style={{
                        width: 34,
                        height: 34,
                        borderRadius: 9,
                        background: sev.bg,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                        color: 'var(--foreground)',
                      }}
                    >
                      <Megaphone size={15} />
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <p style={{ margin: 0, fontSize: 13, fontWeight: b.unread ? 600 : 500 }}>
                        {b.title}
                      </p>
                      <p style={{ margin: '2px 0 0', fontSize: 11, color: 'var(--muted-foreground)', whiteSpace: 'pre-wrap' }}>
                        {b.body}
                      </p>
                      <p style={{ margin: '4px 0 0', fontSize: 10, color: 'var(--muted-foreground)' }}>
                        {sev.label}
                        {b.publishedAt
                          ? ` · ${new Date(b.publishedAt).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`
                          : ''}
                      </p>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 6 }}>
                      {b.unread ? (
                        <span style={{ width: 7, height: 7, borderRadius: '50%', background: 'var(--destructive)' }} />
                      ) : null}
                      <button
                        type="button"
                        aria-label={`Dismiss ${b.title}`}
                        onClick={(e) => {
                          e.stopPropagation()
                          onDismiss(b.id)
                        }}
                        style={{ border: 'none', background: 'transparent', color: 'var(--muted-foreground)', cursor: 'pointer', padding: 2 }}
                      >
                        <X size={12} />
                      </button>
                    </div>
                  </div>
                )
              })}
              <PaginationBar pagination={pg} hideWhenEmpty={false} />
            </>
          )}
        </div>
      </SheetContent>
    </Sheet>
  )
}
