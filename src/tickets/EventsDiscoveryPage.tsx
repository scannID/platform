import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  Clock,
  MapPin,
  Plus,
} from 'lucide-react'

import { loadCreatedEvents, type LocalCreatedEvent } from './createdEventsLocal'
import { EVENT_CATEGORIES } from '../EventTicket'
import { PaginationBar } from '../components/PaginationBar'
import { usePageMeta } from '../hooks/usePageMeta'
import { usePagination } from '../hooks/usePagination'

/* =====================================================================
   Events Discovery Page

   � same visual language as the Koddly landing page
   � warm paper background: #efe6d2
   � warm surfaces: #f7f1e3
   � warm ink + subtle brown dividers
   � real events from localStorage
   � real QR codes pointing to each event's purchaseUrl
   � Outfit + Bebas Neue

   CHANGE LOG (this pass):
   � QR codes are no longer laid out inline inside the ticket's text
     content. Each ticket now has a die-cut notch at its bottom-right
     corner (like a real ticket stub), with the QR sitting in that
     notch � visually "outside" the card's content flow, tucked into
     its own corner instead of competing with the copy/buttons.
   ===================================================================== */


/* ---------------------------------------------------------------------
   QR CODE HELPER
   --------------------------------------------------------------------- */

declare global {
  interface Window {
    QRCode?: any
  }
}

let _qrLibPromise: Promise<void> | null = null

function loadQrLib(): Promise<void> {
  if (typeof window !== 'undefined' && window.QRCode) {
    return Promise.resolve()
  }

  if (_qrLibPromise) {
    return _qrLibPromise
  }

  _qrLibPromise = new Promise((resolve, reject) => {
    const s = document.createElement('script')

    s.src =
      'https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js'

    s.async = true

    s.onload = () => resolve()
    s.onerror = () => reject()

    document.head.appendChild(s)
  })

  return _qrLibPromise
}

function QRWidget({
  value,
  size = 40,
  className,
  colorDark = '#26201a',
  colorLight = '#f7f1e3',
}: {
  value: string
  size?: number
  className?: string
  colorDark?: string
  colorLight?: string
}) {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let cancelled = false
    const node = ref.current

    if (!node || !value) return

    loadQrLib()
      .then(() => {
        if (cancelled || !node) return

        node.innerHTML = ''

        new window.QRCode(node, {
          text: value,
          width: size,
          height: size,
          colorDark,
          colorLight,
          correctLevel: window.QRCode.CorrectLevel.H,
        })
      })
      .catch(() => {})

    return () => {
      cancelled = true
    }
  }, [value, size, colorDark, colorLight])

  return (
    <div
      ref={ref}
      className={className}
      aria-label="QR code"
    />
  )
}


/* ---------------------------------------------------------------------
   GRADIENT PALETTE
   --------------------------------------------------------------------- */

const GRADIENTS = [
  'linear-gradient(160deg,#1c2a52 0%, #3a2361 55%, #0d1220 100%)',
  'linear-gradient(160deg,#3a1c2e 0%, #611f39 55%, #120d16 100%)',
  'linear-gradient(160deg,#12312c 0%, #1c5c47 55%, #0c1512 100%)',
  'linear-gradient(160deg,#3a2b12 0%, #5c3b1c 55%, #120c04 100%)',
  'linear-gradient(160deg,#7a2b3a 0%, #2b0f16 55%, #120408 100%)',
  'linear-gradient(160deg,#1f6b5e 0%, #0d2b26 55%, #04120f 100%)',
  'linear-gradient(160deg,#4a2c8a 0%, #150d33 55%, #07041a 100%)',
  'linear-gradient(160deg,#1a3a6b 0%, #0d1e3a 55%, #040a18 100%)',
]

function gradientFor(index: number) {
  return GRADIENTS[index % GRADIENTS.length]
}


/* ---------------------------------------------------------------------
   DATE HELPERS
   --------------------------------------------------------------------- */

function formatDateLabel(iso?: string | null): string | null {
  if (!iso) return null

  try {
    return new Date(iso).toLocaleDateString(undefined, {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    })
  } catch {
    return null
  }
}

function dayMonth(
  iso?: string | null,
): { day: string; month: string } | null {
  if (!iso) return null

  try {
    const d = new Date(iso)

    return {
      day: d.getDate().toString(),
      month: d
        .toLocaleString(undefined, { month: 'short' })
        .toUpperCase(),
    }
  } catch {
    return null
  }
}

function timeFromSnapshot(event: LocalCreatedEvent): string {
  const t = event.formSnapshot?.time

  if (!t) return ''

  try {
    const [h, m] = t.split(':').map(Number)

    const d = new Date()

    d.setHours(h, m)

    return d.toLocaleTimeString(undefined, {
      hour: '2-digit',
      minute: '2-digit',
    })
  } catch {
    return t
  }
}

function resolvePurchaseUrl(ev: LocalCreatedEvent): string {
  return ev.purchaseUrl.startsWith('http')
    ? ev.purchaseUrl
    : `${window.location.origin}${ev.purchaseUrl}`
}


/* ---------------------------------------------------------------------
   CAROUSEL
   --------------------------------------------------------------------- */

function EventCarousel({
  events,
}: {
  events: LocalCreatedEvent[]
}) {
  const [index, setIndex] = useState(0)

  const timerRef =
    useRef<ReturnType<typeof setInterval> | null>(null)

  const count = events.length

  function goTo(i: number) {
    if (!count) return

    setIndex(((i % count) + count) % count)
  }

  useEffect(() => {
    if (!count) return

    if (timerRef.current) {
      clearInterval(timerRef.current)
    }

    timerRef.current = setInterval(() => {
      setIndex((p) => (p + 1) % count)
    }, 5000)

    return () => {
      if (timerRef.current) {
        clearInterval(timerRef.current)
      }
    }
  }, [index, count])

  if (count === 0) {
    return (
      <div
        className="carousel carousel-empty"
        style={{
          display: 'grid',
          placeItems: 'center',
        }}
      >
        <div className="empty-state">
          <div className="empty-state-mark">K</div>

          <p>No events yet.</p>

          <span>
            Create an event to see it appear here.
          </span>
        </div>
      </div>
    )
  }

  return (
    <div className="carousel">
      {/* carousel-frame is the clipped, rounded photo/track layer.
          It has a diagonal notch cut out of its bottom-right corner
          (clip-path), so the ticket-stub sitting behind it shows
          through that corner only � nothing else about the layout
          needs to know about the QR. */}
      <div className="carousel-frame">
        <div
          className="carousel-track"
          style={{
            transform: `translateX(-${index * 100}%)`,
          }}
        >
          {events.map((ev, i) => {
            const bg = ev.formSnapshot?.eventImageUrl
              ? `url(${ev.formSnapshot.eventImageUrl}) center/cover`
              : gradientFor(i)

            const dateLabel = formatDateLabel(ev.eventDate)
            const timeLabel = timeFromSnapshot(ev)
            const slideUrl = resolvePurchaseUrl(ev)

            return (
              <div className="slide" key={ev.eventId}>
                <div
                  className="slide-bg"
                  style={{ background: bg }}
                />

                <div className="slide-tag">
                  <span className="slide-tag-dot" />
                  Trending
                </div>

                <div className="slide-content">
                  <div className="cat">
                    {ev.host || 'Live Event'}
                  </div>

                  <h3>{ev.eventName}</h3>

                  <div className="slide-meta">
                    {dateLabel && (
                      <span>
                        <Calendar className="meta-icon" size={14} aria-hidden="true" />
                        {dateLabel}
                      </span>
                    )}

                    {timeLabel && (
                      <span>
                        <Clock className="meta-icon" size={14} aria-hidden="true" />
                        {timeLabel}
                      </span>
                    )}
                  </div>

                  {ev.location && (
                    <div className="slide-loc">
                      <MapPin size={14} aria-hidden="true" />
                      {ev.location}
                    </div>
                  )}

                  <div className="slide-actions">
                    <a
                      href={ev.purchaseUrl}
                      className="btn btn-ghost-white"
                    >
                      Buy Tickets
                    </a>
                  </div>
                </div>

                {/* QR stub � inside the slide so it's always clipped within the card */}
                <div className="ticket-stub">
                  <div className="ticket-stub-qr">
                    <QRWidget
                      value={slideUrl}
                      size={110}
                      colorDark="#0E1521"
                      colorLight="#ffffff"
                    />
                  </div>
                  <span className="ticket-stub-label">Scan to book</span>
                </div>
              </div>
            )
          })}
        </div>
      </div>

      <div className="carousel-arrows">
        <button
          type="button"
          className="arrow"
          aria-label="Previous"
          onClick={() => goTo(index - 1)}
        >
          <ChevronLeft size={20} aria-hidden="true" />
        </button>

        <button
          type="button"
          className="arrow"
          aria-label="Next"
          onClick={() => goTo(index + 1)}
        >
          <ChevronRight size={20} aria-hidden="true" />
        </button>
      </div>

      <div className="carousel-dots">
        {events.map((ev, i) => (
          <button
            key={ev.eventId}
            type="button"
            aria-label={`Slide ${i + 1}`}
            className={`dot${i === index ? ' active' : ''}`}
            onClick={() => goTo(i)}
          />
        ))}
      </div>
    </div>
  )
}


/* ---------------------------------------------------------------------
   RECENT TICKETS � tickets the customer recently bought / viewed
   Stored by TicketViewPage under 'kodte-recent-tickets' key.
   --------------------------------------------------------------------- */

const RECENT_KEY = 'kodte-recent-tickets'
const MAX_RECENT = 12

type RecentTicket = {
  accessToken: string
  eventName: string
  ticketType: string
  eventDate: string | null
  holderName: string
  viewUrl: string
  savedAt: string
}

export function saveRecentTicket(ticket: RecentTicket) {
  try {
    const all: RecentTicket[] = loadRecentTickets()
    const deduped = all.filter((t) => t.accessToken !== ticket.accessToken)
    const next = [{ ...ticket, savedAt: new Date().toISOString() }, ...deduped].slice(0, MAX_RECENT)
    localStorage.setItem(RECENT_KEY, JSON.stringify(next))
  } catch { /* ignore quota */ }
}

function loadRecentTickets(): RecentTicket[] {
  try {
    const raw = localStorage.getItem(RECENT_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as RecentTicket[]
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}


/* ---------------------------------------------------------------------
   CATEGORIES � sourced from EventTicket so they always stay in sync
   --------------------------------------------------------------------- */

const ALL_TAB = 'All'
const CATEGORIES = [ALL_TAB, ...EVENT_CATEGORIES]


/* ---------------------------------------------------------------------
   PAGE
   --------------------------------------------------------------------- */

export default function EventsDiscoveryPage() {
  usePageMeta({
    title: 'Discover Events',
    description: 'Tickets, venues and experiences — search, book and walk in with a QR code.',
    robots: 'noindex, nofollow',
  })

  const [events, setEvents] = useState<LocalCreatedEvent[]>(() =>
    loadCreatedEvents(),
  )

  const [query, setQuery] = useState('')
  const [activeCategory, setActiveCategory] = useState<string>(ALL_TAB)

  useEffect(() => {
    const refresh = () => setEvents(loadCreatedEvents())
    window.addEventListener('focus', refresh)
    window.addEventListener('kodte-created-events', refresh)
    return () => {
      window.removeEventListener('focus', refresh)
      window.removeEventListener('kodte-created-events', refresh)
    }
  }, [])

  const q = query.trim().toLowerCase()

  const searched = q
    ? events.filter(
        (e) =>
          e.eventName.toLowerCase().includes(q) ||
          (e.location ?? '').toLowerCase().includes(q) ||
          (e.host ?? '').toLowerCase().includes(q),
      )
    : events

  // Category filter � read from formSnapshot.category
  const categoryFiltered =
    activeCategory === ALL_TAB
      ? searched
      : searched.filter(
          (e) => e.formSnapshot?.category === activeCategory,
        )

  // Carousel + list-col show top 2 of category-filtered
  const carouselEvents = categoryFiltered.slice(0, 2)
  const listEvents = categoryFiltered.slice(0, 2)

  // Explore grid shows everything beyond the top 2
  const exploreAll = useMemo(() => categoryFiltered.slice(2), [categoryFiltered])
  const explorePg = usePagination(exploreAll, {
    initialPageSize: 10,
    resetKey: `${activeCategory}:${q}`,
  })

  // Recently viewed tickets from localStorage (saved by TicketViewPage)
  const recentTickets = loadRecentTickets()

  return (
    <div className="koddly-page">
      <style>{STYLES}</style>

      {/* ============================================================
          HERO
          ============================================================ */}

      <div className="hero">
        <div className="nav-row">
          <div className="logo">
            <img
              src="/koddlylogo3.png"
              alt=""
              className="logo-icon"
            />

            <span className="logo-word">
              koddly
            </span>
          </div>

          <div className="nav-actions">
            <a
              href="/create-event"
              className="btn btn-outline"
            >
              Create Event
              <Plus className="upload-icon" size={16} aria-hidden="true" />
            </a>
          </div>
        </div>

        <div className="hero-stage">
          <div className="hero-copy">
            <div className="eyebrow">
              Discover
            </div>

            <h1>
              Find what's
              <br />
              happening often.
            </h1>

            <p>
              Tickets, venues and experiences 
            </p>
          </div>

          <label className="search-bar" htmlFor="events-search-input">
            <div className="search-field">
              <div className="label">
                Search events
              </div>

              <input
                id="events-search-input"
                className="search-input"
                type="search"
                value={query}
                onChange={(e) =>
                  setQuery(e.target.value)
                }
                placeholder="Event name, location"
                aria-label="Search events"
              />
            </div>
          </label>
        </div>
      </div>


      {/* ============================================================
          TRENDING
          ============================================================ */}

      <div className="section first-section">
        <div className="section-rule" />

        <div className="section-head">
          <div>
            <div className="section-kicker">
              What's happening
            </div>

            <h2>
              Get a glimpse of events
              <br className="desktop-break" />
              trending now
            </h2>

            <p>
              Handpicked and heating up across the
              country this week.
            </p>
          </div>
        </div>

        <div className="trending-grid">
          <EventCarousel events={carouselEvents} />

          <div className="list-col">
            {listEvents.length === 0 ? (
              <div className="empty-list">
                <p>
                  No events yet.
                </p>

                <a href="/create-event">
                  Create one →
                </a>
              </div>
            ) : (
              listEvents.map((ev, i) => {
                const dateLabel =
                  formatDateLabel(ev.eventDate)

                const timeLabel =
                  timeFromSnapshot(ev)

                const purchaseUrl = resolvePurchaseUrl(ev)

                return (
                  <div
                    className="list-card"
                    key={ev.eventId}
                  >
                    <div
                      className="list-thumb"
                      style={{
                        background:
                          gradientFor(i),
                      }}
                    >
                      {ev.formSnapshot
                        ?.eventImageUrl && (
                        <img
                          src={
                            ev.formSnapshot
                              .eventImageUrl
                          }
                          alt=""
                        />
                      )}

                      <div className="num">
                        0{i + 1}
                      </div>
                    </div>

                    <div className="list-body">
                      <div className="list-date">
                        {dateLabel && (
                          <span>
                            {dateLabel}
                          </span>
                        )}

                        {timeLabel && (
                          <>
                            <span className="date-divider">
                              /
                            </span>

                            <span className="time">
                              {timeLabel}
                            </span>
                          </>
                        )}
                      </div>

                      <h4>{ev.eventName}</h4>

                      {ev.location && (
                        <div className="list-loc">
                          {ev.location}
                        </div>
                      )}

                      {ev.host && (
                        <div className="list-desc">
                          By {ev.host}
                        </div>
                      )}

                      <div className="list-actions">
                        <a
                          href={ev.purchaseUrl}
                          className="btn btn-solid btn-sm"
                        >
                          Buy Ticket
                        </a>
                        <div className="list-qr-wrap">
                          <QRWidget
                            value={purchaseUrl}
                            size={120}
                            colorDark="#0E1521"
                            colorLight="#ffffff"
                          />
                        </div>
                      </div>
                    </div>

                    {/* removed floating badge */}
                  </div>
                )
              })
            )}
          </div>
        </div>
      </div>


      {/* ============================================================
          EXPLORE MORE
          ============================================================ */}

      <div className="section explore-section">
        <div className="section-rule" />

        <div className="section-head">
          <div>
            <div className="section-kicker">
              Find your thing
            </div>

            <h2>
              Explore More
            </h2>

            <p>
              Explore more events on Koddly by searching
              with categories below.
            </p>
          </div>

        </div>

        <div className="filter-row">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              className={`chip${
                activeCategory === cat
                  ? ' active'
                  : ''
              }`}
              onClick={() =>
                setActiveCategory(cat)
              }
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="explore-grid">
          {exploreAll.length === 0 ? (
            <div className="explore-empty">
              Create more events to fill this section.
            </div>
          ) : (
            explorePg.pageItems.map((ev, i) => {
              const dm = dayMonth(ev.eventDate)

              const timeLabel =
                timeFromSnapshot(ev)

              const purchaseUrl = resolvePurchaseUrl(ev)

              return (
                <div
                  className="grid-card"
                  key={ev.eventId}
                >
                  <div
                    className="grid-thumb"
                    style={{
                      background:
                        gradientFor((explorePg.page - 1) * explorePg.pageSize + i + 4),
                    }}
                  >
                    {ev.formSnapshot
                      ?.eventImageUrl && (
                      <img
                        src={
                          ev.formSnapshot
                            .eventImageUrl
                        }
                        alt=""
                      />
                    )}

                    {dm && (
                      <div className="date-badge">
                        <div className="d">
                          {dm.day}
                        </div>

                        <div className="m">
                          {dm.month}
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="grid-body">
                    {ev.location && (
                      <div className="grid-loc">
                        <MapPin size={13} aria-hidden="true" />
                        {ev.location}
                      </div>
                    )}

                    <h4>{ev.eventName}</h4>

                    {timeLabel && (
                      <div className="grid-time">
                        <Clock size={13} aria-hidden="true" />
                        {timeLabel}
                      </div>
                    )}

                    {ev.host && (
                      <div className="grid-desc">
                        Hosted by {ev.host}
                      </div>
                    )}

                    <div className="grid-foot">
                      <a
                        href={ev.purchaseUrl}
                        className="btn btn-solid btn-sm"
                      >
                        Buy Ticket
                      </a>
                      <div className="grid-qr-inline">
                        <QRWidget
                          value={purchaseUrl}
                          size={140}
                          colorDark="#0E1521"
                          colorLight="#ffffff"
                        />
                      </div>
                    </div>
                  </div>

                  {/* no floating badge */}
                </div>
              )
            })
          )}
        </div>
        {exploreAll.length > 0 ? (
          <PaginationBar pagination={explorePg} hideWhenEmpty={false} />
        ) : null}
      </div>


      {/* ============================================================
          RECENTLY VIEWED TICKETS
          ============================================================ */}

      {recentTickets.length > 0 && (
        <div className="section recent-section">
          <div className="section-rule" />
          <div className="section-head">
            <div>
              <div className="section-kicker">Your tickets</div>
              <h2>Recently Viewed</h2>
              <p>Tickets you've opened on this device.</p>
            </div>
          </div>

          <div className="recent-scroll">
            {recentTickets.map((t) => {
              const dateLabel = formatDateLabel(t.eventDate)
              return (
                <a
                  key={t.accessToken}
                  href={t.viewUrl}
                  className="recent-card"
                  aria-label={`View ticket: ${t.eventName}`}
                >
                  <div className="recent-card-type">{t.ticketType}</div>
                  <div className="recent-card-name">{t.eventName}</div>
                  {t.holderName && (
                    <div className="recent-card-holder">{t.holderName}</div>
                  )}
                  {dateLabel && (
                    <div className="recent-card-date">{dateLabel}</div>
                  )}
                  <div className="recent-card-cta">View ticket →</div>
                </a>
              )
            })}
          </div>
        </div>
      )}


      {/* ============================================================
          FOOTER
          ============================================================ */}

      <footer>
        <div className="footer-rule" />

        <div className="footer-inner">
          <div className="footer-brand">
            koddly<span>.</span>
          </div>

          <div>
            © {new Date().getFullYear()} Koddly.
            All events, all in one place.
          </div>
        </div>
      </footer>
    </div>
  )
}


/* =====================================================================
   STYLES
   ===================================================================== */

const STYLES = `
@import url('https://fonts.googleapis.com/css2?family=Bebas+Neue&family=Outfit:wght@400;500;600;700;800&display=swap');


/* ---------------------------------------------------------------------
   DESIGN TOKENS
   --------------------------------------------------------------------- */

.koddly-page {
  --ink: #26201a;
  --ink-soft: #6b5e4e;

  /* Landing page paper */
  --paper: #efe6d2;

  /* Landing page light surface */
  --white: #f7f1e3;

  /* Warm landing-page divider */
  --line: rgba(38, 32, 26, 0.14);

  --line-strong: rgba(38, 32, 26, 0.22);

  --blue: #1B5FE0;
  --blue-deep: #123E96;

  --amber: #F2A93B;

  --card-shadow:
    0 10px 30px rgba(38, 32, 26, 0.07);

  --soft-shadow:
    0 4px 16px rgba(38, 32, 26, 0.055);

  font-family:
    'Outfit',
    'Inter',
    sans-serif;

  background: var(--paper);

  color: var(--ink);

  min-height: 100vh;

  -webkit-font-smoothing: antialiased;
}


/* ---------------------------------------------------------------------
   RESET
   --------------------------------------------------------------------- */

.koddly-page *,
.koddly-page *::before,
.koddly-page *::after {
  box-sizing: border-box;
}

.koddly-page h1,
.koddly-page h2,
.koddly-page h3 {
  font-family: 'Bebas Neue', sans-serif;
  letter-spacing: 0.5px;
  line-height: 1;
  margin: 0;
}

.koddly-page a {
  text-decoration: none;
  color: inherit;
}

.koddly-page button {
  font-family: inherit;
  cursor: pointer;
  border: none;
  background: none;
}

.koddly-page img {
  display: block;
  max-width: 100%;
}


/* ---------------------------------------------------------------------
   HERO
   --------------------------------------------------------------------- */

.koddly-page .hero {
  position: relative;

  min-height: 560px;

  background:
    linear-gradient(
      180deg,
      rgba(6,10,20,0.5) 0%,
      rgba(6,10,20,0.28) 42%,
      rgba(6,10,20,0.88) 100%
    ),
    linear-gradient(
      105deg,
      rgba(38,32,26,0.72) 0%,
      rgba(38,32,26,0.35) 48%,
      rgba(38,32,26,0.12) 100%
    ),
    url('/hero-bg.jpg')
      center / cover no-repeat;

  color: #fff;

  overflow: hidden;

  padding-bottom: 60px;
}

.koddly-page .hero::after {
  content: "";

  position: absolute;

  inset: 0;

  background-image:
    repeating-linear-gradient(
      115deg,
      rgba(255,255,255,0.03) 0 2px,
      transparent 2px 60px
    );

  pointer-events: none;
}


/* ---------------------------------------------------------------------
   NAV
   --------------------------------------------------------------------- */

.koddly-page .nav-row {
  display: flex;

  align-items: center;

  justify-content: space-between;

  max-width: 1240px;

  margin: 0 auto;

  padding: 26px 24px 0;

  position: relative;

  z-index: 3;
}

.koddly-page .logo {
  display: flex;

  align-items: center;

  gap: 10px;
}

.koddly-page .logo-icon {
  width: 32px;

  height: 32px;

  object-fit: contain;

  display: block;

  flex-shrink: 0;
}

.koddly-page .logo-word {
  font-family: 'Outfit', sans-serif;

  font-size: 26px;

  font-weight: 800;

  letter-spacing: -0.02em;

  text-transform: lowercase;
}

.koddly-page .logo-word span {
  color: var(--amber);
}

.koddly-page .nav-actions {
  display: flex;

  gap: 12px;

  align-items: center;
}


/* ---------------------------------------------------------------------
   BUTTONS
   --------------------------------------------------------------------- */

.koddly-page .btn {
  display: inline-flex;

  align-items: center;

  justify-content: center;

  gap: 8px;

  padding: 11px 20px;

  border-radius: 9px;

  font-size: 14px;

  font-weight: 600;

  border: 1px solid transparent;

  transition:
    transform .15s ease,
    background .15s ease,
    box-shadow .15s ease,
    border-color .15s ease;

  white-space: nowrap;
}

.koddly-page .btn:hover {
  transform: translateY(-1px);
}

.koddly-page .btn-outline {
  background: rgba(255,255,255,0.08);

  border-color: rgba(255,255,255,0.35);

  color: #fff;

  backdrop-filter: blur(6px);
}

.koddly-page .btn-outline:hover {
  background: rgba(255,255,255,0.16);
}

.koddly-page .upload-icon {
  flex-shrink: 0;
}

.koddly-page .btn-solid {
  background: var(--blue);

  color: #fff;
}

.koddly-page .btn-solid:hover {
  background: var(--blue-deep);

  box-shadow:
    0 8px 20px rgba(27,95,224,0.25);
}

.koddly-page .btn-ghost-white {
  background: #fff;

  color: var(--ink);
}

.koddly-page .btn-ghost-white:hover {
  box-shadow:
    0 8px 20px rgba(0,0,0,0.15);
}

.koddly-page .btn-light {
  background: var(--white);

  border-color: var(--line);

  color: var(--ink);

  box-shadow:
    0 2px 6px rgba(38,32,26,0.025);
}

.koddly-page .btn-light:hover {
  background: #fbf5e9;

  border-color: var(--line-strong);
}

.koddly-page .btn-sm {
  padding: 8px 14px;

  font-size: 12.5px;

  border-radius: 7px;
}


/* ---------------------------------------------------------------------
   HERO STAGE
   --------------------------------------------------------------------- */

.koddly-page .hero-stage {
  max-width: 1240px;

  margin: 70px auto 0;

  padding: 0 24px;

  position: relative;

  z-index: 3;
}

.koddly-page .hero-copy {
  max-width: 600px;

  margin-bottom: 34px;
}

.koddly-page .eyebrow {
  display: inline-flex;

  align-items: center;

  gap: 8px;

  font-size: 12px;

  font-weight: 700;

  letter-spacing: 1.8px;

  text-transform: uppercase;

  color: var(--amber);

  margin-bottom: 14px;
}

.koddly-page .eyebrow::before {
  content: "";

  width: 22px;

  height: 2px;

  background: var(--amber);

  display: inline-block;
}

.koddly-page .hero-copy h1 {
  font-size: 56px;

  margin: 0 0 14px;
}

.koddly-page .hero-copy p {
  font-size: 16px;

  color: rgba(255,255,255,0.78);

  line-height: 1.55;

  font-family: 'Outfit', sans-serif;

  max-width: 570px;

  margin: 0;
}


/* ---------------------------------------------------------------------
   SEARCH
   --------------------------------------------------------------------- */

.koddly-page .search-bar {
  background: rgba(255,255,255,0.94);

  border-radius: 14px;

  max-width: 920px;

  padding: 6px;

  display: flex;

  align-items: center;

  box-shadow:
    0 10px 30px rgba(0,0,0,0.12);
}

.koddly-page .search-field {
  flex: 1;

  padding: 10px 18px;
}

.koddly-page .search-field .label {
  font-weight: 700;

  font-size: 13px;

  color: var(--ink-soft);

  margin-bottom: 4px;
}

.koddly-page .search-input {
  width: 100%;

  border: none;

  outline: none;

  background: transparent;

  font-family: 'Outfit', sans-serif;

  font-size: 15px;

  font-weight: 600;

  color: var(--ink);
}

.koddly-page .search-input::placeholder {
  color: var(--ink-soft);

  font-weight: 400;
}

.koddly-page .search-go {
  background: var(--blue);

  color: #fff;

  padding: 14px 26px;

  border-radius: 10px;

  font-weight: 700;

  font-size: 14px;

  display: flex;

  align-items: center;

  gap: 8px;

  margin: 0 4px;

  flex-shrink: 0;

  transition:
    background .15s ease,
    transform .15s ease;
}

.koddly-page .search-go:hover {
  background: var(--blue-deep);

  transform: translateY(-1px);
}

.koddly-page .search-go span {
  font-size: 18px;

  line-height: 1;
}


/* ---------------------------------------------------------------------
   SECTIONS
   --------------------------------------------------------------------- */

.koddly-page .section {
  max-width: 1240px;

  margin: 0 auto;

  padding:
    70px 24px
    10px;
}

.koddly-page .section-rule {
  width: 100%;

  height: 1px;

  background:
    linear-gradient(
      90deg,
      transparent 0%,
      var(--line) 8%,
      var(--line) 92%,
      transparent 100%
    );

  margin-bottom: 48px;
}

.koddly-page .section-head {
  display: flex;

  align-items: flex-end;

  justify-content: space-between;

  margin-bottom: 32px;

  gap: 20px;

  flex-wrap: wrap;
}

.koddly-page .section-kicker {
  font-size: 11px;

  font-weight: 800;

  letter-spacing: 1.7px;

  text-transform: uppercase;

  color: var(--blue);

  margin-bottom: 8px;
}

.koddly-page .section-head h2 {
  font-size: 38px;

  color: var(--ink);
}

.koddly-page .section-head p {
  color: var(--ink-soft);

  font-size: 14px;

  margin: 8px 0 0;

  line-height: 1.5;
}


/* ---------------------------------------------------------------------
   TRENDING GRID
   --------------------------------------------------------------------- */

.koddly-page .trending-grid {
  display: grid;

  grid-template-columns:
    1.55fr 1fr;

  gap: 24px;

  align-items: stretch;

  position: relative;
}


/* ---------------------------------------------------------------------
   CAROUSEL

   Structure: .carousel (unclipped, position:relative) contains
   .carousel-frame (the clipped, rounded photo+track layer, with a
   diagonal notch cut out of its bottom-right corner) and the
   .ticket-stub, which sits at that exact corner. Because the frame
   has a literal hole there, the stub reads as tucked in behind the
   ticket rather than laid over the top of it.
   --------------------------------------------------------------------- */

.koddly-page .carousel {
  position: relative;

  min-height: 420px;
}

.koddly-page .carousel-frame {
  position: relative;

  height: 100%;

  min-height: 420px;

  border-radius: 20px;

  overflow: hidden;

  box-shadow: var(--card-shadow);

  background: #111;
}

.koddly-page .carousel-empty {
  border-radius: 20px;

  background: var(--white);

  border: 1px solid var(--line);
}

.koddly-page .carousel-track {
  display: flex;

  height: 100%;

  transition:
    transform .55s
    cubic-bezier(.65,0,.35,1);
}

.koddly-page .slide {
  min-width: 100%;

  position: relative;

  display: flex;

  flex-direction: column;

  justify-content: flex-end;

  padding: 28px;

  color: #fff;

  min-height: 420px;
}

.koddly-page .slide-bg {
  position: absolute;

  inset: 0;

  z-index: 0;
}

.koddly-page .slide-bg::after {
  content: "";

  position: absolute;

  inset: 0;

  background:
    linear-gradient(
      180deg,
      rgba(10,12,20,0.05) 20%,
      rgba(8,10,16,0.92) 92%
    );
}

.koddly-page .slide-tag {
  position: absolute;

  top: 24px;

  left: 24px;

  z-index: 2;

  background: var(--white);

  color: var(--ink);

  font-size: 11.5px;

  font-weight: 800;

  letter-spacing: 1px;

  padding: 6px 12px;

  border-radius: 999px;

  display: flex;

  align-items: center;

  gap: 6px;
}

.koddly-page .slide-tag-dot {
  width: 7px;

  height: 7px;

  border-radius: 50%;

  background: var(--blue);

  display: block;
}

.koddly-page .slide-content {
  position: relative;

  z-index: 2;

  padding-right: 140px;
}

.koddly-page .slide-content .cat {
  font-size: 13px;

  font-weight: 700;

  color: var(--amber);

  text-transform: uppercase;

  letter-spacing: 1px;

  margin-bottom: 10px;
}

.koddly-page .slide-content h3 {
  font-size: 34px;

  margin: 0 0 10px;

  max-width: 80%;
}

.koddly-page .slide-meta {
  display: flex;

  gap: 18px;

  font-size: 13.5px;

  color: rgba(255,255,255,0.85);

  margin-bottom: 18px;

  flex-wrap: wrap;
}

.koddly-page .slide-meta span {
  display: flex;

  align-items: center;

  gap: 6px;
}

.koddly-page .meta-icon {
  opacity: 0.75;
}

.koddly-page .slide-loc {
  font-size: 14px;

  color: #8FB6FF;

  margin-bottom: 20px;

  font-weight: 600;

  display: flex;

  align-items: center;

  gap: 6px;
}

.koddly-page .slide-loc svg {
  flex-shrink: 0;
}

.koddly-page .slide-actions {
  display: flex;

  align-items: center;

  gap: 16px;

  flex-wrap: wrap;
}

.koddly-page .ticket-stub {
  position: absolute;

  right: 20px;

  bottom: 24px;

  z-index: 5;

  width: 130px;

  display: flex;

  flex-direction: column;

  align-items: center;

  gap: 6px;

  padding: 10px 10px 8px;

  background: #fff;

  border-radius: 14px;

  box-shadow:
    0 8px 24px rgba(0,0,0,0.32),
    0 2px 6px rgba(0,0,0,0.18);
}

.koddly-page .ticket-stub-qr {
  width: 110px;

  height: 110px;

  border-radius: 6px;

  overflow: hidden;

  background: #fff;
}

.koddly-page .ticket-stub-qr canvas,
.koddly-page .ticket-stub-qr img {
  width: 110px !important;

  height: 110px !important;

  display: block;
}

.koddly-page .ticket-stub-label {
  font-size: 9px;

  font-weight: 800;

  letter-spacing: 0.14em;

  text-transform: uppercase;

  color: #6b7280;

  white-space: nowrap;
}


/* ---------------------------------------------------------------------
   CAROUSEL CONTROLS
   --------------------------------------------------------------------- */

.koddly-page .carousel-dots {
  position: absolute;

  bottom: 34px;

  right: 34px;

  z-index: 3;

  display: flex;

  gap: 8px;
}

.koddly-page .dot {
  width: 8px;

  height: 8px;

  border-radius: 50%;

  background: rgba(255,255,255,0.4);

  transition: all .2s ease;

  padding: 0;
}

.koddly-page .dot.active {
  width: 24px;

  background: #fff;
}

.koddly-page .carousel-arrows {
  position: absolute;

  top: 50%;

  left: 0;

  right: 0;

  display: flex;

  justify-content: space-between;

  padding: 0 16px;

  transform: translateY(-50%);

  z-index: 3;
}

.koddly-page .arrow {
  width: 38px;

  height: 38px;

  border-radius: 50%;

  background: rgba(255,255,255,0.15);

  border: 1px solid rgba(255,255,255,0.4);

  color: #fff;

  display: flex;

  align-items: center;

  justify-content: center;

  backdrop-filter: blur(4px);

  font-size: 22px;

  line-height: 1;

  transition:
    background .15s ease,
    transform .15s ease;
}

.koddly-page .arrow:hover {
  background: rgba(255,255,255,0.3);

  transform: scale(1.05);
}


/* ---------------------------------------------------------------------
   LIST CARDS
   --------------------------------------------------------------------- */

.koddly-page .list-col {
  display: flex;

  flex-direction: column;

  gap: 16px;
}

.koddly-page .list-card {
  position: relative;

  background: var(--white);

  border: 1px solid var(--line);

  border-radius: 16px;

  padding: 18px;

  display: flex;

  gap: 16px;

  min-height: 160px;

  box-shadow: var(--soft-shadow);

  transition:
    transform .18s ease,
    box-shadow .18s ease,
    border-color .18s ease;
}

.koddly-page .list-card:hover {
  transform: translateY(-2px);

  border-color: var(--line-strong);

  box-shadow: var(--card-shadow);
}

.koddly-page .list-thumb {
  width: 120px;

  min-height: 140px;

  border-radius: 11px;

  flex-shrink: 0;

  position: relative;

  overflow: hidden;
}

.koddly-page .list-thumb img {
  width: 100%;

  height: 100%;

  object-fit: cover;

  position: absolute;

  inset: 0;
}

.koddly-page .list-thumb .num {
  position: absolute;

  top: 6px;

  left: 6px;

  background: rgba(0,0,0,0.55);

  color: #fff;

  font-size: 10px;

  font-weight: 800;

  padding: 2px 6px;

  border-radius: 5px;

  z-index: 1;
}

.koddly-page .list-body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.koddly-page .list-date {
  display: flex;

  align-items: center;

  gap: 7px;

  font-size: 11.5px;

  color: var(--ink-soft);

  font-weight: 600;

  margin-bottom: 5px;

  flex-wrap: wrap;
}

.koddly-page .date-divider {
  opacity: 0.4;
}

.koddly-page .list-date .time {
  color: var(--blue);
}

.koddly-page .list-body h4 {
  font-size: 15px;

  font-weight: 800;

  margin: 0 0 3px;

  line-height: 1.25;

  font-family: 'Outfit', sans-serif;
}

.koddly-page .list-loc {
  font-size: 12px;

  color: var(--blue);

  font-weight: 600;

  margin-bottom: 5px;
}

.koddly-page .list-desc {
  font-size: 12px;

  color: var(--ink-soft);

  line-height: 1.4;

  margin-bottom: 10px;

  display: -webkit-box;

  -webkit-line-clamp: 2;

  -webkit-box-orient: vertical;

  overflow: hidden;
}

.koddly-page .list-actions {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: auto;
  padding-top: 10px;
  justify-content: space-between;
}

.koddly-page .list-qr-wrap {
  width: 128px;
  height: 128px;
  flex-shrink: 0;
  border: 1px solid var(--line);
  border-radius: 10px;
  overflow: hidden;
  background: #fff;
  padding: 4px;
  margin-left: auto;
}

.koddly-page .list-qr-wrap canvas,
.koddly-page .list-qr-wrap img {
  width: 120px !important;
  height: 120px !important;
  display: block;
}


/* ---------------------------------------------------------------------
   QR
   --------------------------------------------------------------------- */

.koddly-page .qr-mini {
  width: 72px !important;
  height: 72px !important;
  border-radius: 8px;
  overflow: hidden;
  flex-shrink: 0;
}

.koddly-page .qr-mini canvas,
.koddly-page .qr-mini img {
  width: 72px !important;
  height: 72px !important;
  display: block;
}


/* ---------------------------------------------------------------------
   EMPTY STATES
   --------------------------------------------------------------------- */

.koddly-page .empty-state {
  text-align: center;

  color: var(--ink-soft);
}

.koddly-page .empty-state-mark {
  width: 42px;

  height: 42px;

  border: 1px solid var(--line-strong);

  border-radius: 50%;

  display: grid;

  place-items: center;

  margin: 0 auto 12px;

  font-family: 'Bebas Neue';

  font-size: 22px;

  color: var(--ink);
}

.koddly-page .empty-state p {
  margin: 0 0 4px;

  color: var(--ink);

  font-weight: 700;
}

.koddly-page .empty-state span {
  font-size: 13px;
}

.koddly-page .empty-list {
  padding: 30px;

  background: var(--white);

  border: 1px solid var(--line);

  border-radius: 16px;

  color: var(--ink-soft);
}

.koddly-page .empty-list p {
  margin: 0 0 8px;

  color: var(--ink);

  font-weight: 700;
}

.koddly-page .empty-list a {
  color: var(--blue);

  font-weight: 600;

  font-size: 13px;
}


/* ---------------------------------------------------------------------
   CATEGORY CHIPS
   --------------------------------------------------------------------- */

.koddly-page .filter-row {
  display: flex;

  gap: 9px;

  flex-wrap: wrap;

  margin: 26px 0 34px;
}

.koddly-page .chip {
  padding: 9px 16px;

  border-radius: 999px;

  border: 1px solid var(--line);

  background: var(--white);

  font-size: 12.5px;

  font-weight: 600;

  color: var(--ink-soft);

  transition:
    all .15s ease;
}

.koddly-page .chip.active {
  background: var(--ink);

  border-color: var(--ink);

  color: var(--white);
}

.koddly-page .chip:hover:not(.active) {
  border-color: var(--line-strong);

  color: var(--ink);

  background: #fbf5e9;
}


/* ---------------------------------------------------------------------
   EXPLORE GRID
   --------------------------------------------------------------------- */

.koddly-page .explore-grid {
  display: grid;

  grid-template-columns:
    repeat(4, 1fr);

  gap: 22px;
}

.koddly-page .grid-card {
  position: relative;

  background: var(--white);

  border: 1px solid var(--line);

  border-radius: 16px;

  overflow: hidden;

  box-shadow: var(--soft-shadow);

  display: flex;

  flex-direction: column;

  transition:
    transform .18s ease,
    box-shadow .18s ease,
    border-color .18s ease;
}

.koddly-page .grid-card:hover {
  transform: translateY(-3px);

  border-color: var(--line-strong);

  box-shadow: var(--card-shadow);
}

.koddly-page .grid-thumb {
  height: 180px;

  position: relative;

  overflow: hidden;
}

.koddly-page .grid-thumb img {
  width: 100%;

  height: 100%;

  object-fit: cover;

  position: absolute;

  inset: 0;
}

.koddly-page .grid-thumb::after {
  content: "";

  position: absolute;

  inset: 0;

  pointer-events: none;

  background:
    linear-gradient(
      180deg,
      transparent 55%,
      rgba(0,0,0,0.12)
    );
}

.koddly-page .grid-thumb .date-badge {
  position: absolute;

  top: 12px;

  left: 12px;

  z-index: 2;

  background: var(--white);

  border-radius: 9px;

  padding: 6px 10px;

  text-align: center;

  box-shadow:
    0 4px 10px rgba(38,32,26,0.12);
}

.koddly-page .date-badge .d {
  font-family: 'Bebas Neue';

  font-size: 18px;

  line-height: 1;

  color: var(--ink);
}

.koddly-page .date-badge .m {
  font-size: 9px;

  font-weight: 800;

  letter-spacing: 0.5px;

  color: var(--ink-soft);
}

.koddly-page .grid-body {
  padding: 18px;

  display: flex;

  flex-direction: column;

  gap: 8px;

  flex: 1;
}

.koddly-page .grid-loc {
  display: flex;

  align-items: center;

  gap: 5px;

  font-size: 12px;

  color: var(--blue);

  font-weight: 600;
}

.koddly-page .grid-body h4 {
  font-size: 18px;

  margin: 0;

  line-height: 1.15;

  font-weight: 800;

  font-family: 'Outfit', sans-serif;

  color: var(--ink);
}

.koddly-page .grid-time {
  display: flex;

  align-items: center;

  gap: 5px;

  font-size: 12px;

  color: var(--ink-soft);

  font-weight: 600;
}

.koddly-page .grid-desc {
  font-size: 12.5px;

  color: var(--ink-soft);

  line-height: 1.5;

  display: -webkit-box;

  -webkit-line-clamp: 2;

  -webkit-box-orient: vertical;

  overflow: hidden;
}

.koddly-page .grid-foot {
  margin-top: auto;

  display: flex;

  align-items: center;

  justify-content: space-between;

  gap: 10px;

  padding-top: 12px;

  border-top: 1px dashed var(--line);
}

.koddly-page .grid-qr-inline {
  width: 140px;
  height: 140px;
  flex-shrink: 0;
  border-radius: 8px;
  overflow: hidden;
  background: #fff;
  border: 1px solid var(--line);
}

.koddly-page .grid-qr-inline canvas,
.koddly-page .grid-qr-inline img {
  width: 140px !important;
  height: 140px !important;
  display: block;
}


/* ---------------------------------------------------------------------
   FOOTER
   --------------------------------------------------------------------- */

.koddly-page footer {
  margin-top: 80px;

  padding:
    0 24px
    40px;

  color: var(--ink-soft);

  font-size: 12.5px;
}

.koddly-page .footer-rule {
  max-width: 1192px;

  height: 1px;

  margin:
    0 auto
    28px;

  background:
    linear-gradient(
      90deg,
      transparent,
      var(--line),
      transparent
    );
}

.koddly-page .footer-inner {
  max-width: 1192px;

  margin: 0 auto;

  display: flex;

  align-items: center;

  justify-content: space-between;

  gap: 20px;
}

.koddly-page .footer-brand {
  font-size: 18px;

  font-weight: 800;

  color: var(--ink);

  letter-spacing: -0.02em;
}

.koddly-page .footer-brand span {
  color: var(--amber);
}


/* ---------------------------------------------------------------------
   RESPONSIVE
   --------------------------------------------------------------------- */

@media (max-width: 980px) {
  .koddly-page .trending-grid {
    grid-template-columns: 1fr;
  }

  .koddly-page .explore-grid {
    grid-template-columns:
      repeat(2, 1fr);
  }

  .koddly-page .hero-copy h1 {
    font-size: 46px;
  }

  .koddly-page .nav-row {
    flex-wrap: wrap;

    gap: 12px;
  }
}


@media (max-width: 640px) {
  .koddly-page .hero {
    min-height: 600px;

    padding-bottom: 45px;
  }

  .koddly-page .nav-row {
    padding-left: 18px;

    padding-right: 18px;
  }

  .koddly-page .hero-stage {
    margin-top: 58px;

    padding-left: 18px;

    padding-right: 18px;
  }

  .koddly-page .hero-copy h1 {
    font-size: 40px;
  }

  .koddly-page .hero-copy p {
    font-size: 14px;
  }

  .koddly-page .search-bar {
    flex-direction: column;

    align-items: stretch;

    padding: 8px;
  }

  .koddly-page .search-field {
    padding:
      10px 12px
      12px;
  }

  .koddly-page .search-go {
    justify-content: center;

    margin: 0;

    width: 100%;
  }

  .koddly-page .section {
    padding:
      52px 18px
      8px;
  }

  .koddly-page .section-rule {
    margin-bottom: 36px;
  }

  .koddly-page .section-head h2 {
    font-size: 32px;
  }

  .koddly-page .desktop-break {
    display: none;
  }

  .koddly-page .trending-grid {
    gap: 18px;
  }

  .koddly-page .carousel,
  .koddly-page .carousel-frame,
  .koddly-page .slide {
    min-height: 520px;
  }

  .koddly-page .carousel-frame {
    clip-path: polygon(
      0 0,
      100% 0,
      100% calc(100% - 84px),
      calc(100% - 84px) 100%,
      0 100%
    );
  }

  .koddly-page .ticket-stub {
    display: none;
  }

  .koddly-page .slide-content {
    padding-right: 24px;
  }

  .koddly-page .slide {
    padding: 24px;
  }

  .koddly-page .slide-content h3 {
    font-size: 38px;

    max-width: 95%;
  }

  .koddly-page .list-card {
    padding: 11px;

    gap: 11px;
  }

  .koddly-page .list-thumb {
    width: 76px;

    height: 76px;
  }

  .koddly-page .list-qr-badge {
    left: 60px;
  }

  .koddly-page .explore-grid {
    grid-template-columns: 1fr;

    gap: 16px;
  }

  .koddly-page .filter-row {
    margin-top: 20px;
  }

  .koddly-page .chip {
    font-size: 12px;

    padding:
      8px 13px;
  }

  .koddly-page .footer-inner {
    flex-direction: column;

    align-items: flex-start;
  }
}


/* -----------------------------------------------------------------
   RECENT TICKETS
   ----------------------------------------------------------------- */

.koddly-page .recent-section {
  padding: 60px 0 40px;
}

.koddly-page .recent-scroll {
  display: flex;
  gap: 14px;
  overflow-x: auto;
  padding: 4px 24px 16px;
  max-width: 1240px;
  margin: 0 auto;
  scrollbar-width: none;
}
.koddly-page .recent-scroll::-webkit-scrollbar { display: none; }

.koddly-page .recent-card {
  flex-shrink: 0;
  width: 200px;
  background: var(--white);
  border: 1px solid var(--line);
  border-radius: 14px;
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 4px;
  text-decoration: none;
  color: var(--ink);
  box-shadow: var(--soft-shadow);
  transition: transform .15s ease, box-shadow .15s ease;
}
.koddly-page .recent-card:hover {
  transform: translateY(-2px);
  box-shadow: var(--card-shadow);
}
.koddly-page .recent-card-type {
  font-size: 10px;
  font-weight: 700;
  letter-spacing: .07em;
  text-transform: uppercase;
  color: var(--blue);
  margin-bottom: 2px;
}
.koddly-page .recent-card-name {
  font-size: 14px;
  font-weight: 700;
  line-height: 1.3;
}
.koddly-page .recent-card-holder {
  font-size: 12px;
  color: var(--ink-soft);
}
.koddly-page .recent-card-date {
  font-size: 11px;
  color: var(--ink-soft);
  margin-top: 2px;
}
.koddly-page .recent-card-cta {
  font-size: 11px;
  font-weight: 600;
  color: var(--blue);
  margin-top: auto;
  padding-top: 10px;
}
`
