/**
 * Backend reachability for the LIVE / DOWN badge on every dashboard.
 * Kept free of React so each app binds it with its own copy of React.
 */

export type BackendHealth = 'checking' | 'up' | 'down'

const POLL_MS = 10000

/** True only when the API answers and reports its database as up. */
export async function pingBackend(apiBaseUrl: string, timeoutMs = 5000): Promise<boolean> {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), timeoutMs)
  try {
    const base = apiBaseUrl.replace(/\/$/, '')
    const res = await fetch(`${base}/health/ready`, { cache: 'no-store', signal: ctrl.signal })
    if (!res.ok) return false
    // An SPA fallback page can answer 200 with HTML; only a JSON ok counts.
    const body = (await res.json()) as { ok?: boolean } | null
    return body?.ok === true
  } catch {
    return false
  } finally {
    clearTimeout(timer)
  }
}

let lastKnown: BackendHealth = 'checking'

/** Last observed state, so remounting the badge between tabs does not flash. */
export function lastBackendHealth(): BackendHealth {
  return lastKnown
}

/** Polls the backend and re-checks on connectivity changes. Returns an unsubscribe function. */
export function watchBackendHealth(apiBaseUrl: string, onChange: (state: BackendHealth) => void): () => void {
  let cancelled = false
  let latest = 0
  const check = async () => {
    const run = ++latest
    const ok = navigator.onLine !== false && (await pingBackend(apiBaseUrl))
    if (cancelled || run !== latest) return
    lastKnown = ok ? 'up' : 'down'
    onChange(lastKnown)
  }
  const onNet = () => void check()
  void check()
  const timer = setInterval(onNet, POLL_MS)
  window.addEventListener('online', onNet)
  window.addEventListener('offline', onNet)
  return () => {
    cancelled = true
    clearInterval(timer)
    window.removeEventListener('online', onNet)
    window.removeEventListener('offline', onNet)
  }
}

export const BACKEND_HEALTH_COPY: Record<BackendHealth, { label: string; title: string }> = {
  up: { label: 'LIVE', title: 'Connected to the server' },
  down: { label: 'DOWN', title: 'Cannot reach the server' },
  checking: { label: '…', title: 'Checking connection' },
}
