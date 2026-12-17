/**
 * Rent collection API client.
 *
 * Auth strategy:
 *  - rentPublicApi       — no auth (tenant pay page, account creation)
 *  - rentAuthApi         — Bearer token from Keycloak (registration + /me)
 *  - rentDashboardApi    — Bearer token first; legacy X-Rent-Access-Key fallback only
 *                          for backward compatibility.
 */

import keycloak from '../keycloak'
import type {
  RentAccount,
  RentProperty,
  RentUnit,
  TenantSummary,
  RentCharge,
  PropertyDashboard,
  PortfolioEntry,
  PropertyAccessEntry,
  TenantPayContext,
  InitiateRentPaymentResponse,
  PaymentStatusResponse,
  CreateAccountRequest,
  CreatePropertyRequest,
  CreateUnitRequest,
  CreateTenantRequest,
  GenerateChargesRequest,
  InitiateRentPaymentRequest,
  PayablePeriodsResponse,
  UpdatePropertyRequest,
  UpdateTenantRequest,
  RegisterRentManagerRequest,
  MaintenanceRequest,
  SubmitMaintenanceRequest,
  PatchMaintenanceRequest,
  LeaseResponse,
  ReportsResponse,
  RentBookSeriesResponse,
  StatementResponse,
  CollectionItem,
  TenantScreeningResult,
  ViewingLead,
  CreateViewingLeadRequest,
  UpdateViewingLeadRequest,
  AdhocChargeRequest,
  PropertyUtilityChargeRequest,
  PropertyUtilityChargeResponse,
  DepositLedgerRequest,
  DepositLedgerResponse,
  UpdateAccessRequest,
  Checklist,
  TenantBroadcastMessage,
  PlatformBroadcastListResponse,
  PropertyAccountingSummary,
  PropertyAccountingLedgerResponse,
  CreatePropertyExpenseRequest,
  PropertyExpenseResponse,
} from './types'

// ── Base URL ──────────────────────────────────────────────────────────────────

/** Same-origin `/api` on Vite LAN so phones don't need :4000 open (see client.ts). */
function resolveBase(): string {
  if (typeof window !== 'undefined') {
    const { protocol, port } = window.location
    if (
      protocol === 'https:'
      || port === '5173'
      || port === '5174'
      || import.meta.env.DEV
    ) {
      return '/api'
    }
    const configured = String(import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '')
    if (configured) return configured
    return `${protocol}//${window.location.hostname}:4000/api`
  }
  return import.meta.env.VITE_API_BASE_URL || 'http://localhost:4000/api'
}

const BASE = resolveBase()

/** Backend reachability for the LIVE badge: true only when the API answers and its database is up. */
export async function pingBackend(timeoutMs = 5000): Promise<boolean> {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), timeoutMs)
  try {
    const res = await fetch(`${BASE}/health/ready`, { cache: 'no-store', signal: ctrl.signal })
    return res.ok
  } catch {
    return false
  } finally {
    clearTimeout(timer)
  }
}
// ── Access key storage ────────────────────────────────────────────────────────

const ACCESS_KEY_STORAGE = 'scanny-rent-access-key'

/** @deprecated Legacy fallback during migration to full Keycloak Bearer auth. */
export function getRentAccessKey(): string | null {
  try { return localStorage.getItem(ACCESS_KEY_STORAGE) } catch { return null }
}

/** @deprecated Legacy fallback during migration to full Keycloak Bearer auth. */
export function setRentAccessKey(key: string): void {
  try { localStorage.setItem(ACCESS_KEY_STORAGE, key) } catch { /* ignore storage failures */ }
}

/** @deprecated Legacy fallback during migration to full Keycloak Bearer auth. */
export function clearRentAccessKey(): void {
  try { localStorage.removeItem(ACCESS_KEY_STORAGE) } catch { /* ignore storage failures */ }
}

// ── Fetch helpers ─────────────────────────────────────────────────────────────

class RentApiError extends Error {
  constructor(public status: number, message: string) {
    super(message)
    this.name = 'RentApiError'
  }
}

async function resolveAuthHeaders(accessKey?: string | null): Promise<Record<string, string>> {
  // Preferred path: Keycloak Bearer token for all dashboard/authenticated requests.
  if (keycloak.authenticated) {
    await keycloak.updateToken(30).catch(() => {})
    if (keycloak.token) {
      return { Authorization: `Bearer ${keycloak.token}` }
    }
  }
  // Legacy fallback path: temporary support for old access-key links.
  const key = accessKey ?? getRentAccessKey()
  return key ? { 'X-Rent-Access-Key': key } : {}
}

async function request<T>(
  path: string,
  options: RequestInit = {},
  accessKey?: string | null,
  opts?: { skipAuth?: boolean; timeoutMs?: number },
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  }

  if (!opts?.skipAuth) {
    Object.assign(headers, await resolveAuthHeaders(accessKey))
  }

  const timeoutMs = opts?.timeoutMs
  const controller = timeoutMs != null ? new AbortController() : null
  const timer = controller
    ? window.setTimeout(() => controller.abort(), timeoutMs)
    : null
  try {
    const res = await fetch(`${BASE}${path}`, {
      ...options,
      headers,
      signal: controller?.signal ?? options.signal,
    })

    if (!res.ok) {
      const body = await res.json().catch(() => null) as { message?: string; error?: string } | null
      throw new RentApiError(res.status, body?.message ?? body?.error ?? `HTTP ${res.status}`)
    }
    if (res.status === 204) return {} as T
    return res.json() as Promise<T>
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new RentApiError(408, 'Request timed out. Check that you can reach the server on this network.')
    }
    throw err
  } finally {
    if (timer != null) window.clearTimeout(timer)
  }
}

function get<T>(path: string, accessKey?: string | null) {
  return request<T>(path, { method: 'GET' }, accessKey)
}

function post<T>(path: string, body?: unknown, accessKey?: string | null) {
  return request<T>(path, {
    method: 'POST',
    body: body !== undefined ? JSON.stringify(body) : undefined,
  }, accessKey)
}

function patch<T>(path: string, body?: unknown, accessKey?: string | null) {
  return request<T>(path, {
    method: 'PATCH',
    body: body !== undefined ? JSON.stringify(body) : undefined,
  }, accessKey)
}

/** Public tenant endpoints — no Keycloak, hard timeout so the pay page never spins forever. */
function publicGet<T>(path: string, timeoutMs = 12000) {
  return request<T>(path, { method: 'GET', cache: 'no-store' }, null, { skipAuth: true, timeoutMs })
}

function publicPost<T>(path: string, body?: unknown, timeoutMs = 12000) {
  return request<T>(path, {
    method: 'POST',
    body: body !== undefined ? JSON.stringify(body) : undefined,
  }, null, { skipAuth: true, timeoutMs })
}

// ── Bearer-token helper (Keycloak) ────────────────────────────────────────────

async function authRequest<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  }
  Object.assign(headers, await resolveAuthHeaders())

  const res = await fetch(`${BASE}${path}`, { ...options, headers })
  if (!res.ok) {
    const body = await res.json().catch(() => null) as { message?: string; error?: string } | null
    throw new RentApiError(res.status, body?.message ?? body?.error ?? `HTTP ${res.status}`)
  }
  if (res.status === 204) return {} as T
  return res.json() as Promise<T>
}

// ── Authenticated auth endpoints (Keycloak Bearer) ────────────────────────────

export const rentAuthApi = {
  /**
   * Public registration — creates a Keycloak user (RENT_MANAGER role) + RentAccount.
   * No token required; the endpoint is permitAll on the backend.
   */
  register: (req: RegisterRentManagerRequest): Promise<RentAccount> =>
    authRequest<RentAccount>('/auth/rent-manager/register', {
      method: 'POST',
      body: JSON.stringify(req),
    }),

  /**
   * Post-login account resolution — called right after Keycloak redirects back.
   * Requires RENT_MANAGER Bearer token.
   */
  me: (): Promise<RentAccount> =>
    authRequest<RentAccount>('/auth/rent-manager/me'),
}

// ── Public endpoints (no access key) ─────────────────────────────────────────

export const rentPublicApi = {
  /** `<img src>` for the property's logo on the tenant pay page (404 when none is set). */
  logoUrl: (token: string): string =>
    `${BASE}/public/rent/pay/${encodeURIComponent(token)}/logo`,

  /** Create / retrieve a rent account (idempotent by email). */
  createAccount: (req: CreateAccountRequest): Promise<RentAccount> =>
    post('/public/rent/accounts', req),

  /** Resolve a pay-page token into context for the payment form. */
  resolvePayContext: (token: string): Promise<TenantPayContext> =>
    publicGet(`/public/rent/pay/${encodeURIComponent(token)}`),

  /** Submit a maintenance request from the tenant app. */
  submitMaintenance: (
    token: string,
    req: { title: string; description: string; tenantName?: string; tenantPhone?: string },
  ): Promise<MaintenanceRequest> =>
    publicPost(`/public/rent/maintenance/${encodeURIComponent(token)}`, req),

  /** Fetch maintenance requests for the current tenant/unit token. */
  listMyMaintenance: (token: string): Promise<MaintenanceRequest[]> =>
    publicGet(`/public/rent/maintenance/${encodeURIComponent(token)}`),

  /** Manager broadcasts still in this pay token's inbox (vanish only once dismissed). */
  listMyBroadcasts: (
    token: string,
  ): Promise<{ broadcasts: TenantBroadcastMessage[]; unreadCount: number }> =>
    publicGet(`/public/rent/pay/${encodeURIComponent(token)}/broadcasts`),

  /** Record that the tenant has seen a broadcast — it stays in the inbox. */
  markBroadcastRead: (token: string, receiptId: string): Promise<void> =>
    publicPost(`/public/rent/pay/${encodeURIComponent(token)}/broadcasts/${encodeURIComponent(receiptId)}/read`),

  /** Dismiss a broadcast — removes it from the inbox (also counts as seen). */
  dismissBroadcast: (token: string, receiptId: string): Promise<void> =>
    publicPost(`/public/rent/pay/${encodeURIComponent(token)}/broadcasts/${encodeURIComponent(receiptId)}/dismiss`),

  /** Months the tenant can pay now: unpaid past months, the current one, and up to two ahead. */
  listPayablePeriods: (token: string, unitId?: string | null): Promise<PayablePeriodsResponse> =>
    publicGet(
      `/public/rent/pay/${encodeURIComponent(token)}/periods${unitId ? `?unitId=${encodeURIComponent(unitId)}` : ''}`,
    ),

  /** Initiate a MoMo rent payment. */
  initiatePayment: (
    token: string,
    req: InitiateRentPaymentRequest,
    unitId?: string | null,
    chargeId?: number | null,
  ): Promise<InitiateRentPaymentResponse> => {
    const params = new URLSearchParams()
    if (unitId) params.set('unitId', unitId)
    if (chargeId != null) params.set('chargeId', String(chargeId))
    const qs = params.toString()
    return publicPost(
      `/public/rent/pay/${encodeURIComponent(token)}${qs ? `?${qs}` : ''}`,
      req,
    )
  },

  /**
   * Poll the status of a payment by transaction reference.
   * The frontend calls this after initiating a payment — never trusts
   * a redirect alone.
   */
  pollPaymentStatus: (ref: string): Promise<PaymentStatusResponse> =>
    publicGet(`/public/rent/payments/${encodeURIComponent(ref)}`),

  // ── Property view payment endpoints ──────────────────────────────────────

  /**
   * Check if viewer has already paid to access this property.
   */
  checkPropertyViewAccess: (token: string, phone: string): Promise<{
    hasAccess: boolean
    message: string
    paidAt: string | null
    expiresAt: string | null
  }> => {
    const params = new URLSearchParams({ phone })
    return get(`/public/rent/property-view/${encodeURIComponent(token)}/access?${params}`)
  },

  /**
   * Initiate a property viewing payment (2000 UGX fee before showing vacant units).
   */
  initiatePropertyViewPayment: (
    token: string,
    req: { phone: string },
  ): Promise<{
    success: boolean
    message: string
    transactionRef: string
    paymentId: string | null
    amount: number
    currency: string
  }> =>
    post(`/public/rent/property-view/${encodeURIComponent(token)}`, req),

  /**
   * Poll property view payment status.
   */
  pollPropertyViewPaymentStatus: (ref: string): Promise<PaymentStatusResponse> =>
    get(`/public/rent/property-view/payments/${encodeURIComponent(ref)}`),
}

// ── Dashboard endpoints (require access key) ──────────────────────────────────

export const rentDashboardApi = {
  getMe: (): Promise<RentAccount> =>
    get('/rent/dashboard/me'),

  getPortfolio: (search?: string, filter?: string): Promise<PortfolioEntry[]> => {
    const params = new URLSearchParams()
    if (search) params.set('search', search)
    if (filter) params.set('filter', filter)
    const qs = params.toString()
    return get(`/rent/dashboard/portfolio${qs ? `?${qs}` : ''}`)
  },

  createProperty: (req: CreatePropertyRequest): Promise<RentProperty> =>
    post('/rent/dashboard/properties', req),

  getPropertyDashboard: (propertyId: string, period?: string, search?: string, filter?: string): Promise<PropertyDashboard> => {
    const params = new URLSearchParams()
    if (period) params.set('period', period)
    if (search) params.set('search', search)
    if (filter) params.set('filter', filter)
    const qs = params.toString()
    return get(`/rent/dashboard/properties/${propertyId}${qs ? `?${qs}` : ''}`)
  },

  addUnit: (propertyId: string, req: CreateUnitRequest): Promise<RentUnit> =>
    post(`/rent/dashboard/properties/${propertyId}/units`, req),

  updateUnit: (propertyId: string, unitId: string, req: Partial<CreateUnitRequest>): Promise<RentUnit> =>
    post(`/rent/dashboard/properties/${propertyId}/units/${unitId}/update`, req),

  updateProperty: (propertyId: string, req: UpdatePropertyRequest): Promise<RentProperty> =>
    post(`/rent/dashboard/properties/${propertyId}/update`, req),

  /** Property logo shown to tenants (data URL / https URL, or null when none). */
  getPropertyLogo: (propertyId: string): Promise<{ logoUrl: string | null }> =>
    get(`/rent/dashboard/properties/${propertyId}/logo`),

  /** Upload a logo (pass null to remove it). */
  setPropertyLogo: (propertyId: string, logoUrl: string | null): Promise<{ logoUrl: string | null }> =>
    post(`/rent/dashboard/properties/${propertyId}/logo`, { logoUrl: logoUrl ?? '' }),

  generateChargeForUnit: (propertyId: string, unitId: string, req: GenerateChargesRequest): Promise<RentCharge> =>
    post(`/rent/dashboard/properties/${propertyId}/units/${unitId}/charges/generate`, req),

  listUnits: (propertyId: string): Promise<RentUnit[]> =>
    get(`/rent/dashboard/properties/${propertyId}/units`),

  addTenant: (propertyId: string, unitId: string, req: CreateTenantRequest): Promise<TenantSummary> =>
    post(`/rent/dashboard/properties/${propertyId}/units/${unitId}/tenants`, req),

  deactivateTenant: (propertyId: string, unitId: string, tenantId: string): Promise<void> =>
    post(`/rent/dashboard/properties/${propertyId}/units/${unitId}/tenants/${tenantId}/deactivate`),

  updateTenant: (propertyId: string, unitId: string, tenantId: string, req: UpdateTenantRequest): Promise<TenantSummary> =>
    post(`/rent/dashboard/properties/${propertyId}/units/${unitId}/tenants/${tenantId}/update`, req),

  grantAccess: (
    propertyId: string,
    email: string,
    role?: string,
    displayName?: string,
    permissions?: string[],
  ): Promise<PropertyAccessEntry> =>
    post(`/rent/dashboard/properties/${propertyId}/access`, {
      email,
      role: role || undefined,
      displayName: displayName || undefined,
      permissions: permissions ?? [],
    }),

  getAccountingSummary: (
    propertyId: string,
    from?: string,
    to?: string,
  ): Promise<PropertyAccountingSummary> => {
    const qs = new URLSearchParams()
    if (from) qs.set('from', from)
    if (to) qs.set('to', to)
    const q = qs.toString()
    return get(
      `/rent/dashboard/properties/${encodeURIComponent(propertyId)}/accounting/summary${q ? `?${q}` : ''}`,
    )
  },

  getAccountingLedger: (
    propertyId: string,
    opts?: { from?: string; to?: string; page?: number; size?: number },
  ): Promise<PropertyAccountingLedgerResponse> => {
    const qs = new URLSearchParams()
    if (opts?.from) qs.set('from', opts.from)
    if (opts?.to) qs.set('to', opts.to)
    if (opts?.page != null) qs.set('page', String(opts.page))
    if (opts?.size != null) qs.set('size', String(opts.size))
    const q = qs.toString()
    return get(
      `/rent/dashboard/properties/${encodeURIComponent(propertyId)}/accounting/ledger${q ? `?${q}` : ''}`,
    )
  },

  createExpense: (
    propertyId: string,
    req: CreatePropertyExpenseRequest,
  ): Promise<PropertyExpenseResponse> =>
    post(`/rent/dashboard/properties/${encodeURIComponent(propertyId)}/accounting/expenses`, req),

  listAccess: (propertyId: string): Promise<PropertyAccessEntry[]> =>
    get(`/rent/dashboard/properties/${propertyId}/access`),

  generateCharges: (propertyId: string, req: GenerateChargesRequest): Promise<RentCharge[]> =>
    post(`/rent/dashboard/properties/${propertyId}/charges/generate`, req),

  listCharges: (propertyId: string, period?: string): Promise<RentCharge[]> => {
    const qs = period ? `?period=${encodeURIComponent(period)}` : ''
    return get(`/rent/dashboard/properties/${propertyId}/charges${qs}`)
  },

  updateChargeStatus: (
    propertyId: string,
    chargeId: number,
    status: string,
    notes?: string,
  ): Promise<RentCharge> =>
    post(`/rent/dashboard/properties/${propertyId}/charges/${chargeId}/status`, {
      status,
      notes,
    }),

  /**
   * Returns the URL for downloading a single unit QR as PNG or SVG.
   * Use this as an <a href> or trigger a fetch+blob download.
   */
  unitQrUrl: (
    propertyId: string,
    unitId: string,
    format: 'png' | 'svg' = 'png',
    size = 300,
  ): string => {
    // We can't add auth headers via <a href>; use downloadUnitQr for authenticated downloads.
    return `${BASE}/rent/dashboard/properties/${encodeURIComponent(propertyId)}/units/${encodeURIComponent(unitId)}/qr?format=${format}&size=${size}`
  },

  /**
   * Triggers a browser download of a single unit QR code (PNG or SVG).
   */
  downloadUnitQr: (
    propertyId: string,
    unitId: string,
    unitNumber: string,
    format: 'png' | 'svg' = 'png',
    size = 300,
  ): void => {
    void (async () => {
      const authHeaders = await resolveAuthHeaders()
      if (Object.keys(authHeaders).length === 0) return
      const res = await fetch(
        `${BASE}/rent/dashboard/properties/${encodeURIComponent(propertyId)}/units/${encodeURIComponent(unitId)}/qr?format=${format}&size=${size}`,
        { headers: authHeaders },
      )
      if (!res.ok) throw new Error(`QR download failed: ${res.status}`)
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `unit-${unitNumber}.${format}`
      a.click()
      URL.revokeObjectURL(url)
    })().catch(() => {})
  },

  /**
   * Triggers a browser download of the bulk PDF QR sheet for a property.
   */
  downloadBulkQrPdf: (propertyId: string, propertyName: string): void => {
    void (async () => {
      const authHeaders = await resolveAuthHeaders()
      if (Object.keys(authHeaders).length === 0) return
      const res = await fetch(
        `${BASE}/rent/dashboard/properties/${encodeURIComponent(propertyId)}/qr-bulk`,
        { headers: authHeaders },
      )
      if (!res.ok) throw new Error(`Bulk QR PDF failed: ${res.status}`)
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `${propertyName.replace(/[^a-zA-Z0-9_-]/g, '_')}_QR_codes.pdf`
      a.click()
      URL.revokeObjectURL(url)
    })().catch(() => {})
  },

  /**
   * Triggers a browser CSV download for the given property and period.
   * Uses window.location so the streaming response flows directly to the
   * browser's download manager — same pattern as accounting CSV export.
   */
  triggerCsvExport: (propertyId: string, period?: string): void => {
    void (async () => {
      const authHeaders = await resolveAuthHeaders()
      if (Object.keys(authHeaders).length === 0) return
      const res = await fetch(
        `${BASE}/rent/dashboard/properties/${encodeURIComponent(propertyId)}/export${period ? `?period=${encodeURIComponent(period)}` : ''}`,
        { headers: authHeaders },
      )
      if (!res.ok) throw new Error(`Export failed: ${res.status}`)
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      const disposition = res.headers.get('Content-Disposition') ?? ''
      const match = disposition.match(/filename="?([^"]+)"?/)
      a.download = match?.[1] ?? `rent-export-${period ?? 'current'}.csv`
      a.click()
      URL.revokeObjectURL(url)
    })().catch(() => {})
  },

  /** List all maintenance requests for a property (landlord dashboard). */
  listMaintenance: (propertyId: string): Promise<MaintenanceRequest[]> =>
    get(`/rent/dashboard/properties/${encodeURIComponent(propertyId)}/maintenance`),

  /** Update the status of a maintenance request (landlord). */
  updateMaintenanceStatus: (
    propertyId: string,
    requestId: string,
    status: string,
  ): Promise<MaintenanceRequest> =>
    post(
      `/rent/dashboard/properties/${encodeURIComponent(propertyId)}/maintenance/${encodeURIComponent(requestId)}/status`,
      { status },
    ),

  // ── Rent ops: reports, leases, collections, staff, deposits, pipeline ────

  /** Portfolio aggregates, or a single property's when propertyId is given. */
  getReports: (propertyId?: string): Promise<ReportsResponse> => {
    const qs = propertyId ? `?propertyId=${encodeURIComponent(propertyId)}` : ''
    return get(`/rent/dashboard/reports${qs}`)
  },

  /**
   * Portfolio rent-book month series ending at `period` (YYYY-MM).
   * One point per month — not per property.
   */
  getRentBook: (period?: string, months = 12): Promise<RentBookSeriesResponse> => {
    const params = new URLSearchParams()
    if (period) params.set('period', period)
    if (months) params.set('months', String(months))
    const qs = params.toString()
    return get(`/rent/dashboard/rent-book${qs ? `?${qs}` : ''}`)
  },

  /** JSON statement rows for a month; the UI renders print/CSV output. */
  getStatement: (propertyId: string, period?: string): Promise<StatementResponse> => {
    const qs = period ? `?period=${encodeURIComponent(period)}` : ''
    return get(`/rent/dashboard/properties/${encodeURIComponent(propertyId)}/statement${qs}`)
  },

  /** Active lease for a unit (404 when the unit has none). */
  getUnitLease: (propertyId: string, unitId: string): Promise<LeaseResponse> =>
    get(`/rent/dashboard/properties/${encodeURIComponent(propertyId)}/units/${encodeURIComponent(unitId)}/lease`),

  renewLease: (propertyId: string, leaseId: string, termMonths: number): Promise<LeaseResponse> =>
    post(`/rent/dashboard/properties/${encodeURIComponent(propertyId)}/leases/${encodeURIComponent(leaseId)}/renew`, { termMonths }),

  giveNotice: (propertyId: string, leaseId: string, effectiveDate: string, reason: string): Promise<LeaseResponse> =>
    post(`/rent/dashboard/properties/${encodeURIComponent(propertyId)}/leases/${encodeURIComponent(leaseId)}/give-notice`, {
      effectiveDate,
      reason,
    }),

  terminateLease: (propertyId: string, leaseId: string, reason?: string): Promise<LeaseResponse> =>
    post(`/rent/dashboard/properties/${encodeURIComponent(propertyId)}/leases/${encodeURIComponent(leaseId)}/terminate`, { reason: reason || null }),

  /** Overdue-charge worklist, optionally scoped to one property. */
  getCollections: (propertyId?: string): Promise<CollectionItem[]> => {
    const qs = propertyId ? `?propertyId=${encodeURIComponent(propertyId)}` : ''
    return get(`/rent/dashboard/collections${qs}`)
  },

  /** Marks an overdue charge as contacted (optionally with a note). */
  collectionsTouch: (propertyId: string, chargeId: number, note?: string): Promise<CollectionItem> =>
    post(`/rent/dashboard/properties/${encodeURIComponent(propertyId)}/charges/${chargeId}/collections-touch`, { note: note || null }),

  revokeAccess: (propertyId: string, email: string): Promise<void> =>
    post(`/rent/dashboard/properties/${encodeURIComponent(propertyId)}/access/revoke`, { email }),

  /** Change a member's role, or pass active=false to revoke. */
  patchAccess: (propertyId: string, req: UpdateAccessRequest): Promise<PropertyAccessEntry> =>
    patch(`/rent/dashboard/properties/${encodeURIComponent(propertyId)}/access`, req),

  /** Kanban update: status / priority / assignee / board order (all optional). */
  patchMaintenance: (propertyId: string, requestId: string, req: PatchMaintenanceRequest): Promise<MaintenanceRequest> =>
    patch(`/rent/dashboard/properties/${encodeURIComponent(propertyId)}/maintenance/${encodeURIComponent(requestId)}`, req),

  listViewingLeads: (propertyId: string, status?: string): Promise<ViewingLead[]> => {
    const qs = status ? `?status=${encodeURIComponent(status)}` : ''
    return get(`/rent/dashboard/properties/${encodeURIComponent(propertyId)}/viewing-leads${qs}`)
  },

  createViewingLead: (propertyId: string, req: CreateViewingLeadRequest): Promise<ViewingLead> =>
    post(`/rent/dashboard/properties/${encodeURIComponent(propertyId)}/viewing-leads`, req),

  patchViewingLead: (propertyId: string, leadId: string, req: UpdateViewingLeadRequest): Promise<ViewingLead> =>
    patch(`/rent/dashboard/properties/${encodeURIComponent(propertyId)}/viewing-leads/${encodeURIComponent(leadId)}`, req),

  /** Utility / other / deposit charge outside the monthly rent cycle. */
  createAdhocCharge: (propertyId: string, req: AdhocChargeRequest): Promise<RentCharge> =>
    post(`/rent/dashboard/properties/${encodeURIComponent(propertyId)}/charges/adhoc`, req),

  /** Bill every occupied unit the same utility/other amount (property Config). */
  createUtilityChargeForOccupied: (
    propertyId: string,
    req: PropertyUtilityChargeRequest,
  ): Promise<PropertyUtilityChargeResponse> =>
    post(`/rent/dashboard/properties/${encodeURIComponent(propertyId)}/charges/utility-all`, req),

  getDepositLedger: (propertyId: string, unitId: string): Promise<DepositLedgerResponse> =>
    get(`/rent/dashboard/properties/${encodeURIComponent(propertyId)}/units/${encodeURIComponent(unitId)}/deposit-ledger`),

  addDepositLedgerEntry: (
    propertyId: string,
    unitId: string,
    req: DepositLedgerRequest,
  ): Promise<DepositLedgerResponse> =>
    post(`/rent/dashboard/properties/${encodeURIComponent(propertyId)}/units/${encodeURIComponent(unitId)}/deposit-ledger`, req),

  getChecklist: (propertyId: string, leaseId: string, type: 'MOVE_IN' | 'MOVE_OUT'): Promise<Checklist> =>
    get(`/rent/dashboard/properties/${encodeURIComponent(propertyId)}/leases/${encodeURIComponent(leaseId)}/checklist?type=${type}`),

  patchChecklistItem: (propertyId: string, leaseId: string, checklistId: string, itemId: string, done: boolean): Promise<Checklist> =>
    patch(`/rent/dashboard/properties/${encodeURIComponent(propertyId)}/leases/${encodeURIComponent(leaseId)}/checklist/${encodeURIComponent(checklistId)}/items/${encodeURIComponent(itemId)}`, { done }),

  // ── Broadcast endpoints (rent dashboard — create messages for tenants) ───

  /** Create a broadcast to tenants (property manager). */
  createBroadcast: (
    propertyId: string,
    req: {
      message: string
      targetAudience: 'ALL' | 'OVERDUE' | 'UNIT_IDS'
      targetUnitIds?: string[]
      channels: ('IN_APP' | 'WHATSAPP' | 'EMAIL')[]
      priority: 'INFO' | 'IMPORTANT' | 'URGENT'
      scheduledFor?: string
      title?: string
    },
  ): Promise<unknown> => {
    const backendReq = {
      title: req.title?.trim() || `Broadcast - ${new Date().toLocaleDateString()}`,
      body: req.message,
      priority: req.priority,
      sendWhatsApp: req.channels.includes('WHATSAPP'),
      sendEmail: req.channels.includes('EMAIL'),
      scheduledFor: req.scheduledFor || null,
      targetAudience: req.targetAudience,
      targetUnitIds: req.targetUnitIds || [],
    }
    return post(
      `/rent/dashboard/properties/${encodeURIComponent(propertyId)}/broadcasts`,
      backendReq,
    )
  },

  /** List broadcasts for a property (manager view). */
  listBroadcasts: (propertyId: string): Promise<unknown> =>
    get(`/rent/dashboard/properties/${encodeURIComponent(propertyId)}/broadcasts`),

  /** Get broadcast details with read tracking. */
  getBroadcast: (propertyId: string, broadcastId: string): Promise<unknown> =>
    get(
      `/rent/dashboard/properties/${encodeURIComponent(propertyId)}/broadcasts/${encodeURIComponent(broadcastId)}`,
    ),

  /** Get broadcast read receipts. */
  getBroadcastReceipts: (propertyId: string, broadcastId: string): Promise<unknown> =>
    get(
      `/rent/dashboard/properties/${encodeURIComponent(propertyId)}/broadcasts/${encodeURIComponent(broadcastId)}/receipts`,
    ),

  /** Delivery state (Notified/Delivered/Seen/Failed) of the automatic overdue reminders. */
  getDispatchStatus: (propertyId: string): Promise<unknown> =>
    get(`/rent/dashboard/properties/${encodeURIComponent(propertyId)}/dispatch-status`),

  /** Get broadcast analytics/stats. */
  getBroadcastStats: (propertyId: string): Promise<unknown> =>
    get(`/rent/dashboard/properties/${encodeURIComponent(propertyId)}/broadcasts-stats`),

  /** Cancel a scheduled broadcast. */
  cancelBroadcast: (propertyId: string, broadcastId: string): Promise<void> =>
    post(
      `/rent/dashboard/properties/${encodeURIComponent(propertyId)}/broadcasts/${encodeURIComponent(broadcastId)}/cancel`,
    ),

  /** Platform announcements from admin → property managers. */
  listPlatformBroadcasts: (): Promise<PlatformBroadcastListResponse> =>
    authRequest<PlatformBroadcastListResponse>('/auth/property-manager/broadcasts'),

  markPlatformBroadcastRead: (id: string): Promise<void> =>
    authRequest(`/auth/property-manager/broadcasts/${encodeURIComponent(id)}/read`, {
      method: 'POST',
    }),

  dismissPlatformBroadcast: (id: string): Promise<void> =>
    authRequest(`/auth/property-manager/broadcasts/${encodeURIComponent(id)}/dismiss`, {
      method: 'POST',
    }),

  screenTenant: (nin: string, propertyId?: string): Promise<TenantScreeningResult> =>
    post('/rent/dashboard/tenant-screening', { nin, propertyId: propertyId || undefined }),
}

// ── Tenant broadcast API (pay-token inbox) ────────────────────────────────────

export const tenantBroadcastApi = {
  /** Broadcasts for this pay token that have not been dismissed. */
  listBroadcasts: (
    token: string,
  ): Promise<{ broadcasts: TenantBroadcastMessage[]; unreadCount: number }> =>
    rentPublicApi.listMyBroadcasts(token),

  /** Mark as seen — message stays in the inbox until dismissed. */
  markRead: (token: string, receiptId: string): Promise<void> =>
    rentPublicApi.markBroadcastRead(token, receiptId),

  /** Dismiss — message vanishes from the inbox. */
  dismiss: (token: string, receiptId: string): Promise<void> =>
    rentPublicApi.dismissBroadcast(token, receiptId),
}
