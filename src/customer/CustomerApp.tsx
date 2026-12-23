import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, Clock3, Megaphone, Package, Receipt, ShoppingCart, X } from 'lucide-react'
import { toast } from 'sonner'
import { Toaster } from '@/components/ui/sonner'
import {
  businessApi,
  devicesApi,
  feesApi,
  ordersApi,
  announcementsApi,
  funnelApi,
  crmApi,
  type DeviceWelcome,
} from '../api/services'
import { operationsApi } from '../api/operations'
import type { Business, CatalogItem, OrderStatus, RegisteredDevice } from '../api/types'
import type { BusinessAnnouncement } from '../api/types'
import { BottomBar } from './BottomBar'
import { payments, type PaymentProvider, type PaymentStatus } from './payments'
import { KoddlyMark } from './KoddlyMark'
import { usePageMeta } from '../hooks/usePageMeta'
import { WelcomeOfferBanner, WelcomeOfferPanel } from './WelcomeOfferPanel'
import {
  clearActiveOrder,
  clearCheckoutDraft,
  loadActiveOrder,
  loadCheckoutDraft,
  saveActiveOrder,
  saveCheckoutDraft,
  type CheckoutStep,
} from './session'
import { canGoBack, previousStep, StepProgress } from './StepProgress'
import { CartStep, type CartLine } from './steps/CartStep'
import { DetailsStep } from './steps/DetailsStep'
import { DoneStep } from './steps/DoneStep'
import { MenuStep } from './steps/MenuStep'
import { StayStep } from './steps/StayStep'
import { PayStep, type SplitShareDraft } from './steps/PayStep'
import { normalizeSharesToTotal } from './splitValidation'
import { WaitingStep, type SplitShareLive } from './steps/WaitingStep'
import { StayBookedStep } from './steps/StayBookedStep'
import { OrderTrackingPanel } from './OrderTrackingPanel'
import { ReceiptsPanel } from './ReceiptsPanel'
import { AnnouncementsCustomerPanel } from './AnnouncementsCustomerPanel'
import { FunnelNudge } from './FunnelNudge'
import {
  cartLineKey,
  isLodgingItem,
  nightsBetween,
  normalizeRemovedIngredients,
  parseCartLineKey,
} from '../lib/catalogCart'
import { effectivePrice } from '../lib/catalogPricing'
import { businessSupportsOffers, isHotelBusiness, normalizeBusinessType } from '../lib/businessType'
import {
  buildReceipt,
  deleteReceipt,
  getUnreadReceiptCount,
  loadReceipts,
  markReceiptSeen,
  saveReceipt,
  updateReceiptStatus,
  type CustomerReceipt,
} from './receipts'
import {
  getUnreadAnnouncementCount,
  markAnnouncementsSeen,
} from './announcementsSeen'
import { useOrderTracking } from './useOrderTracking'
import { isValidUgLocal } from '../lib/phone'
import {
  currency,
  formatUgPhoneHint,
  getOrCreateDeviceId,
  DEFAULT_SERVICE_FEE_UGX,
  withServiceFee,
} from './utils'
import { DanceLoader } from '../components/DanceLoader'
import './CustomerApp.css'

const PROGRESS_STEPS: CheckoutStep[] = ['menu', 'cart', 'details', 'pay']

/** In-memory guard so React StrictMode remounts don't fire two scan POSTs before sessionStorage sticks. */
const recordedScanKeys = new Set<string>()
const BUSY_TIMER_STORAGE_PREFIX = 'Kodte:busy-until:'

type BusyTimerSnapshot = {
  busyUntilMs: number
  etaMinutes: number
  pauseMessage: string
}

function getBusyTimerKey(businessId: string): string {
  return `${BUSY_TIMER_STORAGE_PREFIX}${businessId}`
}

function readBusyTimer(key: string): BusyTimerSnapshot | null {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<BusyTimerSnapshot>
    if (
      typeof parsed.busyUntilMs !== 'number'
      || typeof parsed.etaMinutes !== 'number'
      || typeof parsed.pauseMessage !== 'string'
    ) {
      return null
    }
    return {
      busyUntilMs: parsed.busyUntilMs,
      etaMinutes: parsed.etaMinutes,
      pauseMessage: parsed.pauseMessage,
    }
  } catch {
    return null
  }
}

function writeBusyTimer(key: string, snapshot: BusyTimerSnapshot) {
  try {
    localStorage.setItem(key, JSON.stringify(snapshot))
  } catch {
    // ignore storage limitations
  }
}

function clearBusyTimer(key: string) {
  try {
    localStorage.removeItem(key)
  } catch {
    // ignore storage limitations
  }
}

function formatCountdown(totalSeconds: number): string {
  const safe = Math.max(0, totalSeconds)
  const mins = Math.floor(safe / 60)
  const secs = safe % 60
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
}

export default function CustomerApp({
  businessId,
  qrToken,
}: {
  businessId: string
  qrToken?: string | null
}) {
  const draft = useMemo(() => loadCheckoutDraft(businessId), [businessId])
  const savedActiveOrder = useMemo(() => loadActiveOrder(businessId), [businessId])
  const resumedDraftRef = useRef(false)
  const announcementsFetchedRef = useRef(false)

  const [business, setBusiness] = useState<Business | null>(null)
  const [items, setItems] = useState<CatalogItem[]>([])
  const [popularItems, setPopularItems] = useState<CatalogItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [serviceFeeUgx, setServiceFeeUgx] = useState(DEFAULT_SERVICE_FEE_UGX)

  const [cart, setCart] = useState<Record<string, number>>(draft?.cart ?? {})
  const [selectedCategory, setSelectedCategory] = useState('all')
  const [browseMode, setBrowseMode] = useState<'stay' | 'food'>('stay')
  const [step, setStep] = useState<CheckoutStep>(() => {
    const saved = draft?.step
    if (saved && PROGRESS_STEPS.includes(saved)) return saved
    return 'menu'
  })

  const [customerName, setCustomerName] = useState(draft?.customerName ?? '')
  const [customerLocation, setCustomerLocation] = useState(draft?.customerLocation ?? '')
  const [customerNote, setCustomerNote] = useState(draft?.customerNote ?? '')
  const [nameError, setNameError] = useState<string | null>(null)
  const [locationError, setLocationError] = useState<string | null>(null)

  const [provider, setProvider] = useState<PaymentProvider>(draft?.provider ?? 'MTN')
  const [paymentMethod, setPaymentMethod] = useState<'MOMO' | 'CASH'>('MOMO')
  const [splitEnabled, setSplitEnabled] = useState(false)
  const [splitShares, setSplitShares] = useState<SplitShareDraft[]>([])
  const [splitSummary, setSplitSummary] = useState<SplitShareLive[] | null>(null)
  const [phone, setPhone] = useState(draft?.phone ?? '')
  const [saveNumber, setSaveNumber] = useState(draft?.saveNumber ?? true)
  const [phoneError, setPhoneError] = useState<string | null>(null)
  const [feeConsent, setFeeConsent] = useState(false)
  const [deviceKnown, setDeviceKnown] = useState(false)
  const [savedDevice, setSavedDevice] = useState<RegisteredDevice | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const [placedOrderId, setPlacedOrderId] = useState<string | null>(savedActiveOrder?.orderId ?? null)
  const [orderPublicId, setOrderPublicId] = useState<string | null>(savedActiveOrder?.publicId ?? null)
  const [paymentId, setPaymentId] = useState<string | null>(null)
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus>('PENDING')
  const [paidTotal, setPaidTotal] = useState(0)
  // Snapshot of stay booking details captured at payment time so they remain
  // available after the cart is cleared on the confirmation screen.
  const [staySnapshot, setStaySnapshot] = useState<{
    roomName: string | null
    checkInDate: string | null
    checkOutDate: string | null
    nights: number | null
  } | null>(null)
  const [fulfillmentStatus, setFulfillmentStatus] = useState<OrderStatus>('Pending')
  const [showTracking, setShowTracking] = useState(false)
  const [showReceipts, setShowReceipts] = useState(false)
  const [showWelcome, setShowWelcome] = useState(false)
  const [welcome, setWelcome] = useState<DeviceWelcome | null>(null)
  const [announcements, setAnnouncements] = useState<BusinessAnnouncement[]>([])
  const [unreadAnnouncementCount, setUnreadAnnouncementCount] = useState(0)
  const [showAnnouncements, setShowAnnouncements] = useState(false)

  // ── Funnel nudge state ─────────────────────────────────────────────────────
  const [nudgeStep, setNudgeStep] = useState<string | null>(null)
  const nudgeFetchedRef = useRef(false)
  const [receipts, setReceipts] = useState<CustomerReceipt[]>(() => loadReceipts())
  const [unreadReceiptCount, setUnreadReceiptCount] = useState(() => getUnreadReceiptCount())
  const receiptCount = receipts.length
  const [ordersPaused, setOrdersPaused] = useState(false)
  const [accountSuspended, setAccountSuspended] = useState(false)
  const [busyBanner, setBusyBanner] = useState<string | null>(null)
  const [busyEtaRemainingSec, setBusyEtaRemainingSec] = useState<number | null>(null)

  const trackOrder = Boolean(orderPublicId) && Boolean(phone.trim())
  const {
    order: trackedOrder,
    loading: trackingLoading,
    error: trackingError,
  } = useOrderTracking(orderPublicId, phone, trackOrder)

  // Browser tab title — updates once the menu loads
  usePageMeta({
    title: business ? `${business.name} — Order & Pay` : 'Scan & order',
    description: business
      ? `Browse the menu at ${business.name}, place your order and pay by mobile money — no app needed.`
      : 'Scan the QR code, browse the menu, and pay from your phone.',
    robots: 'noindex, nofollow',
  })

  const cartItems: CartLine[] = useMemo(() => {
    return Object.entries(cart)
      .map(([lineKey, quantity]): CartLine | null => {
        const { itemId, removedIngredients, checkInDate, checkOutDate } = parseCartLineKey(lineKey)
        const item = items.find((i) => i.id === itemId)
        if (!item) return null
        const nights =
          checkInDate && checkOutDate ? nightsBetween(checkInDate, checkOutDate) : undefined
        return {
          ...item,
          quantity,
          removedIngredients,
          lineKey,
          checkInDate,
          checkOutDate,
          nights,
        }
      })
      .filter((item): item is CartLine => item !== null)
  }, [items, cart])

  const checkoutMode = useMemo<'food' | 'stay'>(() => {
    if (cartItems.length > 0) {
      return cartItems.every((item) => isLodgingItem(item)) ? 'stay' : 'food'
    }
    if (isHotelBusiness(business?.type) && browseMode === 'stay') return 'stay'
    return 'food'
  }, [cartItems, business?.type, browseMode])

  const cartTotal = cartItems.reduce((sum, item) => {
    const unit = effectivePrice(item)
    if (isLodgingItem(item) && item.nights) {
      return sum + unit * item.nights * item.quantity
    }
    return sum + unit * item.quantity
  }, 0)
  const payableTotal = withServiceFee(cartTotal, serviceFeeUgx)
  const cartCount = Object.values(cart).reduce((sum, qty) => sum + qty, 0)

  useEffect(() => {
    setFeeConsent(false)
  }, [payableTotal])

  const persistPaidReceipt = useCallback(
    (
      orderId: string,
      total: number,
      items: CartLine[],
      explicitSplitPayers?: Array<{ name: string; phone: string; amount: number }>,
    ) => {
      if (!business || items.length === 0) return
      const resolvedSplitPayers =
        explicitSplitPayers && explicitSplitPayers.length > 0
          ? explicitSplitPayers
          : splitSummary && splitSummary.length > 0
            ? splitSummary.map((s) => ({ name: s.name, phone: s.phone, amount: s.amount }))
            : splitEnabled && splitShares.length > 0
              ? splitShares.map((s, idx) => ({
                  name: s.name.trim() || `Guest ${idx + 1}`,
                  phone: s.phone.trim(),
                  amount: Math.round(Number(s.amount)) || 0,
                }))
              : undefined
      const receipt = buildReceipt({
        orderId,
        businessId: business.id,
        businessName: business.name,
        businessLogoUrl: business.logoUrl,
        customerName: customerName.trim() || 'Guest',
        customerPhone: resolvedSplitPayers?.[0]?.phone || phone.trim(),
        splitPayers: resolvedSplitPayers,
        items: items.map((item) => ({
          itemId: item.id,
          name: item.name,
          quantity: item.quantity,
          price: effectivePrice(item),
          removedIngredients: item.removedIngredients,
        })),
        total,
        provider,
        serviceFeeUgx,
        orderPublicId: orderPublicId ?? null,
        orderPhone: resolvedSplitPayers?.[0]?.phone || phone.trim() || null,
      })
      const next = saveReceipt(receipt)
      setReceipts(next)
      setUnreadReceiptCount(getUnreadReceiptCount())
    },
    [business, customerName, phone, provider, serviceFeeUgx, orderPublicId, splitSummary, splitEnabled, splitShares],
  )

  const applyOperationalStatus = useCallback((
    status: {
      acceptingOrders?: boolean
      busyMode?: boolean
      busyEtaMinutes?: number
      pauseMessage?: string
      suspended?: boolean
    },
    fallbackBusiness?: Business,
  ) => {
    const accepting = status.acceptingOrders !== false
    const busyMode = Boolean(status.busyMode)
    const suspended = Boolean(status.suspended)
    const etaMinutes = Math.max(0, Math.round(Number(status.busyEtaMinutes) || 0))
    const pauseMessage = status.pauseMessage?.trim() || ''
    const busyTimerKey = getBusyTimerKey(businessId)
    let remainingBusySeconds: number | null = null
    let busyWindowExpired = false

    if (busyMode && etaMinutes > 0) {
      const now = Date.now()
      const existing = readBusyTimer(busyTimerKey)
      const mustResetTimer = !existing
        || existing.etaMinutes !== etaMinutes
        || existing.pauseMessage !== pauseMessage
        || existing.busyUntilMs <= now
      const busyUntilMs = mustResetTimer
        ? now + etaMinutes * 60_000
        : existing.busyUntilMs
      if (mustResetTimer) {
        writeBusyTimer(busyTimerKey, {
          busyUntilMs,
          etaMinutes,
          pauseMessage,
        })
      }
      remainingBusySeconds = Math.max(0, Math.ceil((busyUntilMs - now) / 1000))
      busyWindowExpired = remainingBusySeconds === 0
    } else {
      clearBusyTimer(busyTimerKey)
    }

    const effectiveBusyMode = busyMode && !busyWindowExpired
    const manuallyPaused = !busyMode && !accepting
    const intakePaused = effectiveBusyMode || manuallyPaused
    setOrdersPaused(intakePaused)
    setAccountSuspended(suspended)
    setBusiness((prev) => {
      const base = prev ?? fallbackBusiness
      if (!base) return prev
      return {
        ...base,
        busyMode: effectiveBusyMode,
        busyEtaMinutes: effectiveBusyMode ? etaMinutes : 0,
        acceptingOrders: intakePaused ? !effectiveBusyMode : true,
        pauseMessage,
      }
    })
    if (effectiveBusyMode) {
      setBusyEtaRemainingSec(remainingBusySeconds)
      setBusyBanner(
        pauseMessage
          || (etaMinutes > 0
            ? `Kitchen is busy — about ${etaMinutes} min wait`
            : 'Kitchen is busy right now'),
      )
    } else if (manuallyPaused) {
      setBusyEtaRemainingSec(null)
      setBusyBanner(
        suspended
          ? (pauseMessage || 'This account has been suspended.')
          : (pauseMessage || 'This location is not accepting orders right now.')
      )
    } else {
      setBusyEtaRemainingSec(null)
      setBusyBanner(null)
    }
  }, [businessId])

  useEffect(() => {
    if (!trackedOrder) return
    setFulfillmentStatus(trackedOrder.status)
    setPaidTotal(trackedOrder.total)
    if (trackedOrder.paymentStatus === 'Paid' && step === 'waiting' && paymentStatus !== 'PAID') {
      setPaymentStatus('PAID')
      if (placedOrderId) {
        const itemsForReceipt =
          cartItems.length > 0
            ? cartItems
            : trackedOrder.items.map((item, index) => ({
                id: item.name,
                name: item.name,
                category: '',
                price: Math.round(
                  Math.max(trackedOrder.total - (trackedOrder.serviceFee ?? serviceFeeUgx), 0) /
                    Math.max(
                      trackedOrder.items.reduce((sum, entry) => sum + entry.quantity, 0),
                      1,
                    ),
                ),
                description: '',
                available: true,
                quantity: item.quantity,
                removedIngredients: item.removedIngredients ?? [],
                lineKey: `${item.name}-${index}`,
              }))
        persistPaidReceipt(placedOrderId, trackedOrder.total, itemsForReceipt)
      }
      clearCheckoutDraft(businessId)
      setCart({})
      setStep('done')
    }
  }, [trackedOrder, step, paymentStatus, businessId, placedOrderId, cartItems, persistPaidReceipt, serviceFeeUgx])

  // Stamp the stored receipt as Completed once the kitchen marks it done.
  useEffect(() => {
    if (trackedOrder?.status === 'Completed' && placedOrderId) {
      updateReceiptStatus(placedOrderId, 'Completed')
      setReceipts(loadReceipts())
    }
  }, [trackedOrder?.status, placedOrderId])

  useEffect(() => {
    let cancelled = false
    feesApi
      .get()
      .then((fees) => {
        if (!cancelled && typeof fees.serviceFeeUgx === 'number') {
          setServiceFeeUgx(fees.serviceFeeUgx)
        }
      })
      .catch(() => {
        /* keep DEFAULT_SERVICE_FEE_UGX */
      })
    return () => {
      cancelled = true
    }
  }, [])

  /** Quiet menu refresh — used after a room is booked so it leaves Stay without a full reload. */
  const refreshMenu = useCallback(async () => {
    try {
      const menu = await businessApi.getMenu(businessId, qrToken || undefined)
      setItems(menu.items ?? [])
      setPopularItems(menu.popular ?? [])
      if (menu.business) {
        const normalizedBusiness = {
          ...menu.business,
          type: normalizeBusinessType(menu.business.type),
          items: menu.business.items ?? [],
        }
        setBusiness(normalizedBusiness)
        applyOperationalStatus({
          acceptingOrders: normalizedBusiness.acceptingOrders,
          busyMode: normalizedBusiness.busyMode,
          busyEtaMinutes: normalizedBusiness.busyEtaMinutes,
          pauseMessage: normalizedBusiness.pauseMessage,
        }, normalizedBusiness)
      }
    } catch {
      // Keep the current list; next visit will reload.
    }
  }, [businessId, qrToken, applyOperationalStatus])

  useEffect(() => {
    let cancelled = false
    async function loadMenu() {
      try {
        setLoading(true)
        setError(null)
        const started = Date.now()
        const menu = await businessApi.getMenu(businessId, qrToken || undefined)
        const remaining = Math.max(0, 700 - (Date.now() - started))
        if (remaining > 0) await new Promise((r) => setTimeout(r, remaining))
        if (cancelled) return
        setItems(menu.items ?? [])
        setPopularItems(menu.popular ?? [])
        const normalizedBusiness = {
          ...menu.business,
          type: normalizeBusinessType(menu.business.type),
          items: menu.business.items ?? [],
        }
        if (isHotelBusiness(normalizedBusiness.type)) {
          setBrowseMode('stay')
        }
        setBusiness(normalizedBusiness)
        applyOperationalStatus({
          acceptingOrders: normalizedBusiness.acceptingOrders,
          busyMode: normalizedBusiness.busyMode,
          busyEtaMinutes: normalizedBusiness.busyEtaMinutes,
          pauseMessage: normalizedBusiness.pauseMessage,
        }, normalizedBusiness)
      } catch (err) {
        if (cancelled) return
        setError(err instanceof Error ? err.message : 'Failed to load menu')
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    loadMenu()
    return () => {
      cancelled = true
    }
  }, [businessId, qrToken, applyOperationalStatus])

  // Fetch active announcements — auto-show once after business loads
  useEffect(() => {
    if (!business || announcementsFetchedRef.current) return
    announcementsFetchedRef.current = true
    announcementsApi.listPublic(businessId).then((list) => {
      setAnnouncements(list)
      setUnreadAnnouncementCount(getUnreadAnnouncementCount(businessId, list))
      // Announcements are available via the megaphone button (sheet only, not auto-shown)
    }).catch((err) => {
      if (import.meta.env.DEV) {
        console.warn('[Announcements] Failed to load:', err instanceof Error ? err.message : err)
      }
    })
  }, [businessId, business])

  // Optional first-visit gift — restaurants only; bound to this device (no OTP / email).
  useEffect(() => {
    if (!business?.id || !businessSupportsOffers(business.type)) {
      setWelcome(null)
      return
    }
    let cancelled = false
    const deviceId = getOrCreateDeviceId()
    crmApi
      .claimDeviceWelcome(business.id, deviceId)
      .then((result) => {
        if (!cancelled) setWelcome(result)
      })
      .catch(() => {
        if (!cancelled) setWelcome(null)
      })
    return () => {
      cancelled = true
    }
  }, [business?.id, business?.type])

  // ── Funnel: fetch pending nudge once after business loads ──────────────────
  // Throttled to at most once per 24h per business and only for checkout drop-offs.
  useEffect(() => {
    if (!business || nudgeFetchedRef.current) return
    nudgeFetchedRef.current = true
    const cooldownKey = `scanny-nudge-cooldown:${businessId}`
    try {
      const lastShown = Number(localStorage.getItem(cooldownKey) || 0)
      if (lastShown > 0 && Date.now() - lastShown < 24 * 60 * 60 * 1000) return
    } catch {
      // ignore storage errors
    }
    const deviceId = getOrCreateDeviceId()
    funnelApi.getNudge(businessId, deviceId).then((res) => {
      if (res.hasPendingNudge && res.lastStep && res.lastStep !== 'menu') {
        setNudgeStep(res.lastStep)
        try {
          localStorage.setItem(cooldownKey, String(Date.now()))
        } catch {
          // ignore storage errors
        }
      }
    }).catch(() => {
      // best-effort — never blocks the menu
    })
  }, [businessId, business])

  // ── Funnel: record drop-off on step change + page hide ────────────────────
  // Records the current step so if the customer leaves we have their last position.
  // Fires on every PROGRESS_STEPS transition (debounced via server-side upsert).
  // Also attaches a pagehide listener so the sendBeacon fires on tab close.
  useEffect(() => {
    // Only track steps before order is placed
    if (placedOrderId) return
    if (!PROGRESS_STEPS.includes(step)) return

    const deviceId = getOrCreateDeviceId()
    const payload = {
      deviceId,
      lastStep: step,
      qrToken: qrToken ?? undefined,
      phone: phone.trim() || undefined,
    }

    // Immediately record the current step
    funnelApi.recordDrop(businessId, payload)

    // Re-fire via sendBeacon on page hide so tab-close is captured
    function handlePageHide() {
      funnelApi.recordDrop(businessId, { ...payload, phone: phone.trim() || undefined })
    }
    window.addEventListener('pagehide', handlePageHide)
    return () => {
      window.removeEventListener('pagehide', handlePageHide)
    }
  // phone intentionally excluded — we don't re-run just because they're typing;
  // the pagehide listener captures the latest phone value at exit time via closure.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [businessId, qrToken, step, placedOrderId])

  useEffect(() => {
    let cancelled = false
    const pullStatus = async () => {
      try {
        const status = await operationsApi.publicStatus(businessId)
        if (cancelled) return
        applyOperationalStatus(status)
      } catch {
        // keep current customer state on transient errors
      }
    }
    void pullStatus()
    const id = window.setInterval(() => {
      void pullStatus()
    }, 4000)
    return () => {
      cancelled = true
      window.clearInterval(id)
    }
  }, [businessId, applyOperationalStatus])

  const hasBusyCountdown = ordersPaused && busyEtaRemainingSec !== null
  useEffect(() => {
    if (!hasBusyCountdown) return
    const id = window.setInterval(() => {
      setBusyEtaRemainingSec((seconds) => {
        if (seconds == null) return seconds
        if (seconds <= 0) return 0
        return seconds - 1
      })
    }, 1000)
    return () => window.clearInterval(id)
  }, [hasBusyCountdown])

  useEffect(() => {
    if (!ordersPaused) return
    if (busyEtaRemainingSec !== 0) return
    setOrdersPaused(false)
    setBusyBanner(null)
    setBusiness((current) => {
      if (!current) return current
      return {
        ...current,
        busyMode: false,
        busyEtaMinutes: 0,
        acceptingOrders: true,
      }
    })
    clearBusyTimer(getBusyTimerKey(businessId))
  }, [ordersPaused, busyEtaRemainingSec, businessId])

  // Record one scan per open. Server also dedupes (~45s). sessionStorage only
  // suppresses rapid reloads in the same tab so counts still move on real revisits.
  useEffect(() => {
    const key = `Kodte:scan:${businessId}:${qrToken || ''}`
    const DEDUPE_MS = 45_000
    const now = Date.now()

    try {
      const prev = Number(sessionStorage.getItem(key) || 0)
      if (Number.isFinite(prev) && prev > 0 && now - prev < DEDUPE_MS) return
    } catch {
      // private mode / blocked storage
    }

    // In-memory guard for React StrictMode double-mount in the same tick.
    if (recordedScanKeys.has(key)) return
    recordedScanKeys.add(key)

    let cancelled = false
    void businessApi
      .recordScan(businessId, qrToken || undefined)
      .then(() => {
        // Persist even if this effect was cleaned up (StrictMode) — the scan was saved.
        try {
          sessionStorage.setItem(key, String(now))
        } catch {
          /* ignore */
        }
      })
      .catch(() => {
        if (!cancelled) recordedScanKeys.delete(key)
      })
      .finally(() => {
        window.setTimeout(() => {
          recordedScanKeys.delete(key)
        }, DEDUPE_MS)
      })

    return () => {
      cancelled = true
    }
  }, [businessId, qrToken])

  const restoredActiveOrder = useRef(false)

  useEffect(() => {
    if (restoredActiveOrder.current || !savedActiveOrder || draft?.step) return
    restoredActiveOrder.current = true
    setPlacedOrderId(savedActiveOrder.orderId)
    setOrderPublicId(savedActiveOrder.publicId)
    if (savedActiveOrder.phone) {
      setPhone(formatUgPhoneHint(savedActiveOrder.phone))
    }
    setStep('waiting')
  }, [savedActiveOrder, draft?.step])

  useEffect(() => {
    const deviceId = getOrCreateDeviceId()
    devicesApi
      .check(deviceId)
      .then(async (registered) => {
        setDeviceKnown(registered)
        if (registered) {
          const device = await devicesApi.get(deviceId)
          setSavedDevice(device)
          if (device.primaryPhone) setPhone(formatUgPhoneHint(device.primaryPhone))
          if (device.customerName) setCustomerName(device.customerName)
          setSaveNumber(false)
        }
      })
      .catch(() => {
        setDeviceKnown(false)
      })
  }, [])

  useEffect(() => {
    if (!business || resumedDraftRef.current) return
    resumedDraftRef.current = true
    const cartQty = Object.values(draft?.cart ?? {}).reduce((sum, n) => sum + (n || 0), 0)
    const midCheckout = Boolean(draft?.step && draft.step !== 'menu')
    if (cartQty > 0 || midCheckout) {
      toast.message('Welcome back — we kept your order draft for this place')
    }
  }, [business, draft])

  useEffect(() => {
    if (!business) return
    const persistStep = PROGRESS_STEPS.includes(step) ? step : 'pay'
    saveCheckoutDraft(businessId, {
      cart,
      customerName,
      customerLocation,
      customerNote,
      provider,
      phone,
      saveNumber,
      step: persistStep,
    })
  }, [
    business,
    businessId,
    cart,
    customerName,
    customerLocation,
    customerNote,
    provider,
    phone,
    saveNumber,
    step,
  ])

  const addToCart = useCallback((itemId: string, removedIngredients?: string[]) => {
    const key = cartLineKey(itemId, normalizeRemovedIngredients(removedIngredients))
    setCart((prev) => ({ ...prev, [key]: (prev[key] || 0) + 1 }))
  }, [])

  const addStayToCart = useCallback((itemId: string, checkInDate: string, checkOutDate: string) => {
    const key = cartLineKey(itemId, null, { checkInDate, checkOutDate })
    setCart((prev) => {
      // Remove any existing booking for this room (different dates = different key)
      // so the cart never holds the same room twice with different dates.
      const withoutExisting = Object.fromEntries(
        Object.entries(prev).filter(([k]) => {
          const parsed = parseCartLineKey(k)
          return !(parsed.itemId === itemId && parsed.checkInDate)
        })
      )
      return { ...withoutExisting, [key]: 1 }
    })
    setStep('cart')
    toast.success('Stay added to cart')
  }, [])

  const updateQuantity = useCallback((lineKey: string, delta: number) => {
    setCart((prev) => {
      const nextQty = (prev[lineKey] || 0) + delta
      if (nextQty <= 0) {
        const { [lineKey]: _, ...rest } = prev
        return rest
      }
      return { ...prev, [lineKey]: nextQty }
    })
  }, [])

  const removeItem = useCallback((lineKey: string) => {
    setCart((prev) => {
      const { [lineKey]: _, ...rest } = prev
      return rest
    })
  }, [])

  const removeReceipt = useCallback((receiptId: string) => {
    const next = deleteReceipt(receiptId)
    setReceipts(next)
    setUnreadReceiptCount(getUnreadReceiptCount())
    toast.success('Receipt deleted')
  }, [])

  const reorderFromReceipt = useCallback(
    (receipt: CustomerReceipt) => {
      if (!business || receipt.businessId !== business.id) {
        toast.error('This receipt is from another place')
        return
      }
      const next: Record<string, number> = {}
      let added = 0
      let skipped = 0
      for (const line of receipt.items) {
        let catalogId = line.itemId
        if (!catalogId) {
          const match = items.find(
            (item) => item.available && item.name.toLowerCase() === line.name.toLowerCase(),
          )
          catalogId = match?.id
        }
        const catalog = catalogId ? items.find((item) => item.id === catalogId && item.available) : undefined
        if (!catalog) {
          skipped += 1
          continue
        }
        const key = cartLineKey(catalog.id, line.removedIngredients)
        next[key] = (next[key] || 0) + Math.max(1, line.quantity)
        added += 1
      }
      if (added === 0) {
        toast.error('None of these items are on the menu right now')
        return
      }
      setCart(next)
      setShowReceipts(false)
      setStep('cart')
      toast.success(
        skipped > 0
          ? `Added ${added} item${added === 1 ? '' : 's'} (${skipped} unavailable)`
          : `Added ${added} item${added === 1 ? '' : 's'} to cart`,
      )
    },
    [business, items],
  )

  function goBack() {
    if (step === 'waiting') {
      setStep('pay')
      setError(null)
      return
    }
    setStep(previousStep(step))
    setError(null)
  }

  function goDetails() {
    if (ordersPaused) {
      setError(busyBanner || 'This location is not accepting orders right now.')
      return
    }
    setNameError(null)
    setLocationError(null)
    if (cartCount === 0) {
      setStep('menu')
      return
    }
    const incompleteStay = cartItems.some(
      (item) => isLodgingItem(item) && (!item.checkInDate || !item.checkOutDate || !item.nights),
    )
    if (incompleteStay) {
      setError('Each stay needs valid check-in and check-out dates')
      setStep('menu')
      setBrowseMode('stay')
      return
    }
    setError(null)
    setStep('details')
  }

  function goPay() {
    let valid = true
    if (!customerName.trim()) {
      setNameError(checkoutMode === 'stay' ? 'Enter the guest name to continue' : 'Enter your name to continue')
      valid = false
    } else {
      setNameError(null)
    }
    if (checkoutMode !== 'stay' && !customerLocation.trim()) {
      const label = (business?.tableLabel || 'Table / location').toLowerCase()
      setLocationError(`Enter your ${label} to continue`)
      valid = false
    } else {
      setLocationError(null)
    }
    if (!valid) return
    setStep('pay')
  }

  function validatePhone(value: string) {
    return isValidUgLocal(value)
  }

  async function startPaymentForOrder(orderId: string, amount: number) {
    const payment = await payments.initiate({
      orderId,
      provider,
      phone: phone.trim(),
      amount,
      businessId: businessId,
    })
    setPaymentId(payment.paymentId)
    setPaymentStatus(payment.status)
    setSplitSummary(null)
    if (payment.status === 'PAID') {
      persistPaidReceipt(orderId, amount, cartItems)
      clearCheckoutDraft(businessId)
      setCart({})
      setStep('done')
    } else {
      setStep('waiting')
    }
  }

  async function startSplitPayments(
    orderId: string,
    publicId: string,
    shares: Array<{ name: string; phone: string; amount: number }>,
    orderTotal: number,
  ) {
    const { operationsApi } = await import('../api/operations')

    // Normalize share amounts to sum exactly to orderTotal.
    // The frontend may have calculated against a slightly different total
    // (e.g. pre-order fee estimate vs actual). Primary splitter absorbs the diff.
    const normalizedShares = normalizeSharesToTotal(shares, orderTotal)

    const created = await operationsApi.createPublicCustomSplits(publicId, {
      shares: normalizedShares.map((share) => ({
        payerName: share.name,
        payerPhone: share.phone,
        amount: share.amount,
      })),
    })

    const live: SplitShareLive[] = []
    for (let i = 0; i < created.length; i++) {
      const split = created[i]
      const draft = shares[i]
      try {
        const payment = await payments.initiateSplit({
          splitId: split.id,
          provider,
          phone: (draft?.phone || split.payerPhone || '').trim(),
          amount: split.amount,
          businessId,
          customerName: draft?.name || split.payerName,
        })
        live.push({
          name: draft?.name || split.payerName,
          phone: draft?.phone || split.payerPhone,
          amount: split.amount,
          splitId: split.id,
          paymentId: payment.paymentId,
          status: payment.status,
        })
      } catch (err) {
        live.push({
          name: draft?.name || split.payerName,
          phone: draft?.phone || split.payerPhone,
          amount: split.amount,
          splitId: split.id,
          status: 'FAILED',
          failureReason: err instanceof Error ? err.message : 'Payment failed',
        })
      }
    }

    setSplitSummary(live)
    setPaymentId(live.find((s) => s.paymentId)?.paymentId ?? null)

    const allPaid = live.length > 0 && live.every((s) => s.status === 'PAID')
    const anyFailed = live.some((s) => s.status === 'FAILED')
    if (allPaid) {
      setPaymentStatus('PAID')
      persistPaidReceipt(orderId, orderTotal, cartItems, live)
      clearCheckoutDraft(businessId)
      setCart({})
      setStep('done')
      return
    }
    setPaymentStatus(anyFailed && live.every((s) => s.status !== 'PENDING') ? 'FAILED' : 'PENDING')
    setStep('waiting')
  }

  async function retryUnpaidSplits() {
    if (!splitSummary?.length || !business) return
    setSubmitting(true)
    setError(null)
    try {
      const next: SplitShareLive[] = []
      for (const share of splitSummary) {
        if (share.status === 'PAID') {
          next.push(share)
          continue
        }
        if (!share.splitId) {
          next.push({ ...share, status: 'FAILED' })
          continue
        }
        const payment = await payments.initiateSplit({
          splitId: share.splitId,
          provider,
          phone: share.phone.trim(),
          amount: share.amount,
          businessId,
          customerName: share.name,
        })
        next.push({
          ...share,
          paymentId: payment.paymentId,
          status: payment.status,
        })
      }
      setSplitSummary(next)
      setPaymentId(next.find((s) => s.paymentId && s.status === 'PENDING')?.paymentId ?? next[0]?.paymentId ?? null)
      const allPaid = next.every((s) => s.status === 'PAID')
      const anyPending = next.some((s) => s.status === 'PENDING')
      if (allPaid) {
        setPaymentStatus('PAID')
        if (placedOrderId) {
          persistPaidReceipt(placedOrderId, paidTotal || payableTotal, cartItems, next)
        }
        clearCheckoutDraft(businessId)
        setCart({})
        setStep('done')
      } else {
        setPaymentStatus(anyPending ? 'PENDING' : 'FAILED')
      }
    } catch (err) {
      setPaymentStatus('FAILED')
      const message = err instanceof Error ? err.message : 'Failed to retry split payments'
      setError(message)
      toast.error(message)
    } finally {
      setSubmitting(false)
    }
  }

  async function submitPayment() {
    if (ordersPaused && !placedOrderId) {
      setError(busyBanner || 'This location is not accepting orders right now.')
      return
    }
    if (!business) return
    const needsLocation = checkoutMode !== 'stay'
    if (!customerName.trim() || (needsLocation && !customerLocation.trim())) {
      if (!customerName.trim()) {
        setNameError(checkoutMode === 'stay' ? 'Enter the guest name to continue' : 'Enter your name to continue')
      }
      if (needsLocation && !customerLocation.trim()) {
        const label = (business.tableLabel || 'Table / location').toLowerCase()
        setLocationError(`Enter your ${label} to continue`)
      }
      setStep('details')
      return
    }

    const splitAllocation = splitEnabled
      ? splitShares.map((share, index) => ({
          name: share.name.trim() || `Guest ${index + 1}`,
          phone: share.phone.trim(),
          amount: Math.round(Number(share.amount) || 0),
        }))
      : null

    if (splitAllocation) {
      // Only validate names and phone numbers before order creation.
      // Amount totals are normalized against order.total in startSplitPayments.
      for (let i = 0; i < splitAllocation.length; i++) {
        const share = splitAllocation[i]
        if (!share.name.trim()) {
          setError(`Guest ${i + 1}: name is required`)
          return
        }
        const phoneIssue = validatePhone(share.phone)
        if (phoneIssue) {
          setPhoneError(`Guest ${i + 1}: ${phoneIssue}`)
          return
        }
        if (!share.amount || share.amount < 1) {
          setError(`Guest ${i + 1}: enter an amount`)
          return
        }
      }
      // Order contact = first payer
      setPhone(splitAllocation[0].phone)
    } else if (paymentMethod === 'MOMO') {
      const phoneIssue = validatePhone(phone)
      if (phoneIssue) {
        setPhoneError(phoneIssue)
        return
      }
      if (!provider) {
        setError('Enter your mobile money number so we can detect your network')
        return
      }
    }

    if (!feeConsent) {
      setError('Confirm the total and service fee before paying')
      return
    }
    setPhoneError(null)
    setSubmitting(true)
    setError(null)
    try {
      // Re-prompt payment for an already-placed order (e.g. after changing number)
      if (placedOrderId) {
        if (splitSummary?.length) {
          await retryUnpaidSplits()
          return
        }
        await startPaymentForOrder(placedOrderId, paidTotal || payableTotal)
        return
      }

      if (cartItems.length === 0) return

      const orderPhone = splitAllocation?.[0]?.phone || phone.trim()

      // Only attach table session when a real table scan was used.
      // Business menu QR also uses ?qr= — never send that as a table token.
      const url = new URL(window.location.href)
      const tableId = url.searchParams.get('table') || undefined
      const tableQrToken = tableId
        ? url.searchParams.get('tableQr') || url.searchParams.get('tqr') || undefined
        : undefined

      const referralCode = new URL(window.location.href).searchParams.get('ref') || undefined

      const order = await ordersApi.create(business.id, {
        customer: {
          name: customerName.trim(),
          phone: orderPhone,
          location: checkoutMode === 'stay' ? '' : customerLocation.trim(),
          note: customerNote.trim() || undefined,
        },
        items: cartItems.map((item) => ({
          id: item.id,
          quantity: item.quantity,
          removedIngredients: item.removedIngredients,
          checkInDate: item.checkInDate,
          checkOutDate: item.checkOutDate,
        })),
        tableId,
        tableQrToken,
        paymentMethod,
        referralCode,
      })

      setPlacedOrderId(order.id)
      setPaidTotal(order.total || payableTotal)
      toast.success('Order placed successfully')

      // Snapshot stay details before the cart is cleared on payment confirmation.
      if (checkoutMode === 'stay' && cartItems.length > 0) {
        const stayItem = cartItems[0]
        setStaySnapshot({
          roomName: stayItem.name ?? null,
          checkInDate: stayItem.checkInDate ?? null,
          checkOutDate: stayItem.checkOutDate ?? null,
          nights: stayItem.nights ?? null,
        })
        // Hide booked rooms immediately; confirm with a silent menu refresh.
        const bookedIds = new Set(
          cartItems.filter((item) => isLodgingItem(item)).map((item) => item.id),
        )
        if (bookedIds.size > 0) {
          setItems((prev) =>
            prev.map((item) =>
              bookedIds.has(item.id) ? { ...item, roomStatus: 'BOOKED' as const } : item,
            ),
          )
          void refreshMenu()
        }
      }
      if (order.publicId) {
        setOrderPublicId(order.publicId)
        saveActiveOrder(businessId, {
          publicId: order.publicId,
          orderId: order.id,
          phone: orderPhone,
        })
      }

      if (!deviceKnown && saveNumber && !splitAllocation) {
        try {
          const deviceId = getOrCreateDeviceId()
          await devicesApi.register({
            deviceId,
            deviceName: navigator.userAgent.slice(0, 80),
            deviceModel: 'Browser',
            deviceOs: navigator.platform || 'Web',
            deviceFingerprint: deviceId,
            primaryPhone: phone.trim(),
            customerName: customerName.trim(),
          })
          setDeviceKnown(true)
        } catch {
          // Order + payment still proceed
        }
      }

      // Cash orders are marked Paid by the backend immediately — skip MoMo entirely.
      if (paymentMethod === 'CASH') {
        setPaidTotal(order.total || payableTotal)
        setPaymentStatus('PAID')
        persistPaidReceipt(order.id, order.total || payableTotal, cartItems)
        clearCheckoutDraft(businessId)
        setCart({})
        toast.success('Order placed — pay cash to staff when ready')
        setStep('done')
        return
      }

      if (splitAllocation && order.publicId) {
        toast.message('Sending MoMo prompts to each payer…')
        await startSplitPayments(order.id, order.publicId, splitAllocation, order.total || payableTotal)
      } else {
        setSplitSummary(null)
        await startPaymentForOrder(order.id, order.total || payableTotal)
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to place order'
      setError(message)
      toast.error(message)
    } finally {
      setSubmitting(false)
    }
  }

  async function retryPayment() {
    if (!placedOrderId) {
      void submitPayment()
      return
    }
    if (splitSummary?.length) {
      await retryUnpaidSplits()
      return
    }
    setSubmitting(true)
    setError(null)
    setPaymentStatus('PENDING')
    try {
      await startPaymentForOrder(placedOrderId, paidTotal || payableTotal)
    } catch (err) {
      setPaymentStatus('FAILED')
      const message = err instanceof Error ? err.message : 'Failed to retry payment'
      setError(message)
      toast.error(message)
    } finally {
      setSubmitting(false)
    }
  }

  const pendingSplitPaymentKey = (splitSummary ?? [])
    .filter((s) => s.paymentId && s.status === 'PENDING')
    .map((s) => s.paymentId)
    .join('|')

  useEffect(() => {
    if (step !== 'waiting') return
    if (paymentStatus === 'PAID' || paymentStatus === 'FAILED') return

    if (splitSummary && splitSummary.length > 0) {
      const multiIds = splitSummary
        .filter((s) => s.paymentId && s.status === 'PENDING')
        .map((s) => s.paymentId!)

      if (multiIds.length === 0) {
        const allPaid = splitSummary.every((s) => s.status === 'PAID')
        if (allPaid) {
          setPaymentStatus('PAID')
          if (placedOrderId) {
            persistPaidReceipt(placedOrderId, paidTotal || payableTotal, cartItems)
          }
          clearCheckoutDraft(businessId)
          setCart({})
          setStep('done')
        } else if (splitSummary.some((s) => s.status === 'FAILED')) {
          setPaymentStatus('FAILED')
        }
        return
      }

      let cancelled = false
      const tick = async () => {
        try {
          const updates = await Promise.all(
            multiIds.map(async (id) => {
              const result = await payments.status(id)
              return { paymentId: id, status: result.status as PaymentStatus }
            }),
          )
          if (cancelled) return

          setSplitSummary((current) => {
            if (!current) return current
            const next = current.map((share) => {
              const hit = updates.find((u) => u.paymentId === share.paymentId)
              return hit ? { ...share, status: hit.status } : share
            })
            const allPaid = next.every((s) => s.status === 'PAID')
            const anyPending = next.some((s) => s.status === 'PENDING')
            if (allPaid) {
              setPaymentStatus('PAID')
              if (placedOrderId) {
                persistPaidReceipt(placedOrderId, paidTotal || payableTotal, cartItems, next)
              }
              clearCheckoutDraft(businessId)
              setCart({})
              setStep('done')
            } else if (!anyPending) {
              setPaymentStatus('FAILED')
            }
            return next
          })
        } catch (err) {
          if (!cancelled) {
            setError(err instanceof Error ? err.message : 'Could not check payment status')
          }
        }
      }

      tick()
      const id = window.setInterval(tick, 3000)
      return () => {
        cancelled = true
        window.clearInterval(id)
      }
    }

    if (!paymentId) return

    let cancelled = false
    const tick = async () => {
      try {
        const result = await payments.status(paymentId)
        if (cancelled) return
        setPaymentStatus(result.status)
        if (result.status === 'PAID') {
          if (placedOrderId) {
            persistPaidReceipt(placedOrderId, paidTotal || payableTotal, cartItems)
          }
          clearCheckoutDraft(businessId)
          setCart({})
          setStep('done')
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Could not check payment status')
        }
      }
    }

    tick()
    const id = window.setInterval(tick, 3000)
    return () => {
      cancelled = true
      window.clearInterval(id)
    }
  }, [
    step,
    paymentId,
    paymentStatus,
    pendingSplitPaymentKey,
    businessId,
    placedOrderId,
    paidTotal,
    payableTotal,
    cartItems,
    persistPaidReceipt,
  ])

  function orderMore() {
    clearCheckoutDraft(businessId)
    clearActiveOrder(businessId)
    setCart({})
    setCustomerNote('')
    setCustomerLocation('')
    setPlacedOrderId(null)
    setOrderPublicId(null)
    setPaymentId(null)
    setPaymentStatus('PENDING')
    setPaidTotal(0)
    setStaySnapshot(null)
    setFulfillmentStatus('Pending')
    setSplitEnabled(false)
    setSplitShares([])
    setSplitSummary(null)
    setFeeConsent(false)
    setError(null)
    setStep('menu')
    void refreshMenu()
  }

  function cancelFlow() {
    clearCheckoutDraft(businessId)
    clearActiveOrder(businessId)
    setCart({})
    setCustomerName('')
    setCustomerLocation('')
    setCustomerNote('')
    setNameError(null)
    setLocationError(null)
    setProvider('MTN')
    setPhone(formatUgPhoneHint(savedDevice?.primaryPhone ?? ''))
    setSaveNumber(!deviceKnown)
    setPhoneError(null)
    setSubmitting(false)
    setPlacedOrderId(null)
    setOrderPublicId(null)
    setPaymentId(null)
    setPaymentStatus('PENDING')
    setPaidTotal(0)
    setFulfillmentStatus('Pending')
    setSplitEnabled(false)
    setSplitShares([])
    setSplitSummary(null)
    setFeeConsent(false)
    setError(null)
    setSelectedCategory('all')
    setStep('menu')
  }

  if (loading) {
    return (
      <div
        className="cm-page cm-centered cm-boot"
        style={{ minHeight: '100dvh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
      >
        <DanceLoader size={100} />
      </div>
    )
  }

  if (!business) {
    return (
      <div className="cm-page cm-centered">
        <KoddlyMark />
        <h1>Menu unavailable</h1>
        <p className="cm-muted">{error || 'This QR code is invalid or expired.'}</p>
      </div>
    )
  }

  const showBottomMenu = step === 'menu' && cartCount > 0
  const showBottomCart = step === 'cart' && cartCount > 0
  const showBottomDetails = step === 'details'
  const showBottomPay = step === 'pay'
  const payTotal = paidTotal || payableTotal
  const payCount = cartCount || (placedOrderId ? 1 : 0)
  const splitAllocated = splitShares.reduce((sum, share) => sum + (Math.round(Number(share.amount)) || 0), 0)
  const splitPhonesOk =
    !splitEnabled ||
    (splitShares.length >= 2 &&
      splitShares.every((share) => !validatePhone(share.phone.trim())))
  const splitReady =
    !splitEnabled || (splitShares.length >= 2 && splitAllocated === payTotal && splitPhonesOk)
  const canCancel =
    step !== 'done' && (step !== 'menu' || cartCount > 0 || Boolean(placedOrderId) || Boolean(paymentId))
  const showBusyHeaderBadge = business.busyMode || business.acceptingOrders === false
  const busyCountdownText = busyEtaRemainingSec != null ? formatCountdown(busyEtaRemainingSec) : null
  const busyCountdownDone = busyEtaRemainingSec === 0
  const busyHeaderText = business.busyMode
    ? busyCountdownText
      ? (busyCountdownDone ? 'Busy - opening soon' : `Busy - opens in ${busyCountdownText}`)
      : 'Busy - orders paused'
    : accountSuspended ? 'Account suspended' : 'Orders paused'
  const busyOverlayActive = ordersPaused && !busyCountdownDone
  const busyOverlayMessage = business.busyMode && busyCountdownText
    ? `${busyBanner || 'Kitchen is busy right now.'} Reopening in ${busyCountdownText}.`
    : (busyBanner || 'Orders are temporarily paused.')

  return (
    <div className="cm-page">
      <Toaster />
      <div className={`cm-app-shell${busyOverlayActive ? ' is-busy' : ''}`}>
      <header className="cm-topbar">
        <div className="cm-brand">
          {business.logoUrl ? (
            <img src={business.logoUrl} alt="" className="cm-brand-logo" />
          ) : (
            <KoddlyMark size={26} />
          )}
          <h1 className="cm-brand-text">
            <span className="cm-brand-name">Koddly</span>
            <span className="cm-brand-biz">{business.name}</span>
          </h1>
          {showBusyHeaderBadge ? (
            <span
              className={`cm-status-chip${business.busyMode ? ' busy blink' : ' paused'}`}
              role="status"
              aria-live="polite"
            >
              <span className="cm-status-dot" aria-hidden="true" />
              {busyHeaderText}
            </span>
          ) : null}
        </div>
        <div className="cm-topbar-actions">
          {canCancel ? (
            <button
              type="button"
              className="cm-cancel-btn"
              onClick={cancelFlow}
              disabled={submitting}
              aria-label="Cancel"
            >
              <X size={14} />
            </button>
          ) : null}
          <button
            type="button"
            className={`cm-track-btn${showAnnouncements ? ' active' : ''}${unreadAnnouncementCount > 0 ? ' cm-ann-btn--has' : ''}`}
            onClick={() => {
              setShowAnnouncements(true)
              setUnreadAnnouncementCount(markAnnouncementsSeen(businessId, announcements))
            }}
            aria-label={
              unreadAnnouncementCount > 0
                ? `${unreadAnnouncementCount} unread announcement${unreadAnnouncementCount === 1 ? '' : 's'}`
                : 'Announcements'
            }
          >
            <Megaphone size={15} />
            {unreadAnnouncementCount > 0 ? (
              <span className="cm-badge">
                {unreadAnnouncementCount > 99 ? '99+' : unreadAnnouncementCount}
              </span>
            ) : null}
          </button>
          {orderPublicId ? (
            <button
              type="button"
              className="cm-track-btn"
              onClick={() => setShowTracking(true)}
              aria-label="Track order"
            >
              <Package size={15} />
            </button>
          ) : null}
          {receiptCount > 0 ? (
            <button
              type="button"
              className={`cm-receipt-btn${showReceipts ? ' active' : ''}`}
              onClick={() => setShowReceipts(true)}
              aria-label={
                unreadReceiptCount > 0
                  ? `${unreadReceiptCount} unopened receipts`
                  : `${receiptCount} receipts on this device`
              }
            >
              <Receipt size={15} />
              {unreadReceiptCount > 0 ? (
                <span className="cm-badge">{unreadReceiptCount > 99 ? '99+' : unreadReceiptCount}</span>
              ) : null}
            </button>
          ) : null}
          {step === 'menu' ? (
            <button
              type="button"
              className="cm-cart-btn"
              onClick={() => cartCount > 0 && setStep('cart')}
              disabled={cartCount === 0}
              aria-label="Open cart"
            >
              <ShoppingCart size={15} />
              {cartCount > 0 && <span className="cm-badge">{cartCount}</span>}
            </button>
          ) : canGoBack(step) || step === 'waiting' ? (
            <button type="button" className="cm-ghost-btn" onClick={goBack} aria-label="Back">
              <ArrowLeft size={14} />
            </button>
          ) : null}
        </div>
      </header>

      <StepProgress step={step} variant={checkoutMode} />

      {error && step !== 'waiting' ? <div className="cm-error">{error}</div> : null}

      {step === 'menu' && isHotelBusiness(business?.type) ? (
        <div className="cm-browse-tabs" role="tablist" aria-label="Browse">
          <button
            type="button"
            role="tab"
            aria-selected={browseMode === 'stay'}
            className={browseMode === 'stay' ? 'active' : undefined}
            onClick={() => setBrowseMode('stay')}
          >
            Stay
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={browseMode === 'food'}
            className={browseMode === 'food' ? 'active' : undefined}
            onClick={() => setBrowseMode('food')}
          >
            Food
          </button>
        </div>
      ) : null}

      {step === 'menu' && isHotelBusiness(business?.type) && browseMode === 'stay' ? (
        <StayStep items={items} onAddStay={addStayToCart} />
      ) : null}

      {step === 'menu' && (!isHotelBusiness(business?.type) || browseMode === 'food') && (
        <MenuStep
          items={items.filter((item) => !isLodgingItem(item))}
          popularItems={popularItems.filter((item) => !isLodgingItem(item))}
          cart={cart}
          selectedCategory={selectedCategory}
          onCategory={setSelectedCategory}
          onAdd={addToCart}
          onUpdateQty={updateQuantity}
        />
      )}

      {step === 'cart' && (
        <CartStep
          cartItems={cartItems}
          cartTotal={cartTotal}
          serviceFeeUgx={serviceFeeUgx}
          onUpdateQty={updateQuantity}
          onRemove={removeItem}
          onBackToMenu={() => setStep('menu')}
        />
      )}

      {step === 'details' && (
        <DetailsStep
          business={business}
          mode={checkoutMode}
          customerName={customerName}
          customerLocation={customerLocation}
          customerNote={customerNote}
          nameError={nameError}
          locationError={locationError}
          onName={(v) => {
            setCustomerName(v)
            if (nameError) setNameError(null)
          }}
          onLocation={(v) => {
            setCustomerLocation(v)
            if (locationError) setLocationError(null)
          }}
          onNote={setCustomerNote}
        />
      )}

      {step === 'pay' && (
        <PayStep
          business={business}
          cartItems={cartItems}
          cartTotal={cartTotal}
          serviceFeeUgx={serviceFeeUgx}
          orderTotal={paidTotal || undefined}
          provider={provider}
          phone={phone}
          saveNumber={saveNumber}
          deviceKnown={deviceKnown}
          savedPhone={savedDevice?.primaryPhone}
          phoneError={phoneError}
          submitting={submitting}
          splitEnabled={splitEnabled}
          splitShares={splitShares}
          feeConsent={feeConsent}
          paymentMethod={paymentMethod}
          onPaymentMethod={setPaymentMethod}
          onSplitEnabled={setSplitEnabled}
          onSplitShares={(next) => {
            setSplitShares(next)
            if (phoneError) setPhoneError(null)
          }}
          onFeeConsent={setFeeConsent}
          onProvider={setProvider}
          onPhone={(v) => {
            setPhone(formatUgPhoneHint(v))
            if (phoneError) setPhoneError(null)
          }}
          onSaveNumber={setSaveNumber}
        />
      )}

      {step === 'waiting' && placedOrderId && checkoutMode === 'stay' && (
        <StayBookedStep
          businessName={business.name}
          orderId={placedOrderId}
          total={paidTotal || payableTotal}
          provider={provider}
          phone={phone}
          status={paymentStatus}
          checkInDate={staySnapshot?.checkInDate ?? cartItems[0]?.checkInDate ?? null}
          checkOutDate={staySnapshot?.checkOutDate ?? cartItems[0]?.checkOutDate ?? null}
          nights={staySnapshot?.nights ?? cartItems[0]?.nights ?? null}
          roomName={staySnapshot?.roomName ?? cartItems[0]?.name ?? null}
          error={error}
          onRetry={() => void retryPayment()}
          onChangeNumber={() => {
            setStep('pay')
            setError(null)
          }}
          onDone={orderMore}
        />
      )}

      {step === 'waiting' && placedOrderId && checkoutMode !== 'stay' && (
        <WaitingStep
          businessName={business.name}
          paymentReference={business.paymentReference}
          businessId={business.id}
          orderId={placedOrderId}
          publicId={orderPublicId}
          total={paidTotal || payableTotal}
          provider={provider}
          phone={phone}
          customerName={customerName}
          status={paymentStatus}
          orderStatus={trackedOrder?.status ?? fulfillmentStatus}
          trackingLoading={trackingLoading}
          error={error}
          splitSummary={splitSummary}
          onRetry={() => void retryPayment()}
          onChangeNumber={() => {
            setStep('pay')
            setError(null)
          }}
        />
      )}

      {step === 'done' && checkoutMode === 'stay' && placedOrderId && (
        <StayBookedStep
          businessName={business.name}
          orderId={placedOrderId}
          total={paidTotal}
          provider={provider}
          phone={phone}
          status="PAID"
          checkInDate={staySnapshot?.checkInDate ?? null}
          checkOutDate={staySnapshot?.checkOutDate ?? null}
          nights={staySnapshot?.nights ?? null}
          roomName={staySnapshot?.roomName ?? null}
          onRetry={() => void retryPayment()}
          onChangeNumber={() => {
            setStep('pay')
            setError(null)
          }}
          onDone={orderMore}
        />
      )}

      {step === 'done' && checkoutMode !== 'stay' && (
        <DoneStep
          businessName={business.name}
          orderId={placedOrderId}
          publicId={orderPublicId}
          phone={phone}
          googleReviewUrl={business.googleReviewUrl}
          total={paidTotal}
          splitSummary={splitSummary}
          orderStatus={trackedOrder?.status ?? fulfillmentStatus}
          trackingLoading={trackingLoading}
          trackingError={trackingError}
          onOpenRewards={
            businessSupportsOffers(business.type)
            && welcome?.enabled
            && welcome.hasOffer
            && welcome.status === 'ISSUED'
              ? () => setShowWelcome(true)
              : undefined
          }
          onOrderMore={orderMore}
        />
      )}

      {step === 'menu' && welcome && businessSupportsOffers(business.type) ? (
        <WelcomeOfferBanner welcome={welcome} onOpen={() => setShowWelcome(true)} />
      ) : null}

      {showBottomMenu && !ordersPaused && (
        <BottomBar count={cartCount} total={payableTotal} label="View cart" onAction={() => setStep('cart')} />
      )}
      {showBottomCart && !ordersPaused && (
        <BottomBar count={cartCount} total={payableTotal} label="Continue" onAction={goDetails} />
      )}
      {showBottomDetails && !ordersPaused && (
        <BottomBar
          count={cartCount}
          total={payableTotal}
          label="Proceed to pay"
          onAction={goPay}
          disabled={cartCount === 0}
        />
      )}
      {showBottomPay && (
        <BottomBar
          count={Math.max(cartCount, payCount)}
          total={payTotal}
          label={
            submitting
              ? splitEnabled
                ? 'Sending requests…'
                : 'Sending…'
              : paymentMethod === 'CASH'
                ? !feeConsent
                  ? 'Confirm total first'
                  : `Place order · ${currency(payTotal)}`
                : splitEnabled
                  ? `Proceed · ${currency(payTotal)}`
                  : !feeConsent
                    ? 'Confirm total first'
                    : `Pay ${currency(payTotal)}`
          }
          onAction={() => void submitPayment()}
          loading={submitting}
          disabled={
            submitting
            || (!splitEnabled && !feeConsent)
            || (!placedOrderId && (cartCount === 0 || ordersPaused))
          }
        />
      )}

      <OrderTrackingPanel
        open={showTracking}
        order={trackedOrder}
        loading={trackingLoading}
        error={trackingError}
        onClose={() => setShowTracking(false)}
      />

      <ReceiptsPanel
        open={showReceipts}
        receipts={receipts}
        currentBusinessId={business.id}
        onReorder={reorderFromReceipt}
        onDelete={removeReceipt}
        onSettle={() => {
          setReceipts(loadReceipts())
          setUnreadReceiptCount(getUnreadReceiptCount())
        }}
        onOpenReceipt={(receiptId) => {
          setUnreadReceiptCount(markReceiptSeen(receiptId))
        }}
        onClose={() => setShowReceipts(false)}
      />

      {showWelcome && businessSupportsOffers(business.type) ? (
        <WelcomeOfferPanel
          welcome={
            welcome ?? {
              enabled: false,
              firstVisit: false,
              hasOffer: false,
              offerId: null,
              title: null,
              description: null,
              rewardKind: null,
              code: null,
              status: null,
              expiresAt: null,
            }
          }
          businessName={business.name}
          onClose={() => setShowWelcome(false)}
        />
      ) : null}

      {showAnnouncements ? (
        <AnnouncementsCustomerPanel
          announcements={announcements}
          onClose={() => setShowAnnouncements(false)}
        />
      ) : null}

      {/* ── Funnel nudge banner — shown on next scan after a drop-off ── */}
      {nudgeStep && !placedOrderId ? (
        <FunnelNudge
          businessId={businessId}
          deviceId={getOrCreateDeviceId()}
          lastStep={nudgeStep}
          onDismiss={() => {
            try {
              localStorage.setItem(`scanny-nudge-cooldown:${businessId}`, String(Date.now()))
            } catch {
              // ignore storage errors
            }
            setNudgeStep(null)
          }}
        />
      ) : null}

      </div>
      {busyOverlayActive ? (
        <div className="cm-busy-overlay" role="alert" aria-live="assertive" aria-busy="true">
          <div className="cm-busy-overlay-card">
            <span className="cm-busy-overlay-icon" aria-hidden="true">
              <Clock3 size={20} />
            </span>
            <h2>{accountSuspended ? 'Account suspended' : busyCountdownText ? `Busy until ${busyCountdownText}` : 'Currently busy'}</h2>
            <p>{busyOverlayMessage}</p>
            {!accountSuspended && (
              <span className="cm-busy-overlay-dots" aria-hidden="true">
                <span />
                <span />
                <span />
              </span>
            )}
          </div>
        </div>
      ) : null}
    </div>
  )
}
