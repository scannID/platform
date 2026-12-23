// API Service Functions — paths/payloads aligned with Spring controllers

import { api } from './client'
import type {
  Business,
  BusinessesResponse,
  BusinessResponse,
  CreateBusinessRequest,
  CatalogItem,
  CatalogItemResponse,
  CatalogItemsResponse,
  CategoriesResponse,
  CreateCatalogItemRequest,
  UpdateCatalogItemRequest,
  ImageSearchResponse,
  Order,
  OrderResponse,
  OrdersResponse,
  CustomerOrderTracking,
  CustomerOrderTrackingResponse,
  CreateOrderRequest,
  UpdateOrderStatusRequest,
  UpdatePaymentStatusRequest,
  ClearCompletedResponse,
  MerchantMeResponse,
  MerchantProfile,
  QrCodeResponse,
  OnboardingStatusResponse,
  MenuResponse,
  MerchantMetricRange,
  ScansOrdersSeries,
  CreateTicketRequest,
  Ticket,
  TicketStats,
  UpdateTicketStatusRequest,
  TicketScanValidationResponse,
  RegisterDeviceRequest,
  RegisteredDevice,
  PublicCreateQuickPaymentRequest,
  QuickPaymentCode,
  QuickPayTrackingMetrics,
  QuickPayInitiateResponse,
  PaymentInitiateRequest,
  PaymentInitiateResponse,
  PaymentStatusResponse,
  TicketPurchaseRequest,
  TicketPurchaseResponse,
  QueueStatusResponse,
  TransferInitiateResponse,
  TransferInfoResponse,
  TransferAcceptRequest,
  TransferAcceptResponse,
  TicketEventInfo,
  AttendeeTicketView,
  EventTicketTrackingMetrics,
  GateRedeemedAttendee,
  PagedResult,
  PaginationMeta,
  FeeConfig,
  MerchantBroadcastListResponse,
  UpdateCreatedEventRequest,
  BusinessAnnouncement,
  AnnouncementsListResponse,
  CreateAnnouncementRequest,
  UpdateAnnouncementRequest,
  PaymentProvidersResponse,
  NearbyEventsResponse,
  NearbyPromotedEvent,
  PromoteEventRequest,
  PromotionInitiateResponse,
  PromotionStatusResponse,
  PromotionTier,
  PromotionTiersResponse,
} from './types'

export type CatalogListParams = {
  page?: number
  size?: number
  search?: string
  category?: string
  available?: boolean
  lodging?: boolean
}

export type OrdersListParams = {
  page?: number
  size?: number
  search?: string
  status?: string
  paymentStatus?: string
}

function buildQuery(params: Record<string, string | number | boolean | undefined | null>): string {
  const query = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue
    query.set(key, String(value))
  }
  const qs = query.toString()
  return qs ? `?${qs}` : ''
}

export interface UpdateMerchantProfileRequest {
  businessName?: string
  businessDescription?: string
  businessAddress?: string
  phoneNumber?: string
  businessLogoUrl?: string | null
}

export const merchantAuthApi = {
  me: async (): Promise<MerchantMeResponse> => {
    return api.get<MerchantMeResponse>('/auth/merchant/me')
  },

  updateProfile: async (data: UpdateMerchantProfileRequest): Promise<MerchantProfile> => {
    return api.patch<MerchantProfile>('/auth/merchant/profile', data)
  },

  onboarding: async (merchantId: string): Promise<OnboardingStatusResponse> => {
    return api.get<OnboardingStatusResponse>(`/auth/merchant/onboarding?merchantId=${merchantId}`)
  },

  completeOnboarding: async (merchantId: string): Promise<void> => {
    await api.post(`/auth/merchant/onboarding/complete?merchantId=${merchantId}`)
  },

  getQrCode: async (merchantId: string): Promise<QrCodeResponse> => {
    return api.get<QrCodeResponse>(`/auth/merchant/qr-code?merchantId=${merchantId}`)
  },

  generateQrCode: async (merchantId: string, reason = 'MANUAL'): Promise<QrCodeResponse> => {
    return api.post<QrCodeResponse>(
      `/auth/merchant/qr-code/generate?merchantId=${merchantId}&reason=${reason}`
    )
  },

  markPrinted: async (merchantId: string): Promise<void> => {
    await api.post(`/auth/merchant/qr-code/mark-printed?merchantId=${merchantId}`)
  },

  listBroadcasts: async (): Promise<MerchantBroadcastListResponse> => {
    return api.get<MerchantBroadcastListResponse>('/auth/merchant/broadcasts')
  },

  markBroadcastRead: async (id: string): Promise<void> => {
    await api.post(`/auth/merchant/broadcasts/${id}/read`)
  },

  dismissBroadcast: async (id: string): Promise<void> => {
    await api.post(`/auth/merchant/broadcasts/${id}/dismiss`)
  },
}

export const businessApi = {
  list: async (): Promise<Business[]> => {
    const response = await api.get<BusinessesResponse>('/businesses')
    return response.businesses
  },

  get: async (businessId: string): Promise<Business> => {
    const response = await api.get<BusinessResponse>(`/businesses/${businessId}`)
    return response.business
  },

  create: async (data: CreateBusinessRequest): Promise<Business> => {
    const response = await api.post<BusinessResponse>('/businesses', data)
    return response.business
  },

  getByQr: async (qrToken: string): Promise<Business> => {
    const response = await api.getPublic<BusinessResponse>(`/qr/${qrToken}`)
    return response.business
  },

  getMenu: async (businessId: string, qr?: string): Promise<MenuResponse> => {
    const url = `/businesses/${businessId}/menu${qr ? `?qr=${encodeURIComponent(qr)}` : ''}`
    return api.getPublic<MenuResponse>(url)
  },

  /** Record a QR open once (separate from menu GET so remounts don't inflate counts). */
  recordScan: async (businessId: string, qr?: string): Promise<void> => {
    const url = `/businesses/${businessId}/scans${qr ? `?qr=${encodeURIComponent(qr)}` : ''}`
    await api.postPublic(url, {})
  },

  getScansOrders: async (
    businessId: string,
    range: MerchantMetricRange = 'week',
  ): Promise<ScansOrdersSeries> => {
    return api.get(`/businesses/${businessId}/analytics/scans-orders?range=${range}`)
  },
}

export const catalogApi = {
  /** Full catalog (no page params) — used when embedding items on the business. */
  list: async (businessId: string): Promise<CatalogItem[]> => {
    const response = await api.get<CatalogItemsResponse>(`/businesses/${businessId}/catalog`)
    return response.items
  },

  /** Server-paginated catalog list with optional filters. */
  listPaged: async (businessId: string, params: CatalogListParams = {}): Promise<PagedResult<CatalogItem>> => {
    const qs = buildQuery({
      page: params.page ?? 1,
      size: params.size ?? 10,
      search: params.search,
      category: params.category,
      available: params.available,
      lodging: params.lodging,
    })
    const response = await api.get<CatalogItemsResponse>(`/businesses/${businessId}/catalog${qs}`)
    const pagination: PaginationMeta = response.pagination ?? {
      page: params.page ?? 1,
      size: params.size ?? response.items.length,
      totalItems: response.items.length,
      totalPages: 1,
    }
    return { items: response.items, pagination }
  },

  get: async (businessId: string, itemId: string): Promise<CatalogItem> => {
    const response = await api.get<CatalogItemResponse>(`/businesses/${businessId}/catalog/${itemId}`)
    return response.item
  },

  create: async (businessId: string, data: CreateCatalogItemRequest): Promise<CatalogItem> => {
    const response = await api.post<CatalogItemResponse>(`/businesses/${businessId}/catalog`, {
      name: data.name,
      category: data.category,
      price: data.price,
      description: data.description,
      imageUrl: data.imageUrl ?? null,
      imageUrls: data.imageUrls ?? [],
      details: data.details ?? '',
      ingredients: data.ingredients ?? [],
      available: data.available ?? true,
      discountPercent: data.discountPercent ?? 0,
      itemKind: data.itemKind ?? 'FOOD',
      capacity: data.capacity,
      amenities: data.amenities ?? [],
      unitsAvailable: data.unitsAvailable,
      recipeId: data.recipeId ?? null,
      assumedProductionCost: data.assumedProductionCost ?? null,
    })
    return response.item
  },

  update: async (businessId: string, itemId: string, data: UpdateCatalogItemRequest): Promise<CatalogItem> => {
    const response = await api.patch<CatalogItemResponse>(
      `/businesses/${businessId}/catalog/${itemId}`,
      data
    )
    return response.item
  },

  updateAvailability: async (businessId: string, itemId: string, available: boolean): Promise<CatalogItem> => {
    const response = await api.patch<CatalogItemResponse>(
      `/businesses/${businessId}/catalog/${itemId}/availability`,
      { available }
    )
    return response.item
  },

  delete: async (businessId: string, itemId: string): Promise<void> => {
    await api.delete(`/businesses/${businessId}/catalog/${itemId}`)
  },

  listCategories: async (businessId: string): Promise<string[]> => {
    const response = await api.get<CategoriesResponse>(`/businesses/${businessId}/catalog/categories`)
    return response.categories
  },

  addCategory: async (businessId: string, name: string): Promise<string[]> => {
    const response = await api.post<CategoriesResponse>(`/businesses/${businessId}/catalog/categories`, { name })
    return response.categories
  },
}

export const ordersApi = {
  /** Full order list (no page params) — reports, metrics, realtime refresh. */
  list: async (businessId: string): Promise<Order[]> => {
    const response = await api.get<OrdersResponse>(`/businesses/${businessId}/orders`)
    return response.orders
  },

  /** Server-paginated orders list with optional filters. */
  listPaged: async (businessId: string, params: OrdersListParams = {}): Promise<PagedResult<Order>> => {
    const qs = buildQuery({
      page: params.page ?? 1,
      size: params.size ?? 10,
      search: params.search,
      status: params.status,
      paymentStatus: params.paymentStatus,
    })
    const response = await api.get<OrdersResponse>(`/businesses/${businessId}/orders${qs}`)
    const pagination: PaginationMeta = response.pagination ?? {
      page: params.page ?? 1,
      size: params.size ?? response.orders.length,
      totalItems: response.orders.length,
      totalPages: 1,
    }
    return { items: response.orders, pagination }
  },

  create: async (businessId: string, data: CreateOrderRequest): Promise<Order> => {
    // Guest checkout must not send a merchant Keycloak token — expired SSO
    // on the same browser commonly surfaces as WebKit "Load failed".
    const response = await api.postPublic<OrderResponse>(`/businesses/${businessId}/orders`, data)
    return response.order
  },

  updateStatus: async (orderId: string, status: UpdateOrderStatusRequest['status']): Promise<Order> => {
    const response = await api.patch<OrderResponse>(`/orders/${orderId}/status`, { status })
    return response.order
  },

  updatePayment: async (
    orderId: string,
    paymentStatus: UpdatePaymentStatusRequest['paymentStatus']
  ): Promise<Order> => {
    const response = await api.patch<OrderResponse>(`/orders/${orderId}/payment`, { paymentStatus })
    return response.order
  },

  clearCompleted: async (businessId: string): Promise<{ deleted: number; message: string }> => {
    return api.delete<ClearCompletedResponse>(`/businesses/${businessId}/orders/completed`)
  },

  trackPublic: async (publicId: string, phone: string): Promise<CustomerOrderTracking> => {
    const params = new URLSearchParams({ phone: phone.trim() })
    const response = await api.getPublic<CustomerOrderTrackingResponse>(
      `/orders/public/${encodeURIComponent(publicId)}?${params}`
    )
    return response.order
  },
}

export const ticketsApi = {
  create: async (data: CreateTicketRequest): Promise<Ticket> => {
    return api.post<Ticket>('/tickets', data)
  },

  get: async (ticketId: string): Promise<Ticket> => {
    return api.get<Ticket>(`/tickets/${encodeURIComponent(ticketId)}`)
  },

  list: async (eventName?: string): Promise<Ticket[]> => {
    const suffix = eventName ? `?eventName=${encodeURIComponent(eventName)}` : ''
    return api.get<Ticket[]>(`/tickets${suffix}`)
  },

  getStats: async (search?: string): Promise<TicketStats[]> => {
    const suffix = search ? `?search=${encodeURIComponent(search)}` : ''
    return api.get<TicketStats[]>(`/tickets/stats${suffix}`)
  },

  updateStatus: async (ticketId: string, status: UpdateTicketStatusRequest['status']): Promise<Ticket> => {
    return api.patch<Ticket>(`/tickets/${ticketId}/status`, { status })
  },

  updateEvent: async (eventId: string, data: UpdateCreatedEventRequest): Promise<Ticket> => {
    return api.patch<Ticket>(`/tickets/events/${encodeURIComponent(eventId)}`, data)
  },

  scanPayload: async (data: {
    payload: string
    scannedBy?: string
    scanLocation?: string
    deviceInfo?: string
  }): Promise<TicketScanValidationResponse> => {
    return api.post<TicketScanValidationResponse>('/tickets/scan', data)
  },
}

export const devicesApi = {
  check: async (deviceId: string): Promise<boolean> => {
    return api.getPublic<boolean>(`/devices/${encodeURIComponent(deviceId)}/check`)
  },

  get: async (deviceId: string): Promise<RegisteredDevice> => {
    return api.getPublic<RegisteredDevice>(`/devices/${encodeURIComponent(deviceId)}`)
  },

  register: async (data: RegisterDeviceRequest): Promise<RegisteredDevice> => {
    return api.postPublic<RegisteredDevice>('/devices/register', data)
  },
}

export const quickPaymentsApi = {
  createPublic: async (data: PublicCreateQuickPaymentRequest): Promise<QuickPaymentCode> => {
    return api.post<QuickPaymentCode>('/quick-payments/public/codes', data)
  },

  track: async (trackingNumber: string): Promise<QuickPayTrackingMetrics> => {
    return api.get<QuickPayTrackingMetrics>(
      `/quick-payments/public/track/${encodeURIComponent(trackingNumber.trim())}`
    )
  },

  getByQr: async (qrToken: string): Promise<QuickPaymentCode> => {
    return api.get<QuickPaymentCode>(`/quick-payments/codes/qr/${encodeURIComponent(qrToken)}`)
  },

  pay: async (
    qrToken: string,
    data: { customerPhone: string; customerName?: string; paymentMethod?: string }
  ): Promise<QuickPayInitiateResponse> => {
    return api.post<QuickPayInitiateResponse>(
      `/quick-payments/codes/qr/${encodeURIComponent(qrToken)}/pay`,
      data
    )
  },
}

export const paymentsApi = {
  providers: async (): Promise<PaymentProvidersResponse> => {
    return api.getPublic<PaymentProvidersResponse>('/payments/providers')
  },

  initiate: async (
    data: PaymentInitiateRequest,
    options?: { idempotencyKey?: string },
  ): Promise<PaymentInitiateResponse> => {
    const headers: Record<string, string> = {}
    if (options?.idempotencyKey) {
      headers['Idempotency-Key'] = options.idempotencyKey
    }
    return api.postPublic<PaymentInitiateResponse>('/payments/initiate', data, { headers })
  },

  status: async (paymentId: string): Promise<PaymentStatusResponse> => {
    return api.getPublic<PaymentStatusResponse>(`/payments/${encodeURIComponent(paymentId)}/status`)
  },
}

export const feesApi = {
  get: async (): Promise<FeeConfig> => {
    return api.getPublic<FeeConfig>('/fees')
  },
}

export const publicTicketsApi = {
  getEvent: async (masterQrToken: string): Promise<TicketEventInfo> => {
    return api.get<TicketEventInfo>(`/tickets/public/event/${encodeURIComponent(masterQrToken)}`)
  },

  purchase: async (data: TicketPurchaseRequest): Promise<{ status: 200; data: TicketPurchaseResponse } | { status: 202; data: QueueStatusResponse }> => {
    const res = await fetch(`/api/tickets/public/purchase`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    })
    const json = await res.json()
    if (!res.ok) {
      const msg = (json as { message?: string; error?: string })?.message
        || (json as { message?: string; error?: string })?.error
        || `Purchase failed (${res.status})`
      throw new Error(msg)
    }
    if (res.status === 202) {
      return { status: 202, data: json as QueueStatusResponse }
    }
    return { status: 200, data: json as TicketPurchaseResponse }
  },

  joinQueue: async (data: TicketPurchaseRequest): Promise<QueueStatusResponse> => {
    return api.post<QueueStatusResponse>('/tickets/public/queue', data)
  },

  getQueueStatus: async (queueToken: string): Promise<QueueStatusResponse> => {
    return api.get<QueueStatusResponse>(`/tickets/public/queue/${encodeURIComponent(queueToken)}`)
  },

  view: async (accessToken: string): Promise<AttendeeTicketView> => {
    return api.get<AttendeeTicketView>(`/tickets/public/view/${encodeURIComponent(accessToken)}`)
  },

  initiateTransfer: async (accessToken: string): Promise<TransferInitiateResponse> => {
    return api.post<TransferInitiateResponse>(`/tickets/public/view/${encodeURIComponent(accessToken)}/transfer`)
  },

  getTransferInfo: async (transferToken: string): Promise<TransferInfoResponse> => {
    return api.get<TransferInfoResponse>(`/tickets/public/transfer/${encodeURIComponent(transferToken)}`)
  },

  acceptTransfer: async (data: TransferAcceptRequest): Promise<TransferAcceptResponse> => {
    return api.post<TransferAcceptResponse>('/tickets/public/transfer/accept', data)
  },

  createEvent: async (data: CreateTicketRequest): Promise<Ticket> => {
    return api.post<Ticket>('/tickets/public/events', data)
  },

  track: async (ticketId: string): Promise<EventTicketTrackingMetrics> => {
    const id = ticketId.trim().replace(/^#/, '')
    return api.get<EventTicketTrackingMetrics>(
      `/tickets/public/track/${encodeURIComponent(id)}`
    )
  },

  validate: async (data: {
    payload: string
    eventId?: string
    scannedBy?: string
    scanLocation?: string
    deviceInfo?: string
  }): Promise<TicketScanValidationResponse> => {
    return api.post<TicketScanValidationResponse>('/tickets/public/validate', data)
  },

  joinWaitlist: async (data: import('./types').WaitlistJoinRequest): Promise<import('./types').WaitlistJoinResponse> => {
    return api.post('/tickets/public/waitlist', data)
  },

  leaveWaitlist: async (waitlistId: string): Promise<void> => {
    await api.delete(`/tickets/public/waitlist/${encodeURIComponent(waitlistId)}`)
  },

  redeemed: async (eventId: string, q?: string): Promise<GateRedeemedAttendee[]> => {    const id = eventId.trim().replace(/^#/, '')
    const suffix = q && q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ''
    return api.get<GateRedeemedAttendee[]>(
      `/tickets/public/redeemed/${encodeURIComponent(id)}${suffix}`
    )
  },
}

export const imagesApi = {
  search: async (query: string, perPage = 20): Promise<ImageSearchResponse> => {
    const params = new URLSearchParams({
      q: query,
      perPage: String(perPage),
    })
    // Public endpoint — skip JWT so a stale merchant token cannot break photo search.
    return api.getPublic<ImageSearchResponse>(`/images/search?${params.toString()}`)
  },

  importFromUrl: async (url: string): Promise<string> => {
    const response = await api.postPublic<{ imageUrl: string }>('/images/import', { url })
    return response.imageUrl
  },
}

async function fetchUsdToUgxFrom(url: string): Promise<number | null> {
  const res = await fetch(url, { method: 'GET' })
  if (!res.ok) return null
  const data = await res.json() as { rates?: Record<string, number> }
  const ugx = data?.rates?.UGX
  return typeof ugx === 'number' && Number.isFinite(ugx) && ugx > 0 ? ugx : null
}

export const fxApi = {
  /** Live UGX-per-USD quote for customer price hints. */
  ugxPerUsd: async (): Promise<number> => {
    const primary = await fetchUsdToUgxFrom('https://open.er-api.com/v6/latest/USD')
    if (primary) return primary
    const backup = await fetchUsdToUgxFrom('https://api.exchangerate.host/latest?base=USD&symbols=UGX')
    if (backup) return backup
    throw new Error('Unable to fetch live FX rate')
  },
}

export const announcementsApi = {
  /** Merchant: list all announcements for a business */
  list: async (businessId: string): Promise<BusinessAnnouncement[]> => {
    const response = await api.get<AnnouncementsListResponse>(
      `/businesses/${businessId}/announcements`,
    )
    return response.announcements
  },

  /** Merchant: create a new announcement */
  create: async (
    businessId: string,
    data: CreateAnnouncementRequest,
  ): Promise<BusinessAnnouncement> => {
    return api.post<BusinessAnnouncement>(
      `/businesses/${businessId}/announcements`,
      data,
    )
  },

  /** Merchant: update an existing announcement */
  update: async (
    businessId: string,
    id: string,
    data: UpdateAnnouncementRequest,
  ): Promise<BusinessAnnouncement> => {
    return api.patch<BusinessAnnouncement>(
      `/businesses/${businessId}/announcements/${id}`,
      data,
    )
  },

  /** Merchant: delete an announcement */
  delete: async (businessId: string, id: string): Promise<void> => {
    await api.delete(`/businesses/${businessId}/announcements/${id}`)
  },

  /** Public (customer): fetch active announcements for a business by QR token */
  listPublic: async (businessId: string): Promise<BusinessAnnouncement[]> => {
    const response = await api.getPublic<AnnouncementsListResponse>(
      `/businesses/${businessId}/announcements/public`,
    )
    return response.announcements
  },
}

export const promotionsApi = {
  /** Fetch the 3 promotion tiers with live fees from admin config. */
  tiers: async (): Promise<PromotionTier[]> => {
    const res = await api.get<PromotionTiersResponse>('/promotions/tiers')
    return res.tiers
  },
  /**
   * Organiser: initiate a 40,000 UGX MoMo payment to promote an event.
   * Returns promotionId + paymentId for polling.
   */
  initiate: async (data: PromoteEventRequest): Promise<PromotionInitiateResponse> => {
    return api.post<PromotionInitiateResponse>('/promotions/initiate', data)
  },

  /**
   * Poll promotion + payment status.
   * Poll every 3 s until promoStatus === 'ACTIVE' or paymentStatus === 'FAILED'.
   */
  status: async (promotionId: string): Promise<PromotionStatusResponse> => {
    return api.get<PromotionStatusResponse>(
      `/promotions/${encodeURIComponent(promotionId)}/status`,
    )
  },

  /**
   * Customer feed: active promoted events near lat/lng (or a restaurant businessId).
   * Prefer businessId so the backend can auto-resolve / geocode the restaurant.
   */
  nearby: async (
    lat?: number | null,
    lng?: number | null,
    businessId?: string | null,
  ): Promise<NearbyEventsResponse> => {
    const params = new URLSearchParams()
    if (lat != null) params.set('lat', String(lat))
    if (lng != null) params.set('lng', String(lng))
    if (businessId) params.set('businessId', businessId)
    const qs = params.toString()
    return api.get<NearbyEventsResponse>(`/promotions/nearby${qs ? `?${qs}` : ''}`)
  },

  /** Fire-and-forget impression counter. Never throws. */
  impression: async (promotionId: string): Promise<void> => {
    try {
      await api.post(`/promotions/${encodeURIComponent(promotionId)}/impression`)
    } catch {
      // best-effort
    }
  },

  /** Fire-and-forget click counter. Never throws. */
  click: async (promotionId: string): Promise<void> => {
    try {
      await api.post(`/promotions/${encodeURIComponent(promotionId)}/click`)
    } catch {
      // best-effort
    }
  },

  /** Organiser: list all promotions for a specific event. */
  listForEvent: async (masterTicketId: string): Promise<PromotionStatusResponse[]> => {
    return api.get<PromotionStatusResponse[]>(
      `/promotions/event/${encodeURIComponent(masterTicketId)}`,
    )
  },
}

export const accountingApi = {
  /**
   * GET /api/businesses/{id}/accounting/summary
   * Aggregate financial summary. Pass ISO-8601 dates or omit for all-time.
   * timezone: IANA zone string (e.g. "Africa/Kampala") — defaults to browser local zone.
   */
  getSummary: async (
    businessId: string,
    from?: string,
    to?: string,
    timezone?: string,
  ): Promise<import('./types').AccountingSummary> => {
    const tz = timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone
    const params = new URLSearchParams()
    if (from) params.set('from', from)
    if (to)   params.set('to', to)
    params.set('timezone', tz)
    return api.get(`/businesses/${businessId}/accounting/summary?${params}`)
  },

  /**
   * GET /api/businesses/{id}/accounting/ledger
   * Paginated transaction ledger, newest first.
   * entryType: "PAYMENT" | "REFUND" | undefined (all)
   */
  getLedger: async (
    businessId: string,
    params: import('./types').AccountingLedgerParams = {},
  ): Promise<import('./types').AccountingLedgerResponse> => {
    const tz = params.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone
    const qs = new URLSearchParams()
    if (params.from)       qs.set('from',      params.from)
    if (params.to)         qs.set('to',         params.to)
    if (params.entryType)  qs.set('entryType',  params.entryType)
    if (params.page != null) qs.set('page',     String(params.page))
    if (params.size != null) qs.set('size',     String(params.size))
    qs.set('timezone', tz)
    return api.get(`/businesses/${businessId}/accounting/ledger?${qs}`)
  },

  /**
   * GET /api/businesses/{id}/accounting/daily-revenue
   * Daily net-revenue series for sparklines. Timezone-aware bucketing.
   */
  getDailyRevenue: async (
    businessId: string,
    days = 30,
    timezone?: string,
  ): Promise<import('./types').AccountingDailyRevenueSeries> => {
    const tz = timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone
    return api.get(`/businesses/${businessId}/accounting/daily-revenue?days=${days}&timezone=${encodeURIComponent(tz)}`)
  },

  /**
   * GET /api/businesses/{id}/accounting/export
   * Triggers a browser CSV download. Uses a direct window.location redirect so
   * the streaming response flows straight to the browser's download manager
   * without buffering in JS memory.
   */
  triggerCsvExport: (
    businessId: string,
    from?: string,
    to?: string,
    timezone?: string,
  ): void => {
    const tz = timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone
    const params = new URLSearchParams()
    if (from) params.set('from', from)
    if (to)   params.set('to', to)
    params.set('timezone', tz)
    // Open in same tab — the Content-Disposition: attachment header triggers download
    window.location.href =
      `/api/businesses/${businessId}/accounting/export?${params}`
  },
}

// ── Funnel drop-off tracking ─────────────────────────────────────────────────

export interface FunnelNudgeResponse {
  hasPendingNudge: boolean
  /** 'menu' | 'cart' | 'details' | 'pay' — present when hasPendingNudge is true */
  lastStep: string | null
}

export interface FunnelAnalyticsResponse {
  totalDrops: number
  byStep: Array<{ step: string; count: number }>
  byFeedbackReason: Array<{ reason: string; count: number }>
}

export const funnelApi = {
  /**
   * Record a funnel drop-off — called via sendBeacon on page-hide
   * and via fetch when the step changes (debounced).
   * Fire-and-forget; never throws so it never disrupts the checkout flow.
   */
  recordDrop: (
    businessId: string,
    payload: { deviceId: string; lastStep: string; qrToken?: string; phone?: string },
  ): void => {
    const url = `/api/public/businesses/${encodeURIComponent(businessId)}/funnel/drop`
    const body = JSON.stringify(payload)
    // sendBeacon survives tab-close; falls back to fetch in environments without it
    if (typeof navigator !== 'undefined' && navigator.sendBeacon) {
      const blob = new Blob([body], { type: 'application/json' })
      navigator.sendBeacon(url, blob)
    } else {
      void fetch(url, { method: 'POST', body, headers: { 'Content-Type': 'application/json' }, keepalive: true }).catch(() => {})
    }
  },

  /**
   * Check for a pending nudge on the next scan.
   * Calling this marks the nudge as notified server-side (shown exactly once).
   */
  getNudge: async (businessId: string, deviceId: string): Promise<FunnelNudgeResponse> => {
    return api.get<FunnelNudgeResponse>(
      `/public/businesses/${encodeURIComponent(businessId)}/funnel/nudge?deviceId=${encodeURIComponent(deviceId)}`,
    )
  },

  /**
   * Submit feedback from the nudge banner.
   * Fire-and-forget; never throws.
   */
  submitFeedback: async (
    businessId: string,
    payload: { deviceId: string; reason: string; text?: string },
  ): Promise<void> => {
    try {
      await api.post(
        `/public/businesses/${encodeURIComponent(businessId)}/funnel/feedback`,
        payload,
      )
    } catch {
      // best-effort
    }
  },

  /**
   * Merchant analytics: funnel drop counts per step + feedback reasons.
   * Called from the merchant/admin dashboard.
   */
  getAnalytics: async (businessId: string, days = 7): Promise<FunnelAnalyticsResponse> => {
    return api.get<FunnelAnalyticsResponse>(
      `/businesses/${encodeURIComponent(businessId)}/analytics/funnel-drops?days=${days}`,
    )
  },
}

export interface CrmCustomerRow {
  membershipId: string
  customerId: string
  phone: string
  name: string
  orderCount: number
  firstOrderAt: string
  lastOrderAt: string
  marketingConsent: boolean
  loyaltyPoints: number
  referralCode?: string | null
}

export interface CrmAnalytics {
  registeredCustomers: number
  returningCustomers: number
  consentedCustomers: number
  inactiveCustomers: number
  offersIssued: number
  offersRedeemed: number
  loyaltyPointsIssued: number
  loyaltyPointsRedeemed: number
  referralConversions: number
  messagesSent: number
}

export interface CrmOffer {
  id: string
  businessId: string
  offerType: string
  title: string
  description: string
  rewardKind: string
  rewardValue: number
  expiryDays: number
  active: boolean
  createdAt: string
}

export type WelcomeRewardKind = 'FREE_DRINK' | 'FREE_BITE' | 'FREE_FOOD'

export interface CrmWelcomeSettings {
  enabled: boolean
  offerId: string | null
  rewardKind: WelcomeRewardKind | string
  title: string
  description: string
  expiryDays: number
}

export interface DeviceWelcome {
  enabled: boolean
  firstVisit: boolean
  hasOffer: boolean
  offerId: string | null
  title: string | null
  description: string | null
  rewardKind: string | null
  code: string | null
  status: string | null
  expiresAt: string | null
}

export interface CrmCampaign {
  id: string
  businessId: string
  title: string
  body: string
  segment: string
  status: string
  scheduledAt?: string | null
  sentAt?: string | null
  offerId?: string | null
  sendCount: number
  deliveredCount: number
}

export interface CrmFeedbackItem {
  id: number
  orderId: string
  rating: number
  comment: string
  createdAt: string
}

export const crmApi = {
  customers: async (businessId: string) => {
    const res = await api.get<{ customers: CrmCustomerRow[] }>(
      `/businesses/${encodeURIComponent(businessId)}/crm/customers`,
    )
    return res.customers
  },
  analytics: async (businessId: string) =>
    api.get<CrmAnalytics>(`/businesses/${encodeURIComponent(businessId)}/crm/analytics`),
  feedback: async (businessId: string) => {
    const res = await api.get<{ feedback: CrmFeedbackItem[] }>(
      `/businesses/${encodeURIComponent(businessId)}/crm/feedback`,
    )
    return res.feedback
  },
  offers: async (businessId: string) => {
    const res = await api.get<{ offers: CrmOffer[] }>(
      `/businesses/${encodeURIComponent(businessId)}/crm/offers`,
    )
    return res.offers
  },
  createOffer: async (
    businessId: string,
    body: {
      offerType: string
      title: string
      description?: string
      rewardKind: string
      rewardValue: number
      expiryDays?: number
    },
  ) => {
    const res = await api.post<{ offer: CrmOffer }>(
      `/businesses/${encodeURIComponent(businessId)}/crm/offers`,
      body,
    )
    return res.offer
  },
  redeem: async (businessId: string, code: string, orderId?: string) => {
    const res = await api.post<{ issuance: { code: string; status: string } }>(
      `/businesses/${encodeURIComponent(businessId)}/crm/offers/redeem`,
      { code, orderId: orderId?.trim() || undefined },
    )
    return res.issuance
  },
  getWelcome: (businessId: string) =>
    api.get<CrmWelcomeSettings>(`/businesses/${encodeURIComponent(businessId)}/crm/welcome`),
  saveWelcome: (
    businessId: string,
    body: {
      enabled: boolean
      rewardKind: WelcomeRewardKind | string
      title?: string
      description?: string
      expiryDays?: number
    },
  ) =>
    api.put<CrmWelcomeSettings>(`/businesses/${encodeURIComponent(businessId)}/crm/welcome`, body),
  claimDeviceWelcome: (businessId: string, deviceId: string) =>
    api.postPublic<DeviceWelcome>(`/public/businesses/${encodeURIComponent(businessId)}/welcome/claim`, {
      deviceId,
    }),
  peekDeviceWelcome: (businessId: string, deviceId: string) =>
    api.getPublic<DeviceWelcome>(
      `/public/businesses/${encodeURIComponent(businessId)}/welcome?deviceId=${encodeURIComponent(deviceId)}`,
    ),
  sendGift: async (
    businessId: string,
    body: {
      membershipId: string
      offerId?: string
      title?: string
      description?: string
      rewardKind?: string
      rewardValue?: number
      expiryDays?: number
    },
  ) =>
    api.post<{
      issuance: { code: string; status: string; expiresAt: string }
      whatsappSent: boolean
    }>(`/businesses/${encodeURIComponent(businessId)}/crm/gifts/send`, body),
  campaigns: async (businessId: string) => {
    const res = await api.get<{ campaigns: CrmCampaign[] }>(
      `/businesses/${encodeURIComponent(businessId)}/crm/campaigns`,
    )
    return res.campaigns
  },
  createCampaign: async (
    businessId: string,
    body: { title: string; body?: string; segment?: string; scheduledAt?: string; offerId?: string },
  ) => {
    const res = await api.post<{ campaign: CrmCampaign }>(
      `/businesses/${encodeURIComponent(businessId)}/crm/campaigns`,
      body,
    )
    return res.campaign
  },
  sendCampaign: async (businessId: string, campaignId: string) => {
    const res = await api.post<{ campaign: CrmCampaign }>(
      `/businesses/${encodeURIComponent(businessId)}/crm/campaigns/${encodeURIComponent(campaignId)}/send`,
      {},
    )
    return res.campaign
  },
  setGoogleReviewUrl: async (businessId: string, googleReviewUrl: string) =>
    api.put<{ googleReviewUrl: string }>(
      `/businesses/${encodeURIComponent(businessId)}/crm/google-review-url`,
      { googleReviewUrl },
    ),
}

export const scannyApi = {
  merchant: merchantAuthApi,
  businesses: businessApi,
  catalog: catalogApi,
  images: imagesApi,
  orders: ordersApi,
  tickets: ticketsApi,
  devices: devicesApi,
  quickPayments: quickPaymentsApi,
  payments: paymentsApi,
  fees: feesApi,
  fx: fxApi,
  publicTickets: publicTicketsApi,
  announcements: announcementsApi,
  promotions: promotionsApi,
  accounting: accountingApi,
  funnel: funnelApi,
  crm: crmApi,
}

export default scannyApi
