import { QrCode, ClipboardList, ShoppingBag, CreditCard } from 'lucide-react'
import { C, FONT } from './tokens'
import { Zigzag, PunchHoles } from './primitives'

/* -------------------------------------------------------------
   Steps
   ------------------------------------------------------------- */

const steps = [
  {
    n: '01',
    title: 'Set up your space',
    body: 'Restaurant catalog, event tiers, or rental units — configure once and go live instantly.',
  },
  {
    n: '02',
    title: 'Share one QR code',
    body: 'Guests order from the table. Fans buy tickets at the gate. Tenants pay rent from their phone.',
  },
  {
    n: '03',
    title: 'Run everything live',
    body: 'One dashboard covers orders, ticket sales, and rent collection — all in real time.',
  },
]

export function TicketStack() {
  const rot = [-6, 2, -2]

  return (
    <div
      style={{
        display: 'flex',
        justifyContent: 'center',
        gap: 26,
        flexWrap: 'wrap',
        padding: '20px 0 10px',
      }}
    >
      {steps.map((s, i) => (
        <div
          key={s.n}
          style={{
            background: C.paperLt,
            width: 220,
            borderRadius: 2,
            padding: '18px 18px 22px',
            transform: `rotate(${rot[i]}deg)`,
            boxShadow:
              '0 14px 30px rgba(38,32,26,0.18)',
            fontFamily: FONT,
          }}
        >
          <PunchHoles />

          <div
            style={{
              fontFamily: FONT,
              fontWeight: 800,
              fontSize: 30,
              color: `${C.ink}33`,
              marginTop: 10,
            }}
          >
            {s.n}
          </div>

          <div
            style={{
              fontWeight: 700,
              fontSize: 14,
              color: C.ink,
              margin: '6px 0 8px',
            }}
          >
            {s.title}
          </div>

          <div
            style={{
              fontSize: 11.5,
              fontWeight: 400,
              lineHeight: 1.6,
              color: C.inkSoft,
            }}
          >
            {s.body}
          </div>
        </div>
      ))}
    </div>
  )
}

/* -------------------------------------------------------------
   Features
   ------------------------------------------------------------- */

const topFeatures = [
  {
    Icon: QrCode,
    title: 'Instant QR generation',
    body: 'One code, live the moment you sign up.',
    photo: '/landing/scan-qr-woman.jpg',
    objectPosition: 'center 30%',
  },
  {
    Icon: ClipboardList,
    title: 'Live order dashboard',
    body: 'Orders land in real time — pending to ready in a tap.',
    photo: '/features/dashboard.jpg',
    objectPosition: 'center top',
  },
  {
    Icon: ShoppingBag,
    title: 'Catalog management',
    body: 'Edit items anytime, customers see it instantly.',
    photo: '/features/catalog.jpg',
    objectPosition: 'center 55%',
  },
  {
    Icon: CreditCard,
    title: 'Payment tracking',
    body: 'Payments clear automatically. Revenue at a glance.',
    photo: '/features/payments.jpg',
    objectPosition: 'center 40%',
  },
]

export function FeatureCards() {
  const rot = [-1.4, 0.8, -0.6, 1.2]

  return (
    <div
      style={{
        maxWidth: 1040,
        margin: '0 auto',
      }}
    >
      <h2
        style={{
          textAlign: 'center',
          fontFamily: FONT,
          fontWeight: 800,
          fontSize: 20,
          letterSpacing: '0.08em',
          color: C.ink,
          marginBottom: 30,
        }}
      >
        WHAT'S INCLUDED
      </h2>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
          gap: 20,
        }}
      >
        {topFeatures.map(
          ({ Icon, title, body, photo, objectPosition }, i) => (
            <div
              key={title}
              style={{
                position: 'relative',
                background: C.paperLt,
                borderRadius: 4,
                padding: '0 20px 22px',
                boxShadow: '0 14px 30px rgba(38,32,26,0.14)',
                transform: `rotate(${rot[i]}deg)`,
              }}
            >
              <Zigzag />

              {/* Photo print */}
              <div
                style={{
                  position: 'relative',
                  margin: '0 -20px',
                  padding: '14px 16px 0',
                  background: `linear-gradient(180deg, ${C.paper} 0%, ${C.paperLt} 100%)`,
                }}
              >
                <div
                  style={{
                    position: 'absolute',
                    top: 6,
                    left: '50%',
                    transform: `translateX(-50%) rotate(${rot[i] > 0 ? -5 : 5}deg)`,
                    width: 48,
                    height: 16,
                    background: C.stamp,
                    opacity: 0.5,
                    boxShadow: '0 2px 4px rgba(38,32,26,0.12)',
                    zIndex: 2,
                    pointerEvents: 'none',
                  }}
                />
                <div
                  style={{
                    position: 'relative',
                    height: 128,
                    overflow: 'hidden',
                    borderRadius: 4,
                    border: `1px solid ${C.spike}40`,
                    boxShadow: 'inset 0 0 0 1px rgba(255,255,255,0.45), 0 10px 22px rgba(38,32,26,0.16)',
                    background: C.paper,
                  }}
                >
                  <img
                    src={photo}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    style={{
                      width: '100%',
                      height: '100%',
                      objectFit: 'cover',
                      objectPosition: objectPosition,
                      display: 'block',
                      filter: 'sepia(0.14) contrast(1.06) saturate(1.08)',
                      transform: 'scale(1.02)',
                    }}
                  />
                  <div
                    style={{
                      position: 'absolute',
                      inset: 0,
                      background: 'linear-gradient(180deg, rgba(239,230,210,0.05) 0%, rgba(239,230,210,0.55) 88%, rgba(247,241,227,0.95) 100%)',
                    }}
                  />
                </div>
              </div>

              <div style={{ padding: '0 0 4px' }}>
                <div
                  style={{
                    width: 38,
                    height: 38,
                    borderRadius: 8,
                    background: C.paperLt,
                    border: `1.5px solid ${C.stamp}55`,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    marginTop: -22,
                    marginBottom: 14,
                    boxShadow: '0 4px 10px rgba(38,32,26,0.18)',
                    position: 'relative',
                    zIndex: 1,
                  }}
                >
                  <Icon size={17} color={C.stamp} strokeWidth={2} />
                </div>

                <h3
                  style={{
                    fontFamily: FONT,
                    fontWeight: 800,
                    fontSize: 'clamp(14px, 2vw, 16px)',
                    letterSpacing: '0.02em',
                    color: C.ink,
                    marginBottom: 8,
                    lineHeight: 1.3,
                  }}
                >
                  {title.toUpperCase()}
                </h3>

                <p
                  style={{
                    fontFamily: FONT,
                    fontSize: 'clamp(12px, 1.5vw, 13.5px)',
                    fontWeight: 400,
                    lineHeight: 1.65,
                    color: C.inkSoft,
                    margin: 0,
                  }}
                >
                  {body}
                </p>
              </div>

              <Zigzag flip />
            </div>
          )
        )}
      </div>

      <div
        style={{
          textAlign: 'center',
          marginTop: 32,
          fontFamily: FONT,
          fontSize: 11.5,
          fontWeight: 500,
          color: C.inkSoft,
          letterSpacing: '0.08em',
        }}
      >
        + EVENT TICKET SALES & SCANNING, ONE PLAN
      </div>
    </div>
  )
}

/* -------------------------------------------------------------
   Venues
   ------------------------------------------------------------- */

const venues = [
  { name: 'Serena Hotel', city: 'Kampala' },
  { name: 'Riverside Sessions', city: 'Jinja' },
  { name: 'Sunset Court Apartments', city: 'Kampala' },
  { name: 'Cafe Javas', city: 'Kampala' },
  { name: 'Neon Garden Rave', city: 'Kampala' },
  { name: 'Hillview Residences', city: 'Entebbe' },
  { name: 'Source of the Nile Grill', city: 'Jinja' },
  { name: 'Lake Breeze Brunch', city: 'Entebbe' },
  { name: 'Igongo Cultural Centre', city: 'Mbarara' },
  { name: 'Green Valley Estates', city: 'Mbarara' },
  { name: 'Afrobeats Friday', city: 'Kampala' },
  { name: 'Acholi Inn', city: 'Gulu' },
]

export function Manifest() {
  const loop = [...venues, ...venues]

  return (
    <div
      style={{
        overflow: 'hidden',
        borderTop: `1px dashed ${C.ink}44`,
        borderBottom: `1px dashed ${C.ink}44`,
      }}
    >
      <div
        style={{
          display: 'flex',
          width: 'max-content',
          animation:
            'koddlyManifest 32s linear infinite',
        }}
      >
        {loop.map((v, i) => (
          <div
            key={i}
            style={{
              display: 'flex',
              gap: 10,
              alignItems: 'baseline',
              padding: '14px 30px',
              fontFamily: FONT,
              fontSize: 12.5,
              fontWeight: 500,
              color: C.inkSoft,
              whiteSpace: 'nowrap',
            }}
          >
            <span style={{ color: C.stamp }}>
              {String(
                (i % venues.length) + 1
              ).padStart(2, '0')}
            </span>

            <span
              style={{
                color: C.ink,
                fontWeight: 600,
              }}
            >
              {v.name}
            </span>

            <span>— {v.city.toUpperCase()}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

/* -------------------------------------------------------------
   Photo strip — real photographs, taped in like proofs pinned to
   a corkboard above the counter. This is the one place real
   photography enters an otherwise illustrated page, so it's kept
   small, tactile, and framed like physical prints rather than a
   generic hero image or stock-photo banner.
   ------------------------------------------------------------- */

const galleryPhotos = [
  {
    url: '/landing/waitress.jpg',
    caption: 'Order in, no waiting',
    rot: -5,
    objectPosition: 'center 22%',
  },
  {
    url: '/landing/keys-agent.jpg',
    caption: 'Keys, handed over',
    rot: 3,
    objectPosition: 'center 12%',
  },
  {
    url: '/landing/scan-pos.jpg',
    caption: 'Scan, tap, pay',
    rot: -2,
  },
  {
    url: '/landing/restaurant-friends.jpg',
    caption: 'Table scanned, food on the way',
    rot: 4,
    objectPosition: 'center 42%',
  },
  {
    url: '/landing/lagos-couple-laptop.jpg',
    caption: 'Rent paid from the couch',
    rot: -3,
  },
]

export function Polaroid({
  url,
  caption,
  rot,
  objectPosition = 'center',
}: {
  url: string
  caption: string
  rot: number
  objectPosition?: string
}) {
  return (
    <div
      style={{
        background: '#fffdf8',
        padding: '10px 10px 16px',
        boxShadow: '0 16px 32px rgba(38,32,26,0.22)',
        transform: `rotate(${rot}deg)`,
        width: 190,
        flexShrink: 0,
        position: 'relative',
      }}
    >
      {/* washi tape */}
      <div
        style={{
          position: 'absolute',
          top: -10,
          left: '50%',
          transform: `translateX(-50%) rotate(${rot > 0 ? -6 : 6}deg)`,
          width: 56,
          height: 20,
          background: C.stamp,
          opacity: 0.5,
          boxShadow: '0 2px 4px rgba(38,32,26,0.15)',
        }}
      />

      <div
        style={{
          width: '100%',
          aspectRatio: '1 / 1',
          overflow: 'hidden',
          background: C.paper,
        }}
      >
        <img
          src={url}
          alt={caption}
          loading="lazy"
          style={{
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            objectPosition,
            display: 'block',
            filter: 'sepia(0.12) contrast(1.03)',
          }}
        />
      </div>

      <div
        style={{
          textAlign: 'center',
          fontFamily: FONT,
          fontSize: 11,
          fontWeight: 600,
          color: C.inkSoft,
          letterSpacing: '0.02em',
          marginTop: 10,
        }}
      >
        {caption}
      </div>
    </div>
  )
}

export function PhotoStrip() {
  return (
    <section style={{ padding: '10px 24px 90px' }}>
      <div
        style={{
          fontFamily: FONT,
          fontSize: 11.5,
          fontWeight: 600,
          color: C.stamp,
          letterSpacing: '0.1em',
          marginBottom: 10,
          textAlign: 'center',
        }}
      >
        FROM THE COUNTER &amp; THE PROPERTY
      </div>

      <h2
        style={{
          fontFamily: FONT,
          fontWeight: 700,
          fontSize: 'clamp(18px,2.5vw,26px)',
          letterSpacing: '-0.01em',
          color: C.inkSoft,
          margin: '0 0 34px',
          textAlign: 'center',
        }}
      >
        Real tables, real tenants
      </h2>

      <div
        style={{
          display: 'flex',
          justifyContent: 'center',
          gap: 28,
          flexWrap: 'wrap',
          maxWidth: 1140,
          margin: '0 auto',
        }}
      >
        {galleryPhotos.map((p) => (
          <Polaroid key={p.caption} {...p} />
        ))}
      </div>
    </section>
  )
}

/* -------------------------------------------------------------
   Shared "Get Started" button — matches the header stamp style
   ------------------------------------------------------------- */

export function GetStartedButton({ onClick }: { onClick?: () => void }) {
  return (
    <button
      className="koddly-stamp-btn"
      style={{
        background: 'transparent',
        border: `2.5px solid ${C.stamp}`,
        color: C.stamp,
        borderRadius: 8,
        padding: '7px 16px',
        fontFamily: FONT,
        fontSize: 14,
        fontWeight: 800,
        letterSpacing: '0.06em',
        cursor: 'pointer',
        transform: 'rotate(-2deg)',
      }}
      onClick={onClick}
    >
      Get Started
    </button>
  )
}
