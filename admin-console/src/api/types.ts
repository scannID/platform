// Admin API Types — aligned with Spring admin DTOs

export interface DashboardMetrics {
  merchants: {
    total: number
    change: string
    thisWeek: number
  }
  ordersToday: {
    total: number
    change: string
  }
  qrScans: {
    last24Hours: number
    change: string
  }
  revenue: {
    thisMonth: number
    currency: string
    change: string
  }
  sparklines: {
    merchants: number[]
    merchantsWeekly: number[]
    ordersToday: number[]
    qrScans: number[]
    revenue: number[]
  }
}

export interface ActivityEvent {
  id: string
  type: string
  title: string
  description: string
  timestamp: string
  icon: string
}

export interface TopMerchant {
  id: string
  name: string
  type: string
  orders: number
  revenue: number
  currency: string
  status: string
}

export interface Merchant {
  id: string
  name: string
  owner: string
  type: string
  plan: string
  orders: number
  revenue: number
  currency: string
  status: string
  joinedAt: string
}

export interface MerchantSummary {
  total: number
  active: number
  pending: number
  suspended: number
}

export interface MerchantsListResponse {
  merchants: Merchant[]
  pagination: {
    page: number
    limit: number
    total: number
    pages: number
  }
  summary: MerchantSummary
}

export type OrderStatus = 'Pending' | 'Preparing' | 'Ready' | 'Completed' | 'Cancelled'
export type PaymentStatus = 'Unpaid' | 'Paid' | 'Refunded'

export interface AdminOrder {
  id: string
  merchantId: string
  merchantName: string
  customerName: string
  items: number
  total: number
  currency: string
  paymentStatus: PaymentStatus | string
  /** "MOMO" or "CASH" */
  paymentMethod?: string
  status: OrderStatus | string
  createdAt: string
  completedAt?: string | null
}

export interface OrdersListResponse {
  orders: AdminOrder[]
  pagination: {
    page: number
    limit: number
    total: number
    pages: number
  }
  summary: {
    today: number
    completed: number
    pending: number
    cancelled: number
  }
}

export interface TicketAnalytics {
  summary: {
    totalTickets: number
    activeTickets: number
    redeemedTickets: number
    expiredTickets: number
  }
  byType: Array<{ type: string; count: number; revenue: number }>
  scanActivity: Array<{ date: string; scans: number; successful: number; failed: number }>
}

export interface QuickPaymentAnalytics {
  summary: {
    totalCodes: number
    activeCodes: number
    totalTransactions: number
    totalRevenue: number
  }
  topCodes: Array<{ id: string; description: string; transactions: number; revenue: number }>
  byCategory: Array<{ category: string; codes: number; transactions: number }>
}

export interface DeviceAnalytics {
  summary: {
    totalDevices: number
    activeDevices: number
    autoPaymentEnabled: number
    averageTransactionsPerDevice: number
  }
  adoption: Array<{ date: string; newDevices: number; autoPaymentEnabled: number }>
  topDevices: Array<{ deviceId: string; customerName: string; transactions: number; totalSpent: number }>
}

export interface RevenueOverview {
  currentMonth: {
    revenue: number
    transactions: number
    failedPayments: number
    avgOrderValue: number
    currency: string
    growth: {
      revenue: number
      transactions: number
      failedPayments: number
      avgOrderValue: number
    }
    merchantGmv: number
    platformFees: number
    psoFees: number
  }
  monthly: Array<{ month: string; revenue: number; transactions: number }>
  paymentMethods: Array<{ method: string; percentage: number; amount: number }>
}

export interface CashCollectionRow {
  merchantId: string
  merchantName: string
  orderCount: number
  totalCash: number
  koddlyCut: number
  currency: string
}

export interface CashCollectionsResponse {
  rows: CashCollectionRow[]
  grandTotalCash: number
  grandKoddlyCut: number
  currency: string
}

export interface ServiceHealth {
  name: string
  status: string
  uptime: string
  latency: number | null
  unit: string | null
  incidents: number | null
}

export interface SystemHealth {
  services: ServiceHealth[]
  overall: {
    status: string
    uptime: string
    avgLatency: number
    openIncidents: number
    errorRate: number
  }
}

export interface CatalogItemRow {
  id: string
  name: string
  merchant: string
  merchantId: string
  category: string
  price: number
  currency: string
  available: boolean
  orders: number
}

export interface CatalogListResponse {
  items: CatalogItemRow[]
  summary: {
    total: number
    available: number
    hidden: number
    categories: number
  }
}

export interface UserRow {
  id: string
  name: string
  email: string
  role: string
  orders: number
  status: string
  joinedAt: string
}

export interface UsersListResponse {
  users: UserRow[]
  summary: {
    total: number
    customers: number
    merchants: number
    admins: number
  }
}

export interface QrActivityResponse {
  summary: {
    totalScansToday: number
    uniqueDevices: number
    conversionRate: number
    activeQrCodes: number
  }
  hourly: Array<{ hour: number; scans: number; orders: number }>
  topCodes: Array<{
    merchant: string
    merchantId: string
    token: string
    scans: number
    orders: number
    conversion: string
  }>
}

export interface AuditListResponse {
  events: Array<{
    id: string
    actor: string
    action: string
    target: string
    ip: string
    timestamp: string
  }>
  summary: {
    eventsToday: number
    adminActions: number
    systemEvents: number
  }
  pagination: {
    page: number
    limit: number
    total: number
    pages: number
  }
}

export interface RevenueTransaction {
  id: string
  merchant: string
  amount: number
  currency: string
  method: string
  status: string
  date: string
}

export interface ReportsOverview {
  ordersThisMonth: number
  revenueThisMonth: number
  newMerchantsThisMonth: number
  currency: string
}

export interface TicketEventStats {
  eventName: string
  totalTickets: number
  purchasedTickets: number
}

export interface CreatedEventSummary {
  eventId: string
  eventName: string
  eventDate: string | null
  createdAt: string
  autoDeleteAt: string | null
  status: string
  host: string
  location: string
  purchaseUrl: string
  attendeeTickets: number
  paidTickets: number
  redeemedTickets: number
}

export interface AdminTicket {
  id: string
  qrToken: string
  ticketType: string
  eventName: string
  eventDate: string
  holderName: string
  holderPhone: string
  holderEmail: string
  price: number
  currency: string
  status: string
  usageLimit: number
  usageCount: number
  paymentStatus: string
  issuedBy?: string
  metadata?: string
  createdAt: string
  redeemedAt?: string
  canBeUsed: boolean
  qrCodeUrl: string
}

export interface EventClassInput {
  name: string
  fee: number
  capacity?: number | null
}

export interface EventTableInput {
  name: string
  seats: number
  price: number
  capacity?: number | null
}

export interface UpdateCreatedEventRequest {
  eventName: string
  eventDate?: string | null
  ticketType: string
  price: number
  currency?: string
  template?: string
  payTo?: string
  location?: string
  time?: string
  host?: string
  hostContact?: string
  eventImageUrl?: string
  ticketClasses: EventClassInput[]
  tables: EventTableInput[]
}

export type ConfigSection =
  | 'platform'
  | 'auth'
  | 'payments'
  | 'orders'
  | 'qr'
  | 'notifications'
  | 'features'
  | 'ticketing'
  | 'viewings'

export type ConfigMap = Record<string, string | number | boolean>

export interface PlatformConfigs {
  platform: ConfigMap
  auth: ConfigMap
  payments: ConfigMap
  orders: ConfigMap
  qr: ConfigMap
  notifications: ConfigMap
  features: ConfigMap
  ticketing: ConfigMap
  viewings?: ConfigMap
}

export interface AllConfigsResponse {
  configs: PlatformConfigs
}

export interface ConfigSectionResponse {
  section: ConfigSection
  config: ConfigMap
  updatedAt: string | null
  updatedBy: string | null
}

export interface ConfigAccessStatus {
  passwordSet: boolean
  superAdmin: boolean
  unlocked: boolean
}

export interface ConfigUnlockResponse {
  token: string
  expiresAt: string
}

export interface ConfigActionResult {
  success: boolean
  action: string
  message: string
  details: Record<string, unknown>
}

export type ConfigAction =
  | 'purge-test-data'
  | 'clear-qr-scan-logs'
  | 'revoke-all-sessions'
  | 'reset-platform'
  | 'enable-system-busy'
  | 'disable-system-busy'

export type ScansOrdersRange = 'hourly' | 'daily' | 'weekly' | 'monthly' | 'yearly'

export interface ScansOrdersSeries {
  range: ScansOrdersRange | string
  scans: number[]
  orders: number[]
  yMax: number
  xLabels: string[]
}

export type TrafficRange = 'daily' | 'weekly' | 'monthly' | 'yearly'

export interface TrafficSummary {
  totalScans: number
  totalOrders: number
  totalRevenue: number
  activeMerchants: number
}

export interface TrafficHeatmap {
  dayLabels: string[]
  hourLabels: number[]
  matrix: number[][]
  maxValue: number
}

export interface MerchantTrafficStat {
  merchantId: string
  merchantName: string
  scans: number
  orders: number
  revenue: number
}

export interface TrafficAnalytics {
  range: TrafficRange | string
  summary: TrafficSummary
  heatmap: TrafficHeatmap
  topRevenue: MerchantTrafficStat[]
  topScans: MerchantTrafficStat[]
  topOrders: MerchantTrafficStat[]
}

export interface CookieConsentSummary {
  total: number
  accepted: number
  essential: number
  uniqueClients: number
  last24Hours: number
}

export interface CookieConsentSeries {
  range: ScansOrdersRange | string
  accepted: number[]
  essential: number[]
  yMax: number
  xLabels: string[]
}

export interface CookieConsentRecent {
  choice: string
  source: string | null
  path: string | null
  clientId: string | null
  actorEmail: string | null
  consentedAt: string
}

export interface CookieConsentAnalytics {
  summary: CookieConsentSummary
  series: CookieConsentSeries
  recent: CookieConsentRecent[]
}

export interface AdminNotification {
  id: string
  icon: string
  title: string
  sub: string
  timestamp: string
  type: string
  unread: boolean
}

export interface NotificationsResponse {
  notifications: AdminNotification[]
  unread: number
}

export type BroadcastSeverity = 'INFO' | 'WARNING' | 'CRITICAL'
export type BroadcastStatus = 'DRAFT' | 'PUBLISHED' | 'REVOKED'

export interface AdminBroadcast {
  id: string
  title: string
  body: string
  severity: BroadcastSeverity
  status: BroadcastStatus
  createdBy: string | null
  createdByEmail: string | null
  createdAt: string
  publishedAt: string | null
  expiresAt: string | null
}

export interface AdminBroadcastListResponse {
  broadcasts: AdminBroadcast[]
}

export interface PublishBroadcastRequest {
  title: string
  body: string
  severity?: BroadcastSeverity
  expiresAt?: string | null
}

// ── Merchant Activity Panel types ─────────────────────────────────────────

export interface ActivityEntry {
  id: string
  kind: 'ORDER' | 'PAYMENT' | 'SCAN' | 'LOGIN' | 'COMMISSION' | 'AUDIT'
  title: string
  detail: string
  status: string
  amountUgx: number
  occurredAt: string
}

export interface MerchantActivitySummary {
  totalOrders: number
  paidOrders: number
  totalRevenue: number
  totalCommission: number
  totalScans: number
  totalPayments: number
  failedPayments: number
  lastLoginAt: string | null
  currency: string
}

export interface MerchantActivityResponse {
  summary: MerchantActivitySummary
  events: ActivityEntry[]
  pagination: { page: number; limit: number; total: number; pages: number }
}

export interface MerchantOrderRow {
  id: string
  customerName: string
  status: string
  paymentStatus: string
  total: number
  merchantPayout: number
  serviceFee: number
  platformFee: number
  createdAt: string
}

export interface MerchantOrdersResponse {
  orders: MerchantOrderRow[]
  pagination: { page: number; limit: number; total: number; pages: number }
}

export interface MerchantPaymentRow {
  id: string
  orderId: string
  provider: string
  status: string
  amount: number
  merchantPayout: number
  platformFee: number
  customerPhone: string
  createdAt: string
}

export interface MerchantPaymentsResponse {
  payments: MerchantPaymentRow[]
  pagination: { page: number; limit: number; total: number; pages: number }
}

export interface MerchantScanRow {
  businessId: string
  occurredAt: string
}

export interface MerchantScansResponse {
  scans: MerchantScanRow[]
  totalScans: number
  pagination: { page: number; limit: number; total: number; pages: number }
}

// ── Admin users / permissions ─────────────────────────────────────────────────

export type AdminPermission =
  | 'VIEW_OVERVIEW'
  | 'VIEW_MERCHANTS'
  | 'VIEW_ORDERS'
  | 'VIEW_TICKETING'
  | 'VIEW_USERS'
  | 'VIEW_COMMUNICATIONS'
  | 'VIEW_REVENUE'
  | 'VIEW_CASH_COLLECTIONS'
  | 'VIEW_QR_ACTIVITY'
  | 'VIEW_COOKIE_CONSENT'
  | 'VIEW_REPORTS'
  | 'VIEW_FUNNEL_DROPS'
  | 'VIEW_SYSTEM'
  | 'VIEW_AUDIT'
  | 'VIEW_CONFIGS'
  | 'VIEW_RENT'
  | 'MANAGE_ADMINS'

export const ADMIN_PERMISSION_META: Record<AdminPermission, { label: string; group: string }> = {
  VIEW_OVERVIEW:        { label: 'Overview',           group: 'Overview' },
  VIEW_MERCHANTS:       { label: 'Merchants',           group: 'Restaurants' },
  VIEW_ORDERS:          { label: 'All Orders',          group: 'Restaurants' },
  VIEW_TICKETING:       { label: 'Ticketing',           group: 'Ticketing' },
  VIEW_USERS:           { label: 'Users',               group: 'Restaurants' },
  VIEW_COMMUNICATIONS:  { label: 'Communications',      group: 'Restaurants' },
  VIEW_REVENUE:         { label: 'Revenue & Payments',  group: 'Restaurants' },
  VIEW_CASH_COLLECTIONS:{ label: 'Cash Collections',    group: 'Restaurants' },
  VIEW_QR_ACTIVITY:     { label: 'QR Activity',         group: 'Restaurants' },
  VIEW_COOKIE_CONSENT:  { label: 'Cookie Consent',      group: 'Analytics' },
  VIEW_REPORTS:         { label: 'Reports',             group: 'Ticketing' },
  VIEW_FUNNEL_DROPS:    { label: 'Funnel Drop-offs',    group: 'Ticketing' },
  VIEW_SYSTEM:          { label: 'System Health',       group: 'System' },
  VIEW_AUDIT:           { label: 'Audit Log',           group: 'System' },
  VIEW_CONFIGS:         { label: 'Configs',             group: 'System' },
  VIEW_RENT:            { label: 'Rent Properties',     group: 'Properties' },
  MANAGE_ADMINS:        { label: 'Manage Admins',       group: 'System' },
}

/** Permissions that can be granted to invited sub-admins (MANAGE_ADMINS is super-admin only). */
export const GRANTABLE_PERMISSIONS = (
  Object.keys(ADMIN_PERMISSION_META) as AdminPermission[]
).filter((p) => p !== 'MANAGE_ADMINS')

export interface AdminUserRow {
  id: string
  email: string
  displayName: string
  superAdmin: boolean
  active: boolean
  pending: boolean
  permissions: AdminPermission[]
  invitedByEmail: string | null
  createdAt: string
}

export interface AdminUserListResponse {
  admins: AdminUserRow[]
}

export interface AdminMeResponse {
  id: string
  email: string
  displayName: string
  superAdmin: boolean
  permissions: AdminPermission[]
}

// ── Event Promotions (admin view) ─────────────────────────────────────────────

export interface AdminPromotionRow {
  promotionId: string
  masterTicketId: string
  eventName: string
  eventDate: string | null
  organiserPhone: string
  organiserName: string
  category: string
  venueAddress: string
  /** 'PENDING_PAYMENT' | 'ACTIVE' | 'EXPIRED' | 'CANCELLED' */
  promoStatus: string
  /** 'UNPAID' | 'PAID' | 'FAILED' */
  paymentStatus: string
  promotionFee: number
  currency: string
  promotedFrom: string | null
  promotedUntil: string | null
  impressions: number
  clicks: number
  createdAt: string
}

// ── Rent / Property admin types ───────────────────────────────────────────────

export interface AdminRentSummary {
  totalProperties: number
  activeTenants: number
  totalUnits: number
  overdueCharges: number
}

export interface RentPropertyRevenue {
  propertyId: string
  propertyName: string
  totalCollected: number
  managementCut?: number
  platformCut?: number
  managementFeePercent?: number
  platformSharePercent?: number
}

export interface RentAccountingSummary {
  totalCollectedAllTime: number
  collectedThisMonth: number
  collectedLastMonth: number
  platformCutAllTime?: number
  platformCutThisMonth?: number
  platformCutLastMonth?: number
  managementCutAllTime?: number
  managementCutThisMonth?: number
  totalPayments: number
  overdueCharges: number
  unpaidCharges: number
  totalProperties: number
  activeTenants: number
  currentPeriod: string
  perPropertyRevenue: RentPropertyRevenue[]
}

export interface AdminPropertyRow {
  id: string
  name: string
  city: string
  ownerName: string
  ownerMomo: string
  currency: string
  /** NONE | FLAT | PERCENT */
  lateFeeType: string
  /** Flat UGX amount, or percentage × 100 (500 = 5.00%) */
  lateFeeAmount: number
  /** Per-property platform fee override in UGX. 0 = use platform default. */
  platformFeeOverride: number
  unitCount: number
  activeTenantCount: number
  overdueCount: number
  createdAt: string
}

export interface AdminPropertiesResponse {
  properties: AdminPropertyRow[]
  total: number
  page: number
  limit: number
}

export interface AdminTenantRow {
  id: string
  name: string
  phone: string
  email: string
  unitNumber: string
  monthlyAmount: number
  moveInDate: string | null
  leaseEnd: string | null
  active: boolean
}

export interface AdminPropertyDetail {
  property: {
    id: string
    name: string
    address: string
    city: string
    ownerName: string
    ownerMomo: string
    currency: string
    lateFeeType: string
    lateFeeAmount: number
    platformFeeOverride: number
    managementFeePercent?: number
    platformSharePercent?: number
    unitCount: number
    activeTenantsCount: number
    createdAt: string
    qrToken: string
    qrCodeUrl: string
  }
  totalUnits: number
  occupiedUnits: number
  overdueCount: number
  tenants: AdminTenantRow[]
}

export interface UpdatePropertyFeesRequest {
  lateFeeType?: string
  lateFeeAmount?: number
  platformFeeOverride?: number
  managementFeePercent?: number
  platformSharePercent?: number
}

/** Admin KYC: create a property-manager company account + attestation email. */
export interface AdminCreateRentManagerRequest {
  companyName: string
  email: string
  phone: string
  contactName?: string
  nationalIdNumber: string
  businessRegistrationNumber: string
  businessAddress?: string
  city?: string
  payoutType: 'MOBILE_MONEY' | 'BANK_ACCOUNT'
  momoProvider?: string
  momoNumber?: string
  momoAccountName?: string
  bankName?: string
  bankAccountNumber?: string
  bankAccountName?: string
  bankBranch?: string
  commissionPercent?: number
  kycNotes?: string
}

export interface AdminCreateRentManagerResponse {
  account: {
    id: string
    name: string
    email: string
    phone: string
    accessKey: string
    createdAt: string
  }
  email: string
  inviteEmailSent: boolean
  message: string
}

// ══════════════════════════════════════════════════════════════════════════════
// Accounting Ledger Types
// ══════════════════════════════════════════════════════════════════════════════

export interface AccountingPeriod {
  id: number
  periodLabel: string
  status: 'OPEN' | 'CLOSED'
  opensAt: string
  closesAt: string
  closedBy: string | null
  closedAt: string | null
}

export interface JournalEntry {
  id: number
  entryDate: string
  periodLabel: string
  sourceModule: string
  sourceEventType: string
  sourceRecordId: string | null
  description: string
  status: string
  dimMerchantId: string | null
  dimPropertyId: string | null
  dimTenantId: string | null
  dimEventId: string | null
  dimPaymentMethod: string | null
  postedAt: string
}

export interface JournalLine {
  id: number
  accountCode: string
  accountName: string
  side: 'DEBIT' | 'CREDIT'
  amount: number
  memo: string | null
}

export interface TrialBalanceLine {
  code: string
  name: string
  accountType: string
  normalBalance: 'DEBIT' | 'CREDIT'
  totalDebits: number
  totalCredits: number
}

export interface TrialBalance {
  periodLabel: string
  lines: TrialBalanceLine[]
  totalDebits: number
  totalCredits: number
  balanceStatus: 'BALANCED' | 'UNBALANCED'
}

export interface AccountingDashboard {
  currentPeriod: string
  periodStatus: 'OPEN' | 'CLOSED' | 'NO_OPEN_PERIOD'
  pendingFailures: number
  revenueByModule: Array<{ module: string; revenue: number }>
}

export interface PostingFailure {
  id: number
  sourceModule: string
  sourceEventType: string
  sourceEventId: string
  lastError: string | null
  retryCount: number
  status: 'PENDING' | 'RESOLVED'
  createdAt: string
}

export interface EntryPageResponse {
  entries: JournalEntry[]
  total: number
  totalPages: number
  page: number
  size: number
}

export interface FailurePageResponse {
  failures: PostingFailure[]
  total: number
  pendingCount: number
}
