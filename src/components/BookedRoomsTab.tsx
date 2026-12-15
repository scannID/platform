import { useCallback, useEffect, useState } from 'react'
import { toast } from 'sonner'
import { BedDouble, LogIn, LogOut, Wrench, ArrowRight } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { DatePicker } from '@/components/ui/date-picker'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import { operationsApi, type BookedRoom } from '../api/operations'
import type { RoomStatus } from '../api/types'
import { PaginationBar } from './PaginationBar'
import { usePagination } from '../hooks/usePagination'

const STATUS_META: Record<
  RoomStatus,
  { label: string; className: string }
> = {
  VACANT:            { label: 'Vacant',        className: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  BOOKED:            { label: 'Booked',         className: 'bg-blue-50 text-blue-700 border-blue-200' },
  OCCUPIED:          { label: 'Occupied',       className: 'bg-amber-50 text-amber-700 border-amber-200' },
  CHECKOUT_PENDING:  { label: 'Checkout Due',   className: 'bg-red-50 text-red-700 border-red-200' },
  UNDER_MAINTENANCE: { label: 'Maintenance',    className: 'bg-muted text-muted-foreground' },
}

/** Paid stay covering today → Occupied; otherwise prefer Booked over stale Vacant. */
function effectiveStatus(room: BookedRoom): RoomStatus {
  const booking = room.currentBooking
  if (booking) {
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    const checkIn = new Date(booking.checkIn)
    const checkOut = new Date(booking.checkOut)
    checkIn.setHours(0, 0, 0, 0)
    checkOut.setHours(0, 0, 0, 0)
    if (checkIn <= today && today < checkOut) {
      return room.roomStatus === 'CHECKOUT_PENDING' ? 'CHECKOUT_PENDING' : 'OCCUPIED'
    }
    if (room.roomStatus === 'VACANT' || !room.roomStatus) {
      return 'BOOKED'
    }
  }
  return room.roomStatus
}

function RoomStatusBadge({ status }: { status: RoomStatus }) {
  const meta = STATUS_META[status] ?? STATUS_META.VACANT
  return (
    <Badge variant="secondary" className={`text-[10px] px-1.5 py-0 h-5 ${meta.className}`}>
      {meta.label}
    </Badge>
  )
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
}

function currency(amount: number) {
  return new Intl.NumberFormat('en-UG', {
    style: 'currency',
    currency: 'UGX',
    maximumFractionDigits: 0,
  }).format(amount)
}

interface ExtendDialogProps {
  room: BookedRoom
  onConfirm: (newDate: string) => Promise<void>
  onClose: () => void
}

function ExtendDialog({ room, onConfirm, onClose }: ExtendDialogProps) {
  const currentCheckOut = room.currentBooking?.checkOut ?? ''
  const [fallbackMinDate] = useState(
    () => new Date(Date.now() + 86400000).toISOString().slice(0, 10),
  )
  const minDate = currentCheckOut
    ? new Date(new Date(currentCheckOut).getTime() + 86400000).toISOString().slice(0, 10)
    : fallbackMinDate

  const [newDate, setNewDate] = useState(minDate)
  const [loading, setLoading] = useState(false)

  async function handleConfirm() {
    if (!newDate) return
    setLoading(true)
    try {
      await onConfirm(newDate)
    } finally {
      setLoading(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Extend Stay — {room.name}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3 py-2">
          {currentCheckOut ? (
            <p className="text-sm text-muted-foreground">
              Current checkout: <strong>{formatDate(currentCheckOut)}</strong>
            </p>
          ) : null}
          <div className="space-y-1.5">
            <Label htmlFor="new-checkout">New checkout date</Label>
            <DatePicker
              id="new-checkout"
              value={newDate}
              min={minDate}
              onChange={setNewDate}
              aria-label="New checkout date"
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={loading}>Cancel</Button>
          <Button onClick={() => void handleConfirm()} disabled={loading || !newDate}>
            {loading ? 'Saving…' : 'Extend stay'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function BookedRoomsTab({
  businessId,
  refreshKey = 0,
  onRoomsChanged,
}: {
  businessId: string
  /** Bump when a booking arrives so the list updates without a manual refresh. */
  refreshKey?: number
  /** Called when check-in/out/maintenance frees or holds a room (catalog should refresh). */
  onRoomsChanged?: () => void
}) {
  const [rooms, setRooms] = useState<BookedRoom[]>([])
  const [loading, setLoading] = useState(true)
  const [extendRoom, setExtendRoom] = useState<BookedRoom | null>(null)
  const [actionLoading, setActionLoading] = useState<string | null>(null)
  const roomsPagination = usePagination(rooms, { initialPageSize: 10 })

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const data = await operationsApi.listBookedRooms(businessId)
      setRooms(data)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to load booked rooms')
    } finally {
      setLoading(false)
    }
  }, [businessId])

  useEffect(() => { void load() }, [load, refreshKey])

  async function handleCheckIn(room: BookedRoom) {
    setActionLoading(room.itemId + ':checkin')
    try {
      const updated = await operationsApi.roomCheckIn(businessId, room.itemId)
      setRooms((prev) => prev.map((r) => r.itemId === updated.itemId ? updated : r))
      onRoomsChanged?.()
      toast.success(`${room.name} — guest checked in`)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to check in')
    } finally {
      setActionLoading(null)
    }
  }

  async function handleCheckOut(room: BookedRoom) {
    setActionLoading(room.itemId + ':checkout')
    try {
      const updated = await operationsApi.roomCheckOut(businessId, room.itemId)
      if (updated.roomStatus === 'VACANT' && !updated.currentBooking) {
        setRooms((prev) => prev.filter((r) => r.itemId !== updated.itemId))
        toast.success(`${room.name} — checked out, now vacant`)
      } else {
        setRooms((prev) => prev.map((r) => r.itemId === updated.itemId ? updated : r))
        toast.success(`${room.name} — checked out`)
      }
      onRoomsChanged?.()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to check out')
    } finally {
      setActionLoading(null)
    }
  }

  async function handleMaintenance(room: BookedRoom) {
    setActionLoading(room.itemId + ':maintenance')
    try {
      const updated = await operationsApi.roomToggleMaintenance(businessId, room.itemId)
      if (updated.roomStatus === 'VACANT') {
        setRooms((prev) => prev.filter((r) => r.itemId !== updated.itemId))
        toast.success(`${room.name} — back to vacant`)
      } else {
        setRooms((prev) => prev.map((r) => r.itemId === updated.itemId ? updated : r))
        toast.success(`${room.name} — marked for maintenance`)
      }
      onRoomsChanged?.()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to update maintenance status')
    } finally {
      setActionLoading(null)
    }
  }

  async function handleExtend(room: BookedRoom, newCheckOutDate: string) {
    try {
      const result = await operationsApi.roomExtendStay(businessId, room.itemId, newCheckOutDate)
      toast.success(
        `Stay extended by ${result.additionalNights} night${result.additionalNights === 1 ? '' : 's'} (+${currency(result.additionalCharge)})`
      )
      setExtendRoom(null)
      void load()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to extend stay')
      throw err
    }
  }

  if (loading) {
    return (
      <div className="py-10 text-center text-sm text-muted-foreground">
        Loading booked rooms…
      </div>
    )
  }

  if (rooms.length === 0) {
    return (
      <div className="py-10 text-center space-y-1.5">
        <BedDouble className="mx-auto size-7 text-muted-foreground/40" />
        <p className="text-sm text-muted-foreground">No rooms are currently booked or occupied.</p>
        <p className="text-xs text-muted-foreground">Rooms will appear here once a booking is placed.</p>
      </div>
    )
  }

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-foreground">Booked rooms</h2>
          <p className="text-[11px] text-muted-foreground">
            Check in, extend, check out, or flag maintenance.
          </p>
        </div>
        <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => void load()}>
          Refresh
        </Button>
      </div>
      <div className="overflow-hidden rounded-md border border-border divide-y divide-border">
        {roomsPagination.pageItems.map((room) => {
          const booking = room.currentBooking
          const status = effectiveStatus(room)
          const busyCheckIn   = actionLoading === room.itemId + ':checkin'
          const busyCheckOut  = actionLoading === room.itemId + ':checkout'
          const busyMaint     = actionLoading === room.itemId + ':maintenance'
          const canCheckIn = status === 'BOOKED'
          const canOperateStay = status === 'OCCUPIED' || status === 'CHECKOUT_PENDING' || status === 'BOOKED'
          const showMaintenance = status === 'UNDER_MAINTENANCE' || (status === 'VACANT' && !booking)

          return (
            <article
              key={room.itemId}
              className="flex flex-wrap items-center gap-x-3 gap-y-1.5 bg-card px-2.5 py-1.5 sm:flex-nowrap"
            >
              <div className="min-w-0 flex-1 basis-[9rem]">
                <div className="flex items-center gap-1.5 min-w-0">
                  <h3 className="text-[12px] font-semibold text-foreground truncate">{room.name}</h3>
                  <RoomStatusBadge status={status} />
                </div>
                {booking ? (
                  <p className="text-[10px] text-muted-foreground truncate">
                    <span className="text-foreground/80">{booking.guestName}</span>
                    {booking.guestPhone ? <span> · {booking.guestPhone}</span> : null}
                  </p>
                ) : (
                  <p className="text-[10px] text-muted-foreground italic">No active booking</p>
                )}
              </div>

              {booking ? (
                <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground shrink-0">
                  <span>{formatDate(booking.checkIn)}</span>
                  <ArrowRight className="size-2.5 opacity-60" />
                  <span>{formatDate(booking.checkOut)}</span>
                  <span className="font-medium text-foreground">{booking.nights}n</span>
                  <span className="font-mono text-foreground ml-1">{currency(booking.lineTotal)}</span>
                </div>
              ) : (
                <span className="text-[10px] text-muted-foreground shrink-0">{room.category}</span>
              )}

              <div className="flex items-center gap-0.5 ml-auto shrink-0">
                {canCheckIn ? (
                  <Button
                    size="sm"
                    variant="default"
                    className="h-6 px-1.5 text-[10px] gap-0.5"
                    disabled={busyCheckIn}
                    title="Check in"
                    onClick={() => void handleCheckIn(room)}
                  >
                    <LogIn className="size-3" />
                    <span className="hidden sm:inline">{busyCheckIn ? '…' : 'In'}</span>
                  </Button>
                ) : null}

                {canOperateStay ? (
                  <>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-6 px-1.5 text-[10px] gap-0.5"
                      disabled={busyCheckOut}
                      title="Check out"
                      onClick={() => void handleCheckOut(room)}
                    >
                      <LogOut className="size-3" />
                      <span className="hidden sm:inline">{busyCheckOut ? '…' : 'Out'}</span>
                    </Button>
                    {booking ? (
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-6 px-1.5 text-[10px] gap-0.5"
                        title="Extend stay"
                        onClick={() => setExtendRoom(room)}
                      >
                        <ArrowRight className="size-3" />
                        <span className="hidden sm:inline">Ext</span>
                      </Button>
                    ) : null}
                  </>
                ) : null}

                {showMaintenance ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-6 px-1.5 text-[10px] gap-0.5 text-muted-foreground"
                    disabled={busyMaint}
                    title={status === 'UNDER_MAINTENANCE' ? 'Mark vacant' : 'Maintenance'}
                    onClick={() => void handleMaintenance(room)}
                  >
                    <Wrench className="size-3" />
                  </Button>
                ) : null}
              </div>
            </article>
          )
        })}
      </div>
      <PaginationBar pagination={roomsPagination} hideWhenEmpty={false} />

      {extendRoom ? (
        <ExtendDialog
          room={extendRoom}
          onConfirm={(newDate) => handleExtend(extendRoom, newDate)}
          onClose={() => setExtendRoom(null)}
        />
      ) : null}
    </>
  )
}
