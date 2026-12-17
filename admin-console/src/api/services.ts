// Admin API Services — paths aligned with Spring controllers

import { api, setConfigUnlockToken } from './client'
import type {
  ConfigAccessStatus,
  ConfigUnlockResponse,
  DashboardMetrics,
  ActivityEvent,
  TopMerchant,
  MerchantsListResponse,
  Merchant,
  OrdersListResponse,
  AdminOrder,
  TicketAnalytics,
  QuickPaymentAnalytics,
  DeviceAnalytics,
  RevenueOverview,
  SystemHealth,
  CatalogListResponse,
  UsersListResponse,
  QrActivityResponse,
  AuditListResponse,
  RevenueTransaction,
  ReportsOverview,
  TicketEventStats,
  CreatedEventSummary,
  AdminTicket,
  UpdateCreatedEventRequest,
  AllConfigsResponse,
  ConfigSection,
  ConfigSectionResponse,
  ConfigMap,
  ConfigAction,
  ConfigActionResult,
  ScansOrdersRange,
  ScansOrdersSeries,
  TrafficAnalytics,
  TrafficRange,
  CookieConsentAnalytics,
  NotificationsResponse,
  AdminBroadcast,
  AdminBroadcastListResponse,
  PublishBroadcastRequest,
  MerchantActivityResponse,
  MerchantOrdersResponse,
  MerchantPaymentsResponse,
  MerchantScansResponse,
  AdminPromotionRow,
  CashCollectionsResponse,
} from './types'

export const dashboardApi = {
  getMetrics: async (): Promise<DashboardMetrics> => {
    return api.get<DashboardMetrics>('/admin/dashboard/metrics')
  },

  getRecentActivity: async (): Promise<ActivityEvent[]> => {
    return api.get<ActivityEvent[]>('/admin/dashboard/activity')
  },

  getTopMerchants: async (period = 'month', sortBy = 'orders', limit = 5): Promise<TopMerchant[]> => {
    return api.get<TopMerchant[]>(
      `/admin/dashboard/top-merchants?period=${period}&sortBy=${sortBy}&limit=${limit}`
    )
  },
}

export const merchantsApi = {
  list: async (params?: {
    page?: number
    limit?: number
    search?: string
    status?: string
    type?: string
  }): Promise<MerchantsListResponse> => {
    const query = new URLSearchParams()
    query.set('page', String(params?.page ?? 1))
    query.set('limit', String(params?.limit ?? 100))
    if (params?.search) query.set('search', params.search)
    if (params?.status) query.set('status', params.status)
    if (params?.type) query.set('type', params.type)
    return api.get<MerchantsListResponse>(`/admin/merchants?${query.toString()}`)
  },

  get: async (merchantId: string): Promise<Merchant> => {
    return api.get<Merchant>(`/admin/merchants/${merchantId}`)
  },

  activity: async (merchantId: string, page = 1, limit = 50): Promise<MerchantActivityResponse> => {
    return api.get<MerchantActivityResponse>(
      `/admin/merchants/${merchantId}/activity?page=${page}&limit=${limit}`
    )
  },

  orders: async (merchantId: string, page = 1, limit = 10): Promise<MerchantOrdersResponse> => {
    return api.get<MerchantOrdersResponse>(
      `/admin/merchants/${merchantId}/orders?page=${page}&limit=${limit}`
    )
  },

  payments: async (merchantId: string, page = 1, limit = 10): Promise<MerchantPaymentsResponse> => {
    return api.get<MerchantPaymentsResponse>(
      `/admin/merchants/${merchantId}/payments?page=${page}&limit=${limit}`
    )
  },

  scans: async (merchantId: string, page = 1, limit = 10): Promise<MerchantScansResponse> => {
    return api.get<MerchantScansResponse>(
      `/admin/merchants/${merchantId}/scans?page=${page}&limit=${limit}`
    )
  },

  update: async (merchantId: string, data: { name?: string; plan?: string; status?: string }) => {
    return api.patch(`/admin/merchants/${merchantId}`, data)
  },

  updateStatus: async (merchantId: string, data: { status: string; reason?: string }) => {
    return api.patch(`/admin/merchants/${merchantId}/status`, data)
  },

  remove: async (merchantId: string) => {
    await api.delete(`/admin/merchants/${merchantId}`)
  },

  register: async (payload: unknown) => {
    return api.post('/auth/merchant/register', payload)
  },
}

export const ordersApi = {
  list: async (params?: {
    page?: number
    limit?: number
    search?: string
    status?: string
    paymentStatus?: string
    merchantId?: string
  }): Promise<OrdersListResponse> => {
    const query = new URLSearchParams()
    query.set('page', String(params?.page ?? 1))
    query.set('limit', String(params?.limit ?? 100))
    if (params?.search) query.set('search', params.search)
    if (params?.status) query.set('status', params.status)
    if (params?.paymentStatus) query.set('paymentStatus', params.paymentStatus)
    if (params?.merchantId) query.set('merchantId', params.merchantId)
    return api.get<OrdersListResponse>(`/admin/orders?${query.toString()}`)
  },

  get: async (orderId: string): Promise<AdminOrder> => {
    return api.get<AdminOrder>(`/admin/orders/${orderId}`)
  },
}

export const analyticsApi = {
  getTicketAnalytics: async (): Promise<TicketAnalytics> => {
    return api.get<TicketAnalytics>('/admin/analytics/tickets')
  },

  getQuickPaymentAnalytics: async (): Promise<QuickPaymentAnalytics> => {
    return api.get<QuickPaymentAnalytics>('/admin/analytics/quick-payments')
  },

  getDeviceAnalytics: async (): Promise<DeviceAnalytics> => {
    return api.get<DeviceAnalytics>('/admin/analytics/devices')
  },

  getScansOrders: async (range: ScansOrdersRange = 'daily'): Promise<ScansOrdersSeries> => {
    return api.get<ScansOrdersSeries>(`/admin/analytics/scans-orders?range=${range}`)
  },

  getPropertyGateScans: async (range: ScansOrdersRange = 'daily'): Promise<ScansOrdersSeries> => {
    return api.get<ScansOrdersSeries>(`/admin/analytics/property-gate-scans?range=${range}`)
  },

  getPropertyRentScans: async (range: ScansOrdersRange = 'daily'): Promise<ScansOrdersSeries> => {
    return api.get<ScansOrdersSeries>(`/admin/analytics/property-rent-scans?range=${range}`)
  },

  getTrafficAnalytics: async (range: TrafficRange = 'daily'): Promise<TrafficAnalytics> => {
    return api.get<TrafficAnalytics>(`/admin/analytics/traffic?range=${range}`)
  },

  getCookieConsents: async (range: ScansOrdersRange = 'daily'): Promise<CookieConsentAnalytics> => {
    return api.get<CookieConsentAnalytics>(`/admin/analytics/cookie-consents?range=${range}`)
  },

  getRevenueOverview: async (): Promise<RevenueOverview> => {
    return api.get<RevenueOverview>('/admin/revenue/overview')
  },
}

export const systemApi = {
  getHealth: async (): Promise<SystemHealth> => {
    return api.get<SystemHealth>('/admin/system/status')
  },
}

export const catalogApi = {
  list: async (): Promise<CatalogListResponse> => {
    return api.get<CatalogListResponse>('/admin/catalog')
  },
}

export const usersApi = {
  list: async (): Promise<UsersListResponse> => {
    return api.get<UsersListResponse>('/admin/users')
  },
}

export const qrActivityApi = {
  get: async (): Promise<QrActivityResponse> => {
    return api.get<QrActivityResponse>('/admin/qr-activity')
  },
}

export const auditApi = {
  list: async (params?: { page?: number; limit?: number }): Promise<AuditListResponse> => {
    const query = new URLSearchParams()
    query.set('page', String(params?.page ?? 1))
    query.set('limit', String(params?.limit ?? 10))
    return api.get<AuditListResponse>(`/admin/audit?${query.toString()}`)
  },
}

export const revenueApi = {
  getOverview: async (): Promise<RevenueOverview> => {
    return api.get<RevenueOverview>('/admin/revenue/overview')
  },
  listTransactions: async (): Promise<RevenueTransaction[]> => {
    const response = await api.get<{ transactions: RevenueTransaction[] }>('/admin/revenue/transactions')
    return response.transactions
  },
  getCashCollections: async (): Promise<CashCollectionsResponse> => {
    return api.get<CashCollectionsResponse>('/admin/revenue/cash-collections')
  },
}

export const reportsApi = {
  getOverview: async (): Promise<ReportsOverview> => {
    return api.get<ReportsOverview>('/admin/reports/overview')
  },
}

export const ticketsApi = {
  getStats: async (search?: string): Promise<TicketEventStats[]> => {
    const suffix = search ? `?search=${encodeURIComponent(search)}` : ''
    return api.get<TicketEventStats[]>(`/tickets/stats${suffix}`)
  },

  listCreatedEvents: async (search?: string): Promise<CreatedEventSummary[]> => {
    const suffix = search ? `?search=${encodeURIComponent(search)}` : ''
    return api.get<CreatedEventSummary[]>(`/tickets/events${suffix}`)
  },

  list: async (eventName?: string): Promise<AdminTicket[]> => {
    const suffix = eventName ? `?eventName=${encodeURIComponent(eventName)}` : ''
    return api.get<AdminTicket[]>(`/tickets${suffix}`)
  },

  getAnalytics: async (): Promise<TicketAnalytics> => {
    return api.get<TicketAnalytics>('/admin/analytics/tickets')
  },

  updateCreatedEvent: async (eventId: string, data: UpdateCreatedEventRequest): Promise<AdminTicket> => {
    return api.patch<AdminTicket>(`/tickets/events/${encodeURIComponent(eventId)}`, data)
  },
}

export const configsApi = {
  getAll: async (): Promise<AllConfigsResponse> => {
    return api.get<AllConfigsResponse>('/admin/configs')
  },

  getSection: async (section: ConfigSection): Promise<ConfigSectionResponse> => {
    return api.get<ConfigSectionResponse>(`/admin/configs/${section}`)
  },

  updateSection: async (section: ConfigSection, config: ConfigMap): Promise<ConfigSectionResponse> => {
    return api.put<ConfigSectionResponse>(`/admin/configs/${section}`, { config })
  },

  runAction: async (action: ConfigAction, password?: string): Promise<ConfigActionResult> => {
    return api.post<ConfigActionResult>(`/admin/configs/actions/${action}`, password ? { password } : {})
  },

  getSystemBusy: async (): Promise<ConfigActionResult> => {
    return api.get<ConfigActionResult>('/admin/configs/system-busy')
  },

  setSystemBusy: async (busyMode: boolean, pauseMessage?: string): Promise<ConfigActionResult> => {
    return api.post<ConfigActionResult>('/admin/configs/system-busy', { busyMode, pauseMessage })
  },

  // ── Server-side Configs access gate ───────────────────────────────────────
  accessStatus: (): Promise<ConfigAccessStatus> =>
    api.get<ConfigAccessStatus>('/admin/configs/access/status'),

  unlock: async (password: string): Promise<ConfigUnlockResponse> => {
    const res = await api.post<ConfigUnlockResponse>('/admin/configs/access/unlock', { password })
    setConfigUnlockToken(res.token)
    return res
  },

  /** Super admin only: first-time password setup. Also unlocks. */
  setupPassword: async (password: string): Promise<ConfigUnlockResponse> => {
    const res = await api.post<ConfigUnlockResponse>('/admin/configs/access/setup', { password })
    setConfigUnlockToken(res.token)
    return res
  },

  /** Super admin only: change password (needs the current one). Also unlocks. */
  changePassword: async (currentPassword: string, password: string): Promise<ConfigUnlockResponse> => {
    const res = await api.post<ConfigUnlockResponse>('/admin/configs/access/change', { currentPassword, password })
    setConfigUnlockToken(res.token)
    return res
  },

  lock: async (): Promise<void> => {
    try {
      await api.post('/admin/configs/access/lock')
    } finally {
      setConfigUnlockToken(null)
    }
  },
}

export const notificationsApi = {
  list: async (): Promise<NotificationsResponse> => {
    return api.get<NotificationsResponse>('/admin/notifications')
  },
}

export const broadcastsApi = {
  list: async (): Promise<AdminBroadcastListResponse> => {
    return api.get<AdminBroadcastListResponse>('/admin/broadcasts')
  },

  publish: async (payload: PublishBroadcastRequest): Promise<AdminBroadcast> => {
    return api.post<AdminBroadcast>('/admin/broadcasts', payload)
  },

  revoke: async (id: string): Promise<AdminBroadcast> => {
    return api.post<AdminBroadcast>(`/admin/broadcasts/${id}/revoke`)
  },
}

export const adminUsersApi = {
  me: async (): Promise<import('./types').AdminMeResponse> => {
    return api.get('/admin/admins/me')
  },

  list: async (): Promise<import('./types').AdminUserListResponse> => {
    return api.get('/admin/admins')
  },

  invite: async (payload: { email: string; displayName: string; permissions: string[] }) => {
    return api.post('/admin/admins', payload)
  },

  updatePermissions: async (adminId: string, permissions: string[]) => {
    return api.put(`/admin/admins/${adminId}/permissions`, { permissions })
  },

  revoke: async (adminId: string) => {
    return api.post(`/admin/admins/${adminId}/revoke`)
  },

  restore: async (adminId: string) => {
    return api.post(`/admin/admins/${adminId}/restore`)
  },

  resendInvite: async (adminId: string) => {
    return api.post(`/admin/admins/${adminId}/resend-invite`)
  },
}

export const promotionsApi = {
  /**
   * List all promotions for a specific event (keyed by master ticket id).
   * Hits the public endpoint — no auth needed for now.
   */
  listForEvent: async (masterTicketId: string): Promise<AdminPromotionRow[]> => {
    return api.get<AdminPromotionRow[]>(
      `/promotions/event/${encodeURIComponent(masterTicketId)}`
    )
  },

  /** Get status of a single promotion (can also trigger payment re-check). */
  status: async (promotionId: string): Promise<AdminPromotionRow> => {
    return api.get<AdminPromotionRow>(
      `/promotions/${encodeURIComponent(promotionId)}/status`
    )
  },
}

export const adminApi = {
  dashboard: dashboardApi,
  merchants: merchantsApi,
  orders: ordersApi,
  analytics: analyticsApi,
  system: systemApi,
  catalog: catalogApi,
  users: usersApi,
  qrActivity: qrActivityApi,
  audit: auditApi,
  revenue: revenueApi,
  reports: reportsApi,
  tickets: ticketsApi,
  configs: configsApi,
  notifications: notificationsApi,
  broadcasts: broadcastsApi,
  adminUsers: adminUsersApi,
  promotions: promotionsApi,
}

export default adminApi

// ── Rent admin API ────────────────────────────────────────────────────────────

import type {
  AdminRentSummary,
  RentAccountingSummary,
  AdminPropertiesResponse,
  AdminPropertyDetail,
  AdminCreateRentManagerRequest,
  AdminCreateRentManagerResponse,
  UpdatePropertyFeesRequest,
} from './types'

export const rentAdminApi = {
  getSummary: (): Promise<AdminRentSummary> =>
    api.get<AdminRentSummary>('/admin/rent/summary'),

  getAccounting: (): Promise<RentAccountingSummary> =>
    api.get<RentAccountingSummary>('/admin/rent/accounting'),

  listProperties: (params?: { 
    page?: number; 
    limit?: number; 
    search?: string; 
    sortBy?: 'occupancy' | 'payment' | 'units' 
  }): Promise<AdminPropertiesResponse> => {
    const q = new URLSearchParams()
    q.set('page',  String(params?.page  ?? 1))
    q.set('limit', String(params?.limit ?? 25))
    if (params?.search) q.set('search', params.search)
    if (params?.sortBy) q.set('sortBy', params.sortBy)
    return api.get<AdminPropertiesResponse>(`/admin/rent/properties?${q.toString()}`)
  },

  createManager: (req: AdminCreateRentManagerRequest): Promise<AdminCreateRentManagerResponse> =>
    api.post<AdminCreateRentManagerResponse>('/admin/rent/managers', req),

  getProperty: (propertyId: string): Promise<AdminPropertyDetail> =>
    api.get<AdminPropertyDetail>(`/admin/rent/properties/${propertyId}`),

  updateFees: (propertyId: string, req: UpdatePropertyFeesRequest): Promise<AdminPropertyDetail['property']> =>
    api.post(`/admin/rent/properties/${propertyId}/fees`, req),
}

// ══════════════════════════════════════════════════════════════════════════════
// Accounting Ledger API
// ══════════════════════════════════════════════════════════════════════════════

import type {
  AccountingPeriod,
  JournalEntry,
  JournalLine,
  TrialBalance,
  AccountingDashboard,
  PostingFailure,
  EntryPageResponse,
  FailurePageResponse,
} from './types'

export const accountingApi = {
  // ── Periods ───────────────────────────────────────────────────────────────
  async getPeriods(): Promise<AccountingPeriod[]> {
    return api.get('/admin/accounting/periods')
  },

  async closePeriod(label: string): Promise<AccountingPeriod> {
    return api.post(`/admin/accounting/periods/${label}/close`)
  },

  async getTrialBalance(label: string): Promise<TrialBalance> {
    return api.get(`/admin/accounting/periods/${label}/trial-balance`)
  },

  // ── Journal entries ───────────────────────────────────────────────────────
  async getEntries(params: {
    page?: number
    size?: number
    module?: string
    period?: string
    from?: string
    to?: string
  }): Promise<EntryPageResponse> {
    const query = new URLSearchParams()
    if (params.page != null) query.set('page', String(params.page))
    if (params.size != null) query.set('size', String(params.size))
    if (params.module) query.set('module', params.module)
    if (params.period) query.set('period', params.period)
    if (params.from) query.set('from', params.from)
    if (params.to) query.set('to', params.to)
    return api.get(`/admin/accounting/entries?${query}`)
  },

  async getLines(entryId: number): Promise<JournalLine[]> {
    return api.get(`/admin/accounting/entries/${entryId}/lines`)
  },

  // ── Dashboard ─────────────────────────────────────────────────────────────
  async getDashboard(): Promise<AccountingDashboard> {
    return api.get('/admin/accounting/dashboard')
  },

  // ── Dead-letter queue ─────────────────────────────────────────────────────
  async getFailures(params: {
    status?: string
    page?: number
    size?: number
  }): Promise<FailurePageResponse> {
    const query = new URLSearchParams()
    if (params.status) query.set('status', params.status)
    if (params.page != null) query.set('page', String(params.page))
    if (params.size != null) query.set('size', String(params.size))
    return api.get(`/admin/accounting/failures?${query}`)
  },

  async resolveFailure(id: number): Promise<PostingFailure> {
    return api.post(`/admin/accounting/failures/${id}/resolve`)
  },

  async retryFailure(id: number): Promise<PostingFailure> {
    return api.post(`/admin/accounting/failures/${id}/retry`)
  },

  async stubPaymentsStatus(): Promise<{ enabled: boolean }> {
    return api.get('/admin/accounting/stub-payments/status')
  },

  async postStubPayments(scenario: 'pack' | 'restaurant-momo' | 'restaurant-cash' | 'rent' = 'pack'): Promise<{
    scenario: string
    total: number
    posted: number
    failed: number
    results: Array<{ scenario: string; eventId: string; eventType: string; status: string; detail: string }>
  }> {
    return api.post(`/admin/accounting/stub-payments?scenario=${encodeURIComponent(scenario)}`)
  },
}
