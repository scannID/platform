import { useCallback, useEffect, useId, useMemo, useState } from 'react'
import { Toaster } from '@/components/ui/sonner'
import { BarChart3, Building2, AlertTriangle, Bell, CalendarDays, Check, CheckCheck, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, DollarSign, FileText, Home, Landmark, LayoutGrid, LogOut, Maximize2, Megaphone, Menu, MessageCircleQuestion, Minimize2, Moon, Plus, Search, Shield, SlidersHorizontal, Sun, Users, Wallet, X } from 'lucide-react'
import { rentDashboardApi } from './api'
import { usePropertyManagerBroadcasts } from './hooks/usePropertyManagerBroadcasts'
import { PropertyAnnouncementsSheet } from './PropertyAnnouncementsSheet'
import { logoutRentManager } from '../keycloak'
import { applyDarkMode, persistDarkMode, readDarkMode } from '../lib/theme'
import { usePagination } from '../hooks/usePagination'
import { PaginationBar } from '../components/PaginationBar'
import { PagedList, PagedListBar } from './dashboard/PagedList'
import { CenteredDanceLoader } from './dashboard/opsShared'
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table'
import type {
  PortfolioEntry,
  PropertyDashboard,
  RentAccount,
  RentCharge,
  RentProperty,
  RentUnit,
  TenantSummary,
  UnitDashboardRow,
  MaintenanceRequest,
} from './types'
import AddPropertyModal from './AddPropertyModal'
import AddTenantModal from './AddTenantModal'
import {
  btnPrimaryStyle,
  btnSecondaryStyle,
  currentPeriod,
  daysUntil,
  isOpenMaintenance,
  money,
  MaintenanceTab,
  ReportsTab,
  CollectionsTab,
  LeasesTab,
  PortfolioList,
  PropertyView,
  RentRollDonut,
  UnitSheet,
  useIsMobile,
  ConfigTab,
  AccountingTab,
  StaffRolesTab,
} from './dashboard'
import './dashboard/RentDashboard.css'
import { canSeeTab, unionPermissionsFromPortfolio, type RentSidebarTab } from './dashboard/rentRoleCatalog'

type SidebarTab = RentSidebarTab

/** Rent-reminder delivery state for the Urgent Dispatch Queue. */
type DispatchStatus = 'NOTIFIED' | 'DELIVERED' | 'SEEN' | 'FAILED'
type DispatchTrack = { propId: string; broadcastId: string; status: DispatchStatus }

const DISPATCH_TRACK_KEY = 'rent.dispatchNotifyStatus.v1'

function readDispatchTrack(): Record<string, DispatchTrack> {
  try {
    const raw = window.localStorage.getItem(DISPATCH_TRACK_KEY)
    return raw ? (JSON.parse(raw) as Record<string, DispatchTrack>) : {}
  } catch {
    return {}
  }
}

function DispatchStatusChip({ status }: { status: DispatchStatus }) {
  const cfg = {
    NOTIFIED: { label: 'Notified', color: '#2563eb', icon: <Check size={12} /> },
    DELIVERED: { label: 'Delivered', color: '#6b7280', icon: <CheckCheck size={12} /> },
    SEEN: { label: 'Seen', color: '#059669', icon: <CheckCheck size={12} /> },
    FAILED: { label: 'Failed', color: '#dc2626', icon: <X size={12} /> },
  }[status]
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 4,
        fontSize: 11,
        fontWeight: 700,
        color: cfg.color,
        border: `1px solid ${cfg.color}`,
        borderRadius: 6,
        padding: '3px 8px',
      }}
    >
      {cfg.icon}
      {cfg.label}
    </span>
  )
}

function MiniSparkline({
  values,
  color = '#34d399',
  width = 104,
  height = 36,
}: {
  values: number[]
  color?: string
  width?: number
  height?: number
}) {
  const gid = useId().replace(/:/g, '')
  const pts = useMemo(() => {
    const raw = values.length >= 2 ? values : values.length === 1 ? [values[0], values[0]] : [0, 0]
    const min = Math.min(...raw)
    const max = Math.max(...raw)
    const span = Math.max(max - min, 1)
    const padY = 3
    const step = width / Math.max(raw.length - 1, 1)
    return raw.map((v, i) => ({
      x: i * step,
      y: height - padY - ((v - min) / span) * (height - padY * 2),
    }))
  }, [values, width, height])

  const line = useMemo(() => {
    if (pts.length < 2) return ''
    let d = `M${pts[0].x.toFixed(2)},${pts[0].y.toFixed(2)}`
    for (let i = 1; i < pts.length; i++) {
      const prev = pts[i - 1]
      const cur = pts[i]
      const mx = (prev.x + cur.x) / 2
      d += ` C${mx.toFixed(2)},${prev.y.toFixed(2)} ${mx.toFixed(2)},${cur.y.toFixed(2)} ${cur.x.toFixed(2)},${cur.y.toFixed(2)}`
    }
    return d
  }, [pts])

  const last = pts[pts.length - 1]
  const area = `${line} L${last.x.toFixed(2)},${height} L0,${height} Z`

  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden style={{ display: 'block', flexShrink: 0 }}>
      <defs>
        <linearGradient id={`spark-fill-${gid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity={0.28} />
          <stop offset="100%" stopColor={color} stopOpacity={0.02} />
        </linearGradient>
      </defs>
      <path d={area} fill={`url(#spark-fill-${gid})`} stroke="none" />
      <path d={line} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={last.x} cy={last.y} r={2.4} fill={color} stroke="var(--card)" strokeWidth={1.2} />
    </svg>
  )
}

function StatRow({ label, value, muted }: { label: string; value: string; muted?: boolean }) {
  return (
    <div style={{
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'baseline',
      gap: 12,
      padding: '8px 0',
      borderTop: '1px solid var(--border)',
      fontSize: 12,
    }}>
      <span style={{ color: 'var(--muted-foreground)' }}>{label}</span>
      <span style={{ fontWeight: 700, fontVariantNumeric: 'tabular-nums', color: muted ? 'var(--muted-foreground)' : 'var(--foreground)' }}>{value}</span>
    </div>
  )
}

export default function RentDashboard({ onLogout }: { onLogout?: () => void }) {
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>('overview')
  const [selectedProperty, setSelectedProperty] = useState<{ id: string; role: string; tab?: 'units' | 'broadcasts' } | null>(null)
  const [activePropId, setActivePropId] = useState<string | null>(null)
  const [showAdd, setShowAdd] = useState(false)
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false)
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  const [darkMode, setDarkMode] = useState(() => readDarkMode())
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try { return localStorage.getItem('scanny-rent-sidebar-collapsed') === '1' } catch { return false }
  })
  // Unit Floorplan Matrix: fullscreen overlay + filtering for large portfolios
  const [matrixFullscreen, setMatrixFullscreen] = useState(false)
  const [matrixFilter, setMatrixFilter] = useState<'all' | 'occupied' | 'vacant'>('all')
  const [matrixSearch, setMatrixSearch] = useState('')
  const [viewAllLocations, setViewAllLocations] = useState(false)
  const [viewAllDispatch, setViewAllDispatch] = useState(false)
  const [viewAllLeases, setViewAllLeases] = useState(false)
  // Single property fullscreen view
  const [singlePropertyView, setSinglePropertyView] = useState<string | null>(null)
  const [showAnnouncements, setShowAnnouncements] = useState(false)
  const {
    broadcasts: platformBroadcasts,
    unread: announcementUnread,
    loading: announcementsLoading,
    error: announcementsError,
    markRead: markAnnouncementRead,
    dismiss: dismissAnnouncement,
    markAllRead: markAllAnnouncementsRead,
  } = usePropertyManagerBroadcasts(true)
  // Apply dark mode class whenever it changes
  useEffect(() => { applyDarkMode(darkMode) }, [darkMode])

  // Remember the sidebar collapse preference across reloads
  useEffect(() => {
    try { localStorage.setItem('scanny-rent-sidebar-collapsed', sidebarCollapsed ? '1' : '0') } catch { /* ignore */ }
  }, [sidebarCollapsed])

  // Press D to toggle dark mode (same as merchant app)
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key !== 'd' && e.key !== 'D') return
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const t = e.target
      if (t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement ||
          t instanceof HTMLSelectElement || (t instanceof HTMLElement && t.isContentEditable)) return
      e.preventDefault()
      setDarkMode((prev) => { persistDarkMode(!prev); return !prev })
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const [account, setAccount] = useState<RentAccount | null>(null)
  const [portfolio, setPortfolio] = useState<PortfolioEntry[]>([])
  const [dashboard, setDashboard] = useState<PropertyDashboard | null>(null)
  const [allDashboards, setAllDashboards] = useState<PropertyDashboard[]>([])
  const [dashLoading, setDashLoading] = useState(false)
  const [selectedUnitId, setSelectedUnitId] = useState<string | null>(null)
  const [overviewAddTenant, setOverviewAddTenant] = useState<{
    propertyId: string
    unit: RentUnit
    currency: string
  } | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [notifyingUnitId, setNotifyingUnitId] = useState<string | null>(null)
  const [notifyFlash, setNotifyFlash] = useState<string | null>(null)
  const [dispatchTrack, setDispatchTrack] = useState<Record<string, DispatchTrack>>(readDispatchTrack)
  const [maintenanceOpenCount, setMaintenanceOpenCount] = useState(0)
  /** YYYY-MM for rent-book chart + dashboard loads (backend period). */
  const [bookPeriod, setBookPeriod] = useState(() => currentPeriod())
  const [bookPeriodLoading, setBookPeriodLoading] = useState(false)
  /** Month series from GET /rent-book — portfolio totals, not per-property. */
  const [rentBookSeries, setRentBookSeries] = useState<
    { period: string; label: string; allUnits: number; occupied: number; arrears: number; vacant: number }[]
  >([])
  /** Security deposits held for current occupants. */
  const [depositsHeld, setDepositsHeld] = useState(0)
  const [depositsHeldCount, setDepositsHeldCount] = useState(0)
  const [depositsRefunded, setDepositsRefunded] = useState(0)
  const [depositsRefundedCount, setDepositsRefundedCount] = useState(0)
  const [recentRefunds, setRecentRefunds] = useState<
    {
      id: string
      propertyId: string
      unitId: string
      unitNumber: string | null
      amount: number
      note: string | null
      createdAt: string
      createdBy: string
    }[]
  >([])
  const [refundsOpen, setRefundsOpen] = useState(false)
  const isMobile = useIsMobile()
  const handleMaintenanceOpenCount = useCallback((count: number) => {
    setMaintenanceOpenCount(count)
  }, [])

  const notifyTenant = useCallback(async (row: {
    propId: string
    propName: string
    propCur: string
    unit: RentUnit
    currentCharge: RentCharge | null
  }) => {
    const tenant = row.unit.activeTenant
    const charge = row.currentCharge
    if (!tenant || !charge) return

    const overdueDays = charge.dueDate ? daysUntil(charge.dueDate) : null
    const overdueLabel =
      overdueDays != null && overdueDays < 0
        ? `${Math.abs(overdueDays)} day${Math.abs(overdueDays) === 1 ? '' : 's'} overdue`
        : 'overdue'

    const message = [
      `Hi ${tenant.name},`,
      '',
      `This is a reminder that rent for Unit ${row.unit.unitNumber} at ${row.propName} is ${overdueLabel}.`,
      '',
      `Outstanding: ${money(charge.outstandingAmount, row.propCur)}`,
      `Due date: ${charge.dueDate.slice(0, 10)}`,
      '',
      'Please pay as soon as possible using your unit QR code or payment link.',
      '',
      `— ${row.propName}`,
    ].join('\n')

    setNotifyingUnitId(row.unit.id)
    setError(null)
    setNotifyFlash(null)
    try {
      const created = (await rentDashboardApi.createBroadcast(row.propId, {
        title: `Rent reminder · Unit ${row.unit.unitNumber}`,
        message,
        targetAudience: 'UNIT_IDS',
        targetUnitIds: [row.unit.id],
        channels: ['IN_APP', 'WHATSAPP'],
        priority: 'URGENT',
      })) as { id?: string } | null
      if (created?.id) {
        setDispatchTrack((prev) => ({
          ...prev,
          [row.unit.id]: { propId: row.propId, broadcastId: created.id!, status: 'NOTIFIED' },
        }))
      }
      setNotifyFlash(row.unit.id)
      window.setTimeout(() => {
        setNotifyFlash((prev) => (prev === row.unit.id ? null : prev))
      }, 2500)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not notify tenant')
    } finally {
      setNotifyingUnitId(null)
    }
  }, [])

  // Persist dispatch status and poll receipts: Notified → Delivered → Seen (opened by tenant).
  useEffect(() => {
    try {
      window.localStorage.setItem(DISPATCH_TRACK_KEY, JSON.stringify(dispatchTrack))
    } catch { /* storage unavailable */ }
  }, [dispatchTrack])

  const pendingTrackCount = Object.values(dispatchTrack).filter(
    (t) => t.status === 'NOTIFIED' || t.status === 'DELIVERED',
  ).length

  useEffect(() => {
    if (pendingTrackCount === 0) return
    let cancelled = false
    const poll = async () => {
      const entries = Object.entries(dispatchTrack).filter(
        ([, t]) => t.status === 'NOTIFIED' || t.status === 'DELIVERED',
      )
      const updates: Record<string, DispatchStatus> = {}
      await Promise.all(entries.map(async ([unitId, t]) => {
        try {
          const res = (await rentDashboardApi.getBroadcastReceipts(t.propId, t.broadcastId)) as {
            receipts?: {
              readAt?: string | null
              read?: boolean
              deliveryError?: string | null
              whatsappStatus?: 'SENT' | 'DELIVERED' | 'READ' | 'FAILED' | null
            }[]
          }
          const receipt = res.receipts?.[0]
          if (!receipt) return
          // Seen = opened in WhatsApp (blue ticks) or in the tenant's in-app inbox.
          // Delivered = reached the phone. SENT = accepted by WhatsApp, not yet on the phone.
          const wa = receipt.whatsappStatus
          const next: DispatchStatus =
            receipt.read || receipt.readAt || wa === 'READ' ? 'SEEN'
            : wa === 'FAILED' || receipt.deliveryError ? 'FAILED'
            : wa === 'DELIVERED' || !wa ? 'DELIVERED'
            : 'NOTIFIED'
          if (next !== t.status) updates[unitId] = next
        } catch { /* keep current status; retry next tick */ }
      }))
      if (cancelled || Object.keys(updates).length === 0) return
      setDispatchTrack((prev) => {
        const merged = { ...prev }
        for (const [unitId, status] of Object.entries(updates)) {
          if (merged[unitId]) merged[unitId] = { ...merged[unitId], status }
        }
        return merged
      })
    }
    void poll()
    const timer = window.setInterval(() => void poll(), 10000)
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingTrackCount])

  /** Manager-triggered lease-end notice (in-app + WhatsApp template). */
  const notifyLeaseExpiry = useCallback(async (row: {
    propId: string
    propName: string
    propCur: string
    unit: RentUnit
  }) => {
    const tenant = row.unit.activeTenant
    if (!tenant?.leaseEnd) return

    const days = daysUntil(tenant.leaseEnd)
    const daysLabel =
      days != null && days >= 0
        ? `${days} day${days === 1 ? '' : 's'}`
        : 'soon'
    const endLabel = tenant.leaseEnd.slice(0, 10)

    const message = [
      `Hi ${tenant.name},`,
      '',
      `Your lease for Unit ${row.unit.unitNumber} at ${row.propName} ends in ${daysLabel} (${endLabel}).`,
      '',
      'Please contact your property manager about renewal or move-out arrangements.',
      tenant.payUrl ? `Pay / unit link: ${tenant.payUrl}` : '',
      '',
      `— ${row.propName}`,
    ].filter(Boolean).join('\n')

    setNotifyingUnitId(row.unit.id)
    setError(null)
    setNotifyFlash(null)
    try {
      await rentDashboardApi.createBroadcast(row.propId, {
        title: `Lease ending · Unit ${row.unit.unitNumber}`,
        message,
        targetAudience: 'UNIT_IDS',
        targetUnitIds: [row.unit.id],
        channels: ['IN_APP', 'WHATSAPP'],
        priority: days != null && days <= 14 ? 'URGENT' : 'IMPORTANT',
      })
      setNotifyFlash(row.unit.id)
      window.setTimeout(() => {
        setNotifyFlash((prev) => (prev === row.unit.id ? null : prev))
      }, 2500)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not notify tenant')
    } finally {
      setNotifyingUnitId(null)
    }
  }, [])

  // Load account + portfolio on mount
  useEffect(() => {
    let cancelled = false
    Promise.all([rentDashboardApi.getMe(), rentDashboardApi.getPortfolio()])
      .then(([acct, portf]) => {
        if (cancelled) return
        setAccount(acct)
        setPortfolio(portf)
        if (portf.length > 0 && !activePropId) {
          setActivePropId(portf[0].propertyId)
        }
      })
      .catch((err) => {
        if (cancelled) return
        setError(err instanceof Error ? err.message : 'Failed to load dashboard')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Load dashboard for the active overview property
  const loadDashboard = useCallback(async (opts?: { silent?: boolean }) => {
    if (!activePropId) {
      setDashboard(null)
      return
    }
    if (!opts?.silent) setDashLoading(true)
    try {
      const d = await rentDashboardApi.getPropertyDashboard(activePropId, bookPeriod)
      setDashboard(d)
      // Keep allDashboards in sync: replace or insert the freshly-loaded entry
      // so the Tenants/Rent/Leases tabs don't stale-read old data.
      setAllDashboards((prev) => {
        const idx = prev.findIndex((x) => x.property.id === d.property.id)
        if (idx >= 0) {
          const next = [...prev]
          next[idx] = d
          return next
        }
        // Add new dashboard if not found
        return [...prev, d]
      })
    } catch (err) {
      if (!opts?.silent) {
        setError(err instanceof Error ? err.message : 'Failed to load property overview')
      }
    } finally {
      if (!opts?.silent) setDashLoading(false)
    }
  }, [activePropId, bookPeriod])

  // Load all property dashboards for the unit map (full unit lists).
  // Search / occupancy filtering is done client-side in the matrix so it stays
  // instant and doesn't race with the active-property load.
  const loadAllDashboards = useCallback(async () => {
    if (portfolio.length === 0) return
    try {
      const loaded = await Promise.all(
        portfolio.map((entry) => rentDashboardApi.getPropertyDashboard(entry.propertyId, bookPeriod)),
      )
      setAllDashboards(loaded)
    } catch {
      // non-fatal
    }
  }, [portfolio, bookPeriod])

  /** Rent-book chart: month series from BE for the selected period (no property points). */
  const loadRentBook = useCallback(async (opts?: { silent?: boolean }) => {
    if (!opts?.silent) setBookPeriodLoading(true)
    try {
      const res = await rentDashboardApi.getRentBook(bookPeriod, 12)
      setRentBookSeries(
        (res.points ?? []).map((p) => ({
          period: p.period,
          label: p.label,
          allUnits: p.allUnits,
          occupied: p.occupied,
          arrears: p.arrears,
          vacant: p.vacant,
        })),
      )
      setDepositsHeld(Number(res.depositsHeld) || 0)
      setDepositsHeldCount(Number(res.depositsHeldCount) || 0)
      setDepositsRefunded(Number(res.depositsRefunded) || 0)
      setDepositsRefundedCount(Number(res.depositsRefundedCount) || 0)
      setRecentRefunds(
        (res.recentRefunds ?? []).map((r) => ({
          id: r.id,
          propertyId: r.propertyId,
          unitId: r.unitId,
          unitNumber: r.unitNumber ?? null,
          amount: r.amount,
          note: r.note,
          createdAt: r.createdAt,
          createdBy: r.createdBy,
        })),
      )
    } catch {
      if (!opts?.silent) {
        setRentBookSeries([])
        setDepositsHeld(0)
        setDepositsHeldCount(0)
        setDepositsRefunded(0)
        setDepositsRefundedCount(0)
        setRecentRefunds([])
      }
    } finally {
      if (!opts?.silent) setBookPeriodLoading(false)
    }
  }, [bookPeriod])

  /** Refresh portfolio money + units without flashing loaders. */
  const refreshLive = useCallback(async () => {
    await Promise.all([
      loadDashboard({ silent: true }),
      loadAllDashboards(),
      loadRentBook({ silent: true }),
    ])
  }, [loadDashboard, loadAllDashboards, loadRentBook])

  useEffect(() => {
    void loadDashboard()
  }, [loadDashboard])

  useEffect(() => {
    void loadAllDashboards()
  }, [loadAllDashboards])

  useEffect(() => {
    void loadRentBook()
  }, [loadRentBook])

  // Auto-update cards / tabs while the dashboard is open (no manual refresh).
  useEffect(() => {
    if (portfolio.length === 0) return
    const tick = () => {
      if (document.hidden) return
      void refreshLive()
    }
    const id = window.setInterval(tick, 12_000)
    const onFocus = () => void refreshLive()
    const onVis = () => { if (!document.hidden) void refreshLive() }
    window.addEventListener('focus', onFocus)
    document.addEventListener('visibilitychange', onVis)
    return () => {
      window.clearInterval(id)
      window.removeEventListener('focus', onFocus)
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [portfolio.length, refreshLive])

  // Keep the Queries sidebar badge up to date even when that tab isn't open.
  useEffect(() => {
    if (portfolio.length === 0) {
      setMaintenanceOpenCount(0)
      return
    }
    let cancelled = false
    const refreshBadge = () => {
      if (cancelled || document.hidden) return
      Promise.all(
        portfolio.map((p) =>
          rentDashboardApi.listMaintenance(p.propertyId)
            .then((items) => items)
            .catch(() => [] as MaintenanceRequest[]),
        ),
      ).then((lists) => {
        if (cancelled) return
        setMaintenanceOpenCount(
          lists.reduce((sum, items) => sum + items.filter((r) => isOpenMaintenance(r.status)).length, 0),
        )
      })
    }
    refreshBadge()
    const intervalId = window.setInterval(refreshBadge, 10_000)
    const onVisible = () => {
      if (!document.hidden) refreshBadge()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      cancelled = true
      window.clearInterval(intervalId)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [portfolio])

  function handleCreatedProperty(property: RentProperty) {
    setShowAdd(false)
    // Reload portfolio and select the new property
    rentDashboardApi
      .getPortfolio()
      .then((portf) => {
        setPortfolio(portf)
        setActivePropId(property.id)
        setSidebarTab('overview')
      })
      .catch(() => {})
  }

  function handleLogout() {
    sessionStorage.removeItem('scanny-rent-authenticated')
    sessionStorage.removeItem('scanny-rent-login-intent')
    if (onLogout) {
      onLogout()
    } else {
      // Fallback: end SSO session and return to public landing.
      void logoutRentManager(window.location.origin + '/')
    }
  }

  // ── Tab data — computed at component level so hooks are always called ─────
  // Use allDashboards when loaded; fall back to single dashboard; empty array when nothing yet.
  const tabDashboards = allDashboards.length > 0 ? allDashboards : (dashboard ? [dashboard] : [])

  const tenantRows = tabDashboards.flatMap((pd) =>
    pd.units.filter((r) => r.unit.activeTenant != null)
      .map((r) => ({ ...r, propertyName: pd.property.name, currency: pd.property.currency }))
  )

  const rentStatusOrder = ['OVERDUE', 'UNPAID', 'PARTIAL', 'PAID', 'WAIVED', 'NONE']
  // Occupied units always show — missing currentCharge = not billed yet for this period.
  const rentRows = tabDashboards.flatMap((pd) =>
    pd.units
      .filter((r) => r.unit.activeTenant != null)
      .map((r) => ({
        ...r,
        propertyId: pd.property.id,
        propertyName: pd.property.name,
        currency: pd.property.currency,
      }))
  ).sort((a, b) => {
    // Occupied with no period charge = already paid at assignment.
    const sa = a.currentCharge?.status ?? 'PAID'
    const sb = b.currentCharge?.status ?? 'PAID'
    return rentStatusOrder.indexOf(sa) - rentStatusOrder.indexOf(sb)
  })

  const leaseRows = tabDashboards.flatMap((pd) =>
    pd.units.filter((r) => r.unit.activeTenant != null).map((r) => {
      const t = r.unit.activeTenant!
      const daysLeft = t.leaseEnd ? Math.ceil((new Date(t.leaseEnd).getTime() - Date.now()) / 86400000) : null
      return { unit: r.unit, tenant: t, daysLeft, propertyName: pd.property.name, propertyId: pd.property.id }
    })
  ).sort((a, b) => {
    if (a.daysLeft === null && b.daysLeft === null) return 0
    if (a.daysLeft === null) return 1
    if (b.daysLeft === null) return -1
    return a.daysLeft - b.daysLeft
  })

  const tenantPg = usePagination(tenantRows, { initialPageSize: 10, resetKey: tabDashboards.length })
  const rentPg = usePagination(rentRows, { initialPageSize: 10, resetKey: tabDashboards.length })

  const overdueQueueItems = tabDashboards.flatMap((pd) =>
    pd.units
      .filter(
        (r) =>
          r.currentCharge &&
          (r.currentCharge.status === 'OVERDUE' || r.currentCharge.status === 'UNPAID') &&
          r.unit.activeTenant,
      )
      .map((r) => ({
        ...r,
        propId: pd.property.id,
        propName: pd.property.name,
        propCur: pd.property.currency,
      })),
  )
  const leaseExpiryQueueItems = tabDashboards.flatMap((pd) =>
    pd.units
      .filter((r) => {
        const t = r.unit.activeTenant
        if (!t || !t.leaseEnd) return false
        const dleft = daysUntil(t.leaseEnd)
        return dleft != null && dleft >= 0 && dleft <= 60
      })
      .map((r) => ({
        ...r,
        propId: pd.property.id,
        propName: pd.property.name,
        propCur: pd.property.currency,
      })),
  )
  const overdueQueuePg = usePagination(overdueQueueItems, { initialPageSize: 10, resetKey: tabDashboards.length })
  const leaseExpiryQueuePg = usePagination(leaseExpiryQueueItems, { initialPageSize: 10, resetKey: tabDashboards.length })

  const propertyOptions = (portfolio.length > 0
    ? portfolio.map((p) => ({ id: p.propertyId, name: p.propertyName }))
    : tabDashboards.map((pd) => ({ id: pd.property.id, name: pd.property.name })))

  // What this login can see — union of granted section permissions (admin-style).
  const myPerms = useMemo(
    () =>
      unionPermissionsFromPortfolio(
        portfolio.length > 0
          ? portfolio
          : [{ role: 'OWNER_MANAGER', permissions: undefined }],
      ),
    [portfolio],
  )

  const allNavItems: { key: SidebarTab; label: string; icon: typeof LayoutGrid | null; badge?: number }[] = [
    { key: 'overview', label: 'Overview', icon: LayoutGrid },
    { key: 'units', label: 'Properties', icon: Building2, badge: portfolio.length },
    { key: 'tenants', label: 'Tenants', icon: Users },
    { key: 'rent', label: 'Rent', icon: Wallet },
    { key: 'maintenance', label: 'Queries', icon: MessageCircleQuestion, badge: maintenanceOpenCount },
    { key: 'leases', label: 'Leases', icon: FileText },
    { key: 'reports', label: 'Reports', icon: BarChart3 },
    { key: 'accounting', label: 'Accounting', icon: Landmark },
    { key: 'staff', label: 'Staff & roles', icon: Shield },
    { key: 'collections', label: 'Collections', icon: AlertTriangle },
    { key: 'config', label: 'Config', icon: SlidersHorizontal },
  ]
  const navItems = allNavItems.filter((item) => canSeeTab(myPerms, item.key))

  useEffect(() => {
    if (canSeeTab(myPerms, sidebarTab)) return
    const order: SidebarTab[] = [
      'overview', 'units', 'tenants', 'rent', 'maintenance', 'leases',
      'reports', 'accounting', 'staff', 'collections', 'config',
    ]
    const fallback = order.find((tab) => canSeeTab(myPerms, tab))
    if (fallback) setSidebarTab(fallback)
  }, [myPerms, sidebarTab])

  // ── Sidebar ──────────────────────────────────────────────────────────────

  const collapsed = sidebarCollapsed

  const sidebarContent = (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      {/* Koddly brand + collapse toggle */}
      <div
        style={{
          padding: collapsed ? '14px 8px 0' : '18px 18px 0',
          borderBottom: '1px solid var(--sidebar-border)',
          paddingBottom: 14,
          display: 'flex',
          flexDirection: collapsed ? 'column' : 'row',
          alignItems: 'center',
          gap: collapsed ? 8 : 9,
        }}
      >
        <img src="/koddlylogo3.png" alt="Koddly" width={26} height={26} style={{ borderRadius: 6, flexShrink: 0 }} />
        {!collapsed && (
          <div style={{ flex: 1, minWidth: 0 }}>
            <strong style={{ fontSize: 15, fontWeight: 800, color: 'var(--sidebar-foreground)', display: 'block', lineHeight: 1.2 }}>Koddly</strong>
            <span style={{ fontSize: 10, fontWeight: 500, color: 'var(--muted-foreground)', display: 'block' }}>Rent Collection</span>
          </div>
        )}
        <button
          type="button"
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          onClick={() => setSidebarCollapsed((c) => !c)}
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: 28,
            height: 28,
            borderRadius: 7,
            border: '1px solid var(--sidebar-border)',
            background: 'var(--sidebar-accent)',
            color: 'var(--sidebar-foreground)',
            cursor: 'pointer',
            fontFamily: 'inherit',
            flexShrink: 0,
          }}
        >
          {collapsed ? <ChevronRight size={15} strokeWidth={1.15} /> : <ChevronLeft size={15} strokeWidth={1.15} />}
        </button>
      </div>
      {/* Nav */}
      <nav className="rent-side-nav" style={{ flex: 1, padding: collapsed ? '4px 4px' : '4px 12px', display: 'flex', flexDirection: 'column', gap: 2 }}>
        {navItems.map((item) => {
          const active = sidebarTab === item.key
          const Icon = item.icon
          return (
            <button
              key={item.key}
              type="button"
              title={collapsed ? item.label : undefined}
              onClick={() => {
                setSidebarTab(item.key)
                setSelectedProperty(null)
                setMobileNavOpen(false)
                setMatrixFullscreen(false)
                setSinglePropertyView(null)
              }}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: collapsed ? 'center' : 'flex-start',
                gap: collapsed ? 0 : 10,
                padding: collapsed ? '10px 0' : '10px 12px',
                borderRadius: 9,
                fontSize: 14,
                fontWeight: active ? 700 : 500,
                border: 'none',
                background: active ? 'var(--sidebar-accent)' : 'transparent',
                color: active ? 'var(--sidebar-primary)' : 'var(--sidebar-foreground)',
                cursor: 'pointer',
                fontFamily: 'inherit',
                textAlign: 'left',
              }}
            >
              {Icon ? <Icon size={17} strokeWidth={1.15} /> : <span style={{ width: 17, display: 'inline-block' }} />}
              {!collapsed && <span style={{ flex: 1 }}>{item.label}</span>}
              {!collapsed && item.badge != null && item.badge > 0 && (
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 700,
                    padding: '1px 7px',
                    borderRadius: 10,
                    background: active ? 'var(--sidebar-primary)' : 'var(--sidebar-accent)',
                    color: active ? 'var(--sidebar-primary-foreground)' : 'var(--muted-foreground)',
                  }}
                >
                  {item.badge}
                </span>
              )}
              {!collapsed && active && <ChevronRight size={15} strokeWidth={1.15} />}
            </button>
          )
        })}
      </nav>

      {/* Account + logout */}
      <div style={{ borderTop: '1px solid var(--sidebar-border)', padding: collapsed ? '12px 4px' : '14px 18px' }}>
        <div style={{ display: 'flex', flexDirection: collapsed ? 'column' : 'row', alignItems: 'center', gap: collapsed ? 8 : 10, marginBottom: 10 }}>
          <div
            style={{
              width: 34,
              height: 34,
              borderRadius: '50%',
              background: 'var(--sidebar-accent)',
              color: 'var(--sidebar-primary)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontWeight: 800,
              fontSize: 14,
              flexShrink: 0,
            }}
          >
            {(account?.name ?? '?').charAt(0).toUpperCase()}
          </div>
          {!collapsed && (
            <div style={{ minWidth: 0, flex: 1 }}>
              <p style={{ margin: 0, fontSize: 13, fontWeight: 700, color: 'var(--sidebar-foreground)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {account?.name ?? 'Account'}
              </p>
              <p style={{ margin: 0, fontSize: 11, color: 'var(--muted-foreground)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {account?.email ?? ''}
              </p>
            </div>
          )}
        </div>
        {/* Theme + Logout — combined split button */}
        <div style={{ display: 'flex', flexDirection: collapsed ? 'column' : 'row', borderRadius: 9, border: '1.5px solid var(--sidebar-border)', overflow: 'hidden' }}>
          <button
            type="button"
            title={darkMode ? 'Switch to light mode (D)' : 'Switch to dark mode (D)'}
            onClick={() => setDarkMode((prev) => { persistDarkMode(!prev); return !prev })}
            style={{
              flex: 1,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: collapsed ? 0 : 7,
              padding: '14px 0',
              background: darkMode ? 'var(--sidebar-accent)' : 'transparent',
              color: 'var(--sidebar-foreground)',
              border: 'none',
              borderRight: collapsed ? 'none' : '1px solid var(--sidebar-border)',
              borderBottom: collapsed ? '1px solid var(--sidebar-border)' : 'none',
              cursor: 'pointer',
              fontFamily: 'inherit',
              fontSize: 13,
              fontWeight: 700,
            }}
          >
            {darkMode ? <Sun size={17} strokeWidth={1.15} /> : <Moon size={17} strokeWidth={1.15} />}
            {!collapsed && (darkMode ? ' Light' : ' Dark')}
          </button>
          <button
            type="button"
            title={collapsed ? 'Log out' : undefined}
            onClick={() => setShowLogoutConfirm(true)}
            style={{
              flex: 1,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: collapsed ? 0 : 7,
              padding: '14px 0',
              background: 'transparent',
              color: 'var(--sidebar-foreground)',
              border: 'none',
              cursor: 'pointer',
              fontFamily: 'inherit',
              fontSize: 13,
              fontWeight: 700,
            }}
          >
            <LogOut size={15} strokeWidth={1.15} />{!collapsed && ' Log out'}
          </button>
        </div>
      </div>
    </div>
  )

  // ── Overview rendering ──────────────────────────────────────────────────

  function renderOverview() {
    // ── Full page views for "View All" ──
    if (viewAllLocations) {
      const allD = allDashboards.length > 0 ? allDashboards : (dashboard ? [dashboard] : [])
      return (
        <div>
          <button type="button" onClick={() => setViewAllLocations(false)} className="scanny-back" style={{ marginBottom: 16 }}>
            ← Back to Overview
          </button>
          <div style={{ marginBottom: 20 }}>
            <h1 style={{ margin: 0, fontSize: 22, fontWeight: 800 }}>All Properties</h1>
            <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--muted-foreground)' }}>{allD.length} properties in your portfolio</p>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: 16 }}>
            {allD.map((pd) => {
              const propOccPct = pd.totalUnits > 0 ? Math.round((pd.occupiedUnits / pd.totalUnits) * 100) : 0
              return (
                <div key={pd.property.id} style={{ padding: '20px', border: '1px solid var(--border)', borderRadius: 12, background: 'var(--card)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                    <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>{pd.property.name}</h3>
                    <span style={{ fontSize: 14, fontWeight: 700, color: propOccPct >= 90 ? 'var(--primary)' : 'var(--muted-foreground)' }}>
                      {propOccPct}%
                    </span>
                  </div>
                  <p style={{ margin: '0 0 12px', fontSize: 12, color: 'var(--muted-foreground)' }}>
                    {[pd.property.address, pd.property.city].filter(Boolean).join(', ') || 'No address'}
                  </p>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 8 }}>
                    <span style={{ color: 'var(--muted-foreground)' }}>{pd.occupiedUnits}/{pd.totalUnits} Units</span>
                    <span style={{ color: 'var(--muted-foreground)' }}>{propOccPct}% occupied</span>
                  </div>
                  <div style={{ height: 6, borderRadius: 99, background: 'var(--border)', overflow: 'hidden', marginBottom: 12 }}>
                    <div style={{ height: '100%', width: `${propOccPct}%`, background: 'var(--primary)', borderRadius: 99 }} />
                  </div>
                  <button
                    type="button"
                    onClick={() => { 
                      setViewAllLocations(false)
                      setSidebarTab('units')
                      setSelectedProperty({
                        id: pd.property.id,
                        role: portfolio.find((p) => p.propertyId === pd.property.id)?.role ?? 'OWNER_MANAGER',
                      })
                    }}
                    style={{ ...btnPrimaryStyle, width: '100%', padding: '8px 16px', fontSize: 13 }}
                  >
                    View Details
                  </button>
                </div>
              )
            })}
          </div>
        </div>
      )
    }

    if (viewAllDispatch) {
      return (
        <div>
          <button type="button" onClick={() => setViewAllDispatch(false)} className="scanny-back" style={{ marginBottom: 16 }}>
            ← Back to Overview
          </button>
          <div style={{ marginBottom: 20 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
              <AlertTriangle size={22} color="oklch(0.55 0.18 30)" />
              <h1 style={{ margin: 0, fontSize: 22, fontWeight: 800 }}>Urgent Dispatch Queue</h1>
            </div>
            <p style={{ margin: 0, fontSize: 13, color: 'var(--muted-foreground)' }}>{overdueQueueItems.length} overdue payments requiring attention</p>
          </div>
          {overdueQueueItems.length === 0 ? (
            <div style={{ padding: '32px 20px', textAlign: 'center', border: '1px solid var(--border)', borderRadius: 12, background: 'var(--card)' }}>
              <CheckCircle2 size={28} style={{ color: 'var(--primary)', marginBottom: 8 }} />
              <p style={{ margin: 0, fontSize: 14, fontWeight: 600 }}>All clear — no action needed!</p>
            </div>
          ) : (
            <>
            <div className="overflow-hidden rounded-xl border border-border bg-card">
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent border-b border-border">
                    <TableHead className="pl-5 text-[10px] font-medium tracking-widest text-muted-foreground uppercase">Tenant</TableHead>
                    <TableHead className="text-[10px] font-medium tracking-widest text-muted-foreground uppercase">Unit</TableHead>
                    <TableHead className="text-[10px] font-medium tracking-widest text-muted-foreground uppercase">Property</TableHead>
                    <TableHead className="text-[10px] font-medium tracking-widest text-muted-foreground uppercase">Overdue</TableHead>
                    <TableHead className="text-right text-[10px] font-medium tracking-widest text-muted-foreground uppercase">Owed</TableHead>
                    <TableHead className="text-[10px] font-medium tracking-widest text-muted-foreground uppercase">Status</TableHead>
                    <TableHead className="pr-5 text-right text-[10px] font-medium tracking-widest text-muted-foreground uppercase">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {overdueQueuePg.pageItems.map((row) => {
                    const d = row.currentCharge?.dueDate ? daysUntil(row.currentCharge.dueDate) : null
                    const track = dispatchTrack[row.unit.id]
                    return (
                      <TableRow key={`ov-${row.unit.id}`} className="border-b border-border hover:bg-muted/40">
                        <TableCell className="pl-5 py-2.5 text-sm font-medium text-foreground">{row.unit.activeTenant?.name}</TableCell>
                        <TableCell className="text-sm text-foreground">{row.unit.unitNumber}</TableCell>
                        <TableCell className="text-sm text-muted-foreground">{row.propName}</TableCell>
                        <TableCell className="text-sm text-foreground">{d != null ? `${Math.abs(d)} day${Math.abs(d) === 1 ? '' : 's'}` : '—'}</TableCell>
                        <TableCell className="text-right text-sm font-semibold font-mono" style={{ color: '#dc2626' }}>
                          {money(row.currentCharge!.outstandingAmount, row.propCur)}
                        </TableCell>
                        <TableCell>
                          {track ? <DispatchStatusChip status={track.status} /> : <span className="text-xs text-muted-foreground">Not notified</span>}
                        </TableCell>
                        <TableCell className="pr-5 text-right">
                          <button
                            type="button"
                            disabled={notifyingUnitId === row.unit.id}
                            onClick={() => void notifyTenant(row)}
                            style={{
                              ...btnPrimaryStyle,
                              fontSize: 12,
                              padding: '5px 12px',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 6,
                              opacity: notifyingUnitId === row.unit.id ? 0.7 : 1,
                            }}
                          >
                            <Megaphone size={13} />
                            {notifyingUnitId === row.unit.id ? 'Sending…' : track ? 'Notify Again' : 'Notify'}
                          </button>
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
              <PaginationBar pagination={overdueQueuePg} hideWhenEmpty={false} />
            </div>
            </>
          )}
        </div>
      )
    }

    if (viewAllLeases) {
      return (
        <div>
          <button type="button" onClick={() => setViewAllLeases(false)} className="scanny-back" style={{ marginBottom: 16 }}>
            ← Back to Overview
          </button>
          <div style={{ marginBottom: 20 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
              <CalendarDays size={22} color="var(--primary)" />
              <h1 style={{ margin: 0, fontSize: 22, fontWeight: 800 }}>Lease Expiration Pipeline</h1>
            </div>
            <p style={{ margin: 0, fontSize: 13, color: 'var(--muted-foreground)' }}>
              {leaseExpiryQueueItems.length} leases expiring in the next 60 days
            </p>
          </div>
          {leaseExpiryQueueItems.length === 0 ? (
            <div style={{ padding: '60px 20px', textAlign: 'center', border: '1px solid var(--border)', borderRadius: 12, background: 'var(--card)' }}>
              <CheckCircle2 size={48} style={{ color: 'var(--primary)', marginBottom: 16 }} />
              <p style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>No leases expiring soon</p>
            </div>
          ) : (
            <>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {leaseExpiryQueuePg.pageItems.map((row) => {
                const days = daysUntil(row.unit.activeTenant!.leaseEnd)!
                const isUrgent = days <= 14
                return (
                  <div key={row.unit.id} style={{ padding: '20px 24px', border: '1px solid var(--border)', borderRadius: 12, background: 'var(--card)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16 }}>
                    <div style={{ flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
                        <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>{row.unit.unitNumber}</h3>
                        <span style={{ fontSize: 13, color: 'var(--muted-foreground)' }}>·</span>
                        <span style={{ fontSize: 15, fontWeight: 600 }}>{row.unit.activeTenant!.name}</span>
                      </div>
                      <p style={{ margin: '0 0 4px', fontSize: 12, color: 'var(--muted-foreground)' }}>{row.propName}</p>
                      <p style={{ margin: 0, fontSize: 12, color: 'var(--muted-foreground)' }}>
                        Lease ends: {row.unit.activeTenant!.leaseEnd ? new Date(row.unit.activeTenant!.leaseEnd).toLocaleDateString() : '—'}
                      </p>
                    </div>
                    <div style={{ textAlign: 'center' }}>
                      <p style={{ margin: 0, fontSize: 32, fontWeight: 800, lineHeight: 1, color: isUrgent ? 'oklch(0.55 0.18 30)' : 'var(--foreground)' }}>
                        {days}
                      </p>
                      <p style={{ margin: '4px 0 0', fontSize: 11, fontWeight: 600, color: 'var(--muted-foreground)' }}>
                        {isUrgent ? 'URGENT' : 'DAYS LEFT'}
                      </p>
                    </div>
                    <div style={{ display: 'flex', gap: 8, flexDirection: 'column' }}>
                      <button
                        type="button"
                        disabled={notifyingUnitId === row.unit.id}
                        onClick={() => void notifyLeaseExpiry(row)}
                        style={{
                          ...btnPrimaryStyle,
                          fontSize: 12,
                          padding: '6px 16px',
                          whiteSpace: 'nowrap',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 6,
                          opacity: notifyingUnitId === row.unit.id ? 0.7 : 1,
                        }}
                      >
                        <Megaphone size={14} />
                        {notifyingUnitId === row.unit.id
                          ? 'Sending…'
                          : notifyFlash === row.unit.id
                            ? 'Notified'
                            : 'Notify'}
                      </button>
                      <button type="button" style={{ ...btnSecondaryStyle, fontSize: 12, padding: '6px 16px', whiteSpace: 'nowrap' }}>Renewing</button>
                      <button type="button" style={{ ...btnSecondaryStyle, fontSize: 12, padding: '6px 16px', whiteSpace: 'nowrap' }}>Vacating</button>
                    </div>
                  </div>
                )
              })}
            </div>
            <PaginationBar pagination={leaseExpiryQueuePg} hideWhenEmpty={false} />
            </>
          )}
        </div>
      )
    }

    // ── Normal overview page ──
    if (loading) return (
      <CenteredDanceLoader label="Loading your portfolio…" size={100} />
    )
    if (error && !dashboard) return <p className="scanny-error" style={{ padding: 20 }}>{error}</p>
    if (!activePropId || portfolio.length === 0) {
      return (
        <div style={{ padding: '40px 20px', textAlign: 'center' }}>
          <Building2 size={36} style={{ opacity: 0.3, marginBottom: 12 }} />
          <p style={{ marginTop: 0, fontSize: 15 }}>No properties yet.</p>
          <button type="button" onClick={() => setShowAdd(true)} style={{ ...btnPrimaryStyle, marginTop: 16 }}>
            <Plus size={16} /> Add property
          </button>
        </div>
      )
    }
    if (dashLoading && !dashboard) return (
      <CenteredDanceLoader label="Loading overview…" size={100} />
    )
    if (!dashboard) return <div style={{ padding: 40, textAlign: 'center', color: 'var(--muted-foreground)' }}>No data.</div>

    const d = dashboard
    const currency = d.property.currency
    const allD = allDashboards.length > 0 ? allDashboards : [d]
    const totalUnitsAll = allD.reduce((s, pd) => s + pd.totalUnits, 0)
    const occupiedUnitsAll = allD.reduce((s, pd) => s + pd.occupiedUnits, 0)
    const vacantAll = totalUnitsAll - occupiedUnitsAll
    const occupancyPct = totalUnitsAll > 0 ? Math.round((occupiedUnitsAll / totalUnitsAll) * 100) : 0
    // Selected-month totals from rent-book (ends at bookPeriod) + period-scoped dashboards.
    const bookEnd =
      rentBookSeries.find((p) => p.period === bookPeriod)
      ?? (rentBookSeries.length > 0 ? rentBookSeries[rentBookSeries.length - 1] : null)
    const billedFromCharges = allD.reduce(
      (s, pd) => s + pd.units.reduce((a, r) => a + (r.currentCharge?.amount || 0), 0),
      0,
    )
    const periodCollected = allD.reduce(
      (s, pd) => s + (pd.totalCollectedThisPeriod || 0),
      0,
    )
    const listedAll = allD.reduce(
      (s, pd) => s + pd.units.reduce((a, r) => a + (r.unit.monthlyAmount || 0), 0),
      0,
    )
    // Period billed (charges) — prefer rent-book end point so month flips change the hero.
    const allUnitsRent =
      bookEnd && bookEnd.allUnits > 0
        ? bookEnd.allUnits
        : (billedFromCharges > 0 ? billedFromCharges : listedAll)
    // Period cash collected (paidAt in month) — not static listed lease rent.
    const moneyInTotal =
      bookEnd && bookEnd.occupied > 0
        ? bookEnd.occupied
        : periodCollected
    const depositTotal = depositsHeld
    const vacantRentBook =
      bookEnd?.vacant != null
        ? bookEnd.vacant
        : Math.max(0, allUnitsRent - moneyInTotal)
    const avgUnitRent = totalUnitsAll > 0 ? Math.round(allUnitsRent / totalUnitsAll) : 0
    const overdueAmount =
      (bookEnd?.arrears && bookEnd.arrears > 0)
        ? bookEnd.arrears
        : allD.reduce(
            (s, pd) =>
              s +
              pd.units.reduce(
                (a, r) => a + (r.currentCharge?.status === 'OVERDUE' ? r.currentCharge.outstandingAmount || 0 : 0),
                0,
              ),
            0,
          )
    const overdueTenantCount = allD.reduce((s, pd) => s + pd.units.filter((r) => r.currentCharge?.status === 'OVERDUE').length, 0)
    const unpaidOpenCount = allD.reduce(
      (s, pd) => s + pd.units.filter((r) => r.currentCharge?.status === 'UNPAID' || r.currentCharge?.status === 'PARTIAL').length,
      0,
    )
    const overdueItems = allD.flatMap((pd) =>
      pd.units.filter((r) => r.currentCharge && (r.currentCharge.status === 'OVERDUE' || r.currentCharge.status === 'UNPAID') && r.unit.activeTenant)
        .map((r) => ({ ...r, propId: pd.property.id, propName: pd.property.name, propCur: pd.property.currency }))
    )
    const leaseExpiryItems = allD.flatMap((pd) =>
      pd.units.filter((r) => {
        const t = r.unit.activeTenant; if (!t || !t.leaseEnd) return false
        const days = daysUntil(t.leaseEnd); return days != null && days >= 0 && days <= 60
      }).map((r) => ({ ...r, propId: pd.property.id, propName: pd.property.name, propCur: pd.property.currency }))
    )
    const attentionCount = overdueItems.length
    const dashboardsToSearch = allDashboards.length > 0 ? allDashboards : [d]
    const selectedDash = dashboardsToSearch.find((pd) => pd.units.some((r) => r.unit.id === selectedUnitId)) ?? null
    const selectedRow = selectedDash?.units.find((r) => r.unit.id === selectedUnitId) ?? null

    function tileStatus(row: import('./types').UnitDashboardRow): 'paid' | 'partial' | 'late' | 'vacant' | 'ok' {
      if (!row.unit.activeTenant) return 'vacant'
      const s = row.currentCharge?.status
      if (s === 'OVERDUE' || s === 'UNPAID') return 'late'
      if (s === 'PARTIAL') return 'partial'
      if (s === 'PAID' || s === 'WAIVED') return 'paid'
      return 'ok'
    }

    const tileStyles: Record<string, { bg: string; fg: string; border: string; tag?: string; tagBg?: string; tagFg?: string }> = {
      paid:    { bg: 'var(--primary)', fg: 'var(--primary-foreground)', border: 'transparent' },
      // Half paid (green) / half outstanding (orange)
      partial: {
        bg: 'linear-gradient(90deg, #059669 50%, #d97706 50%)',
        fg: '#fff',
        border: 'transparent',
        tag: 'PARTIAL',
        tagBg: 'rgba(0,0,0,0.35)',
        tagFg: '#fff',
      },
      late:    { bg: 'oklch(0.55 0.18 30)', fg: '#fff', border: 'transparent', tag: 'LATE', tagBg: '#dc2626', tagFg: '#fff' },
      vacant:  { bg: 'var(--muted)', fg: 'var(--muted-foreground)', border: 'var(--border)', tag: 'VACANT', tagBg: 'var(--muted)', tagFg: 'var(--muted-foreground)' },
      ok:      { bg: 'var(--primary)', fg: 'var(--primary-foreground)', border: 'transparent' },
    }

    // ── Matrix helpers (shared by the inline card and the fullscreen overlay) ──

    function matchesMatrixQuery(row: UnitDashboardRow, propertyName: string, propertyCity: string) {
      const q = matrixSearch.trim().toLowerCase()
      if (!q) return true
      const unitNum = row.unit.unitNumber.toLowerCase()
      const tenant = row.unit.activeTenant?.name?.toLowerCase() ?? ''
      const phone = row.unit.activeTenant?.phone?.toLowerCase() ?? ''
      return (
        unitNum.includes(q) ||
        tenant.includes(q) ||
        phone.includes(q) ||
        propertyName.toLowerCase().includes(q) ||
        (propertyCity || '').toLowerCase().includes(q)
      )
    }

    function filterMatrixUnits(propDash: PropertyDashboard): UnitDashboardRow[] {
      const propName = propDash.property.name
      const propCity = propDash.property.city || ''
      const q = matrixSearch.trim().toLowerCase()
      const propertyHit = !!q && (
        propName.toLowerCase().includes(q) ||
        propCity.toLowerCase().includes(q)
      )
      return propDash.units.filter((row) => {
        if (matrixFilter === 'vacant' && row.unit.activeTenant) return false
        if (matrixFilter === 'occupied' && !row.unit.activeTenant) return false
        if (!q) return true
        // Property name/city match → keep units that pass occupancy filter
        if (propertyHit) return true
        return matchesMatrixQuery(row, propName, propCity)
      })
    }

    function openAssignTenant(propDash: PropertyDashboard, unit: RentUnit) {
      setOverviewAddTenant({
        propertyId: propDash.property.id,
        unit,
        currency: propDash.property.currency,
      })
    }

    function renderUnitTileButton(
      propDash: PropertyDashboard,
      row: UnitDashboardRow,
      wide: boolean,
    ) {
      const status = tileStatus(row)
      const ts = tileStyles[status]
      const isSelected = selectedUnitId === row.unit.id
      const isVacant = !row.unit.activeTenant
      return (
        <button
          key={row.unit.id}
          type="button"
          aria-label={
            isVacant
              ? `Unit ${row.unit.unitNumber}, vacant — add tenant`
              : status === 'partial'
                ? `Unit ${row.unit.unitNumber}, partially paid — ${row.unit.activeTenant?.name ?? 'occupied'}`
                : `Unit ${row.unit.unitNumber}, ${row.unit.activeTenant?.name ?? 'occupied'}`
          }
          onClick={(e) => {
            e.stopPropagation()
            if (isVacant) {
              setSelectedUnitId(null)
              openAssignTenant(propDash, row.unit)
              return
            }
            setSelectedUnitId(isSelected ? null : row.unit.id)
          }}
          className={`matrix-unit-tile${isVacant ? ' vacant-unit-pulse' : ''}${status === 'partial' ? ' matrix-unit-partial' : ''}`}
          style={{
            padding: '8px 12px', borderRadius: 8, minWidth: wide ? 96 : 80,
            background: isSelected ? 'var(--sidebar-primary)' : ts.bg,
            color: isSelected ? 'var(--sidebar-primary-foreground)' : ts.fg,
            border: isVacant ? undefined : `1.5px solid ${isSelected ? 'var(--sidebar-primary)' : ts.border}`,
            cursor: 'pointer', fontFamily: 'inherit', textAlign: 'left',
            touchAction: 'manipulation',
            position: 'relative',
            zIndex: 1,
            overflow: 'hidden',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 4, marginBottom: 2 }}>
            <span style={{ fontWeight: 800, fontSize: 13 }}>{row.unit.unitNumber}</span>
            {ts.tag && <span style={{ fontSize: 9, fontWeight: 700, background: ts.tagBg, color: ts.tagFg, borderRadius: 3, padding: '1px 4px' }}>{ts.tag}</span>}
          </div>
          <div style={{ fontSize: 10, opacity: 0.9 }}>
            {row.unit.activeTenant ? money(row.unit.monthlyAmount, propDash.property.currency) : 'Available'}
          </div>
          {row.unit.activeTenant && (
            <div style={{ fontSize: 9, opacity: 0.7, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: wide ? 110 : 90 }}>
              {row.unit.activeTenant.name}
            </div>
          )}
          {status === 'vacant' && (
            <div style={{ fontSize: 9, color: 'var(--primary)', marginTop: 1, fontWeight: 700 }}>+ Add tenant</div>
          )}
        </button>
      )
    }

    function renderUnitTiles(
      propDash: PropertyDashboard,
      units: UnitDashboardRow[],
      wide: boolean,
    ) {
      // Floor-plan layout: group by floor so each row is a tappable corridor of units
      const byFloor = new Map<string, UnitDashboardRow[]>()
      for (const row of units) {
        const floor = (row.unit.floor || 'Other').trim() || 'Other'
        const list = byFloor.get(floor) ?? []
        list.push(row)
        byFloor.set(floor, list)
      }
      const floors = [...byFloor.keys()].sort((a, b) => {
        const na = parseInt(a.replace(/\D/g, ''), 10)
        const nb = parseInt(b.replace(/\D/g, ''), 10)
        if (Number.isFinite(na) && Number.isFinite(nb) && na !== nb) return na - nb
        return a.localeCompare(b)
      })

      if (!wide || floors.length <= 1) {
        return (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: wide ? 12 : 10 }}>
            {units.map((row) => renderUnitTileButton(propDash, row, wide))}
          </div>
        )
      }

      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {floors.map((floor) => {
            const floorUnits = byFloor.get(floor) ?? []
            return (
              <div key={floor}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                  <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--muted-foreground)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                    {floor}
                  </span>
                  <span style={{ flex: 1, height: 1, background: 'var(--border)' }} />
                  <span style={{ fontSize: 10, color: 'var(--muted-foreground)' }}>
                    {floorUnits.length} unit{floorUnits.length !== 1 ? 's' : ''}
                  </span>
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
                  {floorUnits.map((row) => renderUnitTileButton(propDash, row, wide))}
                </div>
              </div>
            )
          })}
        </div>
      )
    }

    function renderMatrixGroups(wide: boolean, paginate: boolean = false) {
      let anyShown = false
      const groups = allD.map((propDash) => {
        const propOccPct = propDash.totalUnits > 0 ? Math.round((propDash.occupiedUnits / propDash.totalUnits) * 100) : 0
        const allUnits = filterMatrixUnits(propDash)
        if (allUnits.length === 0) return null
        anyShown = true

        const header = (
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, flexWrap: 'wrap', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <Building2 size={13} color="var(--muted-foreground)" />
              <span style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                {propDash.property.name}
              </span>
              <span style={{ fontSize: 10, color: 'var(--muted-foreground)' }}>
                · {allUnits.length} shown / {propDash.totalUnits} unit{propDash.totalUnits !== 1 ? 's' : ''}
              </span>
            </div>
            <span style={{ fontSize: 10, fontWeight: 700, color: propOccPct >= 80 ? 'var(--primary)' : 'oklch(0.55 0.18 30)' }}>{propOccPct}% Occupancy</span>
          </div>
        )

        if (!paginate) {
          return (
            <div key={propDash.property.id} className="matrix-property-group">
              {header}
              {renderUnitTiles(propDash, allUnits, wide)}
            </div>
          )
        }

        return (
          <PagedList
            key={propDash.property.id}
            items={allUnits}
            initialPageSize={10}
            resetKey={`${propDash.property.id}:${allUnits.length}:${matrixFilter}:${matrixSearch}`}
          >
            {(pageItems, pagination) => (
              <div className="matrix-property-group">
                {header}
                {renderUnitTiles(propDash, pageItems, wide)}
                <PagedListBar pagination={pagination} />
              </div>
            )}
          </PagedList>
        )
      })
      return (
        <div style={{ padding: '16px 20px', display: 'flex', flexDirection: 'column', gap: 20 }}>
          {groups}
          {!anyShown && (
            <p style={{ margin: 0, padding: '20px 0', textAlign: 'center', fontSize: 13, color: 'var(--muted-foreground)' }}>
              No units match your filters.
            </p>
          )}
        </div>
      )
    }

    function renderSelectedFooter() {
      if (!selectedRow || !selectedDash) return null
      const isVacant = !selectedRow.unit.activeTenant
      const goManage = () => {
        setMatrixFullscreen(false)
        setSidebarTab('units')
        setSelectedProperty({ id: selectedDash.property.id, role: portfolio.find((p) => p.propertyId === selectedDash.property.id)?.role ?? 'OWNER_MANAGER' })
      }
      return (
        <div style={{ padding: '12px 16px', borderTop: '1px solid var(--border)', background: 'var(--muted)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{ width: 30, height: 30, borderRadius: 7, background: 'var(--primary)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Home size={14} color="var(--primary-foreground)" />
            </div>
            <div>
              <p style={{ margin: 0, fontSize: 9, fontWeight: 700, letterSpacing: '0.08em', color: 'var(--muted-foreground)', textTransform: 'uppercase' }}>Selected Unit</p>
              <p style={{ margin: 0, fontSize: 12, fontWeight: 700 }}>{selectedRow.unit.unitNumber} · {selectedDash.property.name}</p>
              {isVacant && (
                <p style={{ margin: '2px 0 0', fontSize: 11, color: 'var(--muted-foreground)' }}>Vacant</p>
              )}
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
            <div>
              <p style={{ margin: 0, fontSize: 9, color: 'var(--muted-foreground)' }}>Monthly rent</p>
              <p style={{ margin: 0, fontSize: 14, fontWeight: 800, color: 'var(--primary)' }}>{money(selectedRow.unit.monthlyAmount, selectedDash.property.currency)}</p>
            </div>
            {selectedRow.unit.activeTenant?.leaseEnd && (
              <div>
                <p style={{ margin: 0, fontSize: 9, color: 'var(--muted-foreground)' }}>Lease expires</p>
                <p style={{ margin: 0, fontSize: 11, fontWeight: 600, color: (daysUntil(selectedRow.unit.activeTenant.leaseEnd) ?? 99) <= 30 ? 'oklch(0.55 0.18 30)' : 'var(--foreground)' }}>
                  {selectedRow.unit.activeTenant.leaseEnd ? `in ${daysUntil(selectedRow.unit.activeTenant.leaseEnd)} days` : '—'}
                </p>
              </div>
            )}
            {isVacant ? (
              <button
                type="button"
                onClick={() => {
                  setSelectedUnitId(null)
                  openAssignTenant(selectedDash, selectedRow.unit)
                }}
                style={{ ...btnPrimaryStyle, fontSize: 11, padding: '5px 12px' }}
              >
                Assign tenant
              </button>
            ) : (
              <>
                <button type="button" onClick={goManage} style={{ ...btnSecondaryStyle, fontSize: 11, padding: '5px 12px' }}>
                  View Lease
                </button>
                <button type="button" onClick={goManage} style={{ ...btnPrimaryStyle, fontSize: 11, padding: '5px 12px' }}>
                  Manage
                </button>
              </>
            )}
          </div>
        </div>
      )
    }

    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>

        {/* ── Top bar ── */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 10 }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <h1 style={{ margin: 0, fontSize: 22, fontWeight: 800, letterSpacing: '-0.02em' }}>Portfolio Overview</h1>
              <span className="scanny-live-badge">LIVE</span>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <button
              type="button"
              aria-label={announcementUnread > 0 ? `${announcementUnread} unread announcements` : 'Announcements'}
              onClick={() => setShowAnnouncements(true)}
              style={{
                ...btnSecondaryStyle,
                fontSize: 12,
                padding: '6px 10px',
                position: 'relative',
                display: 'flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <Bell size={14} />
              {announcementUnread > 0 ? (
                <span
                  style={{
                    position: 'absolute',
                    top: -4,
                    right: -4,
                    minWidth: 16,
                    height: 16,
                    borderRadius: 999,
                    background: 'var(--destructive)',
                    color: '#fff',
                    fontSize: 10,
                    fontWeight: 700,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: '0 4px',
                  }}
                >
                  {announcementUnread > 99 ? '99+' : announcementUnread}
                </span>
              ) : null}
            </button>
            <button type="button" onClick={() => rentDashboardApi.triggerCsvExport(d.property.id)} style={{ ...btnSecondaryStyle, fontSize: 12, padding: '6px 12px', display: 'flex', alignItems: 'center', gap: 6 }}>
              <FileText size={13} /> Export CSV
            </button>
          </div>
        </div>

        {/* ── Stat cards: period-scoped heroes (follow month selector) ── */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
            gap: 12,
            opacity: bookPeriodLoading ? 0.55 : 1,
            transition: 'opacity 0.15s ease',
            pointerEvents: bookPeriodLoading ? 'none' : undefined,
          }}
        >
          <div style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 12, padding: '16px 18px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}>
                  <Building2 size={13} color="var(--muted-foreground)" />
                  <span style={{ fontSize: 10, fontWeight: 700, color: 'var(--muted-foreground)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                    Billed · {bookPeriod}
                  </span>
                </div>
                <p style={{ margin: 0, fontSize: 24, fontWeight: 800, letterSpacing: '-0.02em' }}>{money(allUnitsRent, currency)}</p>
              </div>
              <MiniSparkline values={rentBookSeries.map((p) => p.allUnits)} color="#5ac8fa" />
            </div>
            <div style={{ marginTop: 4 }}>
              <StatRow label="Units" value={`${totalUnitsAll} · ${allD.length} propert${allD.length !== 1 ? 'ies' : 'y'}`} />
              <StatRow label="Uncollected (billed − cash)" value={money(vacantRentBook, currency)} />
              <StatRow label="Avg / unit" value={money(avgUnitRent, currency)} />
              <StatRow label="Occupancy" value={`${occupiedUnitsAll} leased · ${vacantAll} vacant · ${occupancyPct}%`} />
            </div>
          </div>

          <div style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 12, padding: '16px 18px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}>
                  <DollarSign size={13} color="var(--muted-foreground)" />
                  <span style={{ fontSize: 10, fontWeight: 700, color: 'var(--muted-foreground)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                    Collected · {bookPeriod}
                  </span>
                </div>
                <p style={{ margin: 0, fontSize: 24, fontWeight: 800, letterSpacing: '-0.02em', color: 'var(--primary)' }}>{money(moneyInTotal, currency)}</p>
              </div>
              <MiniSparkline values={rentBookSeries.map((p) => p.occupied)} color="#34d399" />
            </div>
            <div style={{ marginTop: 4 }}>
              <StatRow label="Leased units" value={String(occupiedUnitsAll)} />
              <StatRow label="Dashboard cash (same month)" value={money(periodCollected, currency)} />
              <StatRow
                label={`Security held (1 mo × ${depositsHeldCount})`}
                value={money(depositTotal, currency)}
              />
              <div style={{ borderTop: '1px solid var(--border)', padding: '8px 0' }}>
                <button
                  type="button"
                  onClick={() => setRefundsOpen((v) => !v)}
                  disabled={depositsRefunded <= 0 && recentRefunds.length === 0}
                  style={{
                    display: 'flex',
                    width: '100%',
                    justifyContent: 'space-between',
                    alignItems: 'baseline',
                    gap: 12,
                    padding: 0,
                    border: 'none',
                    background: 'none',
                    cursor: depositsRefunded > 0 || recentRefunds.length > 0 ? 'pointer' : 'default',
                    fontSize: 12,
                    fontFamily: 'inherit',
                    color: 'inherit',
                  }}
                >
                  <span style={{ color: 'var(--muted-foreground)' }}>
                    Security refunded
                    {depositsRefundedCount > 0 ? ` · ${depositsRefundedCount}` : ''}
                    {(depositsRefunded > 0 || recentRefunds.length > 0) ? (refundsOpen ? ' ▾' : ' ▸') : ''}
                  </span>
                  <span style={{ fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
                    {money(depositsRefunded, currency)}
                  </span>
                </button>
                {refundsOpen && recentRefunds.length > 0 && (
                  <div style={{ marginTop: 8, display: 'grid', gap: 8 }}>
                    {recentRefunds.map((r) => {
                      const unitLabel =
                        r.unitNumber
                        || allD.flatMap((pd) => pd.units ?? []).find((row) => row.unit.id === r.unitId)?.unit.unitNumber
                        || r.unitId.slice(0, 8)
                      const propName =
                        allD.find((pd) => pd.property.id === r.propertyId)?.property.name
                        ?? 'Property'
                      return (
                        <div
                          key={r.id}
                          style={{
                            padding: '8px 10px',
                            borderRadius: 8,
                            background: 'var(--muted)',
                            display: 'grid',
                            gap: 3,
                            fontSize: 11,
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                            <span style={{ fontWeight: 700 }}>
                              {propName} · Unit {unitLabel}
                            </span>
                            <span style={{ fontWeight: 800, fontVariantNumeric: 'tabular-nums' }}>
                              {money(r.amount, currency)}
                            </span>
                          </div>
                          <span style={{ color: 'var(--muted-foreground)' }}>
                            {r.createdAt
                              ? new Date(r.createdAt).toLocaleDateString(undefined, {
                                  day: 'numeric',
                                  month: 'short',
                                  year: 'numeric',
                                })
                              : '—'}
                            {r.createdBy ? ` · ${r.createdBy}` : ''}
                          </span>
                          {r.note?.trim() && (
                            <span style={{ color: 'var(--muted-foreground)', lineHeight: 1.35 }}>
                              {r.note.trim()}
                            </span>
                          )}
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>

          <div style={{ background: 'var(--card)', border: `1px solid ${overdueAmount > 0 ? 'oklch(0.55 0.18 30 / 0.45)' : 'var(--border)'}`, borderRadius: 12, padding: '16px 18px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}>
                  <AlertTriangle size={13} color={overdueAmount > 0 ? 'oklch(0.55 0.18 30)' : 'var(--muted-foreground)'} />
                  <span style={{ fontSize: 10, fontWeight: 700, color: 'var(--muted-foreground)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Arrears</span>
                </div>
                <p style={{ margin: 0, fontSize: 24, fontWeight: 800, letterSpacing: '-0.02em', color: overdueAmount > 0 ? 'oklch(0.55 0.18 30)' : 'inherit' }}>{money(overdueAmount, currency)}</p>
              </div>
              <MiniSparkline values={rentBookSeries.map((p) => p.arrears)} color="#f07848" />
            </div>
            <div style={{ marginTop: 4 }}>
              <StatRow label="Overdue tenants" value={String(overdueTenantCount)} />
              <StatRow label="Open unpaid" value={String(unpaidOpenCount)} />
            </div>
          </div>
        </div>

        {/* ── Main layout: Rent Roll + Matrix on top, action cards below ── */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>

          {/* LEFT COLUMN */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>

            {/* ── Rent Roll Pie Chart & Unit Floorplan Matrix Row ── */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, alignItems: 'start' }}>
              
              {/* Rent book — month series from BE (portfolio totals, not properties) */}
              <RentRollDonut
                key={bookPeriod}
                series={rentBookSeries}
                currency={currency}
                period={bookPeriod}
                loading={bookPeriodLoading}
                onPeriodChange={setBookPeriod}
              />

            {/* ── Unit Floorplan Matrix ── */}
            <div style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 12, overflow: 'hidden', display: 'flex', flexDirection: 'column', height: '100%' }}>
            {/* Header */}
            <div style={{ padding: '14px 20px', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <div style={{ width: 26, height: 26, borderRadius: 6, background: 'oklch(0.55 0.14 150 / 0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <LayoutGrid size={14} color="var(--primary)" />
                </div>
                <div>
                  <p style={{ margin: 0, fontSize: 13, fontWeight: 700 }}>Unit Floorplan Matrix</p>
                  <p style={{ margin: 0, fontSize: 10, color: 'var(--muted-foreground)' }}>Active telemetry by building and allocation status</p>
                </div>
              </div>
              <button
                type="button"
                title="Open matrix fullscreen"
                aria-label="Open matrix fullscreen"
                onClick={() => setMatrixFullscreen(true)}
                style={{
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  width: 30, height: 30, borderRadius: 7, cursor: 'pointer', fontFamily: 'inherit',
                  border: '1px solid var(--border)', background: 'var(--card)', color: 'var(--foreground)',
                }}
              >
                <Maximize2 size={14} />
              </button>
            </div>

            {/* Property groups — show latest 3 properties, max 6 units each */}
            <div style={{ flex: 1, overflowY: 'auto', padding: '16px 20px' }}>
              {(() => {
                const latestThree = allD.slice(0, 3)
                const OVERVIEW_UNITS_LIMIT = 6
                return latestThree.map((propDash) => {
                  const propOccPct = propDash.totalUnits > 0 ? Math.round((propDash.occupiedUnits / propDash.totalUnits) * 100) : 0
                  const allUnits = propDash.units  // Backend already filtered
                  const displayUnits = allUnits.slice(0, OVERVIEW_UNITS_LIMIT)
                  const hasMore = allUnits.length > OVERVIEW_UNITS_LIMIT
                  
                  return (
                    <div key={propDash.property.id} style={{ marginBottom: 20 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <Building2 size={13} color="var(--muted-foreground)" />
                          <span style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                            {propDash.property.name}
                          </span>
                          <span style={{ fontSize: 10, color: 'var(--muted-foreground)' }}>· {allUnits.length}/{propDash.totalUnits} unit{propDash.totalUnits !== 1 ? 's' : ''}</span>
                        </div>
                        <span style={{ fontSize: 10, fontWeight: 700, color: propOccPct >= 80 ? 'var(--primary)' : 'oklch(0.55 0.18 30)' }}>{propOccPct}% Occupancy</span>
                      </div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                        {displayUnits.map((row) => renderUnitTileButton(propDash, row, false))}
                        {hasMore && (
                          <button
                            type="button"
                            onClick={() => setSinglePropertyView(propDash.property.id)}
                            style={{
                              padding: '8px 12px', borderRadius: 8, minWidth: 80,
                              background: 'var(--muted)',
                              color: 'var(--primary)',
                              border: '1.5px dashed var(--primary)',
                              cursor: 'pointer', fontFamily: 'inherit', textAlign: 'center',
                              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
                              fontWeight: 700, fontSize: 11,
                            }}
                          >
                            <Maximize2 size={12} />
                            +{allUnits.length - OVERVIEW_UNITS_LIMIT} more
                          </button>
                        )}
                      </div>
                    </div>
                  )
                })
              })()}
            </div>

            {/* View All Button Footer */}
            {allD.length > 3 && (
              <div style={{ padding: '12px 20px', borderTop: '1px solid var(--border)' }}>
                <button
                  type="button"
                  onClick={() => setMatrixFullscreen(true)}
                  style={{
                    width: '100%',
                    padding: '10px 16px',
                    borderRadius: 8,
                    fontSize: 13,
                    fontWeight: 700,
                    border: '1.5px solid var(--border)',
                    background: 'var(--card)',
                    color: 'var(--foreground)',
                    cursor: 'pointer',
                    fontFamily: 'inherit',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 8,
                  }}
                >
                  View All Properties ({allD.length})
                  <Maximize2 size={14} />
                </button>
              </div>
            )}

            {/* Selected unit footer bar */}
            {renderSelectedFooter()}
          </div>
          {/* end Unit Floorplan Matrix card */}

            </div>
            {/* end Rent Roll & Matrix row */}

          </div>
          {/* end LEFT COLUMN */}

          {/* ── Bottom row: Location Breakdown, Urgent Dispatch, Lease Pipeline ── */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>

            {/* ── Location Breakdown ── */}
            <div style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 12, overflow: 'hidden' }}>
              <div style={{ padding: '14px 20px', borderBottom: '1px solid var(--border)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Building2 size={14} color="var(--primary)" />
                  <span style={{ fontSize: 14, fontWeight: 700 }}>Location Breakdown</span>
                </div>
                <p style={{ margin: '2px 0 0', fontSize: 10, color: 'var(--muted-foreground)' }}>{allD.length} PROPERTIES</p>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
                {allD.slice(0, 4).map((pd) => {
                  const propOccPct = pd.totalUnits > 0 ? Math.round((pd.occupiedUnits / pd.totalUnits) * 100) : 0
                  return (
                    <button
                      key={pd.property.id}
                      type="button"
                      onClick={() => {
                        setSidebarTab('units')
                        setSelectedProperty({
                          id: pd.property.id,
                          role: portfolio.find((p) => p.propertyId === pd.property.id)?.role ?? 'OWNER_MANAGER',
                        })
                      }}
                      style={{
                        padding: '12px 16px',
                        border: 'none',
                        borderBottom: '1px solid var(--border)',
                        background: 'transparent',
                        cursor: 'pointer',
                        fontFamily: 'inherit',
                        textAlign: 'left',
                        width: '100%',
                        color: 'inherit',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                        <p style={{ margin: 0, fontSize: 13, fontWeight: 700 }}>{pd.property.name}</p>
                        <span style={{ fontSize: 11, fontWeight: 700, color: propOccPct >= 90 ? 'var(--primary)' : 'var(--muted-foreground)' }}>
                          {propOccPct}%
                        </span>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, marginBottom: 4 }}>
                        <span style={{ color: 'var(--muted-foreground)' }}>{pd.occupiedUnits}/{pd.totalUnits} Units ({propOccPct}% occupied)</span>
                      </div>
                      <div style={{ height: 4, borderRadius: 99, background: 'var(--border)', overflow: 'hidden' }}>
                        <div style={{ height: '100%', width: `${propOccPct}%`, background: 'var(--primary)', borderRadius: 99 }} />
                      </div>
                    </button>
                  )
                })}
              </div>
              {allD.length > 4 && (
                <div style={{ padding: '10px 16px', borderTop: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: 11, color: 'var(--muted-foreground)' }}>{allD.length} total properties</span>
                  <button type="button" onClick={() => setViewAllLocations(true)} style={{ ...btnSecondaryStyle, fontSize: 11, padding: '4px 12px' }}>View All →</button>
                </div>
              )}
            </div>

            {/* Urgent Dispatch Queue */}
            <div style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 12, overflow: 'hidden' }}>
              <div style={{ padding: '14px 20px', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <AlertTriangle size={14} color="oklch(0.55 0.18 30)" />
                  <span style={{ fontSize: 14, fontWeight: 700 }}>Urgent Dispatch Queue</span>
                </div>
                {attentionCount > 0 && (
                  <span style={{ fontSize: 10, fontWeight: 700, background: 'oklch(0.55 0.18 30)', color: '#fff', borderRadius: 4, padding: '3px 10px' }}>
                    {attentionCount} Overdue
                  </span>
                )}
              </div>
              {attentionCount === 0 ? (
                <p style={{ padding: '24px 20px', margin: 0, fontSize: 13, color: 'var(--muted-foreground)' }}>All clear — no action needed.</p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
                  {overdueItems.slice(0, 4).map((row) => (
                    <div key={`ov-${row.unit.id}`} style={{ padding: '16px 20px', borderBottom: '1px solid var(--border)' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                        <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#dc2626', flexShrink: 0, display: 'inline-block' }} />
                        <p style={{ margin: 0, fontSize: 14, fontWeight: 700, flex: 1 }}>
                          {row.unit.activeTenant?.name} owes {money(row.currentCharge!.outstandingAmount, row.propCur)}
                        </p>
                        <span style={{ fontSize: 10, fontWeight: 700, background: '#dc2626', color: '#fff', borderRadius: 4, padding: '2px 7px', flexShrink: 0 }}>OVERDUE</span>
                      </div>
                      <p style={{ margin: '0 0 12px', fontSize: 12, color: 'var(--muted-foreground)', paddingLeft: 16 }}>
                        Unit {row.unit.unitNumber} ({row.propName}) · Rent overdue {row.currentCharge?.dueDate ? `${daysUntil(row.currentCharge.dueDate) != null ? Math.abs(daysUntil(row.currentCharge.dueDate)!) : ''} days` : ''}
                      </p>
                      <div style={{ display: 'flex', gap: 8, paddingLeft: 16 }}>
                        <button
                          type="button"
                          disabled={notifyingUnitId === row.unit.id}
                          onClick={() => void notifyTenant(row)}
                          style={{
                            ...btnPrimaryStyle,
                            fontSize: 12,
                            padding: '6px 14px',
                            display: 'flex',
                            alignItems: 'center',
                            gap: 6,
                            opacity: notifyingUnitId === row.unit.id ? 0.7 : 1,
                          }}
                        >
                          <Megaphone size={13} />
                          {notifyingUnitId === row.unit.id
                            ? 'Sending…'
                            : dispatchTrack[row.unit.id]
                              ? 'Notify Again'
                              : 'Notify Tenant'}
                        </button>
                        {dispatchTrack[row.unit.id] && <DispatchStatusChip status={dispatchTrack[row.unit.id].status} />}
                      </div>
                    </div>
                  ))}
                </div>
              )}
              {overdueItems.length > 4 && (
                <div style={{ padding: '10px 16px', borderTop: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: 11, color: 'var(--muted-foreground)' }}>{overdueItems.length} overdue</span>
                  <button type="button" onClick={() => setViewAllDispatch(true)} style={{ ...btnSecondaryStyle, fontSize: 11, padding: '4px 12px' }}>View All →</button>
                </div>
              )}
            </div>

            {/* ── Lease Expiration Pipeline ── */}
            <div style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 12, overflow: 'hidden' }}>
              <div style={{ padding: '14px 20px', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <CalendarDays size={14} color="var(--primary)" />
                  <span style={{ fontSize: 14, fontWeight: 700 }}>Lease Expiration Pipeline</span>
                </div>
                <span style={{ fontSize: 10, color: 'var(--muted-foreground)' }}>NEXT 60 DAYS</span>
              </div>
              <div style={{ maxHeight: 280, overflowY: 'auto' }}>
                {leaseExpiryItems.length === 0 ? (
                  <p style={{ padding: '24px 20px', margin: 0, fontSize: 13, color: 'var(--muted-foreground)' }}>No leases expiring soon.</p>
                ) : (
                  leaseExpiryItems.slice(0, 4).map((row) => {
                    const days = daysUntil(row.unit.activeTenant!.leaseEnd)!
                    const isUrgent = days <= 14
                    return (
                      <div key={row.unit.id} style={{ padding: '12px 16px', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                        <div style={{ flex: 1 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                            <span style={{ fontSize: 12, fontWeight: 800 }}>{row.unit.unitNumber}</span>
                            <span style={{ fontSize: 11, color: 'var(--muted-foreground)' }}>·</span>
                            <span style={{ fontSize: 11, fontWeight: 600 }}>{row.unit.activeTenant!.name}</span>
                          </div>
                          <p style={{ margin: 0, fontSize: 10, color: 'var(--muted-foreground)' }}>{row.propName}</p>
                        </div>
                        <div style={{ textAlign: 'right' }}>
                          <p style={{ margin: 0, fontSize: 16, fontWeight: 800, color: isUrgent ? 'oklch(0.55 0.18 30)' : 'var(--foreground)' }}>
                            {days}d
                          </p>
                          <p style={{ margin: 0, fontSize: 9, color: 'var(--muted-foreground)' }}>{isUrgent ? 'Urgent' : 'Upcoming'}</p>
                        </div>
                        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                          <button
                            type="button"
                            disabled={notifyingUnitId === row.unit.id}
                            onClick={() => void notifyLeaseExpiry(row)}
                            style={{
                              ...btnPrimaryStyle,
                              fontSize: 10,
                              padding: '4px 10px',
                              opacity: notifyingUnitId === row.unit.id ? 0.7 : 1,
                            }}
                          >
                            {notifyingUnitId === row.unit.id
                              ? '…'
                              : notifyFlash === row.unit.id
                                ? 'Sent'
                                : 'Notify'}
                          </button>
                          <button type="button" style={{ ...btnSecondaryStyle, fontSize: 10, padding: '4px 10px' }}>Renewing</button>
                          <button type="button" style={{ ...btnSecondaryStyle, fontSize: 10, padding: '4px 10px' }}>Vacating</button>
                        </div>
                      </div>
                    )
                  })
                )}
              </div>
              {leaseExpiryItems.length > 0 && (
                <div style={{ padding: '10px 16px', borderTop: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: 11, color: 'var(--muted-foreground)' }}>{leaseExpiryItems.length} leases expiring</span>
                  {leaseExpiryItems.length > 4 && (
                    <button type="button" onClick={() => setViewAllLeases(true)} style={{ ...btnSecondaryStyle, fontSize: 11, padding: '4px 12px' }}>View All →</button>
                  )}
                </div>
              )}
            </div>

          </div>

        </div>

        {/* ── Single Property Fullscreen View ── */}
        {singlePropertyView && (() => {
          const propDash = allD.find(pd => pd.property.id === singlePropertyView)
          if (!propDash) return null
          
          const propOccPct = propDash.totalUnits > 0 ? Math.round((propDash.occupiedUnits / propDash.totalUnits) * 100) : 0
          const allUnits = filterMatrixUnits(propDash)
          
          return (
            <div style={{ position: 'fixed', inset: 0, zIndex: 2000, background: 'var(--background)', display: 'flex', flexDirection: 'column' }}>
              {/* Header */}
              <div style={{ padding: '14px 24px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, background: 'var(--card)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <div style={{ width: 28, height: 28, borderRadius: 7, background: 'oklch(0.55 0.14 150 / 0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <Building2 size={15} color="var(--primary)" />
                  </div>
                  <div>
                    <p style={{ margin: 0, fontSize: 15, fontWeight: 800 }}>{propDash.property.name}</p>
                    <p style={{ margin: 0, fontSize: 11, color: 'var(--muted-foreground)' }}>
                      {allUnits.length} units · {propDash.occupiedUnits} occupied · {propDash.totalUnits - propDash.occupiedUnits} vacant · {propOccPct}% occupancy
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSinglePropertyView(null)}
                  style={{ ...btnSecondaryStyle, padding: '8px 14px' }}
                >
                  <X size={15} /> Close
                </button>
              </div>

              {/* Body */}
              <div style={{ flex: 1, overflowY: 'auto', padding: '20px 24px' }}>
                <div style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 12 }}>
                  <PagedList
                    items={allUnits}
                    initialPageSize={10}
                    resetKey={`${propDash.property.id}:${allUnits.length}:${matrixFilter}:${matrixSearch}`}
                  >
                    {(pageItems, pagination) => (
                      <div className="matrix-property-group">
                        <div style={{ padding: '16px 20px' }}>
                          {renderUnitTiles(propDash, pageItems, true)}
                        </div>
                        <PagedListBar pagination={pagination} />
                      </div>
                    )}
                  </PagedList>
                  {renderSelectedFooter()}
                </div>
              </div>
            </div>
          )
        })()}

        {/* ── Fullscreen matrix overlay (like the Kitchen board: covers everything) ── */}
        {matrixFullscreen && (
          <div style={{ position: 'fixed', inset: 0, zIndex: 40, background: 'var(--background)', display: 'flex', flexDirection: 'column' }}>
            {/* Header */}
            <div style={{ padding: '14px 24px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', background: 'var(--card)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <div style={{ width: 28, height: 28, borderRadius: 7, background: 'oklch(0.55 0.14 150 / 0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <LayoutGrid size={15} color="var(--primary)" />
                </div>
                <div>
                  <p style={{ margin: 0, fontSize: 15, fontWeight: 800 }}>Unit Floorplan Matrix</p>
                  <p style={{ margin: 0, fontSize: 11, color: 'var(--muted-foreground)' }}>
                    {allD.length} building{allD.length !== 1 ? 's' : ''} · {totalUnitsAll} units · {occupiedUnitsAll} occupied · {vacantAll} vacant
                  </p>
                </div>
              </div>
              {/* Search */}
              <div style={{ flex: 1, minWidth: 200, display: 'flex', justifyContent: 'center' }}>
                <div style={{ position: 'relative', width: '100%', maxWidth: 360 }}>
                  <Search size={15} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--muted-foreground)' }} />
                  <input
                    value={matrixSearch}
                    onChange={(e) => setMatrixSearch(e.target.value)}
                    placeholder="Search property, unit number or tenant…"
                    style={{
                      width: '100%', padding: '9px 12px 9px 34px', borderRadius: 9,
                      border: '1px solid var(--border)', background: 'var(--background)',
                      color: 'var(--foreground)', fontFamily: 'inherit', fontSize: 13,
                    }}
                  />
                </div>
              </div>
              {/* Filter pills */}
              <div style={{ display: 'flex', gap: 6 }}>
                {([
                  { key: 'all', label: `All (${totalUnitsAll})` },
                  { key: 'occupied', label: `Occupied (${occupiedUnitsAll})` },
                  { key: 'vacant', label: `Vacant (${vacantAll})` },
                ] as const).map((pill) => (
                  <button
                    key={pill.key}
                    type="button"
                    onClick={() => setMatrixFilter(pill.key)}
                    style={{
                      fontSize: 11, fontWeight: 600, padding: '4px 12px', borderRadius: 6, cursor: 'pointer', fontFamily: 'inherit',
                      border: '1px solid transparent',
                      background: matrixFilter === pill.key ? 'var(--primary)' : 'var(--muted)',
                      color: matrixFilter === pill.key ? 'var(--primary-foreground)' : 'var(--muted-foreground)',
                    }}
                  >
                    {pill.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => {
                  setMatrixFullscreen(false)
                  setSelectedUnitId(null)
                  setMatrixSearch('')
                  setMatrixFilter('all')
                  setSinglePropertyView(null)
                }}
                style={{ ...btnSecondaryStyle, padding: '8px 14px' }}
              >
                <Minimize2 size={15} /> Exit fullscreen
              </button>
            </div>

            {/* Body */}
            <div style={{ flex: 1, overflowY: 'auto', padding: '20px 24px' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                {/* Properties list (paginated; respects search + occupancy filter) */}
                {(() => {
                  const filteredProps = allD.filter((pd) => filterMatrixUnits(pd).length > 0)
                  return (
                    <div style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 12 }}>
                      <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', gap: 6 }}>
                        <Building2 size={14} color="var(--muted-foreground)" />
                        <span style={{ fontSize: 13, fontWeight: 700 }}>Properties</span>
                        <span style={{ fontSize: 11, color: 'var(--muted-foreground)' }}>
                          · {filteredProps.length} shown{filteredProps.length !== allD.length ? ` / ${allD.length}` : ''}
                        </span>
                      </div>
                      <PagedList
                        items={filteredProps}
                        initialPageSize={10}
                        resetKey={`${filteredProps.length}:${matrixFilter}:${matrixSearch}`}
                      >
                        {(pageProperties, pagination) => (
                          <div className="matrix-property-group">
                            <div style={{ overflowX: 'auto' }}>
                              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                                <thead>
                                  <tr style={{ borderBottom: '1px solid var(--border)' }}>
                                    {['Property', 'City', 'Matching units', 'Occupied', 'Occupancy'].map((h) => (
                                      <th key={h} style={{ padding: '8px 14px', textAlign: 'left', fontWeight: 600, color: 'var(--muted-foreground)', fontSize: 10, textTransform: 'uppercase', letterSpacing: '0.06em' }}>{h}</th>
                                    ))}
                                  </tr>
                                </thead>
                                <tbody>
                                  {pageProperties.length === 0 ? (
                                    <tr>
                                      <td colSpan={5} style={{ padding: '20px 14px', textAlign: 'center', color: 'var(--muted-foreground)' }}>
                                        No properties match your filters.
                                      </td>
                                    </tr>
                                  ) : pageProperties.map((pd) => {
                                    const matched = filterMatrixUnits(pd)
                                    const matchedOccupied = matched.filter((r) => r.unit.activeTenant).length
                                    const occ = pd.totalUnits > 0 ? Math.round((pd.occupiedUnits / pd.totalUnits) * 100) : 0
                                    return (
                                      <tr key={pd.property.id} style={{ borderBottom: '1px solid var(--border)' }}>
                                        <td style={{ padding: '8px 14px', fontWeight: 600 }}>{pd.property.name}</td>
                                        <td style={{ padding: '8px 14px', color: 'var(--muted-foreground)' }}>{pd.property.city || '—'}</td>
                                        <td style={{ padding: '8px 14px' }}>{matched.length} / {pd.totalUnits}</td>
                                        <td style={{ padding: '8px 14px' }}>{matchedOccupied}</td>
                                        <td style={{ padding: '8px 14px' }}>
                                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                            <div style={{ flex: 1, height: 4, borderRadius: 99, background: 'var(--border)', overflow: 'hidden', minWidth: 50 }}>
                                              <div style={{ height: '100%', width: `${occ}%`, background: occ >= 80 ? 'var(--primary)' : 'oklch(0.55 0.18 30)', borderRadius: 99 }} />
                                            </div>
                                            <span style={{ fontWeight: 700, color: occ >= 80 ? 'var(--primary)' : 'oklch(0.55 0.18 30)', minWidth: 32 }}>{occ}%</span>
                                          </div>
                                        </td>
                                      </tr>
                                    )
                                  })}
                                </tbody>
                              </table>
                            </div>
                            <PagedListBar pagination={pagination} />
                          </div>
                        )}
                      </PagedList>
                    </div>
                  )
                })()}
                {/* Unit matrix — overflow visible so sticky PaginationBar is not clipped */}
                <div style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 12 }}>
                  {renderMatrixGroups(true, true)}
                  {renderSelectedFooter()}
                </div>
              </div>
            </div>
          </div>
        )}

        {selectedRow && selectedDash && (
          <UnitSheet
            row={selectedRow}
            propertyId={selectedDash.property.id}
            currency={selectedDash.property.currency}
            onClose={() => setSelectedUnitId(null)}
            onChanged={() => { void refreshLive() }}
            onRequestAddTenant={(unit) => {
              setOverviewAddTenant({
                propertyId: selectedDash.property.id,
                unit,
                currency: selectedDash.property.currency,
              })
              setSelectedUnitId(null)
            }}
          />
        )}
      </div>
    )
  }


  // ── Tenants tab ───────────────────────────────────────────────────────────

  function renderTenants() {
    if (loading) return (
      <CenteredDanceLoader label="Loading tenants…" size={100} />
    )
    const vacant = tabDashboards.reduce((s, pd) => s + pd.units.filter((r) => !r.unit.activeTenant).length, 0)
    return (
      <div>
        <div style={{ marginBottom: 16 }}>
          <h1 style={{ margin: 0, fontSize: 22, fontWeight: 800 }}>Tenants</h1>
          <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--muted-foreground)' }}>{tenantRows.length} active · {vacant} vacant</p>
        </div>
        <div className="overflow-hidden rounded-xl border border-border bg-card">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent border-b border-border">
                <TableHead className="pl-5 text-[10px] font-medium tracking-widest text-muted-foreground uppercase">Tenant</TableHead>
                <TableHead className="text-[10px] font-medium tracking-widest text-muted-foreground uppercase">Unit</TableHead>
                <TableHead className="text-[10px] font-medium tracking-widest text-muted-foreground uppercase">Property</TableHead>
                <TableHead className="text-[10px] font-medium tracking-widest text-muted-foreground uppercase">Phone</TableHead>
                <TableHead className="text-[10px] font-medium tracking-widest text-muted-foreground uppercase">Monthly</TableHead>
                <TableHead className="text-[10px] font-medium tracking-widest text-muted-foreground uppercase">Status</TableHead>
                <TableHead className="pr-5 text-[10px] font-medium tracking-widest text-muted-foreground uppercase">Lease ends</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {tenantPg.pageItems.length === 0 ? (
                <TableRow className="hover:bg-transparent">
                  <TableCell colSpan={7} className="py-10 text-center text-sm text-muted-foreground">No active tenants yet.</TableCell>
                </TableRow>
              ) : tenantPg.pageItems.map(({ unit, currentCharge, propertyName, currency: cur }) => {
                const t = unit.activeTenant!
                const sc = currentCharge?.status ?? null
                const col = sc === 'PAID' ? '#059669' : sc === 'OVERDUE' ? '#dc2626' : sc === 'PARTIAL' ? '#d97706' : sc === 'UNPAID' ? '#2563eb' : '#6b7280'
                return (
                  <TableRow key={unit.id} className="border-b border-border hover:bg-muted/40">
                    <TableCell className="pl-5 py-2.5">
                      <p className="text-sm font-medium text-foreground">{t.name}</p>
                      {t.email && <p className="text-xs text-muted-foreground mt-0.5">{t.email}</p>}
                    </TableCell>
                    <TableCell className="text-sm text-foreground">{unit.unitNumber}{unit.floor ? <span className="text-muted-foreground text-xs"> · {unit.floor}</span> : null}</TableCell>
                    <TableCell className="text-sm text-foreground">{propertyName}</TableCell>
                    <TableCell className="text-sm text-foreground">{t.phone || <span className="text-muted-foreground">—</span>}</TableCell>
                    <TableCell className="text-sm font-medium font-mono text-foreground">{money(unit.monthlyAmount, cur)}</TableCell>
                    <TableCell>
                      {sc ? <span style={{ fontSize: 11, fontWeight: 700, color: col, background: `${col}18`, border: `1px solid ${col}33`, borderRadius: 5, padding: '2px 7px' }}>{sc === 'PAID' ? '✓ Paid' : sc === 'OVERDUE' ? '! Overdue' : sc === 'PARTIAL' ? '~ Partial' : sc === 'UNPAID' ? 'Unpaid' : sc}</span> : <span className="text-xs text-muted-foreground">—</span>}
                    </TableCell>
                    <TableCell className="pr-5 text-sm text-foreground">
                      {t.leaseEnd ? new Date(t.leaseEnd).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' }) : <span className="text-muted-foreground">Open-ended</span>}
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
          <PaginationBar pagination={tenantPg} hideWhenEmpty={false} />
        </div>
      </div>
    )
  }

  // ── Rent tab ──────────────────────────────────────────────────────────────

  function renderRent() {
    if (loading) return (
      <CenteredDanceLoader label="Loading rent data…" size={100} />
    )
    // Assignment = already paid. Missing period charge still counts as Paid.
    const rentStatus = (r: (typeof rentRows)[number]) => r.currentCharge?.status ?? 'PAID'
    const paid = rentRows.filter((r) => rentStatus(r) === 'PAID' || rentStatus(r) === 'WAIVED').length
    const overdue = rentRows.filter((r) => rentStatus(r) === 'OVERDUE').length
    const unpaid = rentRows.filter((r) => rentStatus(r) === 'UNPAID').length
    const partial = rentRows.filter((r) => rentStatus(r) === 'PARTIAL').length
    // Cash received in bookPeriod (paidAt) — same as PropertyView / admin collected.
    const collected = tabDashboards.reduce((s, pd) => s + (pd.totalCollectedThisPeriod || 0), 0)
    const cur = dashboard?.property.currency ?? tabDashboards[0]?.property.currency ?? 'UGX'
    const period = (() => {
      try {
        const [y, m] = bookPeriod.split('-')
        return new Date(Number(y), Number(m) - 1, 1).toLocaleDateString([], { month: 'long', year: 'numeric' })
      } catch {
        return bookPeriod
      }
    })()
    return (
      <div>
        <div style={{ marginBottom: 16 }}>
          <h1 style={{ margin: 0, fontSize: 22, fontWeight: 800 }}>Rent</h1>
          <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--muted-foreground)' }}>
            {period} · {rentRows.length} occupied unit{rentRows.length !== 1 ? 's' : ''}
          </p>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(110px,1fr))', gap: 10, marginBottom: 16 }}>
          {[
            { label: 'Collected', value: money(collected, cur), color: 'var(--primary)' },
            { label: 'Paid', value: String(paid), color: '#059669' },
            { label: 'Overdue', value: String(overdue), color: '#dc2626' },
            { label: 'Unpaid', value: String(unpaid), color: '#d97706' },
            { label: 'Partial', value: String(partial), color: '#d97706' },
          ].map((s) => (
            <div key={s.label} className="rounded-xl border border-border bg-card" style={{ padding: '10px 14px' }}>
              <p style={{ margin: 0, fontSize: 10, fontWeight: 600, color: 'var(--muted-foreground)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>{s.label}</p>
              <p style={{ margin: '3px 0 0', fontSize: 18, fontWeight: 800, color: s.color }}>{s.value}</p>
            </div>
          ))}
        </div>
        <div className="overflow-hidden rounded-xl border border-border bg-card">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent border-b border-border">
                <TableHead className="pl-5 text-[10px] font-medium tracking-widest text-muted-foreground uppercase">Tenant</TableHead>
                <TableHead className="text-[10px] font-medium tracking-widest text-muted-foreground uppercase">Unit</TableHead>
                <TableHead className="text-[10px] font-medium tracking-widest text-muted-foreground uppercase">Property</TableHead>
                <TableHead className="text-[10px] font-medium tracking-widest text-muted-foreground uppercase">Charge</TableHead>
                <TableHead className="text-[10px] font-medium tracking-widest text-muted-foreground uppercase">Paid</TableHead>
                <TableHead className="text-[10px] font-medium tracking-widest text-muted-foreground uppercase">Balance</TableHead>
                <TableHead className="text-[10px] font-medium tracking-widest text-muted-foreground uppercase">Status</TableHead>
                <TableHead className="pr-5 text-[10px] font-medium tracking-widest text-muted-foreground uppercase">Due</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rentPg.pageItems.length === 0 ? (
                <TableRow className="hover:bg-transparent">
                  <TableCell colSpan={8} className="py-10 text-center text-sm text-muted-foreground">
                    No occupied units yet.
                  </TableCell>
                </TableRow>
              ) : rentPg.pageItems.map(({ unit, currentCharge, propertyName, currency: rowCur }) => {
                const amt = currentCharge?.amount ?? unit.monthlyAmount ?? 0
                const paidAmt = currentCharge
                  ? (currentCharge.status === 'PAID' || currentCharge.status === 'WAIVED'
                      ? (currentCharge.paidAmount || currentCharge.amount || 0)
                      : currentCharge.paidAmount)
                  : amt
                const balance = currentCharge ? currentCharge.outstandingAmount : 0
                const sc = currentCharge?.status ?? 'PAID'
                const col = sc === 'PAID' || sc === 'WAIVED' ? '#059669' : sc === 'OVERDUE' ? '#dc2626' : sc === 'PARTIAL' ? '#d97706' : sc === 'UNPAID' ? '#2563eb' : '#059669'
                const statusLabel =
                  sc === 'PAID' || sc === 'WAIVED' ? '✓ Paid'
                    : sc === 'OVERDUE' ? '! Overdue'
                      : sc === 'PARTIAL' ? '~ Partial'
                        : sc === 'UNPAID' ? 'Unpaid'
                          : '✓ Paid'
                return (
                  <TableRow key={unit.id} className="border-b border-border hover:bg-muted/40">
                    <TableCell className="pl-5 py-2.5 text-sm font-medium text-foreground">{unit.activeTenant!.name}</TableCell>
                    <TableCell className="text-sm text-foreground">{unit.unitNumber}</TableCell>
                    <TableCell className="text-sm text-foreground">{propertyName}</TableCell>
                    <TableCell className="text-sm font-mono font-medium text-foreground">
                      {money(amt, rowCur)}
                    </TableCell>
                    <TableCell className="text-sm font-mono text-foreground">
                      {money(paidAmt, rowCur)}
                    </TableCell>
                    <TableCell className="text-sm font-mono text-foreground">
                      {money(balance, rowCur)}
                    </TableCell>
                    <TableCell>
                      <span style={{ fontSize: 11, fontWeight: 700, color: col, background: `${col}18`, border: `1px solid ${col}33`, borderRadius: 5, padding: '2px 7px' }}>
                        {statusLabel}
                      </span>
                    </TableCell>
                    <TableCell className="pr-5 text-sm text-foreground">
                      {(() => {
                        const raw = currentCharge?.dueDate
                          ?? (() => {
                            const [y, m] = bookPeriod.split('-').map(Number)
                            if (!y || !m) return null
                            const day = Math.min(28, Math.max(1, unit.dueDayOfMonth || 1))
                            return `${y}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`
                          })()
                        return raw
                          ? new Date(raw).toLocaleDateString([], { day: 'numeric', month: 'short' })
                          : '—'
                      })()}
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
          <PaginationBar pagination={rentPg} hideWhenEmpty={false} />
        </div>
      </div>
    )
  }

  // ── Queries tab (maintenance requests) ────────────────────────────────────

  function renderMaintenance() {
    const properties = portfolio.length > 0
      ? portfolio.map((p) => ({ id: p.propertyId, name: p.propertyName }))
      : (allDashboards.length > 0 ? allDashboards : (dashboard ? [dashboard] : []))
          .map((pd) => ({ id: pd.property.id, name: pd.property.name }))
    return (
      <div>
        <div style={{ marginBottom: 16 }}>
          <h1 style={{ margin: 0, fontSize: 22, fontWeight: 800 }}>Queries</h1>
          <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--muted-foreground)' }}>
            Tenant queries across all properties — assign a member and their contact shows to the tenant live.
          </p>
        </div>
        <MaintenanceTab properties={properties} onOpenCountChange={handleMaintenanceOpenCount} />
      </div>
    )
  }

  // ── Leases tab ────────────────────────────────────────────────────────────

  function renderLeases() {
    return (
      <LeasesTab
        rows={leaseRows}
        loading={loading}
        onChanged={() => { void refreshLive() }}
      />
    )
  }

  return (
    <div style={{ display: 'flex', minHeight: '100svh', background: 'var(--background)' }}>
      <Toaster />
      {!isMobile && (
        <aside style={{ width: sidebarCollapsed ? 64 : 240, flexShrink: 0, background: 'var(--sidebar)', borderRight: '1px solid var(--sidebar-border)', position: 'sticky', top: 0, height: '100svh', transition: 'width 0.22s cubic-bezier(0.4, 0, 0.2, 1)', overflow: 'hidden' }}>
          {sidebarContent}
        </aside>
      )}
      {isMobile && mobileNavOpen && (
        <>
          <div onClick={() => setMobileNavOpen(false)} style={{ position: 'fixed', inset: 0, zIndex: 1200, background: 'rgba(0,0,0,0.4)' }} />
          <aside style={{ position: 'fixed', top: 0, left: 0, bottom: 0, width: 240, zIndex: 1201, background: 'var(--sidebar)', borderRight: '1px solid var(--sidebar-border)' }}>
            {sidebarContent}
          </aside>
        </>
      )}
      <main style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', background: 'var(--background)' }}>
        {isMobile && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 16px', borderBottom: '1px solid var(--border)', background: 'var(--card)', position: 'sticky', top: 0, zIndex: 100 }}>
            <button type="button" onClick={() => setMobileNavOpen(true)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--foreground)', padding: 4, display: 'flex', alignItems: 'center' }}>
              <Menu size={22} />
            </button>
            <span style={{ fontSize: 15, fontWeight: 700 }}>
              {sidebarTab === 'overview' ? 'Overview' : sidebarTab === 'units' ? 'Properties' : sidebarTab === 'tenants' ? 'Tenants' : sidebarTab === 'rent' ? 'Rent' : sidebarTab === 'maintenance' ? 'Queries' : sidebarTab === 'config' ? 'Config' : sidebarTab === 'reports' ? 'Reports' : sidebarTab === 'accounting' ? 'Accounting' : sidebarTab === 'staff' ? 'Staff & roles' : sidebarTab === 'collections' ? 'Collections' : 'Leases'}
            </span>
          </div>
        )}
        <div className="rent-main-content" style={{ padding: isMobile ? '14px 14px calc(60px + env(safe-area-inset-bottom))' : '20px 24px 60px', flex: 1, minWidth: 0 }}>
          {error && <p className="scanny-error" style={{ marginBottom: 16 }}>{error}</p>}
          {sidebarTab === 'units' && (selectedProperty ? (
            <PropertyView 
              propertyId={selectedProperty.id} 
              role={selectedProperty.role} 
              initialTab={selectedProperty.tab}
              onBack={() => setSelectedProperty(null)}
              onDataChanged={() => {
                rentDashboardApi.getPortfolio()
                  .then(setPortfolio)
                  .catch(() => {})
                void refreshLive()
              }}
            />
          ) : (
            <PortfolioList portfolio={portfolio} onSelect={(id, role) => setSelectedProperty({ id, role })} onAddProperty={() => setShowAdd(true)} />
          ))}
          {sidebarTab === 'overview' && renderOverview()}
          {sidebarTab === 'tenants' && renderTenants()}
          {sidebarTab === 'rent' && renderRent()}
          {sidebarTab === 'maintenance' && renderMaintenance()}
          {sidebarTab === 'leases' && renderLeases()}
          {sidebarTab === 'reports' && <ReportsTab properties={propertyOptions} />}
          {sidebarTab === 'accounting' && (
            <AccountingTab
              properties={propertyOptions}
              portfolioRoles={Object.fromEntries(portfolio.map((p) => [p.propertyId, p.role]))}
            />
          )}
          {sidebarTab === 'staff' && (
            <StaffRolesTab
              properties={propertyOptions}
              portfolioRoles={Object.fromEntries(portfolio.map((p) => [p.propertyId, p.role]))}
            />
          )}
          {sidebarTab === 'collections' && (
            <CollectionsTab
              properties={propertyOptions}
              onBroadcastOverdue={(id) => {
                setSelectedProperty({ id, role: portfolio.find((p) => p.propertyId === id)?.role ?? 'OWNER_MANAGER', tab: 'broadcasts' })
                setSidebarTab('units')
              }}
            />
          )}
          {sidebarTab === 'config' && (
            <ConfigTab
              dashboards={tabDashboards}
              loading={loading}
              onSaved={() => { void refreshLive() }}
            />
          )}
        </div>
      </main>
      {showAdd && <AddPropertyModal onCreated={handleCreatedProperty} onClose={() => setShowAdd(false)} />}

      {overviewAddTenant && (
        <AddTenantModal
          propertyId={overviewAddTenant.propertyId}
          unit={overviewAddTenant.unit}
          currency={overviewAddTenant.currency}
          onClose={() => setOverviewAddTenant(null)}
          onAdded={async () => {
            await refreshLive()
          }}
        />
      )}
      
      {showLogoutConfirm && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 2000, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
          <div role="dialog" aria-modal="true" aria-label="Log out" style={{ background: 'var(--card)', borderRadius: 16, padding: '24px', maxWidth: 360, width: '100%' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', margin: '0 0 8px' }}>
              <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>Log out?</h3>
              <button type="button" onClick={() => setShowLogoutConfirm(false)} aria-label="Close" style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--muted-foreground)', padding: 4, margin: -4, display: 'flex' }}>
                <X size={18} />
              </button>
            </div>
            <p style={{ margin: '0 0 20px', fontSize: 13, color: 'var(--muted-foreground)' }}>You'll need to sign in again to access the dashboard.</p>
            <div style={{ display: 'flex', gap: 10 }}>
              <button type="button" onClick={() => setShowLogoutConfirm(false)} style={{ flex: 1, padding: '10px', borderRadius: 10, border: '1px solid var(--border)', background: 'transparent', cursor: 'pointer', fontFamily: 'inherit', fontSize: 14, fontWeight: 600 }}>Cancel</button>
              <button type="button" onClick={handleLogout} style={{ flex: 1, padding: '10px', borderRadius: 10, border: 'none', background: 'var(--destructive, #dc2626)', color: '#fff', cursor: 'pointer', fontFamily: 'inherit', fontSize: 14, fontWeight: 700 }}>Log out</button>
            </div>
          </div>
        </div>
      )}

      <PropertyAnnouncementsSheet
        open={showAnnouncements}
        onOpenChange={setShowAnnouncements}
        broadcasts={platformBroadcasts}
        unread={announcementUnread}
        loading={announcementsLoading}
        error={announcementsError}
        onMarkRead={(id) => void markAnnouncementRead(id)}
        onDismiss={(id) => void dismissAnnouncement(id)}
        onMarkAllRead={() => void markAllAnnouncementsRead()}
      />
    </div>
  )
}
