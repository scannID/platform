import { type CSSProperties, useEffect, useRef, useState } from 'react'
import { ImagePlus, Trash2 } from 'lucide-react'
import { rentDashboardApi } from '../api'
import { btnSecondaryStyle } from './styles'

const MAX_FILE_BYTES = 8 * 1024 * 1024
const MAX_DATA_URL_CHARS = 250_000

/** Reads an image file and shrinks it to a small data URL (PNG, or JPEG when that is still too big). */
async function fileToLogoDataUrl(file: File): Promise<string> {
  if (!/^image\/(png|jpe?g|webp)$/i.test(file.type)) {
    throw new Error('Please choose a PNG, JPG or WebP image.')
  }
  if (file.size > MAX_FILE_BYTES) throw new Error('That image is too large (max 8 MB).')

  const bitmapUrl = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image()
      el.onload = () => resolve(el)
      el.onerror = () => reject(new Error('Could not read that image.'))
      el.src = bitmapUrl
    })
    for (const size of [320, 240, 160]) {
      const scale = Math.min(1, size / Math.max(img.width, img.height))
      const w = Math.max(1, Math.round(img.width * scale))
      const h = Math.max(1, Math.round(img.height * scale))
      const canvas = document.createElement('canvas')
      canvas.width = w
      canvas.height = h
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new Error('Could not process that image.')
      ctx.drawImage(img, 0, 0, w, h)
      const png = canvas.toDataURL('image/png')
      if (png.length <= MAX_DATA_URL_CHARS) return png
      // Photos compress far better as JPEG (flatten transparency onto white first).
      const flat = document.createElement('canvas')
      flat.width = w
      flat.height = h
      const fctx = flat.getContext('2d')!
      fctx.fillStyle = '#ffffff'
      fctx.fillRect(0, 0, w, h)
      fctx.drawImage(img, 0, 0, w, h)
      const jpg = flat.toDataURL('image/jpeg', 0.85)
      if (jpg.length <= MAX_DATA_URL_CHARS) return jpg
    }
    throw new Error('That image is too detailed. Please use a simpler or smaller logo.')
  } finally {
    URL.revokeObjectURL(bitmapUrl)
  }
}

export function PropertyLogoCard({
  propertyId,
  card,
  title,
  hint,
}: {
  propertyId: string
  card: CSSProperties
  title: CSSProperties
  hint: CSSProperties
}) {
  const [logo, setLogo] = useState<string | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [ok, setOk] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    let cancelled = false
    setLoaded(false)
    setLogo(null)
    setError(null)
    setOk(null)
    rentDashboardApi
      .getPropertyLogo(propertyId)
      .then((r) => {
        if (!cancelled) setLogo(r.logoUrl ?? null)
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoaded(true)
      })
    return () => {
      cancelled = true
    }
  }, [propertyId])

  async function save(next: string | null, message: string) {
    setBusy(true)
    setError(null)
    setOk(null)
    try {
      const r = await rentDashboardApi.setPropertyLogo(propertyId, next)
      setLogo(r.logoUrl ?? null)
      setOk(message)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the logo')
    } finally {
      setBusy(false)
    }
  }

  async function onPick(file: File | undefined) {
    if (!file) return
    setError(null)
    setOk(null)
    try {
      const dataUrl = await fileToLogoDataUrl(file)
      await save(dataUrl, 'Logo saved. Tenants will see it on their pay page and receipts.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not use that image')
    } finally {
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  return (
    <div style={{ ...card, marginBottom: 14 }}>
      <div>
        <p style={title}>Property logo</p>
        <p style={hint}>Shown to tenants on their pay page and rent receipts. PNG, JPG or WebP; it is resized automatically.</p>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
        <div
          style={{
            width: 84,
            height: 84,
            borderRadius: 16,
            border: '1px dashed var(--border)',
            background: 'var(--muted)',
            display: 'grid',
            placeItems: 'center',
            overflow: 'hidden',
            flexShrink: 0,
          }}
        >
          {logo ? (
            <img src={logo} alt="Property logo" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
          ) : (
            <ImagePlus size={26} style={{ opacity: 0.3 }} aria-hidden="true" />
          )}
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <input
            ref={inputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            style={{ display: 'none' }}
            onChange={(e) => void onPick(e.target.files?.[0])}
          />
          <button
            type="button"
            style={{ ...btnSecondaryStyle, fontSize: 13, padding: '8px 14px' }}
            disabled={busy || !loaded}
            onClick={() => inputRef.current?.click()}
          >
            {busy ? 'Saving…' : logo ? 'Change logo' : 'Upload logo'}
          </button>
          {logo && (
            <button
              type="button"
              style={{ ...btnSecondaryStyle, fontSize: 13, padding: '8px 14px', display: 'inline-flex', alignItems: 'center', gap: 6 }}
              disabled={busy}
              onClick={() => void save(null, 'Logo removed.')}
            >
              <Trash2 size={14} aria-hidden="true" /> Remove
            </button>
          )}
        </div>
      </div>
      {error && <p style={{ margin: 0, fontSize: 12, color: 'var(--destructive, #dc2626)' }}>{error}</p>}
      {ok && <p style={{ margin: 0, fontSize: 12, color: '#059669' }}>{ok}</p>}
    </div>
  )
}
