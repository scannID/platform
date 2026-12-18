import keycloak from '../keycloak'
import { getStaffBusinessId } from './client'

export type AttachmentEntityType =
  | 'PURCHASE_ORDER'
  | 'SUPPLIER'
  | 'RENT_LEASE'
  | 'RENT_EXPENSE'
  | 'ORDER'

export type AttachmentDocType =
  | 'INVOICE'
  | 'DELIVERY_NOTE'
  | 'RECEIPT'
  | 'VOUCHER'
  | 'CONTRACT'
  | 'CREDIT_NOTE'
  | 'DEBIT_NOTE'
  | 'BANK_STATEMENT'
  | 'OTHER'

export interface DocumentAttachment {
  id: string
  entityType: AttachmentEntityType
  entityId: string
  docType: AttachmentDocType
  fileName: string
  mimeType: string
  fileSize: number
  note: string | null
  uploadedBy: string
  createdAt: string
}

export const DOC_TYPE_LABELS: Record<AttachmentDocType, string> = {
  INVOICE: 'Invoice',
  DELIVERY_NOTE: 'Delivery Note',
  RECEIPT: 'Receipt',
  VOUCHER: 'Payment Voucher',
  CONTRACT: 'Contract / Lease',
  CREDIT_NOTE: 'Credit Note',
  DEBIT_NOTE: 'Debit Note',
  BANK_STATEMENT: 'Bank Statement',
  OTHER: 'Other',
}

function resolveApiBase(): string {
  if (typeof window !== 'undefined') {
    const { protocol, port } = window.location
    if (protocol === 'https:' || port === '5173' || port === '5174' || import.meta.env.DEV) {
      return '/api'
    }
    const configured = String(import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '')
    if (configured) return configured
    return `${protocol}//${window.location.hostname}:4000/api`
  }
  return import.meta.env.VITE_API_BASE_URL || 'http://localhost:4000/api'
}

const API_BASE = resolveApiBase()
const RENT_ACCESS_KEY_STORAGE = 'scanny-rent-access-key'

async function buildAuthHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = {}
  if (keycloak.authenticated) {
    try {
      await keycloak.updateToken(30)
    } catch {
      // let server return 401 if expired
    }
    if (keycloak.token) {
      headers.Authorization = `Bearer ${keycloak.token}`
    }
    const staffBusinessId = getStaffBusinessId()
    if (staffBusinessId) {
      headers['X-Staff-Business'] = staffBusinessId
    }
  } else if (typeof window !== 'undefined') {
    const rentKey = localStorage.getItem(RENT_ACCESS_KEY_STORAGE)
    if (rentKey) {
      headers['X-Rent-Access-Key'] = rentKey
    }
  }
  return headers
}

async function parseError(res: Response): Promise<string> {
  try {
    const body = await res.json()
    return body?.message || body?.error || `Request failed (${res.status})`
  } catch {
    return `Request failed (${res.status})`
  }
}

export const attachmentsApi = {
  async list(entityType: AttachmentEntityType, entityId: string): Promise<DocumentAttachment[]> {
    const headers = await buildAuthHeaders()
    const params = new URLSearchParams({ entityType, entityId })
    const res = await fetch(`${API_BASE}/attachments?${params.toString()}`, { headers })
    if (!res.ok) throw new Error(await parseError(res))
    const data = await res.json()
    return Array.isArray(data?.items) ? data.items : []
  },

  async upload(params: {
    entityType: AttachmentEntityType
    entityId: string
    docType: AttachmentDocType
    file: File
    note?: string
  }): Promise<DocumentAttachment> {
    const headers = await buildAuthHeaders()
    const form = new FormData()
    form.append('entityType', params.entityType)
    form.append('entityId', params.entityId)
    form.append('docType', params.docType)
    if (params.note?.trim()) {
      form.append('note', params.note.trim())
    }
    form.append('file', params.file)

    const res = await fetch(`${API_BASE}/attachments`, {
      method: 'POST',
      headers,
      body: form,
    })
    if (!res.ok) throw new Error(await parseError(res))
    return res.json()
  },

  async openOrDownload(attachment: DocumentAttachment, forceDownload = false): Promise<void> {
    const headers = await buildAuthHeaders()
    const url = `${API_BASE}/attachments/${encodeURIComponent(attachment.id)}/download${forceDownload ? '?download=true' : ''}`
    const res = await fetch(url, { headers })
    if (!res.ok) throw new Error(await parseError(res))
    const blob = await res.blob()
    const blobUrl = URL.createObjectURL(blob)

    if (forceDownload) {
      const a = document.createElement('a')
      a.href = blobUrl
      a.download = attachment.fileName
      document.body.appendChild(a)
      a.click()
      a.remove()
    } else {
      window.open(blobUrl, '_blank', 'noopener,noreferrer')
    }
    setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000)
  },

  async remove(id: string): Promise<void> {
    const headers = await buildAuthHeaders()
    const res = await fetch(`${API_BASE}/attachments/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers,
    })
    if (!res.ok) throw new Error(await parseError(res))
  },
}
