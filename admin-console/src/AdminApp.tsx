import { useEffect, useMemo, useState } from 'react'
import {
  Activity,
  Banknote,
  Bell,
  BookOpen,
  Building2,
  ChevronLeft,
  ChevronRight,
  Coins,
  Cookie,
  CreditCard,
  FileText,
  LayoutGrid,
  LogOut,
  Megaphone,
  Menu,
  Moon,
  QrCode,
  Settings,
  ShieldCheck,
  ShoppingCart,
  Sun,
  Users,
  UserCog,
  UserPlus,
  X,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Separator } from '@/components/ui/separator'
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from '@/components/ui/sheet'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Toaster } from '@/components/ui/sonner'
import OverviewPage from './pages/OverviewPage'
import PlatformRevenuePage from './pages/PlatformRevenuePage'
import MerchantsPage from './pages/MerchantsPage'
import AddMerchantPage from './pages/AddMerchantPage'
import OrdersPage from './pages/OrdersPage'
// Ticketing module disabled
// import TicketingPage from './pages/TicketingPage'
import UsersPage from './pages/UsersPage'
import RevenuePaymentsPage from './pages/RevenuePaymentsPage'
import CashCollectionsPage from './pages/CashCollectionsPage'
import QRActivityPage from './pages/QRActivityPage'
import CookieConsentPage from './pages/CookieConsentPage'
// import ReportsPage from './pages/ReportsPage'
import SystemHealthPage from './pages/SystemHealthPage'
import AuditLogPage from './pages/AuditLogPage'
import ConfigsPage from './pages/ConfigsPage'
import CommunicationsPage from './pages/CommunicationsPage'
import AccountingLedgerPage from './pages/AccountingLedgerPage'
import RestaurantsFinancialPage from './pages/RestaurantsFinancialPage'
// import TicketingFinancialPage from './pages/TicketingFinancialPage'
import PropertiesFinancialPage from './pages/PropertiesFinancialPage'
import AdminsPage from './pages/AdminsPage'
// Ticketing module chilled
// import FunnelDropsPage from './pages/FunnelDropsPage'
import RentPropertiesPage from './pages/RentPropertiesPage'
import RentAddManagerPage from './pages/RentAddManagerPage'
import { InlineSpinner } from './components/LoadingSpinner'
import { PaginationBar } from './components/PaginationBar'
import { usePagination } from './hooks/usePagination'
import { useNotifications, useSystemHealth } from './hooks/usePlatform'
import { adminUsersApi } from './api/services'
import type { AdminPermission, AdminMeResponse } from './api/types'

type View =
  | 'overview' | 'platform-revenue' | 'merchants' | 'add-merchant' | 'orders' | 'ticketing'
  | 'users' | 'communications' | 'revenue' | 'cash-collections'
  | 'qr-activity' | 'cookie-consent' | 'reports' | 'funnel-drops'
  | 'system' | 'audit' | 'configs' | 'admins' | 'rent-properties' | 'rent-add-manager'
  | 'accounting-restaurants' | 'accounting-ticketing' | 'accounting-properties' | 'accounting-ledger'

type NavItem = {
  id: View
  label: string
  icon: typeof LayoutGrid
  badge?: number
  badgeType?: 'red' | 'green'
}

const PAGE_META: Record<View, { eyebrow: string; title: string }> = {
  overview:                  { eyebrow: 'Admin',                   title: 'Overview' },
  'platform-revenue':        { eyebrow: 'Admin · Platform',        title: 'Platform Revenue' },
  'accounting-restaurants':  { eyebrow: 'Admin · Accounting',      title: 'Restaurants' },
  'accounting-ticketing':    { eyebrow: 'Admin · Accounting',      title: 'Ticketing' },
  'accounting-properties':   { eyebrow: 'Admin · Accounting',      title: 'Properties' },
  'accounting-ledger':       { eyebrow: 'Admin · Accounting',      title: 'Ledger' },
  merchants:                 { eyebrow: 'Admin · Restaurants',     title: 'Merchants' },
  'add-merchant':            { eyebrow: 'Admin · Restaurants',     title: 'Add Merchant' },
  orders:                    { eyebrow: 'Admin · Restaurants',     title: 'All Orders' },
  ticketing:                 { eyebrow: 'Admin · Ticketing',       title: 'Events & Tickets' },
  users:                     { eyebrow: 'Admin · Restaurants',     title: 'Users' },
  communications:            { eyebrow: 'Admin · Restaurants',     title: 'Communications' },
  revenue:                   { eyebrow: 'Admin · Restaurants',     title: 'Revenue & Payments' },
  'cash-collections':        { eyebrow: 'Admin · Restaurants',     title: 'Cash Collections' },
  'qr-activity':             { eyebrow: 'Admin · Platform',        title: 'QR Activity' },
  'cookie-consent':          { eyebrow: 'Admin · Analytics',       title: 'Cookie Consent' },
  reports:                   { eyebrow: 'Admin · Ticketing',       title: 'Reports' },
  'funnel-drops':            { eyebrow: 'Admin · Analytics',       title: 'Funnel Drop-offs' },
  system:                    { eyebrow: 'Admin · System',          title: 'System Health' },
  audit:              { eyebrow: 'Admin · System',          title: 'Audit Log' },
  configs:            { eyebrow: 'Admin · System',          title: 'Configs' },
  admins:             { eyebrow: 'Admin · System',          title: 'Admin Accounts' },
  'rent-properties':  { eyebrow: 'Admin · Properties',      title: 'Properties' },
  'rent-add-manager': { eyebrow: 'Admin · Properties',      title: 'Property company' },
}

function relativeTime(iso: string) {
  const then = new Date(iso).getTime()
  if (Number.isNaN(then)) return ''
  const minutes = Math.max(0, Math.round((Date.now() - then) / 60000))
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes}m ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours}h ago`
  return `${Math.floor(hours / 24)}d ago`
}

function notifBg(type: string) {
  if (type === 'system') return 'oklch(0.96 0.02 30)'
  if (type === 'merchant') return 'oklch(0.94 0.04 145)'
  if (type === 'orders') return 'oklch(0.94 0.04 250)'
  if (type === 'qr') return 'oklch(0.94 0.04 75)'
  if (type === 'audit') return 'oklch(0.94 0.04 195)'
  return 'oklch(0.95 0.01 250)'
}

export default function AdminApp({
  kcUsername = 'Admin',
  onLogout,
}: {
  kcUsername?: string
  onLogout?: () => void
}) {
  const [view, setView] = useState<View>('overview')
  const [showNotifications, setShowNotifications] = useState(false)
  const [showLogoutDialog, setShowLogoutDialog] = useState(false)
  // Desktop collapse preference (persisted). On phones the sidebar is an off-canvas drawer
  // that always shows full labels, so the effective `sidebarCollapsed` ignores this there.
  const [sidebarCollapsedPref, setSidebarCollapsed] = useState<boolean>(() => {
    try { return localStorage.getItem('scanny-admin-sidebar-collapsed') === '1' } catch { return false }
  })
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  const [isMobile, setIsMobile] = useState<boolean>(
    () => typeof window !== 'undefined' && window.matchMedia('(max-width: 768px)').matches,
  )
  const sidebarCollapsed = sidebarCollapsedPref && !isMobile

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 768px)')
    const onChange = () => {
      setIsMobile(mq.matches)
      if (!mq.matches) setMobileNavOpen(false)
    }
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])

  // Lock page scroll behind the open drawer and let Escape close it.
  useEffect(() => {
    document.body.classList.toggle('mobile-nav-open', mobileNavOpen)
    if (!mobileNavOpen) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setMobileNavOpen(false) }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.classList.remove('mobile-nav-open')
    }
  }, [mobileNavOpen])
  const [darkMode, setDarkMode] = useState(() => {
    const saved = localStorage.getItem('scanny-dark-mode')
    return saved ? JSON.parse(saved) : false
  })
  // Caller's own permissions — fetched from /api/admin/admins/me on mount.
  // null = loading, undefined = not found (treat as super admin for backwards compat).
  const [me, setMe] = useState<AdminMeResponse | null | undefined>(null)

  const { data: health } = useSystemHealth()
  const {
    notifications,
    unread,
    loading: notifLoading,
    error: notifError,
    markAllRead,
  } = useNotifications()

  // Fetch own permissions on mount so nav items are filtered immediately.
  useEffect(() => {
    adminUsersApi.me()
      .then((data) => setMe(data))
      .catch(() => setMe(undefined)) // Not in DB yet — treat as super admin
  }, [])

  useEffect(() => {
    document.documentElement.classList.toggle('dark-mode', darkMode)
    document.documentElement.classList.toggle('dark', darkMode)
    document.body.classList.toggle('dark-mode', darkMode)
    document.body.classList.toggle('dark', darkMode)
    localStorage.setItem('scanny-dark-mode', JSON.stringify(darkMode))
  }, [darkMode])

  useEffect(() => {
    try { localStorage.setItem('scanny-admin-sidebar-collapsed', sidebarCollapsedPref ? '1' : '0') } catch { /* ignore */ }
  }, [sidebarCollapsedPref])

  useEffect(() => {
    const width = isMobile ? '0px' : `${sidebarCollapsed ? 64 : 240}px`
    document.documentElement.style.setProperty('--app-sidebar-width', width)
    return () => {
      document.documentElement.style.removeProperty('--app-sidebar-width')
    }
  }, [isMobile, sidebarCollapsed])

  useEffect(() => {
    function handleKeyPress(e: KeyboardEvent) {
      if (e.key !== 'd' && e.key !== 'D') return
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const target = e.target
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        (target instanceof HTMLElement && target.isContentEditable)
      ) {
        return
      }
      e.preventDefault()
      setDarkMode((prev: boolean) => !prev)
    }
    window.addEventListener('keydown', handleKeyPress)
    return () => window.removeEventListener('keydown', handleKeyPress)
  }, [])

  // True when the caller is a super admin or not yet seeded.
  const isSuperAdmin = me === undefined || me?.superAdmin === true
  const myPermissions = new Set<AdminPermission>(me?.permissions ?? [])

  function canSee(perm: AdminPermission): boolean {
    if (isSuperAdmin) return true
    return myPermissions.has(perm)
  }

  const openIncidents = health?.overall?.openIncidents ?? 0

  const navSections = useMemo(() => {
    const systemItem: NavItem = {
      id: 'system',
      label: 'System Health',
      icon: Activity,
      ...(openIncidents > 0 ? { badge: openIncidents, badgeType: 'red' as const } : {}),
    }
    return [
      {
        label: null,
        items: [
          canSee('VIEW_OVERVIEW') && { id: 'overview' as const, label: 'Overview', icon: LayoutGrid },
          (isSuperAdmin || canSee('VIEW_REVENUE')) && { id: 'platform-revenue' as const, label: 'Platform Revenue', icon: Coins },
        ].filter(Boolean) as NavItem[],
      },
      {
        label: 'Accounting',
        items: [
          (isSuperAdmin || canSee('VIEW_REVENUE')) && { id: 'accounting-restaurants' as const, label: 'Restaurants', icon: Building2 },
          // Ticketing module disabled
          // (isSuperAdmin || canSee('VIEW_REVENUE')) && { id: 'accounting-ticketing' as const, label: 'Ticketing', icon: Ticket },
          (isSuperAdmin || canSee('VIEW_REVENUE')) && { id: 'accounting-properties' as const, label: 'Properties', icon: Building2 },
          (isSuperAdmin || canSee('VIEW_REVENUE')) && { id: 'accounting-ledger' as const, label: 'Ledger', icon: BookOpen },
        ].filter(Boolean) as NavItem[],
      },
      {
        label: 'Restaurants',
        items: [
          canSee('VIEW_MERCHANTS')         && { id: 'merchants' as const,         label: 'Merchants',          icon: Building2 },
          canSee('VIEW_MERCHANTS')         && { id: 'add-merchant' as const,      label: 'Add Merchant',       icon: UserPlus },
          canSee('VIEW_ORDERS')            && { id: 'orders' as const,            label: 'All Orders',         icon: ShoppingCart },
          canSee('VIEW_REVENUE')           && { id: 'revenue' as const,           label: 'Revenue & Payments', icon: CreditCard },
          canSee('VIEW_CASH_COLLECTIONS')  && { id: 'cash-collections' as const,  label: 'Cash Collections',   icon: Banknote },
          canSee('VIEW_QR_ACTIVITY')       && { id: 'qr-activity' as const,       label: 'QR Activity',        icon: QrCode },
          canSee('VIEW_USERS')             && { id: 'users' as const,             label: 'Users',              icon: Users },
          canSee('VIEW_COMMUNICATIONS')    && { id: 'communications' as const,    label: 'Communications',     icon: Megaphone },
        ].filter(Boolean) as NavItem[],
      },
      {
        label: 'Ticketing',
        items: [
          // Ticketing module disabled
          // canSee('VIEW_TICKETING')    && { id: 'ticketing' as const,     label: 'Events & Tickets', icon: Ticket },
          // canSee('VIEW_REPORTS')      && { id: 'reports' as const,       label: 'Reports',          icon: BarChart3 },
        ].filter(Boolean) as NavItem[],
      },
      {
        label: 'Properties',
        items: [
          canSee('VIEW_RENT') && { id: 'rent-properties' as const, label: 'Properties', icon: Building2 },
          canSee('VIEW_RENT') && { id: 'rent-add-manager' as const, label: 'Property company', icon: UserPlus },
        ].filter(Boolean) as NavItem[],
      },
      {
        label: 'Analytics',
        items: [
          canSee('VIEW_COOKIE_CONSENT') && { id: 'cookie-consent' as const, label: 'Cookie Consent', icon: Cookie },
          // Ticketing module chilled — funnel drops are ticket-purchase analytics
          // canSee('VIEW_FUNNEL_DROPS') && { id: 'funnel-drops' as const,  label: 'Funnel Drop-offs', icon: TrendingDown },
        ].filter(Boolean) as NavItem[],
      },
      {
        label: 'System',
        items: [
          canSee('VIEW_SYSTEM')  && systemItem,
          canSee('VIEW_AUDIT')   && { id: 'audit' as const,   label: 'Audit Log',      icon: FileText },
          canSee('VIEW_CONFIGS') && { id: 'configs' as const, label: 'Configs',        icon: Settings },
          isSuperAdmin           && { id: 'admins' as const,  label: 'Admin Accounts', icon: UserCog },
        ].filter(Boolean) as NavItem[],
      },
    ].filter((s) => s.items.length > 0)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openIncidents, me])

  // If current view is no longer visible (permissions changed), redirect to first available.
  useEffect(() => {
    if (me === null) return // still loading
    const allItems = navSections.flatMap((s) => s.items)
    if (allItems.length > 0 && !allItems.find((i) => i.id === view)) {
      setView(allItems[0].id)
    }
  }, [navSections, me, view])

  // ── Collapsible nav sections ─────────────────────────────────────────────
  const [collapsedSections, setCollapsedSections] = useState<Set<string>>(() => {
    try {
      const saved = localStorage.getItem('scanny-admin-nav-collapsed')
      return saved ? new Set(JSON.parse(saved) as string[]) : new Set<string>()
    } catch { return new Set<string>() }
  })

  // Accordion: keep only the section containing the active view open
  useEffect(() => {
    const activeSection = navSections.find((s) => s.items.some((i) => i.id === view))
    if (!activeSection) return
    const activeLabel = activeSection.label
    const next = new Set(
      navSections
        .map((s) => s.label)
        .filter((label): label is string => Boolean(label) && label !== activeLabel),
    )
    setCollapsedSections((prev) => {
      if (prev.size === next.size && [...next].every((label) => prev.has(label))) return prev
      try { localStorage.setItem('scanny-admin-nav-collapsed', JSON.stringify([...next])) } catch { /* ignore */ }
      return next
    })
  }, [view, navSections])

  function toggleSection(label: string) {
    setCollapsedSections((prev) => {
      const isCollapsed = prev.has(label)
      let next: Set<string>
      if (isCollapsed) {
        // Opening this section folds every other labeled section
        next = new Set(
          navSections
            .map((s) => s.label)
            .filter((sectionLabel): sectionLabel is string => Boolean(sectionLabel) && sectionLabel !== label),
        )
      } else {
        next = new Set(prev)
        next.add(label)
      }
      try { localStorage.setItem('scanny-admin-nav-collapsed', JSON.stringify([...next])) } catch { /* ignore */ }
      return next
    })
  }


  const meta = PAGE_META[view]
  const profileLabel = isSuperAdmin ? 'Super Admin' : 'Admin'
  const initials = kcUsername
    .split(' ')
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase() || 'SA'

  return (
    <div className="admin-shell">
      <Toaster />
      {mobileNavOpen && (
        <div className="admin-mobile-backdrop" onClick={() => setMobileNavOpen(false)} aria-hidden="true" />
      )}
      <aside
        className={`admin-sidebar${sidebarCollapsed ? ' sidebar-collapsed' : ''}${mobileNavOpen ? ' mobile-open' : ''}`}
        aria-label="Admin navigation"
      >
        <div className="admin-brand">
          <img src="/koddlylogo3.png" alt="Koddly" className="admin-brand-logo" />
          <div className="admin-brand-text">
            <strong>Koddly</strong>
            <span>Admin Console</span>
          </div>
          <button
            type="button"
            className="admin-sidebar-collapse-btn"
            title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            onClick={() => setSidebarCollapsed((c) => !c)}
          >
            {sidebarCollapsed ? <ChevronRight size={14} /> : <ChevronLeft size={14} />}
          </button>
          <button
            type="button"
            className="admin-mobile-close"
            aria-label="Close menu"
            onClick={() => setMobileNavOpen(false)}
          >
            <X size={18} />
          </button>
        </div>

        <Separator className="my-1" />

        <nav className="admin-nav" aria-label="Admin sections">
          {navSections.map((section) => {
            const sectionKey = section.label ?? '__no-label__'
            const isSectionCollapsed = !sidebarCollapsed && collapsedSections.has(sectionKey)
            const hasActive = section.items.some((i) => i.id === view)
            return (
              <div key={sectionKey} className="admin-nav-section">
                {!sidebarCollapsed && section.label && (
                  <button
                    type="button"
                    className={`admin-nav-section-toggle${hasActive ? ' has-active' : ''}`}
                    onClick={() => toggleSection(sectionKey)}
                    aria-expanded={!isSectionCollapsed}
                  >
                    <span>{section.label}</span>
                    <ChevronRight
                      size={11}
                      strokeWidth={1.15}
                      className={`admin-nav-section-chevron${isSectionCollapsed ? '' : ' open'}`}
                    />
                  </button>
                )}
                <div className={`admin-nav-section-items${isSectionCollapsed ? ' collapsed' : ''}`}>
                  <div>
                    {section.items.map(({ id, label, icon: Icon, badge, badgeType }) => (
                      <button
                        key={id}
                        type="button"
                        title={sidebarCollapsed ? label : undefined}
                        className={view === id ? 'active' : ''}
                        onClick={() => {
                          setView(id)
                          setMobileNavOpen(false)
                        }}
                      >
                        <Icon size={15} strokeWidth={1.15} />
                        {!sidebarCollapsed && <span style={{ flex: 1 }}>{label}</span>}
                        {!sidebarCollapsed && badge ? (
                          <span className={`admin-nav-badge ${badgeType === 'green' ? 'green' : ''}`}>
                            {badge}
                          </span>
                        ) : null}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )
          })}
        </nav>

        <div className={`admin-profile${sidebarCollapsed ? ' admin-profile-collapsed' : ''}`}>
          <div className="admin-profile-avatar">{initials}</div>
          {!sidebarCollapsed && (
            <div className="admin-profile-info">
              <strong>{kcUsername}</strong>
              <span>{profileLabel}</span>
            </div>
          )}
          <button
            type="button"
            className="admin-dark-toggle"
            title="Sign out"
            onClick={() => setShowLogoutDialog(true)}
          >
            <LogOut size={14} />
          </button>
        </div>
      </aside>

      <AlertDialog open={showLogoutDialog} onOpenChange={setShowLogoutDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Log out of Koddly?</AlertDialogTitle>
            <AlertDialogDescription>
              You will be signed out of the admin console and returned to the sign-in page.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                setShowLogoutDialog(false)
                onLogout?.()
              }}
            >
              Log out
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <section className="admin-workspace">
        <header className="admin-topbar">
          <button
            type="button"
            className="admin-mobile-toggle"
            aria-label="Open menu"
            aria-expanded={mobileNavOpen}
            onClick={() => setMobileNavOpen(true)}
          >
            <Menu size={20} />
          </button>
          <div className="admin-topbar-left">
            <p className="eyebrow">{meta.eyebrow}</p>
            <h2>{meta.title}</h2>
          </div>
          <div className="admin-topbar-right">
            <button
              type="button"
              className="admin-dark-toggle"
              title={darkMode ? 'Light mode' : 'Dark mode'}
              onClick={() => setDarkMode((v: boolean) => !v)}
            >
              {darkMode ? <Sun size={14} /> : <Moon size={14} />}
            </button>

            <Button
              variant="outline"
              size="icon"
              aria-label="Notifications"
              className="relative"
              onClick={() => setShowNotifications(true)}
            >
              <Bell className="size-4" />
              {unread > 0 && (
                <span className="absolute top-1.5 right-1.5 size-2 rounded-full bg-destructive" />
              )}
            </Button>
          </div>
        </header>

        <div className="admin-page">
          {view === 'overview' && <OverviewPage />}
          {view === 'platform-revenue' && <PlatformRevenuePage />}
          {view === 'merchants' && <MerchantsPage onAddMerchant={() => setView('add-merchant')} />}
          {view === 'add-merchant' && (
            <AddMerchantPage
              onBack={() => setView('merchants')}
              onCreated={() => setView('merchants')}
            />
          )}
          {view === 'orders' && <OrdersPage />}
          {/* Ticketing module disabled */}
          {/* {view === 'ticketing' && <TicketingPage />} */}
          {view === 'users' && <UsersPage />}
          {view === 'communications' && <CommunicationsPage />}
          {view === 'revenue' && <RevenuePaymentsPage />}
          {view === 'cash-collections' && <CashCollectionsPage />}
          {view === 'qr-activity' && <QRActivityPage />}
          {view === 'cookie-consent' && <CookieConsentPage />}
          {/* {view === 'reports' && <ReportsPage />} */}
          {/* Ticketing module chilled */}
          {/* {view === 'funnel-drops' && <FunnelDropsPage />} */}
          {view === 'system' && <SystemHealthPage />}
          {view === 'audit' && <AuditLogPage />}
          {view === 'configs' && <ConfigsPage />}
          {view === 'admins' && <AdminsPage />}
          {view === 'rent-properties' && <RentPropertiesPage />}
          {view === 'rent-add-manager' && <RentAddManagerPage />}
          {view === 'accounting-restaurants' && <RestaurantsFinancialPage />}
          {/* {view === 'accounting-ticketing' && <TicketingFinancialPage />} */}
          {view === 'accounting-properties' && <PropertiesFinancialPage />}
          {view === 'accounting-ledger' && <AccountingLedgerPage />}
        </div>

        <Sheet open={showNotifications} onOpenChange={setShowNotifications}>
          <SheetContent side="right" className="w-full sm:max-w-sm flex flex-col gap-0 p-0">
            <SheetHeader className="border-b border-border px-6 py-4">
              <SheetTitle>Notifications</SheetTitle>
              <SheetDescription>Platform alerts and recent activity</SheetDescription>
            </SheetHeader>
            <div className="flex-1 overflow-y-auto">
              <AdminNotificationsPanel
                notifications={notifications}
                unread={unread}
                loading={notifLoading}
                error={notifError}
                onMarkAllRead={markAllRead}
              />
            </div>
          </SheetContent>
        </Sheet>
      </section>
    </div>
  )
}

function AdminNotificationsPanel({
  notifications,
  unread,
  loading,
  error,
  onMarkAllRead,
}: {
  notifications: Array<{
    id: string
    icon: string
    title: string
    sub: string
    timestamp: string
    type: string
    unread: boolean
  }>
  unread: number
  loading: boolean
  error: string | null
  onMarkAllRead: () => void
}) {
  const pagination = usePagination(notifications, { initialPageSize: 10 })

  return (
    <div>
      <div style={{ padding: '14px 20px 10px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontSize: 13, color: 'var(--muted-foreground)' }}>
            {notifications.length === 0
              ? 'No notifications'
              : unread > 0
                ? <><strong style={{ color: 'var(--foreground)' }}>{unread}</strong> unread</>
                : 'All caught up'}
          </span>
        </div>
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

      <div>
        <p style={{ margin: 0, padding: '10px 20px 4px', fontSize: 10, fontWeight: 600, letterSpacing: '0.1em', textTransform: 'uppercase', color: 'var(--muted-foreground)' }}>
          Recent
        </p>
        {loading && (
          <div style={{ padding: '16px 20px' }}>
            <InlineSpinner label="Loading…" />
          </div>
        )}
        {error && (
          <p style={{ padding: '16px 20px', fontSize: 13, color: 'var(--destructive)' }}>{error}</p>
        )}
        {!loading && !error && notifications.length === 0 && (
          <p style={{ padding: '16px 20px', fontSize: 13, color: 'var(--muted-foreground)' }}>
            No notifications yet.
          </p>
        )}
        {pagination.pageItems.map((n) => (
          <div
            key={n.id}
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: 12,
              padding: '12px 20px',
              borderBottom: '1px solid var(--border)',
              background: n.unread ? 'oklch(from var(--primary) l c h / 3%)' : 'transparent',
            }}
          >
            <div style={{
              width: 36,
              height: 36,
              borderRadius: 10,
              background: notifBg(n.type),
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 16,
              flexShrink: 0,
            }}>
              {n.icon}
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <p style={{ margin: 0, fontSize: 13, fontWeight: n.unread ? 600 : 400, color: 'var(--foreground)', lineHeight: 1.35 }}>
                {n.title}
              </p>
              <p style={{ margin: '2px 0 0', fontSize: 11, color: 'var(--muted-foreground)', lineHeight: 1.4 }}>
                {n.sub}
              </p>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 6, flexShrink: 0 }}>
              <span style={{ fontSize: 11, color: 'var(--muted-foreground)', whiteSpace: 'nowrap' }}>
                {relativeTime(n.timestamp)}
              </span>
              {n.unread && (
                <span style={{ width: 7, height: 7, borderRadius: '50%', background: 'var(--destructive)', display: 'block' }} />
              )}
            </div>
          </div>
        ))}
        <PaginationBar pagination={pagination} hideWhenEmpty={false} />
      </div>
    </div>
  )
}
