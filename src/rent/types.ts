// ── Rent collection — TypeScript types ───────────────────────────────────────
// Mirror of backend RentDtos.java

export interface RentAccount {
  id: string
  name: string
  email: string
  phone: string
  accessKey: string
  createdAt: string
}

export interface RentProperty {
  id: string
  name: string
  address: string
  city: string
  ownerName: string
  ownerMomo: string
  currency: string
  /** IANA time-zone ID, e.g. "Africa/Kampala". */
  timezone: string
  /** Whether tenants may pay less than the full outstanding balance. */
  partialPaymentAllowed: boolean
  /** Minimum partial payment amount (minor units). 0 = no floor. */
  minPaymentAmount: number
  /** Late fee type: NONE | FLAT | PERCENT */
  lateFeeType: string
  /** Flat UGX amount, or percentage × 100 (500 = 5.00%) */
  lateFeeAmount: number
  /** Per-property platform fee override (0 = use platform default) */
  platformFeeOverride: number
  /** Default grace period in days after due date */
  gracePeriodDays: number
  /** Days after due date before overdue */
  overdueAfterDays: number
  /** True when the public viewing-fee flow is paused. */
  viewingsPaused?: boolean
  /** Viewing fee in whole UGX. */
  viewingFeeUgx?: number
  /** Manager's management fee percentage of rent collected (0–100). */
  managementFeePercent?: number
  /** Koddly's share (%) of the manager's cut (0–100, configured by platform). */
  platformSharePercent?: number
  qrToken: string
  qrCodeUrl: string   // /rent/pay/:qrToken
  unitCount: number
  activeTenantsCount: number
  createdAt: string
}

export type PropertyAccessRole =
  | 'OWNER'
  | 'OWNER_MANAGER'
  | 'MANAGER'
  | 'COLLECTOR'
  | 'CARETAKER'
  | 'VIEWER'
  | string

export interface PropertyAccessEntry {
  accountId: string
  accountName: string
  accountEmail: string
  role: PropertyAccessRole
  grantedAt: string
  /** Section permissions (what they can see). Empty/missing → role defaults. */
  permissions?: string[]
  /** Present on invite response — whether Keycloak emailed password setup. */
  inviteEmailSent?: boolean | null
}

export interface PropertyAccountingSummary {
  propertyId: string
  propertyName: string
  currency: string
  rentCollected: number
  outstanding: number
  overdueOutstanding: number
  depositsHeld: number
  depositsRefunded: number
  expenses: number
  netCash: number
  paymentCount: number
  expenseCount: number
  from: string | null
  to: string | null
  managementFeePercent?: number
  platformSharePercent?: number
  managementCut?: number
  platformCut?: number
  netManagerCut?: number
}

export interface PropertyAccountingEntry {
  id: string
  type: 'RENT' | 'DEPOSIT_REFUND' | 'EXPENSE' | string
  amount: number
  label: string
  note: string | null
  unitNumber: string | null
  createdAt: string | null
  createdBy: string | null
}

export interface PropertyAccountingLedgerResponse {
  entries: PropertyAccountingEntry[]
  page: number
  size: number
  totalElements: number
  totalPages: number
}

export interface CreatePropertyExpenseRequest {
  amount: number
  category: string
  note?: string
  spentOn?: string
}

export interface PropertyExpenseResponse {
  id: string
  propertyId: string
  amount: number
  category: string
  note: string | null
  spentOn: string
  createdAt: string
  createdBy: string
}

export interface RentUnit {
  id: string
  propertyId: string
  unitNumber: string
  floor: string
  monthlyAmount: number
  depositAmount: number
  currency: string
  /** Day of month (1–28) rent is due each period. */
  dueDayOfMonth: number
  /** Days after due date before charge becomes OVERDUE. */
  gracePeriodDays: number
  bedrooms?: number | null
  bathrooms?: number | null
  amenities?: string | null
  qrToken: string | null
  qrCodeUrl: string | null
  activeTenant: TenantSummary | null
  createdAt: string
}

export interface TenantSummary {
  id: string
  name: string
  phone: string
  email: string
  payToken: string
  payUrl: string | null
  moveInDate: string | null
  /** ISO date string or null if no fixed lease end date. */
  leaseEnd: string | null
  active: boolean
}

export interface TenantScreeningCharge {
  periodLabel: string
  dueDate: string
  amount: number
  paidAmount: number
  outstandingAmount: number
  status: string
  chargeType: string
  label: string | null
}

export interface TenantScreeningResult {
  found: boolean
  nin: string
  message: string
  stayCount: number
  tenantName: string | null
  tenantPhone: string | null
  tenantEmail: string | null
  tenantActive: boolean | null
  propertyId: string | null
  propertyName: string | null
  city: string | null
  unitNumber: string | null
  moveInDate: string | null
  leaseEnd: string | null
  leaseStatus: string | null
  monthlyAmount: number | null
  currency: string | null
  paidCharges: number
  overdueCharges: number
  unpaidCharges: number
  outstandingAmount: number
  charges: TenantScreeningCharge[]
}

export interface RentCharge {
  id: number
  tenantId: string
  tenantName: string
  unitId: string
  unitNumber: string
  amount: number
  paidAmount: number
  outstandingAmount: number
  currency: string
  periodLabel: string
  dueDate: string
  status: 'UNPAID' | 'PAID' | 'PARTIAL' | 'WAIVED' | 'OVERDUE'
  notes: string | null
  payments: PaymentSummary[]
  createdAt: string
  /** RENT | DEPOSIT | UTILITY | OTHER */
  chargeType?: string
  label?: string | null
  lastContactedAt?: string | null
  collectionsNote?: string | null
}

export interface PaymentSummary {
  id: number
  transactionRef: string
  amount: number
  currency: string
  paymentMethod: string
  status: 'Pending' | 'Completed' | 'Failed'
  paidAt: string | null
  failedAt: string | null
  failureReason: string | null
  createdAt: string
  /** Charge period this payment applies to, e.g. "2026-11". */
  periodLabel?: string | null
}

// ── Pay-page context (tenant-facing) ─────────────────────────────────────────

export interface TenantPayContext {
  tokenType: 'property' | 'unit' | 'tenant'
  propertyId: string
  propertyName: string
  ownerName: string
  ownerPhone?: string | null
  currency: string
  unitId: string | null
  unitNumber: string | null
  tenantId: string | null
  /** First name only — backend strips the surname. */
  tenantFirstName: string | null
  /** Effective public viewing fee in whole UGX (property config, else platform default). */
  viewingFeeUgx?: number
  /** True when the manager paused the public viewing-fee flow. */
  viewingsPaused?: boolean
  // ── Charge / balance ───────────────────────────────────────────────────────
  totalRent: number | null
  paidAmount: number | null
  balance: number | null
  /** In-flight Pending payments for this period (reserved against balance). */
  pendingAmount?: number | null
  periodLabel: string | null
  /** Start date of the current rent cycle (ISO). */
  periodStart: string | null
  /** ISO date string of the charge due date. */
  dueDate: string | null
  daysRemaining: number | null
  chargeStatus: string | null
  // ── Lease ──────────────────────────────────────────────────────────────────
  /** Lease activation date (ISO). */
  tenancyStart: string | null
  /** Lease expiry date (ISO). */
  leaseEnd: string | null
  /** Total lease term in months. */
  leaseTermMonths: number | null
  /** Which month of the lease (1-based, 0 if not yet started). */
  monthNumber: number | null
  /** Days remaining on the whole lease (negative if expired). */
  leaseDaysRemaining: number | null
  /** When the manager issued a notice to vacate (ISO instant), or null. */
  noticeGivenAt?: string | null
  /** Move-out date stated on the notice (YYYY-MM-DD), or null when no notice was given. */
  noticeEffectiveDate?: string | null
  /** Why the tenant must vacate (shown in inbox). */
  noticeReason?: string | null
  /** Rent months marked paid at assignment (excludes the security-deposit month). */
  prepaidMonths?: number | null
  /** Security deposit confirmed at assignment. */
  securityDepositReceived?: boolean | null
  /** Unit security deposit amount (minor units). */
  depositAmount?: number | null
  /** Live deposit ledger (held / refunded / deductions) for this unit. */
  depositSummary?: TenantDepositSummary | null
  /** Late fee type: NONE | FLAT | PERCENT. */
  lateFeeType?: string | null
  /** Flat amount, or percentage × 100 when PERCENT (500 = 5%). */
  lateFeeAmount?: number | null
  /** Grace days after due date before late fee / overdue. */
  gracePeriodDays?: number | null
  /** Days after due date before marked overdue. */
  overdueAfterDays?: number | null
  // ── Payment config ─────────────────────────────────────────────────────────
  partialPaymentAllowed: boolean
  minPaymentAmount: number
  recentPayments: PaymentSummary[]
  /** Paid / waived cycle windows — green ticks on the calendar. */
  coveredPeriods?: CoveredPeriod[]
  units: UnitPickOption[]
}

export interface TenantDepositEvent {
  entryType: 'RECEIVED' | 'DEDUCTION' | 'REFUND' | string
  amount: number
  note: string | null
  createdAt: string
}

export interface TenantDepositSummary {
  held: number
  received: number
  refunded: number
  deducted: number
  /** NONE | HELD | PARTIAL | REFUNDED */
  status: string
  events: TenantDepositEvent[]
}

export interface UnitPickOption {
  unitId: string
  unitNumber: string
  floor: string
  monthlyAmount: number
  hasActiveTenant: boolean
  bedrooms?: number | null
  bathrooms?: number | null
  amenities?: string | null
}

export interface InitiateRentPaymentResponse {
  success: boolean
  message: string
  transactionRef: string
  paymentId: string
  paymentDestination: string
  amount: number
  currency: string
  periodLabel: string
  /** Every period this payment covers (one entry for ordinary payments). */
  periodLabels?: string[]
}

/** One rent period the tenant can still pay (GET /public/rent/pay/{token}/periods). */
export interface PayablePeriod {
  periodLabel: string
  periodStart: string | null
  dueDate: string | null
  amount: number
  outstanding: number
  pending: number
  status: 'OVERDUE' | 'UNPAID' | 'PARTIAL' | 'UPCOMING'
  kind: 'ARREARS' | 'CURRENT' | 'ADVANCE'
  payable: boolean
  /** Month falls after the lease end — paying it renews the lease automatically. */
  renewsLease: boolean
}

export interface PayablePeriodsResponse {
  currency: string
  periods: PayablePeriod[]
  leaseEnd: string | null
  leaseStatus: 'ACTIVE' | 'EXPIRED' | null
  /** NOTICE = manager issued a notice to vacate; LAPSED = ended too long ago. Manager must step in. */
  renewalBlocked: 'NOTICE' | 'LAPSED' | null
  noticeEffectiveDate: string | null
}

/** Returned by GET /api/public/rent/payments/{ref} for frontend polling. */
export interface PaymentStatusResponse {
  transactionRef: string
  /** Pending | Completed | Failed */
  status: 'Pending' | 'Completed' | 'Failed'
  amount: number
  currency: string
  paidAt: string | null
  failedAt: string | null
  failureReason: string | null
}

// ── Dashboard ─────────────────────────────────────────────────────────────────

export interface PortfolioEntry {
  propertyId: string
  propertyName: string
  city: string
  role: 'OWNER' | 'OWNER_MANAGER' | 'MANAGER' | 'COLLECTOR' | 'CARETAKER' | 'VIEWER' | string
  totalUnits: number
  occupiedUnits: number
  overdueCount: number
  totalCollectedThisMonth: number
  currency: string
  /** Section permissions for this property (what they can see). */
  permissions?: string[]
}

export interface UnitDashboardRow {
  unit: RentUnit
  currentCharge: RentCharge | null
}

export interface PropertyDashboard {
  property: RentProperty
  currentPeriod: string
  totalUnits: number
  occupiedUnits: number
  paidThisPeriod: number
  unpaidThisPeriod: number
  overdueCount: number
  totalCollectedThisPeriod: number
  units: UnitDashboardRow[]
  recentPayments: PaymentSummary[]
  accessList: PropertyAccessEntry[]
}

// ── Request types ─────────────────────────────────────────────────────────────

export interface CreateAccountRequest {
  name: string
  email: string
  phone?: string
}

export interface CreatePropertyRequest {
  name: string
  address?: string
  city?: string
  ownerName: string
  ownerMomo: string
  ownerEmail?: string
  currency?: string
  /** IANA time-zone ID. Defaults to "Africa/Kampala" if omitted. */
  timezone?: string
  /** Whether tenants may pay a partial amount. Defaults to true. */
  partialPaymentAllowed?: boolean
  /** Minimum partial payment (minor units). 0 = no floor. */
  minPaymentAmount?: number
}

export interface CreateUnitRequest {
  unitNumber: string
  floor?: string
  monthlyAmount: number
  depositAmount?: number
  /** Day of month rent is due (1–28). Defaults to 5 if omitted. */
  dueDayOfMonth?: number
  /** Grace period in days before charge becomes OVERDUE. Defaults to 0. */
  gracePeriodDays?: number
  /** Number of bedrooms */
  bedrooms?: number
  /** Number of bathrooms */
  bathrooms?: number
  /** Amenities description */
  amenities?: string
}

export interface CreateTenantRequest {
  name: string
  phone: string
  email?: string
  /** ISO date string — lease activation / start date. Defaults to today. */
  activationDate?: string
  /** Lease term in months (min 1, default max(12, prepaidMonths)). */
  termMonths?: number
  moveInDate?: string
  /** National ID number used for tenant screening. */
  nationalIdNumber?: string
  /** ISO date string — optional fixed lease end date (computed automatically from activationDate + termMonths). */
  leaseEnd?: string
  /**
   * TOTAL months paid at assignment. If `securityDepositReceived` is true, one of these
   * months is the refundable security deposit; the rest are created as PAID rent cycles.
   */
  prepaidMonths?: number
  /** One of the months paid is held as the refundable security deposit. */
  securityDepositReceived?: boolean
}

export interface CoveredPeriod {
  start: string
  end: string
  /** Day the payment for this cycle was received (YYYY-MM-DD); null when waived. */
  paidOn?: string | null
  /** Charge status of the cycle: PAID | WAIVED | UNPAID | PARTIAL | OVERDUE … (every rent cycle is listed). */
  status?: string | null
  /** Completed payments received for this cycle (whole UGX). */
  amountPaid?: number | null
  /** Charge period label, e.g. 2026-12. */
  periodLabel?: string | null
}

export interface GenerateChargesRequest {
  periodLabel: string
  dueDate?: string
}

export interface RegisterRentManagerRequest {
  name: string
  email: string
  phone?: string
  ownerMomo?: string
}

export interface InitiateRentPaymentRequest {
  customerPhone: string
  customerName?: string
  paymentMethod?: string
  /** Amount in minor units. Null / omitted = pay full outstanding balance. */
  amount?: number
  /** When true, pays for the next period (advance payment). */
  payAhead?: boolean
  /** Periods to settle in full with one payment (oldest first). Overrides amount/payAhead. */
  periodLabels?: string[]
}

export interface UpdatePropertyRequest {
  name?: string
  address?: string
  city?: string
  ownerName?: string
  ownerMomo?: string
  currency?: string
  timezone?: string
  partialPaymentAllowed?: boolean
  minPaymentAmount?: number
  /** Late fee type: NONE | FLAT | PERCENT */
  lateFeeType?: string
  /** Flat UGX amount, or percentage × 100 (500 = 5.00%) */
  lateFeeAmount?: number
  /** Per-property platform fee override (0 = use platform default) */
  platformFeeOverride?: number
  /** Default grace period in days */
  gracePeriodDays?: number
  /** Days after due date before overdue */
  overdueAfterDays?: number
  /** Pause / resume the public viewing-fee flow. */
  viewingsPaused?: boolean
  /** Viewing fee in whole UGX. 0 = platform default. */
  viewingFeeUgx?: number
  /** Manager's management fee percentage of rent collected (0–100). */
  managementFeePercent?: number
}

export interface UpdateTenantRequest {
  phone?: string
  email?: string
  /** ISO date string "YYYY-MM-DD" or empty string to clear. */
  leaseEnd?: string
}

// ── Maintenance requests ──────────────────────────────────────────────────────

export interface MaintenanceRequest {
  id: string
  propertyId: string
  propertyName: string
  unitId: string | null
  unitNumber: string | null
  /** Tenancy that owns this request (null for legacy / unscoped rows). */
  tenantId?: string | null
  tenantName: string | null
  tenantPhone: string | null
  title: string
  description: string | null
  /** LOW | NORMAL | HIGH | URGENT */
  priority?: string
  /** OPEN | IN_PROGRESS | RESOLVED | CLOSED */
  status: string
  submittedAt: string
  resolvedAt: string | null
  assigneeName?: string | null
  assigneePhone?: string | null
  boardOrder?: number
}

export interface SubmitMaintenanceRequest {
  title: string
  description?: string
  tenantName?: string
  tenantPhone?: string
}

// ── Broadcasts ────────────────────────────────────────────────────────────────

export interface PropertyBroadcast {
  id: string
  propertyId: string
  title: string
  body: string
  priority: 'INFO' | 'IMPORTANT' | 'URGENT'
  sendWhatsApp: boolean
  sendEmail: boolean
  scheduledFor: string | null
  sentAt: string | null
  targetAudience: 'ALL' | 'OVERDUE' | 'UNIT_IDS'
  targetUnitIds: string[]
  recipientsCount: number
  readCount: number
  readRate: number
  cancelled: boolean
  createdBy: string
  createdAt: string
  updatedAt: string
  status: 'DRAFT' | 'SCHEDULED' | 'SENT' | 'CANCELLED'
}

export interface BroadcastReceipt {
  id: string
  tenantId: string
  tenantName: string
  unitNumber: string
  sentAt: string
  readAt: string | null
  read: boolean
  deliveryChannel: string
  deliveryError: string | null
}

export interface TenantBroadcastMessage {
  id: string
  title: string
  body: string
  priority: 'INFO' | 'IMPORTANT' | 'URGENT'
  sentAt: string
  readAt: string | null
  propertyName: string
}

export interface BroadcastStats {
  totalBroadcasts: number
  sentBroadcasts: number
  scheduledBroadcasts: number
  draftBroadcasts: number
  totalRecipients: number
  totalReads: number
  averageReadRate: number
}

/** Admin → property manager platform announcements. */
export type PlatformBroadcastSeverity = 'INFO' | 'WARNING' | 'CRITICAL'

export interface PlatformBroadcastItem {
  id: string
  title: string
  body: string
  severity: PlatformBroadcastSeverity
  publishedAt: string | null
  expiresAt: string | null
  unread: boolean
  dismissed: boolean
}

export interface PlatformBroadcastListResponse {
  broadcasts: PlatformBroadcastItem[]
  unread: number
}


// ── Rent ops: leases, reports, collections, deposits, pipeline, checklists ───

export type MaintenanceStatus = 'OPEN' | 'IN_PROGRESS' | 'RESOLVED' | 'CLOSED'
export type MaintenancePriority = 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT'

export interface PatchMaintenanceRequest {
  status?: string
  priority?: string
  /** Blank string clears the assignee. */
  assigneeName?: string
  /** Blank string clears the assignee phone. */
  assigneePhone?: string
  boardOrder?: number
}

export interface LeaseResponse {
  id: string
  tenantId: string
  unitId: string
  monthlyAmountSnapshot: number
  currency: string
  activationDate: string
  termMonths: number
  leaseEnd: string | null
  /** PENDING | ACTIVE | EXPIRED | TERMINATED */
  status: string
  monthNumber: number
  leaseDaysRemaining: number
  noticeGivenAt: string | null
  noticeEffectiveDate: string | null
  noticeReason: string | null
  renewedFromLeaseId: string | null
}

export interface RenewLeaseRequest {
  termMonths: number
}

export interface GiveNoticeRequest {
  /** ISO date "YYYY-MM-DD". */
  effectiveDate: string
  /** Why the tenant must vacate. */
  reason: string
}

export interface ReportsResponse {
  propertyId: string | null
  propertyCount: number
  /** Property currency, or "MIXED" for multi-currency portfolios. */
  currency: string
  occupancyPct: number
  totalUnits: number
  occupiedUnits: number
  vacantUnits: number
  activeLeases: number
  collectedThisMonth: number
  overdueAmount: number
  unpaidCount: number
  overdueCount: number
  /** Keys: 0_30, 31_60, 61_plus. */
  agingBuckets: Record<string, number>
}

/** One month of portfolio rent-book totals (backend `/rent-book`). */
export interface RentBookPoint {
  period: string
  label: string
  allUnits: number
  occupied: number
  arrears: number
  vacant: number
}

export interface DepositRefundDetail {
  id: string
  propertyId: string
  unitId: string
  unitNumber?: string | null
  tenantId: string | null
  amount: number
  note: string | null
  createdAt: string
  createdBy: string
}

export interface RentBookSeriesResponse {
  period: string
  currency: string
  points: RentBookPoint[]
  /**
   * Rent money in at assignment for current occupants:
   * prepaidMonths × rent (and/or ledger payments for active tenants).
   * Does not include security deposits.
   */
  assignmentCollected?: number
  /** Security deposits held for active occupants. */
  depositsHeld?: number
  /** Leases currently holding a security deposit. */
  depositsHeldCount?: number
  /** Security deposit amounts refunded via ledger. */
  depositsRefunded?: number
  /** Number of REFUND ledger rows. */
  depositsRefundedCount?: number
  /** Recent refund rows for the dashboard breakdown. */
  recentRefunds?: DepositRefundDetail[]
}

export interface StatementRow {
  date: string | null
  /** CHARGE | PAYMENT */
  type: string
  unitNumber: string
  tenantName: string
  description: string
  debit: number
  credit: number
  reference: string | null
  status: string | null
  chargeId: number | null
}

export interface StatementResponse {
  propertyId: string
  propertyName: string
  period: string
  currency: string
  generatedAt: string
  totalCharged: number
  totalPaid: number
  balance: number
  rows: StatementRow[]
}

export interface CollectionItem {
  chargeId: number
  propertyId: string
  propertyName: string
  unitId: string
  unitNumber: string
  tenantId: string
  tenantName: string
  tenantPhone: string | null
  amount: number
  paidAmount: number
  outstandingAmount: number
  currency: string
  periodLabel: string
  chargeType: string
  label: string | null
  dueDate: string
  daysPastDue: number
  status: string
  lastContactedAt: string | null
  collectionsNote: string | null
}

export type ViewingLeadStatus =
  | 'INTERESTED' | 'SCHEDULED' | 'APPLIED' | 'ACCEPTED' | 'REJECTED' | 'PAID_VIEW'

export interface CreateViewingLeadRequest {
  phone: string
  name?: string
  unitId?: string
  status?: string
  notes?: string
}

export interface UpdateViewingLeadRequest {
  status?: string
  notes?: string
  /** Blank string clears the unit. */
  unitId?: string
  name?: string
}

export interface ViewingLead {
  id: string
  propertyId: string
  unitId: string | null
  phone: string
  name: string | null
  status: string
  notes: string | null
  createdAt: string
  updatedAt: string
}

export interface AdhocChargeRequest {
  tenantId: string
  unitId: string
  amount: number
  /** UTILITY | OTHER | DEPOSIT */
  chargeType: string
  label?: string
  /** ISO date, defaults to today. */
  dueDate?: string
}

export interface PropertyUtilityChargeRequest {
  amount: number
  /** UTILITY | OTHER */
  chargeType?: string
  label?: string
  dueDate?: string
}

export interface PropertyUtilityChargeResponse {
  chargedUnits: number
  amountEach: number
  charges: RentCharge[]
}

export interface DepositLedgerEntry {
  id: string
  leaseId: string | null
  propertyId: string
  unitId: string
  tenantId: string | null
  entryType: 'RECEIVED' | 'DEDUCTION' | 'REFUND' | string
  amount: number
  note: string | null
  createdAt: string
  createdBy: string
}

export interface DepositLedgerResponse {
  propertyId: string
  unitId: string
  depositHeld: number
  depositReceived: number
  depositRefunded: number
  depositDeducted: number
  /** NONE | HELD | PARTIAL | REFUNDED */
  status: string
  entries: DepositLedgerEntry[]
  /** Monthly rent on the current lease (0 when none). */
  monthlyRent?: number
  /** Months paid up front (rent months + 1 deposit month). */
  monthsPaid?: number
  /** monthlyRent × monthsPaid — everything handed over at assignment. */
  totalPaid?: number
}

export interface DepositLedgerRequest {
  entryType: 'RECEIVED' | 'DEDUCTION' | 'REFUND'
  amount: number
  note?: string
  leaseId?: string
}

export interface UpdateAccessRequest {
  email: string
  role?: string
  /** false revokes the member's access. */
  active?: boolean
  /** When set, replaces section permissions (what they can see). */
  permissions?: string[]
}

export interface ChecklistItem {
  id: string
  label: string
  done: boolean
  sortOrder: number
}

export interface Checklist {
  id: string
  /** MOVE_IN | MOVE_OUT */
  type: string
  leaseId: string
  propertyId: string
  unitId: string
  doneCount: number
  totalCount: number
  items: ChecklistItem[]
}