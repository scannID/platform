import { useMemo, useState } from 'react'
import { ArrowLeft, Bath, BedDouble, Minus, Plus, Users } from 'lucide-react'
import type { CatalogItem } from '../../api/types'
import { isLodgingItem, nightsBetween } from '../../lib/catalogCart'
import { discountPercentOf, effectivePrice } from '../../lib/catalogPricing'
import { getCategoryImage } from '../../lib/categoryImages'
import { currency } from '../utils'
import { DatePicker } from '../../components/ui/date-picker'

const MAX_NIGHTS = 60

function todayIso() {
  const d = new Date()
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function addDaysIso(iso: string, days: number) {
  const d = new Date(`${iso}T00:00:00`)
  d.setDate(d.getDate() + days)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function StayStep({
  items,
  onAddStay,
}: {
  items: CatalogItem[]
  onAddStay: (itemId: string, checkInDate: string, checkOutDate: string) => void
}) {
  const lodging = useMemo(
    () =>
      items.filter(
        (item) =>
          item.available &&
          isLodgingItem(item) &&
          // Occupied / booked / maintenance stay hidden until the room is vacated.
          item.roomStatus === 'VACANT',
      ),
    [items],
  )
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [checkIn, setCheckIn] = useState(todayIso())
  const [checkOut, setCheckOut] = useState(addDaysIso(todayIso(), 1))
  const [galleryIndex, setGalleryIndex] = useState(0)
  const [checkInError, setCheckInError] = useState<string | null>(null)
  const [checkOutError, setCheckOutError] = useState<string | null>(null)

  const selected = selectedId ? lodging.find((item) => item.id === selectedId) ?? null : null
  const minCheckIn = todayIso()
  const datesValid = Boolean(checkIn && checkOut && checkIn >= minCheckIn && checkOut > checkIn)
  const nights = datesValid ? nightsBetween(checkIn, checkOut) : 0
  const gallery = selected
    ? selected.imageUrls?.length
      ? selected.imageUrls
      : selected.imageUrl
        ? [selected.imageUrl]
        : []
    : []

  function openItem(item: CatalogItem) {
    setSelectedId(item.id)
    setGalleryIndex(0)
    setCheckInError(null)
    setCheckOutError(null)
    setCheckIn(todayIso())
    setCheckOut(addDaysIso(todayIso(), 1))
  }

  function validateDates(nextCheckIn = checkIn, nextCheckOut = checkOut) {
    let ok = true
    if (!nextCheckIn.trim()) {
      setCheckInError('Select a check-in date')
      ok = false
    } else if (nextCheckIn < minCheckIn) {
      setCheckInError('Check-in can’t be in the past')
      ok = false
    } else {
      setCheckInError(null)
    }

    if (!nextCheckOut.trim()) {
      setCheckOutError('Select a check-out date')
      ok = false
    } else if (nextCheckIn && nextCheckOut <= nextCheckIn) {
      setCheckOutError('Check-out must be after check-in')
      ok = false
    } else {
      setCheckOutError(null)
    }
    return ok
  }

  function book() {
    if (!selected) return
    if (!validateDates()) return
    onAddStay(selected.id, checkIn, checkOut)
  }

  if (selected) {
    const off = discountPercentOf(selected)
    const nightly = effectivePrice(selected)
    const stayTotal = nightly * nights
    return (
      <div className="cm-step cm-step-enter cm-panel">
        <button type="button" className="cm-ghost-btn" onClick={() => setSelectedId(null)} aria-label="Back to all rooms">
          <ArrowLeft size={16} />
        </button>
        <div className="cm-stay-gallery">
          {gallery.length > 0 ? (
            <img src={gallery[Math.min(galleryIndex, gallery.length - 1)]} alt="" />
          ) : (
            <div className="cm-stay-gallery-empty">No photos yet</div>
          )}
          {gallery.length > 1 ? (
            <div className="cm-stay-thumbs">
              {gallery.map((url, index) => (
                <button
                  key={`${url}-${index}`}
                  type="button"
                  className={index === galleryIndex ? 'active' : undefined}
                  onClick={() => setGalleryIndex(index)}
                >
                  <img src={url} alt="" />
                </button>
              ))}
            </div>
          ) : null}
        </div>
        <div className="cm-stay-head">
          <div>
            <p className="cm-stay-kind">{selected.itemKind === 'SUITE' ? 'Suite' : 'Room'}</p>
            <h2>{selected.name}</h2>
          </div>
          <strong className="cm-stay-amount">
            {currency(nightly)}
            <span className="cm-muted"> / night</span>
            {off > 0 ? <span className="cm-price-was">{currency(selected.price)}</span> : null}
          </strong>
        </div>
        <p className="cm-muted">{selected.description}</p>
        <div className="cm-stay-meta">
          <span><Users size={14} /> {selected.capacity ?? 1} guests</span>
          <span><BedDouble size={14} /> {selected.unitsAvailable ?? 1} units</span>
          {(selected.amenities?.length ?? 0) > 0 ? (
            <span><Bath size={14} /> {selected.amenities!.slice(0, 3).join(', ')}</span>
          ) : null}
        </div>
        {(selected.amenities?.length ?? 0) > 0 ? (
          <div className="cm-stay-amenities">
            {selected.amenities!.map((amenity) => (
              <span key={amenity}>{amenity}</span>
            ))}
          </div>
        ) : null}
        {selected.details ? <p className="cm-stay-details">{selected.details}</p> : null}

        <div className="cm-stay-dates">
          <label>
            Check-in
            <DatePicker
              value={checkIn}
              min={minCheckIn}
              aria-required={true}
              aria-invalid={Boolean(checkInError)}
              onChange={(next) => {
                if (!next) return
                setCheckIn(next)
                const keepNights = Math.max(1, datesValid ? nights : 1)
                const newOut = addDaysIso(next, keepNights)
                setCheckOut(newOut)
                validateDates(next, newOut)
              }}
              placeholder="Check-in date"
            />
            {checkInError ? <span className="cm-field-error">{checkInError}</span> : null}
          </label>

          <label>
            Nights
            <div className="cm-stay-night-row" role="group" aria-label="Number of nights">
              <button
                type="button"
                className="cm-stay-night-btn"
                aria-label="Fewer nights"
                disabled={!checkIn || nights <= 1}
                onClick={() => {
                  if (!checkIn || nights <= 1) return
                  const nextNights = nights - 1
                  const newOut = addDaysIso(checkIn, nextNights)
                  setCheckOut(newOut)
                  validateDates(checkIn, newOut)
                }}
              >
                <Minus size={16} />
              </button>
              <div className="cm-stay-night-display">
                <span className="cm-stay-night-count">{Math.max(nights, 1)}</span>
                <span className="cm-stay-night-label">
                  night{Math.max(nights, 1) === 1 ? '' : 's'}
                </span>
                {datesValid ? (
                  <span className="cm-stay-night-date">out {checkOut}</span>
                ) : null}
              </div>
              <button
                type="button"
                className="cm-stay-night-btn"
                aria-label="More nights"
                disabled={!checkIn || nights >= MAX_NIGHTS}
                onClick={() => {
                  if (!checkIn || nights >= MAX_NIGHTS) return
                  const nextNights = Math.max(1, nights) + 1
                  const newOut = addDaysIso(checkIn, nextNights)
                  setCheckOut(newOut)
                  validateDates(checkIn, newOut)
                }}
              >
                <Plus size={16} />
              </button>
            </div>
            <DatePicker
              triggerClassName="cm-stay-checkout-picker"
              value={checkOut}
              min={checkIn ? addDaysIso(checkIn, 1) : addDaysIso(minCheckIn, 1)}
              aria-required={true}
              aria-invalid={Boolean(checkOutError)}
              aria-label="Check-out date"
              onChange={(next) => {
                setCheckOut(next)
                validateDates(checkIn, next)
              }}
              placeholder="Or pick check-out date"
            />
            {checkOutError ? <span className="cm-field-error">{checkOutError}</span> : null}
          </label>
        </div>
        <p className="cm-muted">
          {datesValid
            ? <>{nights} night{nights === 1 ? '' : 's'} · <span className="cm-stay-amount">{currency(stayTotal)}</span></>
            : 'Choose check-in and nights'}
        </p>
        <button type="button" className="cm-primary cm-full" onClick={book} disabled={!datesValid}>
          Add stay to cart
        </button>
      </div>
    )
  }

  return (
    <div className="cm-step cm-step-enter cm-panel">
      <h2>Stay with us</h2>
      {lodging.length === 0 ? (
        <div className="cm-empty cm-stay-empty" role="status">
          <BedDouble className="cm-stay-empty-icon" aria-hidden />
          <p className="cm-stay-empty-title">No rooms available right now</p>
          <p className="cm-muted">All rooms are currently occupied or reserved. Check back later, or browse food from the Food tab.</p>
        </div>
      ) : (
        <>
          <p className="cm-muted">Pick a room or suite, then choose your dates.</p>
          <div className="cm-stay-grid">
            {lodging.map((item) => {
              const thumb = item.imageUrl || item.imageUrls?.[0] || getCategoryImage(item.category)
              const nightly = effectivePrice(item)
              return (
                <button key={item.id} type="button" className="cm-stay-card" onClick={() => openItem(item)}>
                  <div className="cm-stay-card-media">
                    {thumb ? <img src={thumb} alt="" /> : <span>No photo</span>}
                  </div>
                  <div className="cm-stay-card-body">
                    <strong>{item.name}</strong>
                    <span className="cm-muted">
                      {item.itemKind === 'SUITE' ? 'Suite' : 'Room'} · {item.capacity ?? 1} guests
                    </span>
                    <span className="cm-stay-amount">{currency(nightly)} / night</span>
                  </div>
                </button>
              )
            })}
          </div>
        </>
      )}
    </div>
  )
}
