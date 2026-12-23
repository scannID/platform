import type { OrderStatus } from '../api/types'
import type { PaymentProvider } from './payments'
import { DEFAULT_SERVICE_FEE_UGX } from './utils'

export interface CustomerReceiptItem {
  itemId?: string
  name: string
  quantity: number
  unitPrice: number
  lineTotal: number
  removedIngredients?: string[]
}

export interface CustomerReceiptSplitPayer {
  name: string
  phone: string
  amount: number
}

export interface CustomerReceipt {
  id: string
  orderId: string
  businessId: string
  businessName: string
  businessLogoUrl?: string | null
  customerName: string
  customerPhone: string
  splitPayers?: CustomerReceiptSplitPayer[]
  items: CustomerReceiptItem[]
  subtotal: number
  serviceFee: number
  total: number
  currency: 'UGX'
  paymentMethod: string
  paymentProvider: PaymentProvider
  paymentReference?: string | null
  paidAt: string
  /** Order fulfillment status (Pending, Preparing, Ready, Completed, etc.). */
  orderStatus?: OrderStatus
  /** Public order ID used to re-check status from the backend on receipt open. */
  orderPublicId?: string | null
  /** Customer phone used with orderPublicId to query the public tracking API. */
  orderPhone?: string | null
  /**
   * URA Fiscal Document Number — populated once the EFRIS submission succeeds
   * (or a fake STUB- value in dev mode). Null until the outbox job completes.
   */
  efrisFdn?: string | null
  /**
   * URA-hosted verification URL for the fiscal receipt QR code.
   * Opens the official URA verification portal when scanned.
   */
  efrisQrUrl?: string | null
}

const STORAGE_KEY = 'scanny-receipts'
const SEEN_STORAGE_KEY = 'scanny-receipts-seen'
const MAX_RECEIPTS = 100

function readSeenIds(): Set<string> {
  try {
    const raw = localStorage.getItem(SEEN_STORAGE_KEY)
    if (!raw) return new Set()
    const parsed = JSON.parse(raw) as string[]
    return new Set(Array.isArray(parsed) ? parsed : [])
  } catch {
    return new Set()
  }
}

function writeSeenIds(ids: Set<string>) {
  try {
    localStorage.setItem(SEEN_STORAGE_KEY, JSON.stringify([...ids]))
  } catch {
    // ignore quota / private mode
  }
}

function readAll(): CustomerReceipt[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as CustomerReceipt[]
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function writeAll(receipts: CustomerReceipt[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(receipts.slice(0, MAX_RECEIPTS)))
  } catch {
    // ignore quota / private mode
  }
}

export function loadReceipts(): CustomerReceipt[] {
  return readAll().sort(
    (a, b) => new Date(b.paidAt).getTime() - new Date(a.paidAt).getTime(),
  )
}

export function getReceiptCount(): number {
  return readAll().length
}

/** Unopened receipts on this device (badge count). */
export function getUnreadReceiptCount(): number {
  const seen = readSeenIds()
  return readAll().filter((receipt) => !seen.has(receipt.id)).length
}

/** Mark one receipt as opened so the badge decrements. */
export function markReceiptSeen(receiptId: string): number {
  const seen = readSeenIds()
  seen.add(receiptId)
  // Drop ids for receipts that no longer exist.
  const existing = new Set(readAll().map((receipt) => receipt.id))
  for (const id of [...seen]) {
    if (!existing.has(id)) seen.delete(id)
  }
  writeSeenIds(seen)
  return getUnreadReceiptCount()
}

export function saveReceipt(receipt: CustomerReceipt): CustomerReceipt[] {
  const existing = readAll()
  if (existing.some((entry) => entry.orderId === receipt.orderId)) {
    return loadReceipts()
  }
  const next = [receipt, ...existing].slice(0, MAX_RECEIPTS)
  writeAll(next)
  return next
}

/** Removes a device-local receipt by id (order id). */
export function deleteReceipt(receiptId: string): CustomerReceipt[] {
  const next = readAll().filter((entry) => entry.id !== receiptId)
  writeAll(next)
  const seen = readSeenIds()
  seen.delete(receiptId)
  writeSeenIds(seen)
  return loadReceipts()
}

/** Updates the stored orderStatus for a receipt — called when kitchen marks order Completed. */
export function updateReceiptStatus(orderId: string, status: OrderStatus): void {
  const all = readAll()
  const updated = all.map((r) =>
    r.orderId === orderId ? { ...r, orderStatus: status } : r,
  )
  writeAll(updated)
}

export function buildReceipt(input: {
  orderId: string
  businessId: string
  businessName: string
  businessLogoUrl?: string | null
  customerName: string
  customerPhone: string
  splitPayers?: CustomerReceiptSplitPayer[]
  items: Array<{
    itemId?: string
    name: string
    quantity: number
    price: number
    removedIngredients?: string[]
  }>
  total: number
  provider: PaymentProvider
  paymentReference?: string | null
  serviceFeeUgx?: number
  orderPublicId?: string | null
  orderPhone?: string | null
}): CustomerReceipt {
  const receiptItems: CustomerReceiptItem[] = input.items.map((item) => ({
    itemId: item.itemId,
    name: item.name,
    quantity: item.quantity,
    unitPrice: item.price,
    lineTotal: item.price * item.quantity,
    removedIngredients: item.removedIngredients,
  }))
  const subtotal = receiptItems.reduce((sum, item) => sum + item.lineTotal, 0)
  const fee = input.serviceFeeUgx ?? DEFAULT_SERVICE_FEE_UGX
  const serviceFee = subtotal > 0 ? fee : 0

  return {
    id: input.orderId,
    orderId: input.orderId,
    businessId: input.businessId,
    businessName: input.businessName,
    businessLogoUrl: input.businessLogoUrl,
    customerName: input.customerName.trim(),
    customerPhone: input.customerPhone.trim(),
    splitPayers: input.splitPayers && input.splitPayers.length > 0 ? input.splitPayers : undefined,
    items: receiptItems,
    subtotal,
    serviceFee,
    total: Math.max(input.total, subtotal + serviceFee),
    currency: 'UGX',
    paymentMethod: 'Mobile Money',
    paymentProvider: input.provider,
    paymentReference: input.paymentReference,
    paidAt: new Date().toISOString(),
    orderPublicId: input.orderPublicId ?? null,
    orderPhone: input.orderPhone ?? null,
  }
}

export function formatReceiptDate(iso: string) {
  return new Date(iso).toLocaleString([], {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function formatReceiptDay(iso: string) {
  return new Date(iso).toLocaleDateString([], {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}
