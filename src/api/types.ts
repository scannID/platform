// TypeScript types for Scanny API — aligned with backend DTOs

export type BusinessType = 'Restaurant' | 'Bar' | 'School' | 'Boutique' | 'Hotel'

export type CatalogItemKind = 'FOOD' | 'ROOM' | 'SUITE'

export type RoomStatus = 'VACANT' | 'BOOKED' | 'OCCUPIED' | 'CHECKOUT_PENDING' | 'UNDER_MAINTENANCE'

export interface CatalogIngredient {
  id: string
  name: string
}

export interface CatalogItem {
  id: string
  name: string
  category: string
  price: number
  description: string
  imageUrl?: string | null
  imageUrls?: string[]
  details?: string
  ingredients?: CatalogIngredient[]
  available: boolean
  /** Knock-off percent from list price (0 = no discount). */
  discountPercent?: number
  itemKind?: CatalogItemKind
  capacity?: number
  amenities?: string[]
  unitsAvailable?: number
  /** Only populated for ROOM/SUITE items — reflects current occupancy lifecycle. */
  roomStatus?: RoomStatus
  /** Linked standalone recipe ID (for FOOD items). */
  recipeId?: string | null
  /** Assumed per-portion production cost in UGX when no recipe is linked (for FOOD items). */
  assumedProductionCost?: number | null
}

export interface Business {
  id: string
  merchantId: string
  qrToken: string
  name: string
  ownerName: string
  phone: string
  type: BusinessType
  tableLabel: string
  paymentReference: string
  accent: string
  logoUrl?: string | null
  customerUrl?: string
  createdAt?: string
  items: CatalogItem[]
  categories?: string[]
  acceptingOrders?: boolean
  busyMode?: boolean
  busyEtaMinutes?: number
  pauseMessage?: string
  branchLabel?: string
  primary?: boolean
  address?: string
  /** Restaurant latitude — used for event-promo radius matching. */
  latitude?: number | null
  /** Restaurant longitude — used for event-promo radius matching. */
  longitude?: number | null
  /** Optional Google review / Maps URL shown after order feedback. */
  googleReviewUrl?: string
}

export interface CreateBusinessRequest {
  businessName: string
  ownerName: string
  phone?: string
  type: BusinessType
}

export interface BusinessResponse {
  business: Business
}

export interface BusinessesResponse {
  businesses: Business[]
}

export interface CreateCatalogItemRequest {
  name: string
  category: string
  price: number
  description: string
  imageUrl?: string | null
  imageUrls?: string[]
  details?: string
  ingredients?: CatalogIngredient[]
  available?: boolean
  discountPercent?: number
  itemKind?: CatalogItemKind
  capacity?: number
  amenities?: string[]
  unitsAvailable?: number
  recipeId?: string | null
  assumedProductionCost?: number | null
}

export interface UpdateCatalogItemRequest {
  name?: string
  category?: string
  price?: number
  description?: string
  imageUrl?: string | null
  imageUrls?: string[]
  details?: string
  ingredients?: CatalogIngredient[]
  available?: boolean
  discountPercent?: number
  itemKind?: CatalogItemKind
  capacity?: number
  amenities?: string[]
  unitsAvailable?: number
  recipeId?: string | null
  assumedProductionCost?: number | null
}

export interface CategoriesResponse {
  categories: string[]
}

export interface CatalogItemResponse {
  item: CatalogItem
}

export interface ImageSearchResult {
  id: string
  thumbUrl: string
  imageUrl: string
  photographer: string
  photographerUrl: string
  alt: string
}

export interface ImageSearchResponse {
  query: string
  results: ImageSearchResult[]
  configured: boolean
}

export interface CatalogItemsResponse {
  items: CatalogItem[]
  pagination?: PaginationMeta
}

export interface PaginationMeta {
  page: number
  size: number
  totalItems: number
  totalPages: number
}

export interface PagedResult<T> {
  items: T[]
  pagination: PaginationMeta
}

export interface ListQuery {
  page?: number
  size?: number
  search?: string
}

export type OrderStatus = 'Pending' | 'Preparing' | 'Ready' | 'Completed' | 'Cancelled'
export type PaymentStatus = 'Unpaid' | 'Paid' | 'Refunded'

export interface OrderItem {
  id: string
  name: string
  price: number
  quantity: number
  lineTotal: number
  removedIngredients?: string[]
  checkInDate?: string | null
  checkOutDate?: string | null
  nights?: number | null
  costAmount?: number
}

export interface Customer {
  name: string
  phone: string
  location: string
  note: string
}

export interface Order {
  id: string
  publicId?: string
  businessId: string
  merchantId: string
  qrToken: string
  paymentReference: string
  businessName: string
  customer: Customer
  items: OrderItem[]
  total: number
  /** Item lines only — credited to merchant MoMo. */
  subtotal?: number
  serviceFee?: number
  psoFee?: number
  platformFee?: number
  /** Same as subtotal; what merchant receives on MoMo. */
  merchantPayout?: number
  merchantMomoDestination?: string
  paymentStatus: PaymentStatus
  status: OrderStatus
  /** "MOMO" (mobile money) or "CASH" */
  paymentMethod?: string
  createdAt: string
  updatedAt?: string
  /** Locked recipe COGS (UGX) after payment. */
  cogsTotal?: number
  /** True when consume deducted at least one ingredient into negative — needs review. */
  inventoryUnderStock?: boolean
}

/** Matches backend RequestDtos.CreateOrderRequest */
export interface CreateOrderRequest {
  customer: {
    name: string
    phone?: string
    location?: string
    note?: string
  }
  items: Array<{
    id?: string
    itemId?: string
    quantity: number
    removedIngredients?: string[]
    checkInDate?: string
    checkOutDate?: string
  }>
  tableId?: string
  tableQrToken?: string
  /** "MOMO" (default) or "CASH" */
  paymentMethod?: 'MOMO' | 'CASH'
  /** Explicit opt-in for offers / rewards via WhatsApp. */
  marketingOptIn?: boolean
  /** Existing diner referral code. */
  referralCode?: string
}

export interface UpdateOrderStatusRequest {
  status: OrderStatus
}

export interface UpdatePaymentStatusRequest {
  paymentStatus: PaymentStatus
}

export interface OrderResponse {
  order: Order
}

export interface OrdersResponse {
  orders: Order[]
  pagination?: PaginationMeta
}

export interface ClearCompletedResponse {
  deleted: number
  message: string
}

/** Public customer order tracking — limited fields from GET /orders/public/{publicId} */
export interface CustomerOrderTracking {
  id: string
  businessName: string
  items: Array<{ name: string; quantity: number; removedIngredients?: string[] }>
  total: number
  subtotal?: number
  serviceFee?: number
  merchantPayout?: number
  status: OrderStatus
  paymentStatus: PaymentStatus
  createdAt: string
  updatedAt?: string
  estimatedWaitMinutes?: number | null
}

export interface CustomerOrderTrackingResponse {
  order: CustomerOrderTracking
}

export interface CartLine extends CatalogItem {
  quantity: number
  lineTotal: number
  removedIngredients?: string[]
  lineKey?: string
  checkInDate?: string
  checkOutDate?: string
  nights?: number
}

export type MerchantBusinessType =
  | 'RESTAURANT'
  | 'HOTEL'
  | 'BAR'
  | 'PARKING'
  | 'EVENT'
  | 'SALON'
  | 'RETAIL'
  | 'OTHER'

export interface MerchantProfile {
  id: string
  email: string
  businessName: string
  businessType: MerchantBusinessType
  phoneNumber: string
  qrCodeToken: string | null
  qrCodeUrl: string | null
  qrCodeGenerated: boolean
  emailVerified: boolean
  onboardingCompleted: boolean
  onboardingStep: number
  status: string
  plan: string
  businessLogoUrl?: string | null
  createdAt: string
}

export interface OnboardingStepStatus {
  stepNumber: number
  title: string
  description: string
  completed: boolean
  completedAt?: string
  actionUrl?: string
}

export interface OnboardingStatusResponse {
  currentStep: number
  totalSteps: number
  completed: boolean
  steps: {
    emailVerification: OnboardingStepStatus
    qrCodeGeneration: OnboardingStepStatus
    catalogSetup: OnboardingStepStatus
    testOrder: OnboardingStepStatus
    complete: OnboardingStepStatus
  }
}

export interface MerchantMeResponse {
  merchant: MerchantProfile
  business: Business
  businesses?: Business[]
  onboarding: OnboardingStatusResponse
}

export interface QrCodeResponse {
  qrCodeToken: string
  qrCodeUrl: string
  qrCodeDataUrl: string
  newlyGenerated: boolean
  generatedAt: string
  printCount: number
  downloadUrl: string
}

export interface MenuResponse {
  business: Business
  items: CatalogItem[]
  popular?: CatalogItem[]
  estimatedWaitMinutes?: number
}

export type MerchantMetricRange = 'day' | 'week' | 'month' | 'year'

export interface ScansOrdersSeries {
  range: string
  scans: number[]
  orders: number[]
  yMax: number
  xLabels: string[]
}

export interface CreateTicketRequest {
  ticketType: string
  eventName: string
  eventDate: string
  holderName?: string
  holderPhone?: string
  holderEmail?: string
  price: number
  currency?: string
  usageLimit: number
  expiresAt?: string
  issuedBy?: string
  metadata?: string
}

export interface Ticket {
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
  status: 'Active' | 'Redeemed' | 'Cancelled' | 'Expired'
  usageLimit: number
  usageCount: number
  expiresAt?: string
  paymentReference?: string
  paymentStatus: 'Unpaid' | 'Paid' | 'Refunded'
  issuedBy?: string
  metadata?: string
  createdAt: string
  updatedAt?: string
  redeemedAt?: string
  canBeUsed: boolean
  qrCodeUrl: string
}

export interface UpdateEventClassInput {
  name: string
  fee: number
  capacity?: number | null
  saleEndsAt?: string | null
  presaleCode?: string | null
}

export interface UpdateEventTableInput {
  name: string
  seats: number
  price: number
  capacity?: number | null
  saleEndsAt?: string | null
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
  saleStartsAt?: string | null
  saleEndsAt?: string | null
  queueEnabled?: boolean
  ticketClasses: UpdateEventClassInput[]
  tables: UpdateEventTableInput[]
}

export interface UpdateTicketStatusRequest {
  status: Ticket['status']
}

export interface TicketStats {
  eventName: string
  totalTickets: number
  purchasedTickets: number
}

export interface TicketScanValidationResponse {
  valid: boolean
  result:
    | 'Success'
    | 'Invalid'
    | 'Expired'
    | 'Cancelled'
    | 'PaymentRequired'
    | 'UsageLimitReached'
  message: string
  ticket: Ticket
}

export interface TicketClassOption {
  name: string
  price: number
  capacity?: number | null
  sold?: number
  held?: number
  remaining?: number | null
  soldOut?: boolean
  saleEndsAt?: string | null
  presaleRequired?: boolean
}

export interface TicketTableOption {
  name: string
  seats: number
  price: number
  capacity?: number | null
  sold?: number
  held?: number
  remaining?: number | null
  soldOut?: boolean
  saleEndsAt?: string | null
}

export interface TicketEventInfo {
  masterTicketId: string
  eventName: string
  eventDate: string | null
  currency: string
  template: string
  ticketClasses: TicketClassOption[]
  tables?: TicketTableOption[]
  paymentDestination: string
  purchaseUrl: string
  eventImageUrl?: string | null
  host?: string | null
  saleStartsAt?: string | null
  saleEndsAt?: string | null
  saleOpen?: boolean
  queueEnabled?: boolean
}

export interface TicketPurchaseRequest {
  masterQrToken: string
  ticketClass: string
  holderName: string
  holderEmail?: string
  holderPhone: string
  /** Mobile money number to debit. Defaults to holderPhone if omitted. */
  paymentPhone?: string
  provider?: string
  presaleCode?: string
  /** How many tickets to buy (1–10). Default 1. */
  quantity?: number
  /** Waitlist claim token — bypasses sold-out check for one purchase. */
  claimToken?: string
}

export interface TicketPurchaseResponse {
  attendeeTicketId: string
  ticketCode: string
  paymentId: string
  paymentStatus: PaymentIntentStatus
  message: string
  viewUrl: string
  ticketIds?: string[]
  viewUrls?: string[]
  ticketCodes?: string[]
}

export interface WaitlistJoinRequest {
  masterTicketId: string
  ticketClass: string
  holderName: string
  holderPhone: string
}

export interface WaitlistJoinResponse {
  success: boolean
  message: string
  position: number
  waitlistId: string | null
}

export interface QueueStatusResponse {
  queueToken: string
  status: 'Waiting' | 'Processing' | 'Complete' | 'Failed' | 'Expired' | string
  position?: number | null
  totalInQueue?: number | null
  estimatedWaitSeconds?: number | null
  attendeeTicketId?: string | null
  viewUrl?: string | null
  errorMessage?: string | null
}

export interface TransferInitiateResponse {
  transferToken: string
  transferUrl: string
  expiresAt: string
}

export interface TransferInfoResponse {
  eventName: string
  eventDate: string | null
  ticketType: string
  originalHolderName: string
  expiresAt: string | null
  valid: boolean
  message: string | null
}

export interface TransferAcceptRequest {
  transferToken: string
  newHolderName: string
  newHolderPhone: string
  newHolderEmail?: string
}

export interface TransferAcceptResponse {
  attendeeTicketId: string
  viewUrl: string
  message: string
}

export interface AttendeeTicketView {
  id: string
  ticketType: string
  eventName: string
  eventDate: string | null
  holderName: string
  holderEmail: string
  holderPhone: string
  price: number
  currency: string
  status: string
  paymentStatus: string
  canBeUsed: boolean
  template: string
  metadata: string
  viewUrl: string
  qrToken: string
  ticketCode: string
  qrPayload: string
  gateUrl: string
  purchaseUrl?: string
}

export interface EventTicketRecentAttendee {
  ticketId: string
  holderName: string
  holderEmail: string
  holderPhone: string
  ticketType: string
  price: number
  currency: string
  paymentStatus: string
  status: string
  createdAt: string
  viewUrl?: string
  qrPayload?: string
  gateUrl?: string
}

export interface GateRedeemedAttendee {
  ticketId: string
  ticketCode: string
  holderName: string
  holderPhone: string
  ticketType: string
  paymentStatus: string
  status: string
  redeemedAt: string | null
}

export interface EventTicketTrackingMetrics {
  ticketId: string
  eventName: string
  eventDate: string | null
  host: string
  eventImageUrl?: string
  status: string
  orderedTickets: number
  purchasedTickets: number
  pendingTickets: number
  redeemedTickets: number
  totalCollected: number
  currency: string
  purchaseUrl: string
  createdAt: string
  recentAttendees: EventTicketRecentAttendee[]
}

export interface DevicePaymentMethod {
  id: number
  phoneNumber: string
  paymentProvider: string
  accountName: string
  isDefault: boolean
  isVerified: boolean
}

export interface RegisteredDevice {
  id: string
  deviceId: string
  deviceName: string
  primaryPhone: string
  secondaryPhone?: string | null
  customerName?: string
  autoPaymentEnabled: boolean
  paymentMethods: DevicePaymentMethod[]
}

export interface RegisterDeviceRequest {
  deviceId: string
  deviceName?: string
  deviceModel?: string
  deviceOs?: string
  deviceFingerprint?: string
  primaryPhone: string
  customerName?: string
  customerEmail?: string
}

export interface PublicCreateQuickPaymentRequest {
  description: string
  amount: number
  currency?: string
  ownerName: string
  ownerPhone?: string
  ownerEmail: string
  paymentDestination: string
  paymentDestinationType?: string
}

export interface QuickPaymentCode {
  id: string
  qrToken: string
  trackingNumber: string
  codeType: string
  description: string
  amount: number
  currency: string
  status: 'Active' | 'Cancelled' | 'Invalid'
  usageCount: number
  ownerName: string
  ownerPhone: string
  ownerEmail: string
  paymentDestination: string
  paymentDestinationType: string
  merchantId?: string | null
  businessId?: string | null
  createdAt: string
  updatedAt?: string | null
  lastUsedAt?: string | null
  canBeUsed: boolean
  qrCodeUrl: string
  trackUrl: string
  emailSent: boolean
}

export interface QuickPaymentTransaction {
  id: number
  codeId: string
  transactionRef: string
  amount: number
  currency: string
  customerPhone: string
  customerName: string
  paymentMethod: string
  paymentProvider: string
  status: 'Pending' | 'Processing' | 'Completed' | 'Failed' | 'Refunded' | 'Cancelled'
  deviceInfo?: string | null
  location: string
  createdAt: string
  completedAt?: string | null
  failedAt?: string | null
  failureReason?: string | null
}

export interface QuickPayTrackingMetrics {
  trackingNumber: string
  id: string
  description: string
  amount: number
  currency: string
  status: QuickPaymentCode['status']
  usageCount: number
  completedPayments: number
  pendingPayments: number
  failedPayments: number
  totalCollected: number
  ownerName: string
  ownerEmail: string
  paymentDestination: string
  paymentDestinationType: string
  qrCodeUrl: string
  trackUrl: string
  createdAt: string
  lastUsedAt?: string | null
  recentTransactions: QuickPaymentTransaction[]
}

export interface QuickPayInitiateResponse {
  valid: boolean
  message: string
  code: QuickPaymentCode
  transactionRef: string | null
}

export type PaymentContext = 'ORDER' | 'ORDER_SPLIT' | 'QUICK_PAY' | 'TICKET' | 'EVENT_PROMOTION'

export type PaymentIntentStatus = 'Pending' | 'Processing' | 'Paid' | 'Failed' | 'Cancelled'

export interface PaymentInitiateRequest {
  context: PaymentContext
  referenceId: string
  provider?: string
  amount: number
  currency?: string
  customerPhone: string
  customerName?: string
  businessId?: string
  description?: string
}

export interface PaymentInitiateResponse {
  paymentId: string
  providerId: string
  providerReference: string
  status: PaymentIntentStatus
  message: string
}

export interface PaymentStatusResponse {
  paymentId: string
  providerId: string
  status: PaymentIntentStatus
  message: string
  failureReason?: string | null
  updatedAt: string
}

export interface PaymentProviderInfo {
  id: string
  displayName: string
  available: boolean
}

export interface PaymentProvidersResponse {
  providers: PaymentProviderInfo[]
  defaultProvider: string
}

export interface FeeConfig {
  serviceFeeUgx: number
  psoPercent: number
  currency: string
}

export type BroadcastSeverity = 'INFO' | 'WARNING' | 'CRITICAL'

export interface MerchantBroadcast {
  id: string
  title: string
  body: string
  severity: BroadcastSeverity
  publishedAt: string | null
  expiresAt: string | null
  unread: boolean
  dismissed: boolean
}

export interface MerchantBroadcastListResponse {
  broadcasts: MerchantBroadcast[]
  unread: number
}


// ── Announcements ────────────────────────────────────────────────────────────

export interface BusinessAnnouncement {
  id: string
  businessId: string
  title: string
  body?: string | null
  imageUrl?: string | null
  startsAt: string | null
  endsAt: string | null
  active: boolean
  createdAt: string
  updatedAt?: string | null
}

export interface CreateAnnouncementRequest {
  title: string
  body?: string | null
  imageUrl?: string | null
  startsAt?: string | null
  endsAt?: string | null
}

export interface UpdateAnnouncementRequest {
  title?: string
  body?: string | null
  imageUrl?: string | null
  startsAt?: string | null
  endsAt?: string | null
  active?: boolean
}

export interface AnnouncementsListResponse {
  announcements: BusinessAnnouncement[]
}

// ── Event Promotions ─────────────────────────────────────────────────────────

export interface PromotionTier {
  id: 'LOCAL' | 'CITY' | 'BOOST'
  label: string      // "5 km" | "20 km" | "Boost"
  description: string
  radiusKm: number   // 0 = no cap
  fee: number
  currency: string
}

export interface PromotionTiersResponse {
  tiers: PromotionTier[]
}

export interface PromoteEventRequest {
  /** Master ticket id (ERI-XXXXXX) */
  masterTicketId: string
  /** MoMo number to charge */
  paymentPhone: string
  /** 'MTN' | 'Airtel' */
  provider: string
  organiserName?: string
  venueLat?: number | null
  venueLng?: number | null
  venueAddress?: string
  category?: string
  /** 'LOCAL' | 'CITY' | 'BOOST' */
  tier?: string
}

export interface PromotionInitiateResponse {
  promotionId: string
  paymentId: string
  /** 'UNPAID' | 'PAID' | 'FAILED' */
  paymentStatus: string
  /** 'PENDING_PAYMENT' | 'ACTIVE' | 'EXPIRED' | 'CANCELLED' */
  promoStatus: string
  message: string
  promotionFee: number
  currency: string
}

export interface PromotionStatusResponse {
  promotionId: string
  paymentId: string
  paymentStatus: string
  promoStatus: string
  promotedFrom: string | null
  promotedUntil: string | null
  eventName: string
  promotionFee: number
  currency: string
  impressions: number
}

export interface NearbyPromotedEvent {
  promotionId: string
  masterTicketId: string
  eventName: string
  eventDate: string | null
  eventImageUrl: string
  purchaseUrl: string
  host: string
  category: string
  venueAddress: string
  distanceKm: number
  ticketClassNames: string[]
  lowestPrice: number
  tier: string
}

export interface NearbyEventsResponse {
  events: NearbyPromotedEvent[]
  total: number
}


// ── Accounting ────────────────────────────────────────────────────────────────

/** Aggregate financial summary for a business over a date window. */
export interface AccountingSummary {
  /** Total customer-paid amount (subtotal + serviceFee). */
  grossRevenue: number
  /** Merchant's net credit: subtotal + any merchant share of the fee. */
  netRevenue: number
  /** Platform service fees collected across all paid orders. */
  totalServiceFees: number
  /** PSO portion of the service fees. */
  totalPsoFees: number
  /** Scanny platform portion of the service fees. */
  totalPlatformFees: number
  /** Recipe / COGS cost locked at payment time. */
  totalCogs: number
  /** netRevenue − totalCogs */
  grossProfit: number
  /** (grossProfit / netRevenue) × 100 */
  marginPercent: number

  paidOrderCount: number
  unpaidOrderCount: number
  refundedOrderCount: number
  totalOrderCount: number

  cashNetRevenue: number
  cashOrderCount: number
  momoNetRevenue: number
  momoOrderCount: number

  /** Outstanding amount not yet collected. */
  outstandingRevenue: number

  /** ISO-8601 start of queried window, or null for all time. */
  from: string | null
  /** ISO-8601 end of queried window, or null for all time. */
  to: string | null
}

/** One row in the transaction ledger. */
export interface AccountingLedgerEntry {
  orderId: string
  publicId: string
  /** ISO-8601 */
  createdAt: string
  customerName: string
  customerPhone: string
  location: string
  /** "MOMO" | "CASH" */
  paymentMethod: string
  /** "PAYMENT" | "REFUND" */
  paymentStatus: string
  /** "Pending" | "Preparing" | "Ready" | "Completed" | "Cancelled" */
  orderStatus: string
  /** Gross customer-paid amount. */
  grossAmount: number
  serviceFee: number
  /** Merchant net credit. */
  netAmount: number
  cogs: number
  profit: number
  paymentReference: string
  itemsSummary: string
}

export interface AccountingLedgerResponse {
  entries: AccountingLedgerEntry[]
  totalEntries: number
  page: number
  size: number
  totalPages: number
}

export interface AccountingDailyRevenueSeries {
  /** ISO date labels, e.g. "Oct 1". */
  labels: string[]
  /** Net revenue per day (UGX). */
  netRevenue: number[]
  /** Order count per day. */
  orderCount: number[]
}

export interface AccountingLedgerParams {
  from?: string
  to?: string
  /** "PAYMENT" | "REFUND" — omit for all entries */
  entryType?: 'PAYMENT' | 'REFUND'
  timezone?: string
  page?: number
  size?: number
}
