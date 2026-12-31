import { useEffect, useState } from 'react'
import { BACKEND_HEALTH_COPY, lastBackendHealth, watchBackendHealth } from '@shared/lib/backendHealth'
import '@shared/styles/live-badge.css'
import { API_BASE_URL } from '../api/client'

/** LIVE while the backend answers (and its database is up); DOWN the moment it stops. */
export function LiveBadge() {
  const [state, setState] = useState(lastBackendHealth)
  useEffect(() => watchBackendHealth(API_BASE_URL, setState), [])
  const { label, title } = BACKEND_HEALTH_COPY[state]
  return (
    <span className={`scanny-live-badge scanny-live-badge--${state}`} title={title} role="status">
      {label}
    </span>
  )
}
