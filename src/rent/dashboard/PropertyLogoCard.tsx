import { useEffect, useRef, useState } from 'react'
import { ImagePlus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { rentDashboardApi } from '../api'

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

export function PropertyLogoCard({ propertyId }: { propertyId: string }) {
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
    <Card>
      <CardHeader>
        <CardTitle>Property logo</CardTitle>
        <CardDescription>
          Shown to tenants on their pay page and rent receipts. PNG, JPG or WebP; it is resized automatically.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-center gap-4">
          <div className="grid h-[84px] w-[84px] shrink-0 place-items-center overflow-hidden rounded-2xl border border-dashed border-border bg-muted">
            {logo ? (
              <img src={logo} alt="Property logo" className="h-full w-full object-contain" />
            ) : (
              <ImagePlus className="h-6 w-6 opacity-30" aria-hidden="true" />
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <input
              ref={inputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(e) => void onPick(e.target.files?.[0])}
            />
            <Button type="button" variant="outline" disabled={busy || !loaded} onClick={() => inputRef.current?.click()}>
              {busy ? 'Saving…' : logo ? 'Change logo' : 'Upload logo'}
            </Button>
            {logo && (
              <Button type="button" variant="outline" disabled={busy} onClick={() => void save(null, 'Logo removed.')}>
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                Remove
              </Button>
            )}
          </div>
        </div>
        {error && <p className="text-sm text-destructive">{error}</p>}
        {ok && <p className="text-sm text-emerald-600">{ok}</p>}
      </CardContent>
    </Card>
  )
}
