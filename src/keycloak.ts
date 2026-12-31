import Keycloak from 'keycloak-js'

const MERCHANT_CLIENT_ID = import.meta.env.VITE_KEYCLOAK_CLIENT_ID || 'scanny-client'

function resolveKeycloakUrl(): string {
  const configured = (import.meta.env.VITE_KEYCLOAK_URL as string | undefined)?.replace(/\/$/, '')
  if (typeof window !== 'undefined') {
    const host = window.location.hostname
    const isLocalOrLan =
      host === 'localhost' || host === '127.0.0.1' || /^\d{1,3}(?:\.\d{1,3}){3}$/.test(host)
    if (isLocalOrLan) {
      if (configured && !/localhost|127\.0\.0\.1/.test(configured)) return configured
      return `${window.location.protocol}//${host}:8080`
    }
  }
  if (configured) return configured
  return 'http://localhost:8080'
}

const keycloak = new Keycloak({
  url: resolveKeycloakUrl(),
  realm: import.meta.env.VITE_KEYCLOAK_REALM || 'scanny',
  clientId: MERCHANT_CLIENT_ID,
})

// ─── Silent token refresh ────────────────────────────────────────────────────
//
// Rule: NEVER call keycloak.init() more than once. It breaks the instance.
// Only call updateToken() on a live authenticated session.
// If that fails the refresh token is gone — redirect to login.

let _refreshing = false

function tryRefresh() {
  if (!keycloak.authenticated) return
  if (_refreshing) return
  _refreshing = true

  keycloak.updateToken(70)
    .then(() => {
      _refreshing = false
    })
    .catch(() => {
      _refreshing = false
      // Refresh token expired — send user to login, return to same page after.
      keycloak.login({ redirectUri: window.location.href })
    })
}

// Fired by keycloak-js when the access token's exp is crossed.
keycloak.onTokenExpired = () => tryRefresh()

// Fired by keycloak-js when a refresh request to Keycloak fails.
keycloak.onAuthRefreshError = () => {
  _refreshing = false
  keycloak.login({ redirectUri: window.location.href })
}

// Proactive heartbeat every 60 s — refreshes before expiry so API calls
// never hit the server with a stale token.
const _interval = window.setInterval(() => tryRefresh(), 60_000)
window.addEventListener('pagehide', () => window.clearInterval(_interval), { once: true })

// ─── Initialisation ───────────────────────────────────────────────────────────

let initPromise: Promise<boolean> | null = null

export function initKeycloak() {
  if (!initPromise) {
    // After logout the SSO cookie is already gone. Skipping check-sso avoids
    // the / → /#error=login_required → / remount that made the screen blink.
    const skipSsoCheck = isLoggingOut()
    initPromise = keycloak.init({
      ...(skipSsoCheck ? {} : { onLoad: 'check-sso' as const }),
      checkLoginIframe: false,
    })
  }
  return initPromise
}

export function waitForKeycloak() {
  return initPromise ?? initKeycloak()
}

// ─── Role helpers ─────────────────────────────────────────────────────────────

function realmRoles(): string[] {
  return (keycloak.tokenParsed?.realm_access as { roles?: string[] } | undefined)?.roles ?? []
}

function hasMerchantRole(): boolean {
  return realmRoles().includes('MERCHANT')
}

function hasStaffRole(): boolean {
  return realmRoles().includes('STAFF')
}

function hasRentManagerRole(): boolean {
  return realmRoles().includes('RENT_MANAGER')
}

/** True when the signed-in user is a restaurant/hotel merchant or staff (not a rent manager). */
export function isRestaurantAccount(): boolean {
  return keycloak.authenticated === true && (hasMerchantRole() || hasStaffRole()) && !hasRentManagerRole()
}

export function hasMerchantSession() {
  return (
    keycloak.authenticated &&
    keycloak.tokenParsed?.azp === MERCHANT_CLIENT_ID &&
    Boolean(keycloak.token) &&
    hasMerchantRole()
  )
}

export function hasPortalSession() {
  return (
    keycloak.authenticated &&
    keycloak.tokenParsed?.azp === MERCHANT_CLIENT_ID &&
    Boolean(keycloak.token) &&
    (hasMerchantRole() || hasStaffRole())
  )
}

export function isStaffSession() {
  return hasPortalSession() && hasStaffRole() && !hasMerchantRole()
}

export const LOGGING_OUT_KEY = 'scanny-logging-out'

export function markLoggingOut() {
  try { sessionStorage.setItem(LOGGING_OUT_KEY, '1') } catch { /* ignore */ }
}

export function isLoggingOut() {
  try { return sessionStorage.getItem(LOGGING_OUT_KEY) === '1' } catch { return false }
}

export function clearLoggingOut() {
  try { sessionStorage.removeItem(LOGGING_OUT_KEY) } catch { /* ignore */ }
}

export function logoutMerchant(redirectUri: string) {
  // End the Keycloak SSO session server-side so the session cookie is cleared.
  // This prevents the rent dashboard from picking up a stale merchant SSO cookie.
  markLoggingOut()
  return keycloak.logout({ redirectUri }).catch(() => {
    // Fallback: just clear local token and navigate
    keycloak.clearToken()
    window.location.replace(redirectUri)
  })
}

export function hasRentManagerSession(): boolean {
  return (
    keycloak.authenticated === true &&
    keycloak.tokenParsed?.azp === MERCHANT_CLIENT_ID &&
    Boolean(keycloak.token) &&
    hasRentManagerRole()
  )
}

export function logoutRentManager(redirectUri: string): Promise<void> {
  // End the Keycloak SSO session so the next visit cannot silent-SSO back in.
  sessionStorage.setItem('scanny-rent-force-login', '1')
  markLoggingOut()
  return keycloak.logout({ redirectUri })
}

export function loginAsRentManager(redirectUri?: string, forceLogin = false): void {
  keycloak.login({
    redirectUri: redirectUri ?? window.location.href,
    ...(forceLogin ? { prompt: 'login' as const } : {}),
  })
}

export { MERCHANT_CLIENT_ID }
export default keycloak
