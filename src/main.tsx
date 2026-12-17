import { StrictMode, useState, useEffect, lazy, Suspense, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { installStripLeadingZeros } from '@shared/lib/stripLeadingZeros'
import '@shared/styles/mobile-base.css'
import MarketingLayout from './marketing/MarketingLayout'
import { slugFromPathname, MARKETING_SLUGS, type MarketingSlug } from './marketing/routes'
import keycloak, {
  hasPortalSession,
  hasRentManagerSession,
  initKeycloak,
  isRestaurantAccount,
  logoutMerchant,
  waitForKeycloak,
} from './keycloak'
import { applyDarkMode, initThemeFromStorage, persistDarkMode, readDarkMode } from './lib/theme'
import { DanceLoader } from './components/DanceLoader'
import { CookieConsent } from './components/CookieConsent'
import { clearStaffSession } from './api/client'

// Route pages stay lazy so landing/portal don't download the whole product graph.
const CustomerMenu = lazy(() => import('./CustomerMenu'))
const QuickPayTrack = lazy(() => import('./quickpay/QuickPayTrack'))
const QuickPayCustomer = lazy(() => import('./quickpay/QuickPayCustomer'))
const TicketPurchasePage = lazy(() => import('./tickets/TicketPurchasePage'))
const TicketViewPage = lazy(() => import('./tickets/TicketViewPage'))
const GateScanPage = lazy(() => import('./tickets/GateScanPage'))
const EventTicketPage = lazy(() => import('./EventTicket'))
const NotFoundPage = lazy(() => import('./NotFoundPage'))
const TicketTransferAcceptPage = lazy(() => import('./tickets/TicketTransferPage'))
const KitchenDisplayPage = lazy(() =>
  import('./kitchen/KitchenDisplayPage').then((m) => ({ default: m.KitchenDisplayPage })),
)
const ReceiptPage = lazy(() => import('./receipt/ReceiptPage'))
const EventsDiscoveryPage = lazy(() => import('./tickets/EventsDiscoveryPage'))
const RentPayPage = lazy(() => import('./rent/RentPayPage'))
const MaintenanceRequestPage = lazy(() => import('./rent/MaintenanceRequestPage'))
const RentDashboard = lazy(() => import('./rent/RentDashboard'))

let appRoot: ReturnType<typeof createRoot> | null = null

function mount(node: ReactNode) {
  const el = document.getElementById('root')
  if (!el) return
  // Reuse the root across HMR reloads of main.tsx (createRoot twice throws).
  if (!appRoot) appRoot = createRoot(el)
  appRoot.render(
    <StrictMode>
      {/*
        Null Suspense fallback avoids a second logo: lazy pages (e.g. restaurant
        customer) already render DanceLoader while their own data loads.
      */}
      <Suspense fallback={null}>{node}</Suspense>
    </StrictMode>,
  )
}

initThemeFromStorage()
installStripLeadingZeros()

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {})
  })
}

import {
  resolveKitchenRoute,
  resolveCustomerRoute,
  resolvePayRoute,
  resolveTrackRoute,
  resolveTicketViewRoute,
  resolveTicketTransferRoute,
  resolveTicketPurchaseRoute,
  resolveEventsRoute,
  resolveCreateEventRoute,
  resolveGateScanRoute,
  resolveReceiptRoute,
  resolveRentPayRoute,
  resolveRentMaintenanceRoute,
  resolveRentDashboardRoute,
  resolveIsUnknownPath,
} from './routing/publicRouteResolvers'

function goToLanding() {
  window.location.href = '/'
}

const customerRoute = resolveCustomerRoute()
const kitchenBusinessId = resolveKitchenRoute()
const payToken = resolvePayRoute()
const trackNumber = resolveTrackRoute()
// Ticketing module chilled — discovery / create / purchase / gate are paused.
// Existing ticket view + transfer stay available for already-issued tickets.
const TICKETING_UI_ENABLED = false

const ticketViewToken = resolveTicketViewRoute()
const ticketTransferToken = resolveTicketTransferRoute()
const ticketMasterTokenRaw = resolveTicketPurchaseRoute()
const eventsRouteRaw = resolveEventsRoute()
const createEventRouteRaw = resolveCreateEventRoute()
const gateScanRouteRaw = resolveGateScanRoute()

const ticketMasterToken = TICKETING_UI_ENABLED ? ticketMasterTokenRaw : null
const eventsRoute = TICKETING_UI_ENABLED ? eventsRouteRaw : false
const createEventRoute = TICKETING_UI_ENABLED ? createEventRouteRaw : false
const gateScanRoute = TICKETING_UI_ENABLED ? gateScanRouteRaw : false
const ticketingPausedRoute =
  !TICKETING_UI_ENABLED &&
  !!(eventsRouteRaw || createEventRouteRaw || gateScanRouteRaw || ticketMasterTokenRaw)

function TicketingPausedPage({ title }: { title: string }) {
  return (
    <div
      style={{
        minHeight: '100svh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 24,
        fontFamily: 'system-ui, sans-serif',
        background: '#f7f7f5',
        color: '#1a1a1a',
      }}
    >
      <div style={{ maxWidth: 420, textAlign: 'center' }}>
        <h1 style={{ margin: 0, fontSize: 22, fontWeight: 650 }}>{title}</h1>
        <p style={{ margin: '12px 0 0', fontSize: 15, lineHeight: 1.5, color: '#5c5c5c' }}>
          Event ticketing is paused for now. Restaurant and rent features are still available.
        </p>
        <button
          type="button"
          onClick={goToLanding}
          style={{
            marginTop: 20,
            padding: '10px 18px',
            borderRadius: 10,
            border: '1px solid #d4d4d0',
            background: '#fff',
            cursor: 'pointer',
            fontSize: 14,
            fontWeight: 560,
          }}
        >
          Back to home
        </button>
      </div>
    </div>
  )
}
const receiptOrderId = resolveReceiptRoute()
const rentPayToken = resolveRentPayRoute()
const rentMaintenanceToken = resolveRentMaintenanceRoute()
const rentDashboardRoute = resolveRentDashboardRoute()
// Retired marketing pages — send old bookmarks straight home.
;(function redirectRetiredPaths() {
  const p = window.location.pathname.replace(/\/+$/, '') || '/'
  if (p === '/pricing') {
    window.history.replaceState({}, '', '/')
  }
})()
const isUnknownPath = resolveIsUnknownPath()

if (kitchenBusinessId) {
  function KitchenRoot() {
    const [ready, setReady] = useState(false)
    const [error, setError] = useState<string | null>(null)

    useEffect(() => {
      let cancelled = false
      waitForKeycloak()
        .then((authenticated) => {
          if (cancelled) return
          if (authenticated && keycloak.token) {
            setReady(true)
            return
          }
          setError('Sign in to the merchant app first, then open Kitchen.')
        })
        .catch(() => {
          if (!cancelled) setError('Could not restore merchant session for kitchen.')
        })
      return () => {
        cancelled = true
      }
    }, [])

    if (error) {
      return (
        <main className="kitchen-shell">
          <p className="kitchen-empty">{error}</p>
        </main>
      )
    }
    if (!ready) {
      return (
        <main className="kitchen-shell">
          <DanceLoader label="Loading kitchen…" />
        </main>
      )
    }
    return <KitchenDisplayPage businessId={kitchenBusinessId} />
  }

  mount(
    <>
      <KitchenRoot />
      <CookieConsent />
    </>,
  )
} else if (receiptOrderId !== null) {
  document.documentElement.classList.add('cm-app')
  applyDarkMode(false)
  mount(<ReceiptPage />)
} else if (rentPayToken !== null) {
  // ── /rent/pay/:token — tenant payment page ──────────────────────────────
  document.documentElement.classList.add('cm-app')
  applyDarkMode(false)
  mount(<RentPayPage token={rentPayToken} />)
} else if (rentMaintenanceToken !== null) {
  // ── /rent/maintenance/:token — tenant maintenance request page ──────────
  document.documentElement.classList.add('cm-app')
  applyDarkMode(false)
  mount(<MaintenanceRequestPage token={rentMaintenanceToken} />)
} else if (rentDashboardRoute) {
  // ── /rent/dashboard — Keycloak-authenticated portfolio dashboard ────────
  applyDarkMode(false)

  const RENT_SESSION_KEY = 'scanny-rent-authenticated'
  const RENT_INTENT_KEY  = 'scanny-rent-login-intent'

  function RentDashboardRoot() {
    type RPhase = 'boot' | 'app' | 'redirecting'
    const [phase, setPhase] = useState<RPhase>('boot')
    const RENT_FORCE_LOGIN_KEY = 'scanny-rent-force-login'
    const AUTH_ERROR_KEY = 'scanny-auth-error'

    // Always init Keycloak first, then either show app or redirect to Keycloak immediately.
    useEffect(() => {
      let cancelled = false
      waitForKeycloak().then((authenticated) => {
        if (cancelled) return
        sessionStorage.removeItem(RENT_INTENT_KEY)
        const forceLogin = sessionStorage.getItem(RENT_FORCE_LOGIN_KEY) === '1'
        if (!forceLogin && authenticated && hasRentManagerSession()) {
          sessionStorage.setItem(RENT_SESSION_KEY, '1')
          setPhase('app')
          return
        }

        sessionStorage.removeItem(RENT_SESSION_KEY)
        sessionStorage.removeItem(RENT_FORCE_LOGIN_KEY)

        // Wrong portal — flash the error on the landing login UI instead of a dedicated denial page.
        if (authenticated && !hasRentManagerSession()) {
          sessionStorage.setItem(
            AUTH_ERROR_KEY,
            isRestaurantAccount()
              ? 'Restaurant accounts can’t open Rent Collection. Sign in with a properties account.'
              : 'This account cannot open Rent Collection. Please sign in with a properties account.',
          )
          window.location.replace('/')
          return
        }

        sessionStorage.setItem(RENT_INTENT_KEY, '1')
        void keycloak.login({
          redirectUri: window.location.origin + '/rent/dashboard',
          ...(forceLogin ? { prompt: 'login' as const } : {}),
        }).catch(() => {
          sessionStorage.removeItem(RENT_INTENT_KEY)
        })
      }).catch(() => {
        if (cancelled) return
        sessionStorage.removeItem(RENT_SESSION_KEY)
        sessionStorage.setItem(RENT_INTENT_KEY, '1')
        void keycloak.login({
          redirectUri: window.location.origin + '/rent/dashboard',
          prompt: 'login',
        }).catch(() => {
          sessionStorage.removeItem(RENT_INTENT_KEY)
        })
      })
      return () => { cancelled = true }
    }, [])

    function handleLogout() {
      setPhase('redirecting')
      sessionStorage.removeItem(RENT_SESSION_KEY)
      sessionStorage.removeItem(RENT_INTENT_KEY)
      sessionStorage.setItem(RENT_FORCE_LOGIN_KEY, '1')
      // Ends the Keycloak SSO session and returns straight to the public landing page.
      void keycloak.logout({
        redirectUri: window.location.origin + '/',
      })
    }

    if (phase === 'boot' || phase === 'redirecting') {
      return (
        <div style={{ minHeight: '100dvh', display: 'grid', placeItems: 'center', background: '#fff', fontFamily: 'Outfit, sans-serif' }}>
          {phase === 'redirecting'
            ? <DanceLoader label="Signing you out…" />
            : <DanceLoader label="Opening Rent Collection…" />
          }
        </div>
      )
    }

    return <RentDashboard onLogout={handleLogout} />
  }
  mount(<RentDashboardRoot />)
} else if (customerRoute) {
  document.documentElement.classList.add('cm-app')
  // Customer UI stays light + white — never inherit merchant dark mode / green-purple tokens.
  applyDarkMode(false)
  const viewport = document.querySelector('meta[name="viewport"]')
  if (viewport) {
    viewport.setAttribute(
      'content',
      'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover',
    )
  }
  mount(<CustomerMenu businessId={customerRoute.businessId} qrToken={customerRoute.qrToken} />)
} else if (ticketingPausedRoute) {
  mount(<TicketingPausedPage title="Ticketing is paused" />)
} else if (eventsRoute) {
  mount(<EventsDiscoveryPage />)
} else if (createEventRoute) {
  applyDarkMode(false)
  mount(
    <>
      <div style={{ minHeight: '100svh', width: '100%', overflow: 'hidden' }}>
        <EventTicketPage onBack={goToLanding} />
      </div>
      <CookieConsent />
    </>,
  )
} else if (ticketViewToken) {
  mount(<TicketViewPage accessToken={ticketViewToken} />)
} else if (ticketTransferToken) {
  mount(<TicketTransferAcceptPage transferToken={ticketTransferToken} />)
} else if (gateScanRoute) {
  const gateParams = new URL(window.location.href).searchParams
  const gatePayload = gateParams.get('p') || gateParams.get('payload')
  const gateEventId = gateParams.get('event') || gateParams.get('eventId')

  mount(
    <>
      <GateScanPage initialPayload={gatePayload} initialEventId={gateEventId} />
      <CookieConsent />
    </>,
  )
} else if (ticketMasterToken) {
  mount(<TicketPurchasePage masterQrToken={ticketMasterToken} />)
} else if (payToken) {
  mount(<QuickPayCustomer qrToken={payToken} />)
} else if (trackNumber) {
  mount(<QuickPayTrack trackingNumber={trackNumber} onBack={goToLanding} />)
} else {
  const SESSION_KEY = 'scanny-merchant-authenticated'
  const LOGIN_INTENT_KEY = 'scanny-merchant-login-intent'
  const PORTAL_PATH = '/portal'
  const LANDING_URI = window.location.origin + '/'
  const MERCHANT_REDIRECT_URI = window.location.origin + PORTAL_PATH

  const App = lazy(() => import('./App'))
  const LandingPage = lazy(() => import('./LandingPage'))

  type Phase = 'boot' | 'landing' | 'app' | 'redirecting'

  function isPortalPath(pathname = window.location.pathname) {
    return /^\/portal\/?$/.test(pathname)
  }

  function needsAuthRestore() {
    return (
      sessionStorage.getItem(SESSION_KEY) === '1' ||
      sessionStorage.getItem(LOGIN_INTENT_KEY) === '1' ||
      isPortalPath()
    )
  }

  function enterPortal() {
    sessionStorage.setItem(SESSION_KEY, '1')
    if (!isPortalPath()) {
      window.history.replaceState({}, '', PORTAL_PATH)
    }
  }

  function leavePortalToLanding() {
    sessionStorage.removeItem(SESSION_KEY)
    sessionStorage.removeItem(LOGIN_INTENT_KEY)
    if (window.location.pathname !== '/') {
      window.history.replaceState({}, '', '/')
    }
  }

  function AuthBootScreen({ mode }: { mode: 'boot' | 'redirecting' }) {
    return (
      <div
        style={{
          minHeight: '100dvh',
          display: 'grid',
          placeItems: 'center',
          background: 'var(--background, #fff)',
          color: 'var(--foreground, #111)',
          fontFamily: 'Outfit, ui-sans-serif, system-ui, sans-serif',
        }}
      >
        {mode === 'redirecting' ? (
          <DanceLoader label="Signing you out…" />
        ) : (
          <DanceLoader label="Opening your portal…" />
        )}
      </div>
    )
  }

  function Root() {
    const [phase, setPhase] = useState<Phase>(() => (needsAuthRestore() ? 'boot' : 'landing'))
    const [authError, setAuthError] = useState<string | null>(() => {
      try {
        const msg = sessionStorage.getItem('scanny-auth-error')
        if (msg) {
          sessionStorage.removeItem('scanny-auth-error')
          return msg
        }
      } catch { /* ignore */ }
      return null
    })
    const [darkMode, setDarkMode] = useState(() => readDarkMode())
    const [marketingSlug, setMarketingSlug] = useState<MarketingSlug | null>(() =>
      slugFromPathname(window.location.pathname),
    )

    // Keep portal in history while signed in — browser Back must not revive the login/landing view.
    useEffect(() => {
      const stayInPortalIfLoggedIn = () => {
        if (sessionStorage.getItem(SESSION_KEY) !== '1') return false
        enterPortal()
        // Re-seal this history slot so Back cannot surface the pre-login landing.
        window.history.pushState({ scannyPortal: 1 }, '', PORTAL_PATH)
        setPhase((prev) => (prev === 'redirecting' ? prev : 'app'))
        return true
      }

      const syncFromHistory = () => {
        setMarketingSlug(slugFromPathname(window.location.pathname))
        if (stayInPortalIfLoggedIn()) return
        if (isPortalPath()) {
          window.history.replaceState({}, '', '/')
        }
        setPhase((prev) => (prev === 'app' || prev === 'boot' ? 'landing' : prev))
      }

      const onPageShow = (e: PageTransitionEvent) => {
        // bfcache restore can flash the pre-login landing; snap back to portal if still signed in.
        if (e.persisted) syncFromHistory()
      }

      window.addEventListener('popstate', syncFromHistory)
      window.addEventListener('pageshow', onPageShow)
      return () => {
        window.removeEventListener('popstate', syncFromHistory)
        window.removeEventListener('pageshow', onPageShow)
      }
    }, [])

    // Extra history entry so the first Back stays inside the portal after login.
    useEffect(() => {
      if (phase !== 'app') return
      if (sessionStorage.getItem(SESSION_KEY) !== '1') return
      enterPortal()
      window.history.pushState({ scannyPortal: 1 }, '', PORTAL_PATH)
    }, [phase])

    // Restore dashboard after intentional login or an existing Keycloak portal session.
    useEffect(() => {
      const hadSession = sessionStorage.getItem(SESSION_KEY) === '1'
      const hadIntent = sessionStorage.getItem(LOGIN_INTENT_KEY) === '1'
      const openedPortalUrl = isPortalPath()
      if (!hadSession && !hadIntent && !openedPortalUrl) {
        setPhase((prev) => (prev === 'boot' ? 'landing' : prev))
        return
      }

      let cancelled = false
      waitForKeycloak()
        .then((authenticated) => {
          if (cancelled) return
          sessionStorage.removeItem(LOGIN_INTENT_KEY)
          if (authenticated && hasPortalSession()) {
            enterPortal()
            setAuthError(null)
            setPhase('app')
            return
          }
          leavePortalToLanding()
          if ((hadIntent || openedPortalUrl) && authenticated && !hasPortalSession()) {
            setAuthError(
              hasRentManagerSession()
                ? 'Property accounts can’t open the restaurant portal. Use a restaurant account, or open Rent Collection instead.'
                : 'This account cannot open the portal. Ask your owner to invite you, or use a merchant account.',
            )
          }
          setPhase('landing')
        })
        .catch(() => {
          if (cancelled) return
          leavePortalToLanding()
          setPhase('landing')
        })

      return () => {
        cancelled = true
      }
    }, [])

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
        setDarkMode((prev: boolean) => {
          const newMode = !prev
          persistDarkMode(newMode)
          return newMode
        })
      }
      window.addEventListener('keydown', handleKeyPress)
      return () => window.removeEventListener('keydown', handleKeyPress)
    }, [])

    useEffect(() => {
      applyDarkMode(darkMode)
    }, [darkMode])

    function startRestaurantLogin() {
      setAuthError(null)
      sessionStorage.setItem(LOGIN_INTENT_KEY, '1')
      keycloak.login({ redirectUri: MERCHANT_REDIRECT_URI, prompt: 'login' }).catch((err) => {
        sessionStorage.removeItem(LOGIN_INTENT_KEY)
        console.error(err)
      })
    }

    function startPropertyLogin() {
      setAuthError(null)
      sessionStorage.removeItem('scanny-auth-error')
      sessionStorage.setItem('scanny-rent-login-intent', '1')
      keycloak.login({
        redirectUri: window.location.origin + '/rent/dashboard',
        prompt: 'login',
      }).catch(() => {
        sessionStorage.removeItem('scanny-rent-login-intent')
      })
    }

    function handleGetStarted() {
      window.scrollTo({ top: 0, behavior: 'smooth' })
      window.dispatchEvent(new Event('koddly:choose-workspace'))
    }

    function handleLogout() {
      setPhase('redirecting')
      leavePortalToLanding()
      clearStaffSession()
      // End SSO and land on the public home page (no intermediate marketing pages).
      void logoutMerchant(LANDING_URI)
    }

    const kcUsername = keycloak.authenticated && keycloak.tokenParsed
      ? (keycloak.tokenParsed.name || keycloak.tokenParsed.preferred_username || keycloak.tokenParsed.email || '')
      : ''

    if (phase === 'boot' || phase === 'redirecting') {
      return <AuthBootScreen mode={phase} />
    }

    // 404 — unknown path, render before the Keycloak boot/landing logic
    if (isUnknownPath) {
      return <NotFoundPage onGoHome={() => { window.location.href = '/' }} />
    }
    if (phase === 'app') {
      return (
        <Suspense fallback={<AuthBootScreen mode="boot" />}>
          <App
            onLogout={handleLogout}
            kcUsername={kcUsername}
          />
        </Suspense>
      )
    }

    if (marketingSlug) {
      return <MarketingLayout slug={marketingSlug} onGetStarted={handleGetStarted} />
    }

    return (
      <>
        {authError ? (
          <div
            role="alert"
            style={{
              position: 'fixed',
              top: 12,
              left: '50%',
              transform: 'translateX(-50%)',
              zIndex: 1000,
              maxWidth: 'min(520px, 92vw)',
              padding: '10px 14px',
              borderRadius: 8,
              background: '#7f1d1d',
              color: '#fff',
              fontSize: 14,
              boxShadow: '0 8px 24px rgba(0,0,0,.25)',
            }}
          >
            {authError}
          </div>
        ) : null}
        <Suspense fallback={null}>
          <LandingPage
            onGetStarted={handleGetStarted}
            onOpenRestaurantPortal={startRestaurantLogin}
            onCreateEventTicket={() => {
              window.location.href = '/events'
            }}
            onOpenRentManager={startPropertyLogin}
          />
        </Suspense>
      </>
    )
  }

  // Start Keycloak in the background — do not block first paint for anonymous visitors.
  // Complete OAuth redirect via check-sso; do not promote ambient SSO into a portal session.
  initKeycloak()
    .then((authenticated) => {
      const hadSession = sessionStorage.getItem(SESSION_KEY) === '1'
      const hadIntent = sessionStorage.getItem(LOGIN_INTENT_KEY) === '1'
      if (authenticated && hasPortalSession() && (hadSession || hadIntent || isPortalPath())) {
        enterPortal()
        return
      }
      if (!hadIntent && !isPortalPath()) {
        sessionStorage.removeItem(SESSION_KEY)
      }
    })
    .catch(() => {
      sessionStorage.removeItem(SESSION_KEY)
      sessionStorage.removeItem(LOGIN_INTENT_KEY)
    })

  mount(
    <>
      <Root />
      <CookieConsent />
    </>,
  )
}
