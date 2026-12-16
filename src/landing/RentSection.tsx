import { useState, useEffect } from 'react'
import { Key, Banknote, Wrench, FileText } from 'lucide-react'
import { C, FONT } from './tokens'
import { Zigzag } from './primitives'
import { statusChip } from './EventHero'
import { Polaroid } from './Marketing'

/* -------------------------------------------------------------
   Rent collection — animated rent ledger scene
   ------------------------------------------------------------- */

const rentUnits = [
  { unit: 'A1', tenant: 'Nakato Grace',   status: 'PAID',    amount: '450,000' },
  { unit: 'A2', tenant: 'Ssemakula Dan',  status: 'OVERDUE', amount: '380,000' },
  { unit: 'B1', tenant: 'Atim Christine', status: 'PAID',    amount: '520,000' },
  { unit: 'B2', tenant: 'Okello James',   status: 'UNPAID',  amount: '400,000' },
  { unit: 'C1', tenant: 'Nambi Sarah',    status: 'PARTIAL', amount: '460,000' },
]

export function RentLedger() {
  const [visible, setVisible] = useState(0)
  const [highlight, setHighlight] = useState<number | null>(null)

  useEffect(() => {
    let cancelled = false

    function run() {
      setVisible(0)
      setHighlight(null)
      let i = 0
      const iv = setInterval(() => {
        if (cancelled) return
        i += 1
        setVisible(i)
        if (i >= rentUnits.length) {
          clearInterval(iv)
          // pulse overdue row
          setTimeout(() => { if (!cancelled) setHighlight(1) }, 600)
          setTimeout(() => { if (!cancelled) setHighlight(null) }, 1800)
          setTimeout(() => { if (!cancelled) run() }, 5000)
        }
      }, 420)
      return () => clearInterval(iv)
    }

    const stop = run()
    return () => { cancelled = true; stop?.() }
  }, [])

  return (
    <div style={{ position: 'relative', width: 300, transform: 'rotate(-1.2deg)' }}>
      <div style={{ boxShadow: '0 30px 60px rgba(38,32,26,0.25)', borderRadius: 3, overflow: 'hidden' }}>
        <Zigzag />
        <div style={{ background: C.paperLt, padding: '20px 22px 26px', fontFamily: FONT }}>
          {/* Header */}
          <div style={{ textAlign: 'center', marginBottom: 4 }}>
            <div style={{ fontWeight: 800, fontSize: 20, letterSpacing: '0.06em', color: C.ink }}>Koddly</div>
            <div style={{ fontSize: 9.5, fontWeight: 500, color: C.inkSoft, letterSpacing: '0.1em' }}>SUNSET COURT — RENT LEDGER</div>
          </div>
          <div style={{ borderTop: `1px dashed ${C.ink}55`, margin: '12px 0' }} />

          {/* Column headers */}
          <div style={{ display: 'grid', gridTemplateColumns: '28px 1fr auto', gap: '0 8px', fontSize: 8.5, fontWeight: 700, letterSpacing: '0.1em', color: C.inkSoft, marginBottom: 8 }}>
            <span>UNIT</span><span>TENANT</span><span>STATUS</span>
          </div>

          {/* Rows */}
          <div style={{ minHeight: rentUnits.length * 32 }}>
            {rentUnits.map((r, i) => (
              <div key={r.unit} style={{
                display: 'grid',
                gridTemplateColumns: '28px 1fr auto',
                gap: '0 8px',
                alignItems: 'center',
                padding: '5px 6px',
                marginBottom: 2,
                borderRadius: 5,
                background: highlight === i
                  ? `${C.stamp}18`
                  : i % 2 === 0 ? `${C.ink}05` : 'transparent',
                opacity: i < visible ? 1 : 0,
                transform: i < visible ? 'translateY(0)' : 'translateY(4px)',
                transition: 'opacity .25s ease, transform .25s ease, background .4s ease',
              }}>
                <span style={{ fontSize: 10.5, fontWeight: 800, color: C.stamp }}>{r.unit}</span>
                <span style={{ fontSize: 11, fontWeight: 500, color: C.ink, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.tenant}</span>
                {statusChip(r.status)}
              </div>
            ))}
          </div>

          <div style={{ borderTop: `1px dashed ${C.ink}55`, margin: '12px 0 8px' }} />
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, fontWeight: 600, color: C.inkSoft }}>
            <span>{visible} / {rentUnits.length} UNITS LOADED</span>
            <span style={{ color: C.ok }}>
              {visible >= rentUnits.length ? '? LIVE' : '? SYNCING—'}
            </span>
          </div>

          {/* Barcode nod */}
          <div style={{ display: 'flex', gap: 1.5, marginTop: 14, justifyContent: 'center' }}>
            {Array.from({ length: 34 }, (_, i) => (
              <div key={i} style={{ width: 2, height: (i * 7) % 5 === 0 ? 20 : 12, background: C.ink }} />
            ))}
          </div>
        </div>
        <Zigzag flip />
      </div>
    </div>
  )
}

const rentFeatures = [
  {
    Icon: Key,
    title: 'Tenant QR access',
    body: 'Each tenant gets a personal QR link. Scan to pay, view history, request maintenance.',
    photo: 'https://images.unsplash.com/photo-1560448204-e02f11c3d0e2?auto=format&fit=crop&w=500&q=80',
    objectPosition: 'center 40%',
  },
  {
    Icon: Banknote,
    title: 'Rent collection',
    body: 'Mobile money payments straight to your ledger. Track paid, partial, and overdue in one view.',
    photo: '/landing/mobile-money-couple.jpg',
    objectPosition: 'center 25%',
  },
  {
    Icon: Wrench,
    title: 'Maintenance requests',
    body: 'Tenants report issues from their phone. You track and close them from the dashboard.',
    photo: '/landing/tenant-phone.jpg',
    objectPosition: 'center 30%',
  },
  {
    Icon: FileText,
    title: 'Lease management',
    body: 'Move-in dates, lease terms, renewal notices. Everything in one place.',
    photo: '/landing/manager-portrait.jpg',
    objectPosition: 'center 18%',
  },
]

export function RentFeatureCards() {
  const rot = [1.2, -0.8, 0.6, -1.4]
  return (
    <div style={{ maxWidth: 1040, margin: '0 auto' }}>
      <h2 style={{
        textAlign: 'center', fontFamily: FONT, fontWeight: 800, fontSize: 20,
        letterSpacing: '0.08em', color: C.ink, marginBottom: 30,
      }}>
        WHAT'S INCLUDED
      </h2>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 20 }}>
        {rentFeatures.map(({ Icon, title, body, photo, objectPosition }, i) => (
          <div key={title} style={{
            position: 'relative', background: C.paperLt, borderRadius: 4,
            padding: '0 20px 22px',
            boxShadow: '0 14px 30px rgba(38,32,26,0.14)',
            transform: `rotate(${rot[i]}deg)`,
          }}>
            <Zigzag />
            <div style={{ position: 'relative', margin: '0 -20px', padding: '14px 16px 0', background: `linear-gradient(180deg, ${C.paper} 0%, ${C.paperLt} 100%)` }}>
              <div style={{
                position: 'absolute', top: 6, left: '50%',
                transform: `translateX(-50%) rotate(${rot[i] > 0 ? -5 : 5}deg)`,
                width: 48, height: 16, background: C.stamp, opacity: 0.5,
                boxShadow: '0 2px 4px rgba(38,32,26,0.12)', zIndex: 2, pointerEvents: 'none',
              }} />
              <div style={{
                position: 'relative', height: 128, overflow: 'hidden', borderRadius: 4,
                border: `1px solid ${C.spike}40`,
                boxShadow: 'inset 0 0 0 1px rgba(255,255,255,0.45), 0 10px 22px rgba(38,32,26,0.16)',
                background: C.paper,
              }}>
                <img src={photo} alt="" loading="lazy" decoding="async" style={{
                  width: '100%', height: '100%', objectFit: 'cover',
                  objectPosition, display: 'block',
                  filter: 'sepia(0.14) contrast(1.06) saturate(1.08)', transform: 'scale(1.02)',
                }} />
                <div style={{ position: 'absolute', inset: 0, background: `linear-gradient(180deg, rgba(239,230,210,0.05) 0%, rgba(239,230,210,0.55) 88%, rgba(247,241,227,0.95) 100%)` }} />
              </div>
            </div>
            <div style={{ padding: '0 0 4px' }}>
              <div style={{
                width: 38, height: 38, borderRadius: 8, background: C.paperLt,
                border: `1.5px solid ${C.stamp}55`, display: 'flex', alignItems: 'center',
                justifyContent: 'center', marginTop: -22, marginBottom: 14,
                boxShadow: '0 4px 10px rgba(38,32,26,0.18)', position: 'relative', zIndex: 1,
              }}>
                <Icon size={17} color={C.stamp} strokeWidth={2} />
              </div>
              <h3 style={{
                fontFamily: FONT, fontWeight: 800, fontSize: 'clamp(14px, 2vw, 16px)',
                letterSpacing: '0.02em', color: C.ink, marginBottom: 8, lineHeight: 1.3,
              }}>
                {title.toUpperCase()}
              </h3>
              <p style={{
                fontFamily: FONT, fontSize: 'clamp(12px, 1.5vw, 13.5px)', fontWeight: 400,
                lineHeight: 1.65, color: C.inkSoft, margin: 0,
              }}>
                {body}
              </p>
            </div>
            <Zigzag flip />
          </div>
        ))}
      </div>
    </div>
  )
}

const rentPhotos = [
  {
    url: 'https://images.unsplash.com/photo-1545324418-cc1a3fa10c00?auto=format&fit=crop&w=500&q=80',
    caption: 'Units, tracked',
    rot: -4,
  },
  {
    url: '/landing/rent-paid-online.jpg',
    caption: 'Rent, paid on time',
    rot: 3,
  },
  {
    url: '/landing/manager-onsite.jpg',
    caption: 'Managers, on site',
    rot: -2,
  },
  {
    url: 'https://images.unsplash.com/photo-1523217582562-09d0def993a6?auto=format&fit=crop&w=500&q=80',
    caption: 'Homes, looked after',
    rot: 5,
  },
]

export function RentPhotoStrip() {
  return (
    <section style={{ padding: '10px 24px 90px' }}>
      <div style={{ fontFamily: FONT, fontSize: 11.5, fontWeight: 600, color: C.stamp, letterSpacing: '0.1em', marginBottom: 10, textAlign: 'center' }}>
        FROM THE PROPERTY
      </div>
      <h2 style={{ fontFamily: FONT, fontWeight: 700, fontSize: 'clamp(18px,2.5vw,26px)', letterSpacing: '-0.01em', color: C.inkSoft, margin: '0 0 34px', textAlign: 'center' }}>
        Real landlords for Real tenants
      </h2>
      <div style={{ display: 'flex', justifyContent: 'center', gap: 28, flexWrap: 'wrap', maxWidth: 1000, margin: '0 auto' }}>
        {rentPhotos.map((p) => (
          <Polaroid key={p.caption} {...p} />
        ))}
      </div>
    </section>
  )
}
