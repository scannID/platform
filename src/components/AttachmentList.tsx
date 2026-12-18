import { useCallback, useEffect, useRef, useState } from 'react'
import { Download, ExternalLink, FileText, Paperclip, Trash2, Upload } from 'lucide-react'
import { ConfirmDialog } from './ConfirmDialog'
import {
  attachmentsApi,
  DOC_TYPE_LABELS,
  type AttachmentDocType,
  type AttachmentEntityType,
  type DocumentAttachment,
} from '../api/attachments'

const ACCEPT = '.pdf,.png,.jpg,.jpeg,.webp,.csv,.xls,.xlsx,.doc,.docx'

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-UG', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

export function AttachmentList({
  entityType,
  entityId,
  allowedTypes,
  canEdit = true,
  title = 'Documents',
  compact = false,
}: {
  entityType: AttachmentEntityType
  entityId: string
  allowedTypes: AttachmentDocType[]
  canEdit?: boolean
  title?: string
  compact?: boolean
}) {
  const [items, setItems] = useState<DocumentAttachment[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [showForm, setShowForm] = useState(false)
  const [docType, setDocType] = useState<AttachmentDocType>(allowedTypes[0] ?? 'OTHER')
  const [note, setNote] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [uploading, setUploading] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [pendingDelete, setPendingDelete] = useState<DocumentAttachment | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const list = await attachmentsApi.list(entityType, entityId)
      setItems(list)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load documents')
    } finally {
      setLoading(false)
    }
  }, [entityType, entityId])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    if (!allowedTypes.includes(docType)) {
      setDocType(allowedTypes[0] ?? 'OTHER')
    }
  }, [allowedTypes, docType])

  async function handleUpload(e: React.FormEvent) {
    e.preventDefault()
    if (!file) {
      setError('Select a file first.')
      return
    }
    setUploading(true)
    setError(null)
    try {
      const created = await attachmentsApi.upload({
        entityType,
        entityId,
        docType,
        file,
        note: note.trim() || undefined,
      })
      setItems((prev) => [created, ...prev])
      setFile(null)
      setNote('')
      if (fileInputRef.current) fileInputRef.current.value = ''
      setShowForm(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed')
    } finally {
      setUploading(false)
    }
  }

  async function handleOpen(att: DocumentAttachment, download: boolean) {
    setBusyId(att.id)
    setError(null)
    try {
      await attachmentsApi.openOrDownload(att, download)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not open file')
    } finally {
      setBusyId(null)
    }
  }

  async function confirmDelete() {
    if (!pendingDelete) return
    const att = pendingDelete
    setBusyId(att.id)
    setError(null)
    try {
      await attachmentsApi.remove(att.id)
      setItems((prev) => prev.filter((x) => x.id !== att.id))
      setPendingDelete(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete file')
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className={compact ? 'space-y-2' : 'space-y-3'}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          <Paperclip className="size-3.5" />
          <span>{title}</span>
          {items.length > 0 && (
            <span className="rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-medium text-foreground">
              {items.length}
            </span>
          )}
        </div>
        {canEdit && (
          <button
            type="button"
            onClick={() => setShowForm((v) => !v)}
            className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2 py-1 text-xs font-medium text-foreground hover:bg-muted transition-colors"
          >
            <Upload className="size-3" />
            {showForm ? 'Cancel' : 'Attach'}
          </button>
        )}
      </div>

      {showForm && canEdit && (
        <form
          onSubmit={(e) => void handleUpload(e)}
          className="space-y-2 rounded-lg border border-border bg-muted/30 p-3"
        >
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <label className="grid gap-1 text-xs">
              <span className="font-medium text-muted-foreground">Document type</span>
              <select
                value={docType}
                onChange={(e) => setDocType(e.target.value as AttachmentDocType)}
                disabled={uploading}
                className="h-8 rounded-md border border-border bg-background px-2 text-xs text-foreground"
              >
                {allowedTypes.map((t) => (
                  <option key={t} value={t}>
                    {DOC_TYPE_LABELS[t]}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1 text-xs">
              <span className="font-medium text-muted-foreground">Note (optional)</span>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                disabled={uploading}
                maxLength={500}
                placeholder="e.g. Inv #442, signed copy"
                className="h-8 rounded-md border border-border bg-background px-2 text-xs text-foreground"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept={ACCEPT}
              disabled={uploading}
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              className="text-xs text-muted-foreground file:mr-2 file:rounded-md file:border file:border-border file:bg-background file:px-2 file:py-1 file:text-xs file:font-medium file:text-foreground hover:file:bg-muted"
            />
            <button
              type="submit"
              disabled={uploading || !file}
              className="inline-flex items-center gap-1 rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50"
            >
              {uploading ? 'Uploading…' : 'Upload'}
            </button>
          </div>
        </form>
      )}

      {error && (
        <p className="text-xs text-destructive">{error}</p>
      )}

      {loading ? (
        <p className="text-xs text-muted-foreground">Loading documents…</p>
      ) : items.length === 0 ? (
        <p className="text-xs text-muted-foreground">No documents attached yet.</p>
      ) : (
        <div className="divide-y divide-border rounded-lg border border-border bg-card">
          {items.map((att) => {
            const isBusy = busyId === att.id
            const canPreview = att.mimeType === 'application/pdf' || att.mimeType.startsWith('image/')
            return (
              <div key={att.id} className="flex items-center justify-between gap-2 px-2.5 py-2">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <FileText className="size-3.5 shrink-0 text-muted-foreground" />
                    <span className="truncate text-xs font-medium text-foreground" title={att.fileName}>
                      {att.fileName}
                    </span>
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                    <span className="rounded bg-muted px-1.5 py-0.25 font-medium text-foreground">
                      {DOC_TYPE_LABELS[att.docType] ?? att.docType}
                    </span>
                    <span>{formatSize(att.fileSize)}</span>
                    <span>· {formatDate(att.createdAt)}</span>
                    {att.note && <span className="truncate">· {att.note}</span>}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  {canPreview && (
                    <button
                      type="button"
                      disabled={isBusy}
                      title="Open in new tab"
                      onClick={() => void handleOpen(att, false)}
                      className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50"
                    >
                      <ExternalLink className="size-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={isBusy}
                    title="Download"
                    onClick={() => void handleOpen(att, true)}
                    className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50"
                  >
                    <Download className="size-3.5" />
                  </button>
                  {canEdit && (
                    <button
                      type="button"
                      disabled={isBusy}
                      title="Delete"
                      onClick={() => setPendingDelete(att)}
                      className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-destructive disabled:opacity-50"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}

      <ConfirmDialog
        open={pendingDelete !== null}
        onOpenChange={(open) => { if (!open) setPendingDelete(null) }}
        title="Delete document?"
        description={pendingDelete ? `Delete "${pendingDelete.fileName}"? This cannot be undone.` : ''}
        confirmLabel="Delete"
        destructive
        busy={busyId !== null}
        onConfirm={confirmDelete}
      />
    </div>
  )
}
