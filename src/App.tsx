import { type ChangeEvent, useCallback, useEffect, useMemo, useState } from 'react'
import { ArrowLeftRight, Banknote, BarChart3, BedDouble, Bell, BookOpen, CalendarCheck, Check, ChevronDown, ChevronLeft, ChevronRight, Gift, History, Home, Landmark, LayoutDashboard, Megaphone, Menu, Moon, Package, Plus, Scale, Search, Settings2, ShoppingBag, ShoppingCart, Sun, Trash, UtensilsCrossed, Warehouse, X } from 'lucide-react'
import { toast } from 'sonner'
import { Toaster } from '@/components/ui/sonner'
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
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { DanceLoader } from './components/DanceLoader'
import { Input } from '@/components/ui/input'
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from '@/components/ui/sheet'
import { useBusinessData } from './hooks/useBusinessData'
import { useCatalog } from './hooks/useCatalog'
import { useMerchantBroadcasts } from './hooks/useMerchantBroadcasts'
import { useOrders } from './hooks/useOrders'
import type {
  Business as ApiBusiness,
  CatalogItem as ApiCatalogItem,
  CreateCatalogItemRequest,
  Order as ApiOrder,
  OrderStatus,
  PaymentStatus,
} from './api/types'
import { scannyApi } from './api/services'
import { OperationsHub, type OperationsTab } from './operations/OperationsHub'
import { InventoryPage } from './inventory/InventoryPage'
import { SalesPage } from './sales/SalesPage'
import { AccountingPage } from './accounting/AccountingPage'
import {
  InventoryAdjustPage,
  InventoryTransferPage,
  InventoryWastePage,
} from './inventory/InventoryActionPage'
import { PurchaseOrdersPage } from './inventory/PurchaseOrdersPage'
import { SuppliersPage } from './inventory/SuppliersPage'
import { VarianceReportPage } from './inventory/VarianceReportPage'
import { FloorPlanPage } from './floor-plan/FloorPlanPage'
import { hasPermission, type PermissionId } from './operations/roleCatalog'
import type { StaffRole } from './api/operations'
import { dailySeries } from './lib/orderAnalytics'
import { businessSupportsOffers, isHotelBusiness } from './lib/businessType'
import { applyDarkMode, persistDarkMode, readDarkMode } from './lib/theme'
import { AnnouncementsPanel } from './components/AnnouncementsPanel'
import { BookedRoomsTab } from './components/BookedRoomsTab'
import { KitchenDisplayPage } from './kitchen/KitchenDisplayPage'
import { currency, merchantPayoutOf } from './lib/money'
import {
  AddItemForm,
  CatalogPage,
  Dashboard,
  emptyBusiness,
  NotificationsPanel,
  OverviewPage,
  ReportsPage,
  CustomersPage,
  SidebarProfile,
  Sparkline,
} from './merchant'
import './App.css'

type CatalogItem = ApiCatalogItem
type Business = ApiBusiness
type Order = ApiOrder

export default function App({
  onLogout,
  onBackToLanding: _onBackToLanding,
  kcUsername: _kcUsername,
}: {
  onLogout?: () => void
  onBackToLanding?: () => void
  kcUsername?: string
}) {
  const {
    businesses,
    selectedBusiness,
    selectBusiness,
    orders,
    merchant,
    loading: sessionLoading,
    error: sessionError,
    accountSuspended,
    suspendedMessage,
    refreshBusiness,
    refreshBusinesses,
    loadOrders,
    setOrders,
    updateLocalItems,
    updateLocalCategories,
    staffMode,
    staffName,
    staffRole,
    logoutStaff,
  } = useBusinessData()

  const [view, setView] = useState('account')
  const [inventoryNavOpen, setInventoryNavOpen] = useState(false)
  const [operationsNavOpen, setOperationsNavOpen] = useState(false)
  const [floorPlanNavOpen, setFloorPlanNavOpen] = useState(false)
  const [catalogNavOpen, setCatalogNavOpen] = useState(false)
  const [ordersNavOpen, setOrdersNavOpen] = useState(false)
  /** Accordion: only one sidebar group open at a time; pass null to fold all. */
  const openOnlyNavGroup = (group: 'inventory' | 'catalog' | 'orders' | 'operations' | 'floor-plan' | null) => {
    setInventoryNavOpen(group === 'inventory')
    setCatalogNavOpen(group === 'catalog')
    setOrdersNavOpen(group === 'orders')
    setOperationsNavOpen(group === 'operations')
    setFloorPlanNavOpen(group === 'floor-plan')
  }
  const [showLogoutDialog, setShowLogoutDialog] = useState(false)
  const [showMobileNav, setShowMobileNav] = useState(false)
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try { return localStorage.getItem('scanny-merchant-sidebar-collapsed') === '1' } catch { return false }
  })
  const [showAddItem, setShowAddItem] = useState(false)
  const [addItemSection, setAddItemSection] = useState<'food' | 'lodging'>('food')
  const [editingItem, setEditingItem] = useState<CatalogItem | null>(null)
  const [showNotifications, setShowNotifications] = useState(false)
  const [showAnnouncements, setShowAnnouncements] = useState(false)
  const [darkMode, setDarkMode] = useState(() => readDarkMode())
  // Inventory toolbar state — lifted so the topbar can host these controls
  const [invSearch, setInvSearch] = useState('')
  const [invMovementSearch, setInvMovementSearch] = useState('')
  const [invShowAdd, setInvShowAdd] = useState(false)
  const [invShowAddRecipe, setInvShowAddRecipe] = useState(false)
  const invTab: 'stock' | 'recipes' | 'movements' =
    view === 'inventory-recipes' ? 'recipes' : view === 'inventory-movements' ? 'movements' : 'stock'
  const isInventoryStockView =
    view === 'inventory' || view === 'inventory-recipes' || view === 'inventory-movements'
  const {
    broadcasts,
    unread: broadcastUnread,
    bannerBroadcast,
    markRead: markBroadcastRead,
    dismiss: dismissBroadcast,
  } = useMerchantBroadcasts(!staffMode)
  const [actionError, setActionError] = useState<string | null>(null)
  const [logoUploading, setLogoUploading] = useState(false)
  const [branchOverviewCounts, setBranchOverviewCounts] = useState<Record<string, { openOrders: number; kitchenOrders: number }>>({})
  const [branchOverviewLoading, setBranchOverviewLoading] = useState(false)
  // Incremented whenever a payment-related realtime event arrives so AccountingPage re-fetches.
  const [accountingRefreshKey, setAccountingRefreshKey] = useState(0)
  const [bookedRoomsRefreshKey, setBookedRoomsRefreshKey] = useState(0)

  // Block disallowed views for staff (Overview + Reports are owner / general manager only)
  useEffect(() => {
    if (!staffMode || !staffRole) return
    const merchantOnlyViews = new Set([
      'account',
      'operations',
      'operations-roles',
      'operations-settings',
      'operations-branches',
      'reports',
      'customers',
      'inventory',
      'inventory-recipes',
      'inventory-movements',
      'inventory-transfer',
      'inventory-adjust',
      'inventory-waste',
      'inventory-purchase-orders',
      'inventory-suppliers',
      'inventory-variance',
      'floor-plan',
      'floor-plan-live',
      'floor-plan-edit',
    ])
    const viewPermMap: Record<string, PermissionId> = {
      catalog: 'catalog:read',
      'catalog-food': 'catalog:read',
      'catalog-rooms': 'catalog:read',
      'catalog-booked': 'catalog:read',
      dashboard: 'orders:read',
      kitchen: 'kitchen:view',
      sales: 'reports:read',
    }
    const blocked =
      merchantOnlyViews.has(view) ||
      (viewPermMap[view] != null && !hasPermission(staffRole as StaffRole, viewPermMap[view]))
    if (!blocked) return

    const fallbacks: Array<{ id: string; perm: PermissionId }> = [
      { id: 'dashboard', perm: 'orders:read' },
      { id: 'kitchen', perm: 'kitchen:view' },
      { id: 'catalog', perm: 'catalog:read' },
    ]
    const next = fallbacks.find((f) => hasPermission(staffRole as StaffRole, f.perm))
    const nextView = next?.id ?? 'dashboard'
    setView(nextView)
    if (nextView === 'dashboard' || nextView === 'kitchen' || nextView === 'catalog-booked') {
      openOnlyNavGroup('orders')
    } else if (nextView === 'catalog' || nextView === 'catalog-food' || nextView === 'catalog-rooms') {
      openOnlyNavGroup('catalog')
    } else {
      openOnlyNavGroup(null)
    }
  }, [view, staffMode, staffRole])

  const business = selectedBusiness ?? emptyBusiness

  // Offers are restaurant-only — bounce hotels (and other types) off that view.
  useEffect(() => {
    if (view === 'customers' && !businessSupportsOffers(business.type)) {
      setView('account')
    }
  }, [view, business.type])
  const operationViews = new Set(['operations', 'operations-roles', 'operations-settings', 'operations-branches'])
  const operationTabByView: Record<string, OperationsTab> = {
    operations: 'roles',
    'operations-roles': 'roles',
    'operations-settings': 'settings',
    'operations-branches': 'branches',
  }
  const hourOfDay = new Date().getHours()
  const timeGreeting = hourOfDay < 12 ? 'Good morning' : hourOfDay < 18 ? 'Good afternoon' : 'Good evening'
  const welcomeName = business.branchLabel || business.name || merchant?.businessName || business.ownerName || 'Merchant'
  const catalogHook = useCatalog(business.id)
  const ordersHook = useOrders(business.id)

  const openOrdersTrend = useMemo(
    () =>
      dailySeries(
        orders.filter((order) => order.businessId === business.id),
        (dayOrders) =>
          dayOrders.filter((order) => order.status !== 'Completed' && order.status !== 'Cancelled').length,
      ),
    [orders, business.id],
  )
  const paidSalesTrend = useMemo(
    () =>
      dailySeries(
        orders.filter((order) => order.businessId === business.id),
        (dayOrders) =>
          dayOrders
            .filter((order) => order.paymentStatus === 'Paid')
            .reduce((sum, order) => sum + (order.merchantPayout ?? order.subtotal ?? order.total), 0),
      ),
    [orders, business.id],
  )
  const catalogTrend = useMemo(
    () => Array.from({ length: 7 }, () => (business.items ?? []).filter((item) => item.available).length),
    [business.items],
  )

  // Toggle dark mode with 'D' key
  useEffect(() => {
    function handleKeyPress(e: KeyboardEvent) {
      if (e.key === 'd' || e.key === 'D') {
        if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
          return
        }
        setDarkMode((prev: boolean) => {
          const newMode = !prev
          persistDarkMode(newMode)
          return newMode
        })
      }
    }
    window.addEventListener('keydown', handleKeyPress)
    return () => window.removeEventListener('keydown', handleKeyPress)
  }, [])

  useEffect(() => {
    applyDarkMode(darkMode)
  }, [darkMode])

  useEffect(() => {
    document.body.classList.toggle('mobile-nav-open', showMobileNav)
    return () => document.body.classList.remove('mobile-nav-open')
  }, [showMobileNav])

  useEffect(() => {
    try { localStorage.setItem('scanny-merchant-sidebar-collapsed', sidebarCollapsed ? '1' : '0') } catch { /* ignore */ }
  }, [sidebarCollapsed])

  const loadBranchOverviewCounts = useCallback(async () => {
    const pairs = await Promise.all(
      businesses.map(async (b) => {
        try {
          const branchOrders = await scannyApi.orders.list(b.id)
          const openOrders = branchOrders.filter(
            (o) => o.status !== 'Completed' && o.status !== 'Cancelled',
          ).length
          const kitchenOrders = branchOrders.filter(
            (o) =>
              ['Pending', 'Preparing', 'Ready'].includes(o.status) &&
              (!o.items || o.items.some((i: any) => !i.checkInDate && i.itemKind !== 'ROOM' && i.itemKind !== 'SUITE')),
          ).length
          return [b.id, { openOrders, kitchenOrders }] as const
        } catch {
          return [b.id, { openOrders: 0, kitchenOrders: 0 }] as const
        }
      }),
    )
    setBranchOverviewCounts(Object.fromEntries(pairs))
  }, [businesses])

  // Owner-only: keep branch cards fresh with realtime + polling fallback.
  useEffect(() => {
    if (staffMode) return
    if (businesses.length <= 1) {
      setBranchOverviewCounts({})
      return
    }

    let cancelled = false
    let client: { close: () => void } | null = null
    setBranchOverviewLoading(true)

    ;(async () => {
      try {
        await loadBranchOverviewCounts()
      } finally {
        if (!cancelled) setBranchOverviewLoading(false)
      }
    })()

    async function startRealtime() {
      const { createRealtimeClient } = await import('./lib/realtime')
      const keycloak = (await import('./keycloak')).default
      if (cancelled) return
      client = createRealtimeClient({
        channels: businesses.map((b) => `orders:${b.id}`),
        getToken: async () => {
          try {
            await keycloak.updateToken(30)
            return keycloak.token
          } catch {
            return keycloak.token
          }
        },
        poll: loadBranchOverviewCounts,
        pollIntervalMs: 15000,
        onEvent: (event) => {
          if (event.type?.startsWith('ORDER') || event.type === 'ORDERS_CLEARED') {
            void loadBranchOverviewCounts()
          }
        },
      })
    }

    void startRealtime()

    return () => {
      cancelled = true
      client?.close()
    }
  }, [staffMode, businesses, loadBranchOverviewCounts])

  // Realtime orders with polling fallback — subscribe to ALL businesses so
  // switching to a branch never has a gap where events are missed.
  useEffect(() => {
    if (!business.id) return
    let client: { close: () => void } | null = null
    let cancelled = false

    const allChannels = [
      ...businesses.map((b) => `orders:${b.id}`),
      `catalog:${business.id}`,
    ]

    async function start() {
      const { createRealtimeClient } = await import('./lib/realtime')
      const keycloak = (await import('./keycloak')).default
      if (cancelled) return
      client = createRealtimeClient({
        channels: allChannels,
        getToken: async () => {
          try {
            await keycloak.updateToken(30)
            return keycloak.token
          } catch {
            return keycloak.token
          }
        },
        poll: () => {
          void loadOrders(business.id)
          setAccountingRefreshKey((k) => k + 1)
        },
        pollIntervalMs: 15000,
        onEvent: (event) => {
          if (event.type?.startsWith('ORDER') || event.type === 'ORDERS_CLEARED') {
            // Refresh orders for whichever branch the event belongs to.
            // loadOrders merges by businessId so other branches are not wiped.
            const eventBusinessId = event.businessId ?? event.channel?.split(':')[1]
            if (eventBusinessId) {
              void loadOrders(eventBusinessId)
            }
            // Payment events mean the ledger has a new row — tell AccountingPage to re-fetch.
            if (
              event.type === 'ORDER_PAYMENT_UPDATED' ||
              event.type === 'ORDER_CREATED'
            ) {
              setAccountingRefreshKey((k) => k + 1)
            }
            // Lodging bookings flip roomStatus — refresh catalog so the room
            // drops off Rooms & suites without a manual page refresh.
            if (
              event.type === 'ORDER_CREATED' ||
              event.type === 'ORDER_PAYMENT_UPDATED'
            ) {
              const lodgingBizId = eventBusinessId ?? business.id
              void refreshBusiness(lodgingBizId)
              setBookedRoomsRefreshKey((k) => k + 1)
            }
          }
          if (event.type?.startsWith('CATALOG_') && event.businessId) {
            void refreshBusiness(event.businessId)
            setBookedRoomsRefreshKey((k) => k + 1)
          }
        },
      })
    }

    void start()
    return () => {
      cancelled = true
      client?.close()
    }
  }, [business.id, businesses, loadOrders, refreshBusiness])

  const businessOrders = orders.filter((order) => order.businessId === business.id)
  const pendingCount = businessOrders.filter(
    (order) => order.status !== 'Completed' && order.status !== 'Cancelled',
  ).length
  const kitchenCount = businessOrders.filter(
    (order) =>
      (order.status === 'Pending' || order.status === 'Preparing' || order.status === 'Ready') &&
      (!order.items || order.items.some((i: any) => !i.checkInDate && i.itemKind !== 'ROOM' && i.itemKind !== 'SUITE')),
  ).length
  // Active rooms (booked / occupied / checkout / maintenance) — matches Booked rooms tab.
  const bookedRoomsCount = (business.items ?? []).filter((item) => {
    const lodging = item.itemKind === 'ROOM' || item.itemKind === 'SUITE'
    return lodging && item.roomStatus != null && item.roomStatus !== 'VACANT'
  }).length
  // Orders nav badge = kitchen tickets + booked rooms only (not every open order).
  const ordersBadgeCount = kitchenCount + (isHotelBusiness(business.type) ? bookedRoomsCount : 0)
  const paidTotal = businessOrders
    .filter((order) => order.paymentStatus === 'Paid')
    .reduce((sum, _order) => sum + merchantPayoutOf(_order), 0)
  const availableItems = (business.items ?? []).filter((item) => item.available).length

  async function handleCreateCatalogItem(data: CreateCatalogItemRequest) {
    if (!business.id) return
    setActionError(null)
    try {
      await catalogHook.createItem(data)
      await refreshBusiness(business.id)
      setShowAddItem(false)
      setEditingItem(null)
      toast.success('Item created successfully')
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to create item'
      setActionError(message)
      toast.error(message)
    }
  }

  async function handleUpdateCatalogItem(itemId: string, data: Partial<CatalogItem>) {
    if (!business.id) return
    setActionError(null)
    try {
      await catalogHook.updateItem(itemId, {
        name: data.name,
        category: data.category,
        price: data.price,
        description: data.description,
        imageUrl: data.imageUrl,
        imageUrls: data.imageUrls,
        details: data.details,
        ingredients: data.ingredients,
        available: data.available,
        discountPercent: data.discountPercent,
        itemKind: data.itemKind,
        capacity: data.capacity,
        amenities: data.amenities,
        unitsAvailable: data.unitsAvailable,
        recipeId: data.recipeId,
        assumedProductionCost: data.assumedProductionCost,
      })
      await refreshBusiness(business.id)
      setEditingItem(null)
      setShowAddItem(false)
      toast.success('Item updated successfully')
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to update item'
      setActionError(message)
      toast.error(message)
    }
  }

  async function handleDeleteCatalogItem(itemId: string) {
    if (!business.id) return
    setActionError(null)
    try {
      await catalogHook.deleteItem(itemId)
      updateLocalItems(
        business.id,
        (business.items ?? []).filter((entry) => entry.id !== itemId),
      )
      setEditingItem(null)
      setShowAddItem(false)
      toast.success('Item deleted successfully')
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to delete item'
      setActionError(message)
      toast.error(message)
    }
  }

  async function handleAddCategory(name: string) {
    if (!business.id) {
      throw new Error('Business not loaded')
    }
    setActionError(null)
    try {
      const categories = await catalogHook.addCategory(name)
      if (Array.isArray(categories) && categories.length) {
        updateLocalCategories(business.id, categories)
      }
      await refreshBusiness(business.id)
      toast.success('Category added successfully')
      return categories
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to add category'
      setActionError(message)
      toast.error(message)
      throw err
    }
  }

  async function updateStatus(orderId: string, status: OrderStatus) {
    setActionError(null)
    try {
      const updated = await ordersHook.updateStatus(orderId, status)
      setOrders((current) =>
        current.map((order) => (order.id === orderId ? updated : order)),
      )
      toast.success(`Order status updated to ${status}`)
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to update status'
      setActionError(message)
      toast.error(message)
    }
  }

  async function updatePayment(orderId: string, paymentStatus: PaymentStatus) {
    setActionError(null)
    try {
      const updated = await ordersHook.updatePayment(orderId, paymentStatus)
      setOrders((current) =>
        current.map((order) => (order.id === orderId ? updated : order)),
      )
      toast.success(`Payment marked as ${paymentStatus}`)
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to update payment'
      setActionError(message)
      toast.error(message)
    }
  }

  async function clearCompleted() {
    if (!business.id) return
    setActionError(null)
    try {
      await ordersHook.clearCompleted()
      setOrders((current) =>
        current.filter(
          (order) =>
            order.businessId !== business.id ||
            (order.status !== 'Completed' && order.status !== 'Cancelled'),
        ),
      )
      toast.success('Completed orders cleared')
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to clear completed orders'
      setActionError(message)
      toast.error(message)
    }
  }

  async function handleLogoUpload(dataUrl: string) {
    setLogoUploading(true)
    setActionError(null)
    try {
      await scannyApi.merchant.updateProfile({ businessLogoUrl: dataUrl })
      await refreshBusinesses()
      toast.success('Logo updated successfully')
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to upload logo'
      setActionError(message)
      toast.error(message)
    } finally {
      setLogoUploading(false)
    }
  }

  function handleLogout() {
    if (staffMode) {
      logoutStaff()
    }
    if (onLogout) {
      onLogout()
    } else {
      window.location.reload()
    }
  }

  if (sessionLoading) {
    return (
      <main className="company-shell" style={{ display: 'grid', placeItems: 'center', minHeight: '100vh' }}>
        <DanceLoader label="Opening your portal…" />
      </main>
    )
  }

  if (accountSuspended) {
    return (
      <main className="company-shell" style={{ display: 'grid', placeItems: 'center', minHeight: '100vh', padding: 24 }}>
        <div style={{ maxWidth: 440, textAlign: 'center', display: 'grid', gap: 16 }}>
          <div style={{ width: 56, height: 56, borderRadius: '50%', background: 'oklch(0.96 0.02 30 / 0.2)', border: '1px solid oklch(0.577 0.245 27.325 / 0.3)', display: 'grid', placeItems: 'center', margin: '0 auto' }}>
            <span style={{ fontSize: 24 }}>🚫</span>
          </div>
          <h1 style={{ margin: 0, fontSize: 22, color: 'var(--foreground)' }}>Account suspended</h1>
          <p style={{ margin: 0, color: 'var(--muted-foreground)', fontSize: 14, lineHeight: 1.6 }}>
            {suspendedMessage || 'Your account has been suspended. Please contact the system administrator.'}
          </p>
          <p style={{ margin: 0, color: 'var(--muted-foreground)', fontSize: 13 }}>
            If you believe this is a mistake, reach out to{' '}
            <a href="mailto:alsekx@gmail.com" style={{ color: 'var(--primary)' }}>alsekx@gmail.com</a>
          </p>
          <Button type="button" variant="outline" onClick={handleLogout} style={{ width: 'fit-content', margin: '0 auto' }}>
            Sign out
          </Button>
        </div>
      </main>
    )
  }

  if (!business.id) {
    return (
      <main className="company-shell" style={{ display: 'grid', placeItems: 'center', minHeight: '100vh', padding: 24 }}>
        <div style={{ maxWidth: 420, textAlign: 'center', display: 'grid', gap: 12 }}>
          <h1 style={{ margin: 0, fontSize: 22 }}>Couldn’t load your business</h1>
          <p style={{ margin: 0, color: 'var(--muted-foreground, #6b7280)' }}>
            {sessionError || 'Your session loaded, but no business data came back. Try again or sign in again.'}
          </p>
          <div style={{ display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap' }}>
            <Button type="button" onClick={() => void refreshBusinesses()}>
              Retry
            </Button>
            <Button type="button" variant="outline" onClick={handleLogout}>
              Sign out
            </Button>
          </div>
        </div>
      </main>
    )
  }

  return (
    <main className="company-shell">
      <Toaster />
      <aside className={`company-sidebar${showMobileNav ? ' mobile-open' : ''}${sidebarCollapsed ? ' sidebar-collapsed' : ''}`} aria-label="Company workspace navigation">
        {/* Mobile close button */}
        <button
          type="button"
          className="mobile-nav-close"
          aria-label="Close navigation"
          onClick={() => setShowMobileNav(false)}
        >
          <X size={20} />
        </button>
        <div className="sidebar-brand">
          <img
            src="/koddlylogo3.png"
            alt="Koddly"
            className="sidebar-brand-logo"
          />
          <div className="sidebar-brand-text">
            <strong>Koddly</strong>
            <span>{staffMode ? (staffRole ?? 'Staff') + ' Portal' : 'Merchant Portal'}</span>
          </div>
          <button
            type="button"
            className="sidebar-collapse-btn"
            title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            onClick={() => setSidebarCollapsed((c) => !c)}
          >
            {sidebarCollapsed ? <ChevronRight size={14} strokeWidth={1.15} /> : <ChevronLeft size={14} strokeWidth={1.15} />}
          </button>
        </div>

        <nav className="side-nav" aria-label="Workspace sections">
          {([
            { id: 'account', label: 'Overview', icon: Home, merchantOnly: true },
            {
              id: 'inventory',
              label: 'Inventory',
              icon: Warehouse,
              merchantOnly: true,
              children: [
                { id: 'inventory-suppliers', label: 'Suppliers', icon: ShoppingCart },
                { id: 'inventory-purchase-orders', label: 'Purchase Orders', icon: Package },
                {
                  id: 'inventory',
                  label: 'Stock',
                  icon: Warehouse,
                  // Recipes / Movements nest under Stock — not peer inventory sections.
                  sub: [
                    { id: 'inventory-recipes', label: 'Recipes', icon: BookOpen },
                    { id: 'inventory-movements', label: 'Movements', icon: History },
                  ],
                },
                { id: 'inventory-transfer', label: 'Transfer', icon: ArrowLeftRight },
                { id: 'inventory-adjust', label: 'Adjust', icon: Scale },
                { id: 'inventory-waste', label: 'Waste', icon: Trash },
                { id: 'inventory-variance', label: 'Variance', icon: BarChart3 },
              ],
            },
            { id: 'catalog', label: 'Catalog', icon: Package, perm: 'catalog:read' as PermissionId,
              // Hotel merchants get Food + Rooms sub-items; Booked rooms lives under Orders
              children: isHotelBusiness(business.type) ? [
                { id: 'catalog-food', label: 'Food', icon: UtensilsCrossed },
                { id: 'catalog-rooms', label: 'Rooms', icon: BedDouble },
              ] : undefined,
            },
            {
              id: 'orders',
              label: 'Orders',
              icon: ShoppingCart,
              count: ordersBadgeCount,
              children: [
                { id: 'dashboard', label: 'All orders', icon: ShoppingCart, perm: 'orders:read' as PermissionId },
                { id: 'kitchen', label: 'Kitchen', icon: UtensilsCrossed, count: kitchenCount, perm: 'kitchen:view' as PermissionId },
                ...(isHotelBusiness(business.type)
                  ? [{
                      id: 'catalog-booked',
                      label: 'Booked rooms',
                      icon: CalendarCheck,
                      count: bookedRoomsCount,
                      perm: 'catalog:read' as PermissionId,
                    }]
                  : []),
              ],
            },
            { id: 'sales', label: 'Sales', icon: ShoppingBag, perm: 'reports:read' as PermissionId, merchantOnly: true },
            { id: 'accounting', label: 'Accounting', icon: Landmark, merchantOnly: true },
            {
              id: 'operations',
              label: 'Permissions',
              icon: Settings2,
              perm: 'staff:manage' as PermissionId,
              merchantOnly: true,
              children: [
                { id: 'operations-roles', label: 'Staff', icon: Settings2 },
                { id: 'operations-settings', label: 'Busy mode', icon: Settings2 },
                { id: 'operations-branches', label: 'Branches', icon: Settings2 },
              ],
            },
            { id: 'reports', label: 'Reports', icon: BarChart3, merchantOnly: true },
            ...(businessSupportsOffers(business.type)
              ? [{ id: 'customers', label: 'Offers', icon: Gift, merchantOnly: true as const }]
              : []),
          ] as Array<{
            id: string
            label: string
            icon: typeof Home
            count?: number
            perm?: PermissionId
            merchantOnly?: boolean
            children?: Array<{
              id: string
              label: string
              icon: typeof Home
              count?: number
              perm?: PermissionId
              sub?: Array<{ id: string; label: string; icon: typeof Home }>
            }>
          }>)
          .filter(({ perm, merchantOnly, children }) => {
            if (staffMode && merchantOnly) return false
            if (staffMode && children?.length) {
              // Show group if staff can access at least one child
              return children.some((child) => !child.perm || hasPermission(staffRole as StaffRole, child.perm))
            }
            return !staffMode || !perm || hasPermission(staffRole as StaffRole, perm)
          })
          .map(({ id, label, icon: Icon, count, children }) => {
            const inventoryChildActive =
              id === 'inventory' &&
              (view === 'inventory' ||
                view === 'inventory-recipes' ||
                view === 'inventory-movements' ||
                view === 'inventory-transfer' ||
                view === 'inventory-adjust' ||
                view === 'inventory-waste' ||
                view === 'inventory-purchase-orders' ||
                view === 'inventory-suppliers' ||
                view === 'inventory-variance')
            const catalogChildActive = id === 'catalog' && (view === 'catalog-food' || view === 'catalog-rooms')
            const ordersChildActive =
              id === 'orders' && (view === 'dashboard' || view === 'kitchen' || view === 'catalog-booked')
            const operationsChildActive = id === 'operations' && operationViews.has(view)
            const floorPlanChildActive = id === 'floor-plan' && (view === 'floor-plan-live' || view === 'floor-plan-edit')
            const childActive =
              inventoryChildActive || catalogChildActive || ordersChildActive || operationsChildActive || floorPlanChildActive
            const isActive = !showAddItem && !editingItem && (view === id || childActive)
            // Open state is controlled only by the toggle flag so retapping the
            // parent can collapse even while a child view is still active.
            const groupOpen =
              id === 'inventory'
                ? inventoryNavOpen
                : id === 'catalog'
                  ? catalogNavOpen
                  : id === 'orders'
                    ? ordersNavOpen
                    : id === 'operations'
                      ? operationsNavOpen
                      : id === 'floor-plan'
                        ? floorPlanNavOpen
                        : false

            if (children?.length) {
              const visibleChildren = children.filter(
                (child) => !staffMode || !child.perm || hasPermission(staffRole as StaffRole, child.perm),
              )
              if (visibleChildren.length === 0) return null
              const defaultChildView = visibleChildren[0]?.id
              return (
                <div key={id} className={`side-nav-group${groupOpen ? ' open' : ''}${childActive ? ' active-group' : ''}`}>
                  <button
                    type="button"
                    className={isActive ? 'active' : ''}
                    aria-expanded={groupOpen}
                    onClick={() => {
                      setShowAddItem(false)
                      setEditingItem(null)
                      const nextOpen = !groupOpen
                      if (!nextOpen) {
                        openOnlyNavGroup(null)
                        return
                      }
                      if (id === 'inventory') {
                        openOnlyNavGroup('inventory')
                        if (!inventoryChildActive) setView('inventory')
                      } else if (id === 'catalog') {
                        openOnlyNavGroup('catalog')
                        if (!catalogChildActive) setView('catalog-food')
                      } else if (id === 'orders') {
                        openOnlyNavGroup('orders')
                        if (!ordersChildActive && defaultChildView) setView(defaultChildView)
                      } else if (id === 'operations') {
                        openOnlyNavGroup('operations')
                        if (!operationsChildActive && defaultChildView) setView(defaultChildView)
                      } else if (id === 'floor-plan') {
                        openOnlyNavGroup('floor-plan')
                        if (!floorPlanChildActive) setView('floor-plan-live')
                      }
                    }}
                  >
                    <Icon size={18} strokeWidth={1.15} />
                    {!sidebarCollapsed && <span style={{ flex: 1 }}>{label}</span>}
                    {!sidebarCollapsed && typeof count === 'number' ? (
                      <Badge variant="secondary" className="h-4 min-w-4 px-1 text-[10px]">
                        {count}
                      </Badge>
                    ) : null}
                    {!sidebarCollapsed && (
                      <ChevronDown
                        size={15}
                        strokeWidth={1.15}
                        className={`side-nav-chevron${groupOpen ? ' open' : ''}`}
                        aria-hidden="true"
                      />
                    )}
                  </button>
                  {groupOpen && !sidebarCollapsed && (
                    <div className="side-nav-sub" role="group" aria-label={`${label} sections`}>
                      {visibleChildren.map(({ id: childId, label: childLabel, icon: ChildIcon, count: childCount, sub }) => {
                        const stockSubActive =
                          Boolean(sub?.some((s) => s.id === view))
                        const childIsActive =
                          !showAddItem && !editingItem && (view === childId || stockSubActive)
                        return (
                          <div key={childId} className="side-nav-sub-item">
                            <button
                              type="button"
                              className={childIsActive && view === childId ? 'active' : childIsActive ? 'active-parent' : ''}
                              onClick={() => {
                                setShowAddItem(false)
                                setEditingItem(null)
                                if (id === 'inventory') openOnlyNavGroup('inventory')
                                else if (id === 'catalog') openOnlyNavGroup('catalog')
                                else if (id === 'orders') openOnlyNavGroup('orders')
                                else if (id === 'operations') openOnlyNavGroup('operations')
                                else if (id === 'floor-plan') openOnlyNavGroup('floor-plan')
                                setView(childId)
                                setShowMobileNav(false)
                              }}
                            >
                              <ChildIcon size={15} strokeWidth={1.15} />
                              <span style={{ flex: 1 }}>{childLabel}</span>
                              {typeof childCount === 'number' ? (
                                <Badge variant="secondary" className="h-4 min-w-4 px-1 text-[10px]">
                                  {childCount}
                                </Badge>
                              ) : null}
                            </button>
                            {sub?.length ? (
                              <div className="side-nav-nested" role="group" aria-label={`${childLabel} sections`}>
                                {sub.map(({ id: subId, label: subLabel, icon: SubIcon }) => (
                                  <button
                                    type="button"
                                    key={subId}
                                    className={!showAddItem && !editingItem && view === subId ? 'active' : ''}
                                    onClick={() => {
                                      setShowAddItem(false)
                                      setEditingItem(null)
                                      openOnlyNavGroup('inventory')
                                      setView(subId)
                                      setShowMobileNav(false)
                                    }}
                                  >
                                    <SubIcon size={13} strokeWidth={1.15} />
                                    <span style={{ flex: 1 }}>{subLabel}</span>
                                  </button>
                                ))}
                              </div>
                            ) : null}
                          </div>
                        )
                      })}
                    </div>
                  )}

                </div>
              )
            }

            return (
              <button
                type="button"
                className={!showAddItem && !editingItem && view === id ? 'active' : ''}
                key={id}
                title={sidebarCollapsed ? label : undefined}
                onClick={() => {
                  setShowAddItem(false)
                  setEditingItem(null)
                  openOnlyNavGroup(null)
                  setView(id)
                  setShowMobileNav(false)
                }}
              >
                <Icon size={18} strokeWidth={1.15} />
                {!sidebarCollapsed && <span style={{ flex: 1 }}>{label}</span>}
                {!sidebarCollapsed && typeof count === 'number' ? (
                  <Badge variant="secondary" className="h-4 min-w-4 px-1 text-[10px]">
                    {count}
                  </Badge>
                ) : null}
              </button>
            )
          })}
        </nav>

        <SidebarProfile
          business={business}
          businesses={businesses}
          businessName={merchant?.businessName || business.name || 'Business'}
          logoUrl={business.logoUrl ?? merchant?.businessLogoUrl}
          onLogoUpload={handleLogoUpload}
          logoUploading={logoUploading}
          staffMode={staffMode}
          staffName={staffName}
          onSelectBranch={selectBusiness}
          onLogoutRequest={() => setShowLogoutDialog(true)}
        />

        <AlertDialog open={showLogoutDialog} onOpenChange={setShowLogoutDialog}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Log out of Koddly?</AlertDialogTitle>
              <AlertDialogDescription>
                You will be logged out and returned to the landing page.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction variant="destructive" onClick={handleLogout}>
                Log out
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </aside>

      <section className="company-workspace">
        <header className="company-topbar">
          <div>
            <p className="eyebrow">
              {editingItem && (editingItem.itemKind === 'ROOM' || editingItem.itemKind === 'SUITE'
                ? 'Merchant · Edit room / suite'
                : 'Merchant · Edit item')}
              {!editingItem && showAddItem && 'Merchant · Add item'}
              {!editingItem && !showAddItem && view === 'account' && 'Merchant · Overview'}
              {!editingItem && !showAddItem && view === 'catalog-food' && 'Merchant · Catalog · Food'}
              {!editingItem && !showAddItem && view === 'catalog-rooms' && 'Merchant · Catalog · Rooms'}
              {!editingItem && !showAddItem && view === 'catalog-booked' && 'Merchant · Booked rooms'}
              {!editingItem && !showAddItem && view === 'inventory' && 'Merchant · Inventory · Stock'}
              {!editingItem && !showAddItem && view === 'inventory-recipes' && 'Merchant · Inventory · Recipes'}
              {!editingItem && !showAddItem && view === 'inventory-movements' && 'Merchant · Inventory · Movements'}
              {!editingItem && !showAddItem && view === 'inventory-transfer' && 'Merchant · Inventory · Transfer'}
              {!editingItem && !showAddItem && view === 'inventory-adjust' && 'Merchant · Inventory · Adjust'}
              {!editingItem && !showAddItem && view === 'inventory-waste' && 'Merchant · Inventory · Waste'}
              {!editingItem && !showAddItem && view === 'inventory-purchase-orders' && 'Merchant · Inventory · Purchase Orders'}
              {!editingItem && !showAddItem && view === 'inventory-suppliers' && 'Merchant · Inventory · Suppliers'}
              {!editingItem && !showAddItem && view === 'inventory-variance' && 'Merchant · Inventory · Variance'}
              {!editingItem && !showAddItem && view === 'dashboard' && 'Merchant · Orders'}
              {!editingItem && !showAddItem && view === 'sales' && 'Merchant · Orders'}
              {!editingItem && !showAddItem && view === 'accounting' && 'Merchant · Accounting'}
              {!editingItem && !showAddItem && view === 'kitchen' && 'Merchant · Kitchen'}
              {!editingItem && !showAddItem && operationViews.has(view) && 'Merchant · Permissions'}
              {!editingItem && !showAddItem && view === 'reports' && 'Merchant · Reports'}
              {!editingItem && !showAddItem && view === 'customers' && 'Merchant · Offers'}
            </p>
            <h2>
              {editingItem && (editingItem.itemKind === 'ROOM' || editingItem.itemKind === 'SUITE'
                ? 'Edit room / suite'
                : 'Edit item')}
              {!editingItem && showAddItem && 'Add item'}
              {!editingItem && !showAddItem && view === 'account' && `${timeGreeting}, ${welcomeName}`}
              {!editingItem && !showAddItem && view === 'catalog-food' && 'Food catalog'}
              {!editingItem && !showAddItem && view === 'catalog-rooms' && 'Rooms & suites'}
              {!editingItem && !showAddItem && view === 'catalog-booked' && 'Booked rooms'}
              {!editingItem && !showAddItem && view === 'inventory' && 'Stock'}
              {!editingItem && !showAddItem && view === 'inventory-recipes' && 'Recipes'}
              {!editingItem && !showAddItem && view === 'inventory-movements' && 'Movements'}
              {!editingItem && !showAddItem && view === 'inventory-transfer' && 'Transfer'}
              {!editingItem && !showAddItem && view === 'inventory-adjust' && 'Adjust'}
              {!editingItem && !showAddItem && view === 'inventory-waste' && 'Waste'}
              {!editingItem && !showAddItem && view === 'inventory-purchase-orders' && 'Purchase Orders'}
              {!editingItem && !showAddItem && view === 'inventory-suppliers' && 'Suppliers'}
              {!editingItem && !showAddItem && view === 'inventory-variance' && 'Variance report'}
              {!editingItem && !showAddItem && view === 'dashboard' && 'Orders'}
              {!editingItem && !showAddItem && view === 'sales' && 'Sales'}
              {!editingItem && !showAddItem && view === 'accounting' && 'Accounting'}
              {!editingItem && !showAddItem && view === 'kitchen' && 'Kitchen display'}
              {!editingItem && !showAddItem && view === 'operations-roles' && 'Staff'}
              {!editingItem && !showAddItem && view === 'operations-settings' && 'Busy mode'}
              {!editingItem && !showAddItem && view === 'operations-branches' && 'Branches'}
              {!editingItem && !showAddItem && view === 'operations' && 'Permissions'}
              {!editingItem && !showAddItem && view === 'reports' && 'Reports'}
              {!editingItem && !showAddItem && view === 'customers' && 'Offers'}
            </h2>
            {(actionError || sessionError) && (
              <p className="scanny-error" role="alert" style={{ marginTop: 8 }}>{actionError || sessionError}</p>
            )}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {/* Mobile hamburger — only visible on small screens */}
            <Button
              variant="outline"
              size="icon-sm"
              className="mobile-nav-toggle"
              aria-label="Open navigation"
              onClick={() => setShowMobileNav(true)}
            >
              <Menu className="size-3.5" />
            </Button>
            {!showAddItem && !editingItem && !staffMode && view !== 'account' && businessSupportsOffers(business.type) && (
              <Button
                variant={view === 'customers' ? 'default' : 'outline'}
                size="icon-sm"
                title="Offers"
                aria-label="Offers"
                onClick={() => setView('customers')}
              >
                <Gift className="size-3.5" />
              </Button>
            )}
            {/* Inventory toolbar — search + add ingredient */}
            {isInventoryStockView && !invShowAdd && invTab !== 'recipes' && (
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input
                  type="search"
                  placeholder={invTab === 'stock' ? 'Search ingredients…' : 'Search movements…'}
                  value={invTab === 'stock' ? invSearch : invMovementSearch}
                  onChange={(e) =>
                    invTab === 'stock'
                      ? setInvSearch(e.target.value)
                      : setInvMovementSearch(e.target.value)
                  }
                  className="h-8 pl-8 text-sm w-44"
                  aria-label={invTab === 'stock' ? 'Search ingredients' : 'Search movements'}
                />
              </div>
            )}
            {view === 'inventory' && (
              <Button type="button" size="sm" className="h-8" onClick={() => setInvShowAdd((v) => !v)}>
                {invShowAdd ? 'Cancel' : <><Plus className="size-3.5" />Add ingredient</>}
              </Button>
            )}
            {view === 'inventory-recipes' && (
              <Button type="button" size="sm" className="h-8" onClick={() => setInvShowAddRecipe((v) => !v)}>
                {invShowAddRecipe ? 'Cancel' : <><Plus className="size-3.5" />Add recipe</>}
              </Button>
            )}
            {/* Dark mode toggle */}
            <Button
              variant="outline"
              size="icon-sm"
              title={darkMode ? 'Light mode' : 'Dark mode'}
              onClick={() => {
                setDarkMode((prev: boolean) => {
                  const newMode = !prev
                  persistDarkMode(newMode)
                  return newMode
                })
              } } className={undefined}            >
              {darkMode ? <Sun className="size-3.5" /> : <Moon className="size-3.5" />}
            </Button>
            {/* Announcements */}
            <Button
              variant="outline"
              size="icon-sm"
              aria-label="Announcements"
              title="Announcements"
              onClick={() => setShowAnnouncements(true)}
            >
              <Megaphone className="size-3.5" />
            </Button>
            {/* Notifications */}
            <Button
              variant="outline"
              size="icon-sm"
              aria-label="Notifications"
              className="relative"
              onClick={() => setShowNotifications(true)}
            >
              <Bell className="size-3.5" />
              {broadcastUnread > 0 ? (
                <span className="absolute top-1 right-1 size-1.5 rounded-full bg-destructive" />
              ) : null}
            </Button>
          </div>
        </header>

        {bannerBroadcast ? (
          <div
            className={`merchant-broadcast-banner severity-${bannerBroadcast.severity.toLowerCase()}`}
            role="status"
          >
            <div className="merchant-broadcast-banner-icon" aria-hidden="true">
              <Megaphone size={16} />
            </div>
            <div className="merchant-broadcast-banner-copy">
              <strong>{bannerBroadcast.title}</strong>
              <p>{bannerBroadcast.body}</p>
            </div>
            <button
              type="button"
              className="merchant-broadcast-banner-dismiss"
              aria-label="Dismiss message"
              onClick={() => void dismissBroadcast(bannerBroadcast.id)}
            >
              <X size={14} />
            </button>
          </div>
        ) : null}

        {showAddItem || editingItem ? (
          <div className="page-content add-item-page-content">
            <div className="add-item-page">
              <AddItemForm
                key={editingItem?.id ?? `new-${addItemSection}`}
                business={business}
                section={
                  editingItem
                    ? (editingItem.itemKind === 'ROOM' || editingItem.itemKind === 'SUITE' ? 'lodging' : 'food')
                    : addItemSection
                }
                initialItem={editingItem ?? undefined}
                onCreateItem={handleCreateCatalogItem}
                onUpdateItem={handleUpdateCatalogItem}
                onDeleteItem={editingItem ? handleDeleteCatalogItem : undefined}
                onAddCategory={handleAddCategory}
                onCancel={() => {
                  setShowAddItem(false)
                  setEditingItem(null)
                }}
              />
            </div>
          </div>
        ) : (
          <>
            {view === 'account' && (
              <div className="page-content">
                {!staffMode && businesses.length > 1 ? (
                  <div style={{ marginBottom: 14 }}>
                    <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'flex-end', gap: 10, marginBottom: 10 }}>
                      {branchOverviewLoading ? (
                        <div style={{ fontSize: 12, color: 'var(--muted-foreground)' }}>Loading…</div>
                      ) : null}
                    </div>
                    <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                      {businesses.map((b) => {
                        const active = b.id === business.id
                        const counts = branchOverviewCounts[b.id]
                        const openOrders = counts?.openOrders ?? 0
                        const kitchenOrders = counts?.kitchenOrders ?? 0
                        const status = b.busyMode ? 'Busy' : b.acceptingOrders === false ? 'Paused' : 'Open'
                        return (
                          <button
                            key={b.id}
                            type="button"
                            onClick={() => void selectBusiness(b.id)}
                            style={{
                              borderRadius: 10,
                              border: active ? '1px solid var(--primary)' : '1px solid var(--border)',
                              background: active ? 'var(--card)' : 'transparent',
                              padding: '10px 12px',
                              minWidth: 190,
                              textAlign: 'left',
                              cursor: 'pointer',
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                              <div style={{ fontWeight: 800, fontSize: 13, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                {b.branchLabel || b.name}
                              </div>
                              <Badge variant={active ? 'secondary' : 'outline'} style={{ fontSize: 10, padding: '4px 6px' } as any}>
                                {status}
                              </Badge>
                            </div>
                            <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
                              <div style={{ fontSize: 12, color: 'var(--muted-foreground)' }}>
                                Open: <strong>{openOrders}</strong>
                              </div>
                              <div style={{ fontSize: 12, color: 'var(--muted-foreground)' }}>
                                Kitchen: <strong>{kitchenOrders}</strong>
                              </div>
                            </div>
                          </button>
                        )
                      })}
                    </div>
                  </div>
                ) : null}
                <section className="metric-grid overview-metric-grid" aria-label="Overview summary">
                  <div>
                    <span>Open orders</span>
                    <strong>{pendingCount}</strong>
                    <Sparkline data={openOrdersTrend} color="#3b82f6" />
                  </div>
                  <div>
                    <span>Published items</span>
                    <strong>{availableItems}</strong>
                    <Sparkline data={catalogTrend} color="#0ea5e9" />
                  </div>
                  <div>
                    <span>Paid sales</span>
                    <strong>{currency(paidTotal)}</strong>
                    <Sparkline data={paidSalesTrend} color="#10b981" />
                  </div>
                </section>
                <OverviewPage business={business} orders={businessOrders} />
              </div>
            )}

            {(view === 'catalog' || view === 'catalog-food' || view === 'catalog-rooms') && (
              <div className="page-content">
                <CatalogPage
                  key={view}
                  business={business}
                  onAddItem={(section) => {
                    setEditingItem(null)
                    setAddItemSection(section)
                    setShowAddItem(true)
                  }}
                  onEditItem={(item) => {
                    setShowAddItem(false)
                    setEditingItem(item)
                  }}
                  onAddCategory={handleAddCategory}
                  Sparkline={Sparkline}
                  initialSection={
                    view === 'catalog-rooms' ? 'lodging'
                    : view === 'catalog-food' ? 'food'
                    : undefined
                  }
                  hideSectionTabs={view === 'catalog-food' || view === 'catalog-rooms'}
                />
              </div>
            )}

            {view === 'catalog-booked' && isHotelBusiness(business.type) && (
              <div className="page-content">
                <BookedRoomsTab
                  businessId={business.id}
                  refreshKey={bookedRoomsRefreshKey}
                  onRoomsChanged={() => void refreshBusiness(business.id)}
                />
              </div>
            )}

            {isInventoryStockView && (
              <div className="page-content">
                <InventoryPage
                  businessId={business.id}
                  catalogItems={business.items ?? []}
                  tab={invTab}
                  search={invSearch}
                  onSearchChange={setInvSearch}
                  movementSearch={invMovementSearch}
                  onMovementSearchChange={setInvMovementSearch}
                  showAdd={view === 'inventory' ? invShowAdd : false}
                  onShowAddChange={setInvShowAdd}
                  showAddRecipe={view === 'inventory-recipes' ? invShowAddRecipe : false}
                  onShowAddRecipeChange={setInvShowAddRecipe}
                  onNavigateToStockAdd={() => {
                    setInvShowAddRecipe(false)
                    setView('inventory')
                    setInvShowAdd(true)
                  }}
                />
              </div>
            )}

            {view === 'inventory-transfer' && (
              <div className="page-content">
                <InventoryTransferPage businessId={business.id} />
              </div>
            )}

            {view === 'inventory-adjust' && (
              <div className="page-content">
                <InventoryAdjustPage businessId={business.id} />
              </div>
            )}

            {view === 'inventory-waste' && (
              <div className="page-content">
                <InventoryWastePage businessId={business.id} />
              </div>
            )}

            {view === 'inventory-purchase-orders' && (
              <div className="page-content">
                <PurchaseOrdersPage
                  businessId={business.id}
                  ingredients={[]}
                  suppliers={[]}
                />
              </div>
            )}

            {view === 'inventory-suppliers' && (
              <div className="page-content">
                <SuppliersPage businessId={business.id} />
              </div>
            )}

            {view === 'inventory-variance' && (
              <div className="page-content">
                <VarianceReportPage businessId={business.id} />
              </div>
            )}

            {view === 'dashboard' && (
              <div className="page-content">
                <Dashboard
                  business={business}
                  orders={businessOrders}
                  onClearCompleted={clearCompleted}
                  onPaymentChange={updatePayment}
                  onStatusChange={updateStatus}
                  Sparkline={Sparkline}
                />
              </div>
            )}
            {view === 'sales' && (
              <div className="page-content">
                <SalesPage orders={businessOrders} onRefresh={() => void loadOrders(business.id)} />
              </div>
            )}
            {view === 'accounting' && (
              <div className="page-content">
                <AccountingPage businessId={business.id} refreshKey={accountingRefreshKey} />
              </div>
            )}
            {view === 'kitchen' && (
              <div className="page-content kitchen-embed">
                <div style={{ marginBottom: 12, display: 'flex', justifyContent: 'flex-end' }}>
                  <Button variant="outline" onClick={() => window.open(`/kitchen/${business.id}`, '_blank')}>
                    Open fullscreen kitchen
                  </Button>
                </div>
                {/* Same KDS component restaurants use — not an iframe, so App.css styles apply. */}
                <div className="kitchen-embed-board" style={{ border: '1px solid var(--border)', borderRadius: 12, overflow: 'hidden', minHeight: '70vh' }}>
                  <KitchenDisplayPage businessId={business.id} />
                </div>
              </div>
            )}

            {operationViews.has(view) && (
              <div className="page-content">
                <OperationsHub
                  businessId={business.id}
                  staffMode={staffMode}
                  staffRole={staffRole}
                  activeTab={operationTabByView[view] ?? 'roles'}
                  showTabs={false}
                  onBranchCreated={(branchId) => {
                    void refreshBusinesses().then(() => selectBusiness(branchId))
                  }}
                />
              </div>
            )}

            {(view === 'floor-plan-live' || view === 'floor-plan-edit') && (
              <div className="page-content" style={{ padding: 0, display: 'flex', flexDirection: 'column', height: '100%' }}>
                <FloorPlanPage
                  businessId={business.id}
                  businessType={business.type}
                  staffMode={staffMode}
                  staffRole={staffRole}
                  initialMode={view === 'floor-plan-edit' ? 'editor' : 'viewer'}
                />
              </div>
            )}

            {view === 'reports' && (
              <div className="page-content">
                <ReportsPage business={business} orders={businessOrders} />
              </div>
            )}
            {view === 'customers' && businessSupportsOffers(business.type) && (
              <div className="page-content page-content--crm">
                <CustomersPage business={business} />
              </div>
            )}
          </>
        )}

        {/* Notifications drawer */}
        <Sheet open={showNotifications} onOpenChange={setShowNotifications}>
          <SheetContent side="right" className="w-full sm:max-w-sm flex flex-col gap-0 p-0">
            <SheetHeader className="border-b border-border px-6 py-4">
              <SheetTitle className="">Notifications</SheetTitle>
              <SheetDescription className="">Koddly messages and recent activity for {business.name || 'your business'}</SheetDescription>
            </SheetHeader>
            <div className="flex-1 overflow-y-auto">
              <NotificationsPanel
                businessName={business.name}
                orders={businessOrders}
                broadcasts={broadcasts}
                onOpenBroadcast={(id) => void markBroadcastRead(id)}
                onDismissBroadcast={(id) => void dismissBroadcast(id)}
              />
            </div>
          </SheetContent>
        </Sheet>

        {/* Announcements drawer */}
        <AnnouncementsPanel
          open={showAnnouncements}
          businessId={business.id}
          onOpenChange={setShowAnnouncements}
        />
      </section>
      {/* Mobile nav backdrop */}
      {showMobileNav && (
        <div
          className="mobile-nav-backdrop"
          aria-hidden="true"
          onClick={() => setShowMobileNav(false)}
        />
      )}
    </main>
  )
}

