import { useState, useEffect, useCallback } from 'react'
import { Scissors, Building2, UtensilsCrossed, Ticket, Hand } from 'lucide-react'
import { usePageMeta } from './hooks/usePageMeta'
import { C, FONT, heroPhoto, heroPropertyPhoto } from './landing/tokens'
import { PunchHoles, Zigzag } from './landing/primitives'
import { HeroSceneCycler, type HeroMode } from './landing/OrderHero'
import { EventTicketStub } from './landing/EventHero'
import { RentLedger, RentFeatureCards, RentPhotoStrip } from './landing/RentSection'
import { TicketStack, FeatureCards, Manifest, PhotoStrip, GetStartedButton } from './landing/Marketing'
type KoddlyLandingPageProps = {
  onGetStarted?: () => void
  onOpenRestaurantPortal?: () => void
  onCreateEventTicket?: () => void
  onOpenRentManager?: () => void
}

const SOCIAL_ICONS = [
  {
    label: 'X',
    icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
        <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-4.714-6.231-5.401 6.231H2.744l7.727-8.835L1.254 2.25H8.08l4.253 5.622L18.244 2.25zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
      </svg>
    ),
  },
  {
    label: 'TikTok',
    icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
        <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-2.88 2.5 2.89 2.89 0 0 1-2.89-2.89 2.89 2.89 0 0 1 2.89-2.89c.28 0 .54.04.79.1v-3.5a6.37 6.37 0 0 0-.79-.05A6.34 6.34 0 0 0 3.15 15.3a6.34 6.34 0 0 0 6.34 6.34 6.34 6.34 0 0 0 6.34-6.34V8.73a8.19 8.19 0 0 0 4.76 1.52V6.84a4.84 4.84 0 0 1-1-.15z" />
      </svg>
    ),
  },
  {
    label: 'Instagram',
    icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8">
        <rect x="3.2" y="3.2" width="17.6" height="17.6" rx="5" />
        <circle cx="12" cy="12" r="4.1" />
        <circle cx="17.35" cy="6.65" r="1.05" fill="currentColor" stroke="none" />
      </svg>
    ),
  },
] as const

export default function KoddlyLandingPage({
  onGetStarted,
  onOpenRestaurantPortal,
  onOpenRentManager,
}: KoddlyLandingPageProps = {}) {
  const [showNavbarChoiceHint, setShowNavbarChoiceHint] = useState(false)
  const [heroMode, setHeroMode] = useState<HeroMode>('restaurant')
  const onHeroModeChange = useCallback((mode: HeroMode) => setHeroMode(mode), [])
  const showPropertyHero = heroMode === 'rent'

  useEffect(() => {
    function handleChooseWorkspaceHint() {
      setShowNavbarChoiceHint(true)
      window.setTimeout(() => setShowNavbarChoiceHint(false), 4500)
    }
    window.addEventListener('koddly:choose-workspace', handleChooseWorkspaceHint)
    return () => window.removeEventListener('koddly:choose-workspace', handleChooseWorkspaceHint)
  }, [])

  usePageMeta({
    title: 'Koddly — Restaurants & Rent',
    description:
      'One QR code for restaurants and landlords. Guests scan to order and pay; tenants scan to pay rent by mobile money — all tracked on one live dashboard.',
    canonicalPath: '/',
    suppressSuffix: true,
  })

  return (
    <div
      className={showNavbarChoiceHint ? 'koddly-choose-mode' : undefined}
      style={{
        background: C.paper,
        color: C.ink,
        minHeight: '100vh',
        overflowX: 'hidden',
        overflowY: 'auto',
        scrollbarWidth: 'none' as const,
        fontFamily: FONT,
      }}
    >
      <style>{`
        * {
          box-sizing: border-box;
        }

        html, body {
          margin: 0;
          overflow-x: hidden;
          scrollbar-width: none;
          -ms-overflow-style: none;
        }

        html::-webkit-scrollbar,
        body::-webkit-scrollbar {
          display: none;
        }

        body {
          margin: 0;
          font-family: ${FONT};
        }

        button,
        input,
        textarea,
        select {
          font-family: ${FONT};
        }

        @keyframes koddlyManifest {
          from {
            transform: translateX(0);
          }

          to {
            transform: translateX(-50%);
          }
        }

        @keyframes koddlyDeckIn {
          from {
            opacity: 0;
            transform: translateY(18px) rotate(-4deg);
          }

          to {
            opacity: 1;
            transform: translateY(0) rotate(0deg);
          }
        }

        @keyframes koddlyPulseDot {
          0%,
          100% {
            opacity: 1;
            transform: scale(1);
          }

          50% {
            opacity: 0.4;
            transform: scale(0.75);
          }
        }

        @keyframes koddlyGatePulse {
          0%,
          100% {
            box-shadow:
              inset 0 0 0 0 rgba(246,237,225,0);
          }

          50% {
            box-shadow:
              inset 0 0 14px 0 rgba(246,237,225,0.15);
          }
        }

        .koddly-stamp-btn {
          transition:
            transform 0.15s ease,
            box-shadow 0.15s ease;
        }

        .koddly-stamp-btn:hover {
          transform: scale(1.02);
        }

        .koddly-nav-btn-property,
        .koddly-nav-btn-restaurants {
          transform: rotate(-5deg);
        }
        .koddly-nav-btn-property:hover,
        .koddly-nav-btn-restaurants:hover {
          transform: rotate(-5deg) scale(1.03);
        }

        /* -- Ticket section two-col on wide screens -- */
        .koddly-ticket-section {
          padding: 20px 24px 90px;
          text-align: center;
        }
        .koddly-ticket-grid {
          display: block;
        }
        @media (min-width: 1100px) {
          .koddly-ticket-section {
            padding: 20px 0 90px clamp(24px, 6vw, 100px);
            text-align: left;
          }
          .koddly-ticket-grid {
            display: grid;
            grid-template-columns: 1fr auto;
            align-items: center;
            gap: 0;
          }
          .koddly-ticket-text {
            max-width: 480px;
          }
          .koddly-ticket-visual {
            display: flex;
            justify-content: flex-start;
            margin-left: -40px;
          }
        }
        @media (min-width: 1400px) {
          .koddly-ticket-visual {
            margin-left: -80px;
          }
        }
        .koddly-hero-grid {
          display: grid;
          grid-template-columns: 1fr auto;
          align-items: center;
          gap: 0;
        }
        .koddly-scene-wrap {
          display: flex;
          justify-content: flex-end;
          align-items: center;
          overflow: hidden;
        }
        .koddly-scene-inner {
          width: min(560px, 100%);
          min-height: 420px;
          position: relative;
        }

        @media (min-width: 1100px) {
          .koddly-scene-wrap {
            justify-content: flex-start;
            margin-left: -40px;
          }
          .koddly-scene-inner {
            width: min(700px, 55vw);
            min-height: 460px;
          }
        }

        @media (min-width: 1400px) {
          .koddly-scene-wrap {
            margin-left: -80px;
          }
          .koddly-scene-inner {
            width: min(780px, 52vw);
            min-height: 480px;
          }
        }
        .koddly-nav-actions {
          display: flex;
          align-items: center;
          gap: 12px;
        }
        .koddly-choice-hint {
          position: relative;
          display: inline-flex;
          align-items: center;
          gap: 6px;
          background: ${C.stamp};
          color: ${C.paper};
          border: none;
          border-radius: 0;
          padding: 7px 18px 7px 10px;
          margin-right: 10px;
          font-size: 11px;
          font-weight: 700;
          letter-spacing: 0.06em;
          white-space: nowrap;
          /* Arrow callout pointing at the nav buttons */
          clip-path: polygon(0 0, calc(100% - 12px) 0, 100% 50%, calc(100% - 12px) 100%, 0 100%);
        }
        .koddly-choice-hand {
          display: inline-flex;
          transform-origin: 30% 70%;
          animation: koddlyFingerPoint 0.75s ease-in-out infinite;
        }
        @keyframes koddlyFingerPoint {
          0%, 100% { transform: translateX(0) rotate(-12deg); }
          50% { transform: translateX(5px) rotate(6deg); }
        }
        .koddly-choose-mode .koddly-nav-btn-property,
        .koddly-choose-mode .koddly-nav-btn-restaurants {
          box-shadow: 0 0 0 3px rgba(178, 52, 37, 0.18);
        }
        .koddly-footer-grid {
          display: grid;
          grid-template-columns: 1.4fr 1fr 1fr 1fr;
          gap: 36px;
          padding: 8px 8px 28px;
        }
        .koddly-footer-bottom {
          display: flex;
          flex-direction: row;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          text-align: left;
        }
        .koddly-footer-social span {
          border: 1px dashed #26201a66;
          border-radius: 50%;
          background: #efe6d2;
        }
        @media (max-width: 860px) {
          .koddly-hero-grid {
            grid-template-columns: 1fr;
          }
          .koddly-scene-wrap {
            justify-content: center;
            padding: 40px 16px 0;
          }
          .koddly-scene-inner {
            width: min(520px, calc(100vw - 32px));
            min-height: 360px;
          }
        }

        @media (max-width: 640px) {
          .koddly-scene-inner {
            width: 100%;
            min-height: 300px;
          }
          .koddly-nav-actions {
            width: 100%;
            justify-content: center;
          }
        }

        @media (max-width: 700px) {
          .koddly-footer-grid {
            grid-template-columns: 1fr 1fr;
          }
          .koddly-footer-bottom {
            flex-direction: column;
            align-items: flex-start;
            text-align: left;
          }
        }

        @media (max-width: 420px) {
          .koddly-footer-grid {
            grid-template-columns: 1fr;
          }
        }

        .koddly-rent-hero {
          flex-direction: row;
        }
        @media (max-width: 760px) {
          .koddly-rent-hero {
            flex-direction: column;
            align-items: center;
          }
        }
      `}</style>

      {/* Subtle paper grain */}
      <div
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 0,
          pointerEvents: 'none',
          opacity: 0.5,
          backgroundImage: `repeating-linear-gradient(
            0deg,
            ${C.ink}05 0 1px,
            transparent 1px 3px
          )`,
        }}
      />

      <div
        style={{
          position: 'relative',
          zIndex: 1,
        }}
      >
        {/* HEADER */}
        <header
          style={{
            borderBottom: `1px dashed ${C.ink}44`,
            padding: '18px 24px',
          }}
        >
          <div
            style={{
              maxWidth: 1100,
              margin: '0 auto',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}
          >
            <a
              href="#"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 9,
                textDecoration: 'none',
              }}
            >
              <div
                style={{
                  width: 28,
                  height: 28,
                  borderRadius: 6,
                  overflow: 'hidden',
                  flexShrink: 0,
                }}
              >
                <img
                  src="/koddlylogo3.png"
                  alt=""
                  width={28}
                  height={28}
                  style={{
                    width: '100%',
                    height: '100%',
                    display: 'block',
                  }}
                />
              </div>

              <span
                style={{
                  fontFamily: FONT,
                  fontSize: 24,
                  fontWeight: 600,
                  letterSpacing: '0.06em',
                  color: C.ink,
                }}
              >
                Koddly
              </span>
            </a>

            <div
              className="koddly-nav-actions"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                flexWrap: 'wrap',
              }}
            >
              {showNavbarChoiceHint ? (
                <span className="koddly-choice-hint" role="status" aria-label="Choose a workspace">
                  <span className="koddly-choice-hand" aria-hidden="true">
                    <Hand size={14} strokeWidth={2.2} />
                  </span>
                  <span>Choose</span>
                </span>
              ) : null}
              {/* TICKETING BUTTON - HIDDEN FOR NOW
              <button
                onClick={onCreateEventTicket}
                className="koddly-stamp-btn koddly-nav-btn-secondary"
                style={{
                  background: 'transparent',
                  border: `1.5px dashed ${C.ink}66`,
                  color: C.ink,
                  borderRadius: 6,
                  padding: '7px 14px',
                  fontFamily: FONT,
                  fontSize: 11.5,
                  fontWeight: 600,
                  letterSpacing: '0.03em',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 7,
                }}
              >
                <Scissors size={14} />
                 Ticketing
              </button>
              */}

              <button
                onClick={onOpenRentManager}
                className="koddly-stamp-btn koddly-nav-btn-property"
                style={{
                  background: 'transparent',
                  border: `2px dotted ${C.stamp}cc`,
                  color: C.stamp,
                  borderRadius: 8,
                  padding: '9px 18px',
                  fontFamily: FONT,
                  fontSize: 14.5,
                  fontWeight: 800,
                  letterSpacing: '0.06em',
                  cursor: 'pointer',
                }}
              >
                Rent Collection
              </button>

              <button
                onClick={onOpenRestaurantPortal ?? onGetStarted}
                className="koddly-stamp-btn koddly-nav-btn-restaurants"
                style={{
                  background: 'transparent',
                  border: `2px dotted ${C.stamp}cc`,
                  color: C.stamp,
                  borderRadius: 8,
                  padding: '9px 18px',
                  fontFamily: FONT,
                  fontSize: 14.5,
                  fontWeight: 800,
                  letterSpacing: '0.06em',
                  cursor: 'pointer',
                }}
              >
                Hotels &amp; Restaurants
              </button>
            </div>
          </div>
        </header>

        {/* HERO */}
        <section
          style={{
            position: 'relative',
            padding: 'clamp(50px,8vw,90px) 0 60px',
            overflow: 'hidden',
          }}
        >
          {/* Backdrop photos — smooth crossfade + gentle ken-burns drift */}
          <div
            style={{
              position: 'absolute',
              inset: 0,
              zIndex: 0,
              overflow: 'hidden',
            }}
          >
            <img
              src={heroPhoto}
              alt=""
              loading="eager"
              decoding="async"
              style={{
                position: 'absolute',
                inset: 0,
                width: '100%',
                height: '100%',
                objectFit: 'cover',
                objectPosition: 'center 45%',
                filter: 'sepia(0.18) contrast(0.96) brightness(1.08) saturate(1.05)',
                opacity: showPropertyHero ? 0 : 1,
                transform: showPropertyHero ? 'scale(1.04)' : 'scale(1)',
                transition: 'opacity 1.2s cubic-bezier(0.22, 1, 0.36, 1), transform 1.4s cubic-bezier(0.22, 1, 0.36, 1)',
              }}
            />
            <img
              src={heroPropertyPhoto}
              alt=""
              loading="eager"
              decoding="async"
              style={{
                position: 'absolute',
                inset: 0,
                width: '100%',
                height: '100%',
                objectFit: 'cover',
                objectPosition: 'center 40%',
                filter: 'sepia(0.12) contrast(0.98) brightness(1.04) saturate(1.08)',
                opacity: showPropertyHero ? 1 : 0,
                transform: showPropertyHero ? 'scale(1)' : 'scale(1.04)',
                transition: 'opacity 1.2s cubic-bezier(0.22, 1, 0.36, 1), transform 1.4s cubic-bezier(0.22, 1, 0.36, 1)',
              }}
            />

            {/* paper-toned scrim — readable text on the left, photo visible on the right */}
            <div
              style={{
                position: 'absolute',
                inset: 0,
                background: `linear-gradient(100deg, ${C.paper} 0%, ${C.paper}e8 26%, ${C.paper}b3 48%, ${C.paper}55 68%, ${C.paper}22 100%)`,
              }}
            />
          </div>

          <div
            className="koddly-hero-grid"
            style={{
              position: 'relative',
              zIndex: 1,
            }}
          >
            <div style={{ paddingLeft: 'clamp(24px, 6vw, 100px)', maxWidth: 580 }}>
              <div
                style={{
                  fontFamily: FONT,
                  fontSize: 11.5,
                  fontWeight: 600,
                  color: C.stamp,
                  letterSpacing: '0.1em',
                  marginBottom: 20,
                }}
              >
                QR ORDERING · RENT COLLECTION
              </div>

              <h1
                style={{
                  fontFamily: FONT,
                  fontWeight: 500,
                  fontSize: 'clamp(28px,4.5vw,52px)',
                  lineHeight: 1.05,
                  letterSpacing: '-0.04em',
                  margin: '0 0 28px',
                }}
              >
                ONE SCAN.{' '}
                <span style={{ color: C.stamp, whiteSpace: 'nowrap' }}>
                  TOTAL CONTROL.
                </span>
              </h1>

              <p
                style={{
                  fontFamily: FONT,
                  fontSize: 14,
                  fontWeight: 400,
                  lineHeight: 1.7,
                  color: '#000000',
                  maxWidth: 480,
                  margin: '0 0 40px',
                  opacity: 1,
                }}
              >
                One platform, one QR code — restaurants take orders, event organisers sell tickets at the gate, and landlords collect rent. Everything runs from one live dashboard.
              </p>

              <div
                style={{
                  display: 'flex',
                  gap: 14,
                  flexWrap: 'wrap',
                  alignItems: 'center',
                }}
              >
                <GetStartedButton onClick={onGetStarted} />
                <a
                  href="#how-it-works"
                  style={{
                    fontFamily: FONT,
                    fontSize: 13,
                    fontWeight: 600,
                    color: C.ink,
                    textDecoration: 'underline',
                    textUnderlineOffset: 4,
                  }}
                >
                  See how it works
                </a>
              </div>
            </div>

            <div className="koddly-scene-wrap">
              <div className="koddly-scene-inner">
                <HeroSceneCycler onModeChange={onHeroModeChange} />
              </div>
            </div>
          </div>
        </section>

        <Manifest />

        {/* THREE MODULES */}
        <section
          style={{
            padding: '72px 24px 56px',
            textAlign: 'center',
          }}
        >
          <div
            style={{
              fontFamily: FONT,
              fontSize: 11.5,
              fontWeight: 600,
              color: C.stamp,
              letterSpacing: '0.1em',
              marginBottom: 10,
            }}
          >
            ONE PLATFORM
          </div>
          <h2
            style={{
              fontFamily: FONT,
              fontWeight: 800,
              fontSize: 'clamp(18px,2.8vw,30px)',
              letterSpacing: '-0.02em',
              color: C.ink,
              margin: '0 0 14px',
            }}
          >
            Everything runs on one QR code
          </h2>
          <p
            style={{
              fontFamily: FONT,
              fontSize: 13.5,
              fontWeight: 400,
              lineHeight: 1.7,
              color: C.inkSoft,
              maxWidth: 520,
              margin: '0 auto 48px',
            }}
          >
            Koddly is built around a single mechanic — scan a QR, get things done. We've applied that to three operations that still run on paper and chasing.
          </p>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
              gap: 20,
              maxWidth: 880,
              margin: '0 auto',
            }}
          >
            {([
              {
                Icon: UtensilsCrossed,
                label: 'HOTELS & RESTAURANTS',
                headline: 'QR Ordering',
                body: 'Guests scan, order, and pay from their phone. Orders land on the kitchen dashboard instantly. No app download needed.',
                rot: 0,
              },
              /* HIDING TICKETING FOR NOW
              {
                Icon: Ticket,
                label: 'EVENT ORGANISERS',
                headline: 'Ticket Sales & Gate Scanning',
                body: 'Sell tiered tickets online, scan QR codes at the gate, and watch live attendance counts from any device.',
                rot: 0.8,
              },
              */
              {
                Icon: Building2,
                label: 'LANDLORDS & PROPERTY OWNERS',
                headline: 'Rent Collection',
                body: 'Tenants scan a QR code per unit to pay rent by mobile money. Track paid, partial, and overdue across all units.',
                rot: 0,
              },
            ] as const).map(({ Icon, label, headline, body, rot }) => (
              <div
                key={label}
                style={{
                  background: C.paperLt,
                  borderRadius: 4,
                  padding: '24px 22px 26px',
                  boxShadow: '0 14px 30px rgba(38,32,26,0.14)',
                  transform: `rotate(${rot}deg)`,
                  fontFamily: FONT,
                  textAlign: 'left',
                }}
              >
                <div
                  style={{
                    width: 42,
                    height: 42,
                    borderRadius: 10,
                    background: C.paperLt,
                    border: `1.5px solid ${C.stamp}55`,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    marginBottom: 16,
                    boxShadow: '0 4px 10px rgba(38,32,26,0.14)',
                  }}
                >
                  <Icon size={20} color={C.stamp} strokeWidth={1.8} />
                </div>
                <div
                  style={{
                    fontSize: 9,
                    fontWeight: 700,
                    letterSpacing: '0.12em',
                    color: C.stamp,
                    marginBottom: 8,
                  }}
                >
                  {label}
                </div>
                <div
                  style={{
                    fontSize: 15,
                    fontWeight: 800,
                    color: C.ink,
                    marginBottom: 10,
                    letterSpacing: '-0.01em',
                  }}
                >
                  {headline}
                </div>
                <p
                  style={{
                    fontSize: 12,
                    fontWeight: 400,
                    lineHeight: 1.65,
                    color: C.inkSoft,
                    margin: 0,
                  }}
                >
                  {body}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* STEPS */}
        <section
          id="how-it-works"
          style={{
            padding: '80px 24px 40px',
            textAlign: 'center',
          }}
        >
          <div
            style={{
              fontFamily: FONT,
              fontSize: 11.5,
              fontWeight: 600,
              color: C.stamp,
              letterSpacing: '0.1em',
              marginBottom: 10,
            }}
          >
            HOW IT WORKS
          </div>

          <h2
            style={{
              fontFamily: FONT,
              fontWeight: 800,
              fontSize: 'clamp(18px,2.8vw,30px)',
              letterSpacing: '-0.02em',
              color: C.ink,
              margin: '0 0 8px',
            }}
          >
            Three steps to your first scan
          </h2>

          <TicketStack />
        </section>

        {/* PHOTO STRIP — real photography, taped in like counter proofs */}
        <PhotoStrip />

        {/* EVENT TICKETING - HIDDEN FOR NOW */}
        {/*
        <section
          className="koddly-ticket-section"
          style={{ textAlign: 'center' }}
        >
          <div className="koddly-ticket-text" style={{ maxWidth: 480, margin: '0 auto' }}>
          <div
            style={{
              fontFamily: FONT,
              fontSize: 11.5,
              fontWeight: 600,
              color: C.stamp,
              letterSpacing: '0.1em',
              marginBottom: 10,
            }}
          >
            ALSO ON KODDLY
          </div>

          <h2
            style={{
              fontFamily: FONT,
              fontWeight: 700,
              fontSize: 'clamp(18px,2.5vw,26px)',
              letterSpacing: '-0.01em',
              color: C.inkSoft,
              margin: '0 0 8px',
            }}
          >
            Sell event tickets the same way
          </h2>

          <p
            style={{
              fontFamily: FONT,
              fontSize: 11.5,
              fontWeight: 400,
              lineHeight: 1.6,
              color: C.inkSoft,
              maxWidth: 360,
              margin: '0 auto 28px',
            }}
          >
            Same platform, same QR — sell tickets, scan at the gate, watch sales live.
          </p>
          </div>

          <div className="koddly-ticket-visual" style={{ justifyContent: 'center', marginLeft: 0 }}>
          <EventTicketStub />
          </div>
        </section>
        */}

        {/* FEATURES - HIDDEN FOR NOW (Contains ticketing features) */}
        {/*
        <section
          style={{
            padding: '0 24px 90px',
          }}
        >
          <FeatureCards />
        </section>
        */}

        {/* RENT COLLECTION */}
        <section
          style={{
            padding: '80px 24px 0',
            borderTop: `1px dashed ${C.ink}44`,
          }}
        >
          {/* Eyebrow + headline */}
          <div style={{ textAlign: 'center', marginBottom: 50 }}>
            <div style={{ fontFamily: FONT, fontSize: 11.5, fontWeight: 600, color: C.stamp, letterSpacing: '0.1em', marginBottom: 10 }}>
              ALSO ON KODDLY
            </div>
            <h2 style={{ fontFamily: FONT, fontWeight: 800, fontSize: 'clamp(18px,2.5vw,26px)', letterSpacing: '-0.01em', color: C.ink, margin: '0 0 16px', lineHeight: 1.05 }}>
              RENT COLLECTION
            </h2>
            <p style={{ fontFamily: FONT, fontSize: 14, fontWeight: 400, lineHeight: 1.7, color: C.inkSoft, maxWidth: 520, margin: '0 auto' }}>
              The tech layer for collecting rent. Tenants scan a QR to pay by mobile money and report issues from their phone, while you track payments, leases and maintenance from one dashboard. You keep running your properties — Koddly handles the collecting, reminders and records.
            </p>
          </div>

          {/* Ledger scene + callout side by side on wide, stacked on mobile */}
          <div
            className="koddly-rent-hero"
            style={{ maxWidth: 1040, margin: '0 auto 70px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 'clamp(24px, 5vw, 60px)', flexWrap: 'wrap' }}
          >
            <div style={{ flexShrink: 0 }}>
              <RentLedger />
            </div>

            {/* Three benefit tickets */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16, maxWidth: 320 }}>
              {[
                { n: '01', title: 'Add your property', body: 'Units, monthly amounts, grace periods. Set up in minutes.' },
                { n: '02', title: 'QR codes per unit', body: 'Print a QR code for every unit. Tenants scan it to pay rent straight from their phone.' },
                { n: '03', title: 'Track everything', body: 'Paid, overdue, partial — live. Reminders go out automatically.' },
              ].map((s) => (
                <div key={s.n} style={{
                  background: C.paperLt,
                  borderRadius: 2,
                  padding: '14px 18px 16px',
                  transform: 'none',
                  boxShadow: '0 10px 24px rgba(38,32,26,0.14)',
                  fontFamily: FONT,
                }}>
                  <PunchHoles />
                  <div style={{ fontWeight: 800, fontSize: 24, color: `${C.ink}33`, marginTop: 8 }}>{s.n}</div>
                  <div style={{ fontWeight: 700, fontSize: 13, color: C.ink, margin: '4px 0 6px' }}>{s.title}</div>
                  <div style={{ fontSize: 11.5, fontWeight: 400, lineHeight: 1.6, color: C.inkSoft }}>{s.body}</div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* PROPERTY FEATURE CARDS */}
        <section style={{ padding: '0 24px 90px' }}>
          <RentFeatureCards />
        </section>

        {/* PROPERTY PHOTO STRIP */}
        <RentPhotoStrip />

        {/* CTA */}
        <section
          style={{
            padding: '0 24px 90px',
          }}
        >
          <div
            style={{
              maxWidth: 560,
              margin: '0 auto',
              textAlign: 'center',
            }}
          >
            <div
              style={{
                borderTop: `2px dashed ${C.ink}66`,
                position: 'relative',
                paddingTop: 34,
              }}
            >
              <span
                style={{
                  position: 'absolute',
                  top: -11,
                  left: '50%',
                  transform: 'translateX(-50%)',
                  background: C.paper,
                  padding: '0 10px',
                  color: C.inkSoft,
                }}
              >
                <Scissors size={16} />
              </span>

              <h2
                style={{
                  fontFamily: FONT,
                  fontWeight: 800,
                  fontSize:
                    'clamp(28px,4vw,42px)',
                  letterSpacing: '-0.03em',
                  margin: '0 0 14px',
                }}
              >
                READY TO GO LIVE?
              </h2>

              <p
                style={{
                  fontFamily: FONT,
                  fontSize: 13,
                  fontWeight: 400,
                  lineHeight: 1.7,
                  color: C.inkSoft,
                  margin: '0 0 28px',
                }}
              >
                Orders, tickets, or rent — five minutes to your first scan. No card, no install.
              </p>

              <GetStartedButton onClick={onGetStarted} />
            </div>
          </div>
        </section>

        {/* FOOTER */}
        <footer
          style={{
            padding: '28px 0 0',
            fontFamily: FONT,
          }}
        >
          <div
            style={{
              width: '100%',
            }}
          >
            <div
              style={{
                filter: 'drop-shadow(0 12px 28px rgba(38,32,26,0.12))',
              }}
            >
              <Zigzag color={C.paperLt} />
              <div
                style={{
                  background: C.paperLt,
                  padding: '10px clamp(24px, 5vw, 72px) 22px',
                }}
              >
                <PunchHoles count={28} />
            <div className="koddly-footer-grid" style={{ paddingTop: 22 }}>
              <div>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    marginBottom: 0,
                  }}
                >
                  <div
                    style={{
                      width: 36,
                      height: 36,
                      borderRadius: 8,
                      overflow: 'hidden',
                      flexShrink: 0,
                    }}
                  >
                    <img
                      src="/koddlylogo3.png"
                      alt=""
                      width={36}
                      height={36}
                      style={{ width: '100%', height: '100%', display: 'block' }}
                    />
                  </div>
                  <span
                    style={{
                      fontFamily: FONT,
                      fontSize: 26,
                      fontWeight: 700,
                      letterSpacing: '0.06em',
                      color: C.ink,
                    }}
                  >
                    Koddly
                  </span>
                </div>
                <p
                  style={{
                    fontFamily: FONT,
                    fontSize: 13,
                    fontWeight: 600,
                    lineHeight: 1.45,
                    color: C.ink,
                    margin: '14px 0 0',
                    maxWidth: 280,
                  }}
                >
                  One QR for restaurants and rent.
                </p>
                <p
                  style={{
                    fontFamily: FONT,
                    fontSize: 11,
                    fontWeight: 400,
                    lineHeight: 1.55,
                    color: `${C.ink}99`,
                    margin: '8px 0 0',
                    maxWidth: 280,
                  }}
                >
                  URSB-registered data controller under Uganda’s Data Protection and Privacy
                  Act. Lawful MoMo and tenant KYC processing, with access-request, breach-notice,
                  and cross-border transfer safeguards.
                </p>
                <div
                  className="koddly-footer-social"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    marginTop: 18,
                  }}
                >
                  {SOCIAL_ICONS.map(({ label, icon }) => (
                    <span
                      key={label}
                      aria-label={label}
                      title={label}
                      style={{
                        display: 'grid',
                        placeItems: 'center',
                        width: 36,
                        height: 36,
                        color: C.ink,
                      }}
                    >
                      {icon}
                    </span>
                  ))}
                </div>
              </div>

              <div>
                <div
                  style={{
                    fontSize: 11,
                    fontWeight: 700,
                    letterSpacing: '0.12em',
                    color: C.stamp,
                    marginBottom: 12,
                  }}
                >
                  PRODUCT
                </div>

                {([
                  { label: 'QR Menus', onClick: onOpenRestaurantPortal ?? onGetStarted },
                  { label: 'Order Dashboard', onClick: onOpenRestaurantPortal ?? onGetStarted },
                  /* 'Event Ticketing', - Hidden for now */
                  { label: 'Rent Collection', onClick: onOpenRentManager },
                ] as const).map(({ label: l, onClick }) => (
                  <button
                    key={l}
                    type="button"
                    onClick={onClick}
                    style={{
                      display: 'block',
                      fontSize: 12,
                      fontWeight: 400,
                      color: '#000000',
                      marginBottom: 8,
                      background: 'none',
                      border: 'none',
                      padding: 0,
                      cursor: 'pointer',
                      fontFamily: FONT,
                      textAlign: 'left',
                      textDecoration: 'none',
                    }}
                    onMouseEnter={(e) => (e.currentTarget.style.textDecoration = 'underline')}
                    onMouseLeave={(e) => (e.currentTarget.style.textDecoration = 'none')}
                  >
                    {l}
                  </button>
                ))}
              </div>

              <div>
                <div
                  style={{
                    fontSize: 11,
                    fontWeight: 700,
                    letterSpacing: '0.12em',
                    color: C.stamp,
                    marginBottom: 12,
                  }}
                >
                  COMPANY
                </div>

                {[
                  { label: 'About', href: undefined },
                  { label: 'Contact', href: 'mailto:support@koddly.app' },
                  { label: 'Support', href: 'mailto:support@koddly.app' },
                ].map(({ label: l, href }) =>
                  href ? (
                    <a
                      key={l}
                      href={href}
                      style={{
                        display: 'block',
                        fontSize: 12,
                        fontWeight: 400,
                        color: C.ink,
                        marginBottom: 8,
                        fontFamily: FONT,
                        textDecoration: 'none',
                      }}
                    >
                      {l}
                    </a>
                  ) : (
                    <button
                      key={l}
                      type="button"
                      style={{
                        display: 'block',
                        fontSize: 12,
                        fontWeight: 400,
                        color: C.ink,
                        marginBottom: 8,
                        background: 'none',
                        border: 'none',
                        padding: 0,
                        cursor: 'pointer',
                        fontFamily: FONT,
                        textAlign: 'left',
                        textDecoration: 'none',
                      }}
                      onMouseEnter={(e) => (e.currentTarget.style.textDecoration = 'underline')}
                      onMouseLeave={(e) => (e.currentTarget.style.textDecoration = 'none')}
                    >
                      {l}
                    </button>
                  )
                )}
              </div>

              <div>
                <div
                  style={{
                    fontSize: 11,
                    fontWeight: 700,
                    letterSpacing: '0.12em',
                    color: C.stamp,
                    marginBottom: 12,
                  }}
                >
                  LEGAL
                </div>

                {[
                  'Terms of Service',
                  'Privacy Policy',
                ].map((l) => (
                  <button
                    key={l}
                    type="button"
                    style={{
                      display: 'block',
                      fontSize: 12,
                      fontWeight: 400,
                      color: '#000000',
                      marginBottom: 8,
                      background: 'none',
                      border: 'none',
                      padding: 0,
                      cursor: 'pointer',
                      fontFamily: FONT,
                      textAlign: 'left',
                      textDecoration: 'none',
                    }}
                    onMouseEnter={(e) => (e.currentTarget.style.textDecoration = 'underline')}
                    onMouseLeave={(e) => (e.currentTarget.style.textDecoration = 'none')}
                  >
                    {l}
                  </button>
                ))}
              </div>
            </div>

            <div
              className="koddly-footer-bottom"
              style={{
                borderTop: `1px dashed ${C.ink}44`,
                paddingTop: 16,
                fontSize: 11,
                fontWeight: 400,
                color: C.ink,
              }}
            >
              <span style={{ fontWeight: 700, letterSpacing: '0.08em', color: C.stamp }}>
                ONE PLATFORM
              </span>
              <span style={{ fontWeight: 700 }}>
                Koddly is a product of Qbilabs SMC Ltd. © {new Date().getFullYear()}. All rights reserved.
              </span>
            </div>
              </div>
            </div>
          </div>
        </footer>
      </div>
    </div>
  )
}
