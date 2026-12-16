import { Fragment, useCallback, useEffect, useState } from 'react'
import { Building2, ChevronDown, ChevronUp, ShieldOff, UserPlus } from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { PaginationBar } from '../../components/PaginationBar'
import { usePagination } from '../../hooks/usePagination'
import { rentDashboardApi } from '../api'
import type { PropertyAccessEntry } from '../types'
import { CenteredDanceLoader, EmptyState, errMsg, PageHeader, PropertySelect, type PropertyOption } from './opsShared'
import {
  formatRentRoleLabel,
  GRANTABLE_RENT_PERMISSIONS,
  permissionsForRole,
  RENT_PERMISSION_META,
  type RentPermission,
} from './rentRoleCatalog'

const PERMISSION_GROUPS = GRANTABLE_RENT_PERMISSIONS.reduce<Record<string, RentPermission[]>>(
  (acc, perm) => {
    const group = RENT_PERMISSION_META[perm].group
    if (!acc[group]) acc[group] = []
    acc[group].push(perm)
    return acc
  },
  {},
)

function PermissionPicker({
  selected,
  onChange,
  onSelectAll,
  onClearAll,
}: {
  selected: Set<RentPermission>
  onChange: (s: Set<RentPermission>) => void
  onSelectAll: () => void
  onClearAll: () => void
}) {
  function toggle(perm: RentPermission) {
    const next = new Set(selected)
    if (next.has(perm)) next.delete(perm)
    else next.add(perm)
    onChange(next)
  }

  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <Label style={{ fontSize: 13, fontWeight: 600 }}>
          What they can see
          <span style={{ marginLeft: 8, fontWeight: 500, color: 'var(--muted-foreground)' }}>
            {selected.size}/{GRANTABLE_RENT_PERMISSIONS.length}
          </span>
        </Label>
        <div style={{ display: 'flex', gap: 12 }}>
          <button type="button" style={{ fontSize: 12, fontWeight: 600, color: 'var(--primary)', background: 'none', border: 'none', cursor: 'pointer', padding: 0 }} onClick={onSelectAll}>
            Select all
          </button>
          <button type="button" style={{ fontSize: 12, color: 'var(--muted-foreground)', background: 'none', border: 'none', cursor: 'pointer', padding: 0 }} onClick={onClearAll}>
            Clear
          </button>
        </div>
      </div>

      <div style={{ border: '1px solid var(--border)', borderRadius: 10, overflow: 'hidden', background: 'var(--card)' }}>
        {Object.entries(PERMISSION_GROUPS).map(([group, perms], i) => (
          <div
            key={group}
            style={{ padding: '10px 12px 12px', borderTop: i === 0 ? 'none' : '1px solid var(--border)' }}
          >
            <p style={{ fontSize: 10, fontWeight: 700, letterSpacing: '0.1em', textTransform: 'uppercase', color: 'var(--muted-foreground)', margin: '0 0 8px' }}>
              {group}
            </p>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 6 }}>
              {perms.map((perm) => {
                const checked = selected.has(perm)
                return (
                  <label
                    key={perm}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      cursor: 'pointer',
                      padding: '6px 10px',
                      borderRadius: 8,
                      fontSize: 13,
                      minWidth: 0,
                      background: checked ? 'color-mix(in oklab, var(--primary) 12%, var(--card))' : 'transparent',
                      border: `1px solid ${checked ? 'var(--primary)' : 'var(--border)'}`,
                      transition: 'all 0.12s',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggle(perm)}
                      style={{ accentColor: 'var(--primary)', width: 14, height: 14, flexShrink: 0 }}
                    />
                    <span style={{ fontWeight: checked ? 600 : 500, lineHeight: 1.25 }}>
                      {RENT_PERMISSION_META[perm].label}
                    </span>
                  </label>
                )
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

function effectivePerms(entry: PropertyAccessEntry): RentPermission[] {
  if (entry.permissions && entry.permissions.length > 0) {
    return entry.permissions.filter((p): p is RentPermission => p in RENT_PERMISSION_META)
  }
  return permissionsForRole(entry.role)
}

export function StaffRolesTab({
  properties,
  portfolioRoles,
}: {
  properties: PropertyOption[]
  portfolioRoles?: Record<string, string>
}) {
  const [propertyId, setPropertyId] = useState(() => properties[0]?.id ?? '')
  const [accessList, setAccessList] = useState<PropertyAccessEntry[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [inviteOpen, setInviteOpen] = useState(false)
  const [inviteEmail, setInviteEmail] = useState('')
  const [inviteName, setInviteName] = useState('')
  const [invitePerms, setInvitePerms] = useState<Set<RentPermission>>(new Set())
  const [inviting, setInviting] = useState(false)
  const [inviteError, setInviteError] = useState<string | null>(null)
  const [inviteResult, setInviteResult] = useState<{ email: string } | null>(null)

  const [editTarget, setEditTarget] = useState<PropertyAccessEntry | null>(null)
  const [editPerms, setEditPerms] = useState<Set<RentPermission>>(new Set())
  const [saving, setSaving] = useState(false)

  const [revokeTarget, setRevokeTarget] = useState<PropertyAccessEntry | null>(null)
  const [actioning, setActioning] = useState(false)
  const [expandedId, setExpandedId] = useState<string | null>(null)

  useEffect(() => {
    if (properties.length === 0) return
    const stillValid = properties.some((p) => p.id === propertyId)
    if (!propertyId || !stillValid) setPropertyId(properties[0].id)
  }, [properties, propertyId])

  const myRole = portfolioRoles?.[propertyId] ?? 'OWNER_MANAGER'
  const canManage = myRole === 'MANAGER' || myRole === 'OWNER_MANAGER'

  const load = useCallback(async () => {
    if (!propertyId) {
      setAccessList([])
      return
    }
    setLoading(true)
    setError(null)
    try {
      setAccessList(await rentDashboardApi.listAccess(propertyId))
    } catch (e) {
      setError(errMsg(e, 'Could not load staff'))
      setAccessList([])
    } finally {
      setLoading(false)
    }
  }, [propertyId])

  useEffect(() => {
    void load()
  }, [load])

  const accessPg = usePagination(accessList, {
    initialPageSize: 10,
    resetKey: propertyId ? `${propertyId}|${accessList.length}` : accessList.length,
  })

  function openInvite() {
    setInviteEmail('')
    setInviteName('')
    setInvitePerms(new Set())
    setInviteError(null)
    setInviteResult(null)
    setInviteOpen(true)
  }

  async function submitInvite() {
    if (!inviteEmail.trim() || !inviteName.trim()) {
      const msg = 'Email and display name are required'
      setInviteError(msg)
      toast.error(msg)
      return
    }
    if (!propertyId) return
    setInviting(true)
    setInviteError(null)
    setInviteResult(null)
    try {
      await rentDashboardApi.grantAccess(
        propertyId,
        inviteEmail.trim(),
        undefined,
        inviteName.trim(),
        Array.from(invitePerms),
      )
      const emailed = inviteEmail.trim()
      setInviteResult({ email: emailed })
      await load()
      toast.success(`Invite sent to ${emailed}`)
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to send invite'
      setInviteError(msg)
      toast.error(msg)
    } finally {
      setInviting(false)
    }
  }

  function openEdit(entry: PropertyAccessEntry) {
    setEditTarget(entry)
    setEditPerms(new Set(effectivePerms(entry)))
  }

  async function submitEdit() {
    if (!editTarget || !propertyId) return
    setSaving(true)
    try {
      await rentDashboardApi.patchAccess(propertyId, {
        email: editTarget.accountEmail,
        permissions: Array.from(editPerms),
      })
      toast.success('Permissions updated')
      setEditTarget(null)
      await load()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to update permissions')
    } finally {
      setSaving(false)
    }
  }

  async function confirmRevoke() {
    if (!revokeTarget || !propertyId) return
    setActioning(true)
    try {
      await rentDashboardApi.revokeAccess(propertyId, revokeTarget.accountEmail)
      toast.success(`${revokeTarget.accountName}'s access revoked`)
      setRevokeTarget(null)
      await load()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to revoke access')
    } finally {
      setActioning(false)
    }
  }

  if (properties.length === 0) {
    return (
      <EmptyState
        icon={<Building2 size={36} />}
        title="No properties yet"
        hint="Add a property first, then invite staff and choose what they can see — same as Admin Accounts."
      />
    )
  }

  return (
    <>
      <PageHeader
        title="Staff & roles"
        subtitle="Manage who has access and what they can see"
        right={
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <div style={{ width: 220 }}>
              <PropertySelect properties={properties} value={propertyId} onChange={setPropertyId} />
            </div>
            {canManage && (
              <Button onClick={openInvite} className="gap-2">
                <UserPlus size={15} />
                Invite Staff
              </Button>
            )}
          </div>
        }
      />

      {!canManage && (
        <p className="scanny-error" style={{ marginBottom: 12 }}>
          You need manager access on this property to invite or change staff.
        </p>
      )}

      {error && (
        <div style={{ padding: '12px 16px', marginBottom: 16, color: 'crimson', fontSize: 13 }}>
          {error}
        </div>
      )}
      {loading && <CenteredDanceLoader label="Loading staff…" size={90} />}

      {!loading && (
        <div className="rounded-xl border border-border bg-card overflow-hidden">
          <div style={{ padding: '14px 16px', borderBottom: '1px solid var(--border)' }}>
            <h3 style={{ margin: 0, fontSize: 14, fontWeight: 700 }}>Staff accounts</h3>
            <p style={{ margin: '2px 0 0', fontSize: 12, color: 'var(--muted-foreground)' }}>
              Choose sections the same way as Admin Accounts — not every person sees everything
            </p>
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', fontSize: 13, borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid var(--border)' }}>
                  {['Name', 'Email', 'Access', 'Since', ''].map((h) => (
                    <th
                      key={h || 'actions'}
                      style={{
                        padding: '8px 16px',
                        textAlign: 'left',
                        fontSize: 10,
                        fontWeight: 500,
                        letterSpacing: '0.1em',
                        textTransform: 'uppercase',
                        color: 'var(--muted-foreground)',
                      }}
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {accessList.length === 0 && (
                  <tr>
                    <td colSpan={5} style={{ padding: 16, color: 'var(--muted-foreground)' }}>
                      No staff yet. Invite someone and pick what they can see.
                    </td>
                  </tr>
                )}
                {accessPg.pageItems.map((entry) => {
                  const isExpanded = expandedId === entry.accountId
                  const perms = effectivePerms(entry)
                  return (
                    <Fragment key={entry.accountId}>
                      <tr
                        style={{ borderBottom: '1px solid var(--border)', cursor: 'pointer' }}
                        onClick={() => setExpandedId(isExpanded ? null : entry.accountId)}
                      >
                        <td style={{ padding: '10px 16px', fontWeight: 600 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <div
                              style={{
                                width: 30,
                                height: 30,
                                borderRadius: '50%',
                                flexShrink: 0,
                                background: 'oklch(0.55 0.12 40)',
                                color: '#fff',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                fontSize: 11,
                                fontWeight: 700,
                              }}
                            >
                              {(entry.accountName || entry.accountEmail).slice(0, 2).toUpperCase()}
                            </div>
                            {entry.accountName}
                          </div>
                        </td>
                        <td style={{ padding: '10px 16px', color: 'var(--muted-foreground)' }}>
                          {entry.accountEmail}
                        </td>
                        <td style={{ padding: '10px 16px' }}>
                          <Badge variant="secondary">{formatRentRoleLabel(entry.role)}</Badge>
                        </td>
                        <td style={{ padding: '10px 16px', color: 'var(--muted-foreground)', fontSize: 12 }}>
                          {entry.grantedAt
                            ? new Date(entry.grantedAt).toLocaleDateString('en-GB', {
                                day: 'numeric',
                                month: 'short',
                                year: 'numeric',
                              })
                            : '—'}
                        </td>
                        <td style={{ padding: '10px 16px' }} onClick={(e) => e.stopPropagation()}>
                          <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end', alignItems: 'center' }}>
                            {isExpanded ? (
                              <ChevronUp size={14} style={{ color: 'var(--muted-foreground)' }} />
                            ) : (
                              <ChevronDown size={14} style={{ color: 'var(--muted-foreground)' }} />
                            )}
                            {canManage && entry.role !== 'OWNER_MANAGER' && (
                              <>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  style={{ fontSize: 11, padding: '2px 10px', height: 26 }}
                                  onClick={() => openEdit(entry)}
                                >
                                  Edit
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="text-destructive border-destructive/40 hover:bg-destructive/5"
                                  style={{ fontSize: 11, padding: '2px 10px', height: 26 }}
                                  onClick={() => setRevokeTarget(entry)}
                                >
                                  <ShieldOff size={11} />
                                  Revoke
                                </Button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                      {isExpanded && (
                        <tr style={{ borderBottom: '1px solid var(--border)', background: 'color-mix(in oklab, var(--muted) 35%, transparent)' }}>
                          <td colSpan={5} style={{ padding: '8px 16px 12px 56px' }}>
                            {perms.length === 0 ? (
                              <p style={{ fontSize: 12, color: 'var(--muted-foreground)', margin: 0 }}>
                                No sections granted — they can log in but see nothing.
                              </p>
                            ) : (
                              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                                {perms.map((p) => (
                                  <Badge key={p} variant="secondary" style={{ fontSize: 11 }}>
                                    {RENT_PERMISSION_META[p]?.label ?? p}
                                  </Badge>
                                ))}
                              </div>
                            )}
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  )
                })}
              </tbody>
            </table>
          </div>
          <PaginationBar pagination={accessPg} hideWhenEmpty={false} />
        </div>
      )}

      {/* Invite sheet — mirrors Admin Accounts */}
      <Sheet open={inviteOpen} onOpenChange={(open) => { setInviteOpen(open); if (!open) { setInviteError(null); setInviteResult(null) } }}>
        <SheetContent className="w-full sm:max-w-xl flex flex-col gap-0 p-0 overflow-hidden">
          <SheetHeader className="border-b px-6 py-4 pr-12 shrink-0">
            <SheetTitle>Invite Staff</SheetTitle>
            <SheetDescription className="mt-1 leading-snug">
              Choose what sections they can access. They&apos;ll get an email to verify and set their password.
            </SheetDescription>
          </SheetHeader>

          <div className="flex-1 min-h-0 overflow-y-auto px-6 py-5" style={{ display: 'grid', gap: 16, alignContent: 'start' }}>
            {inviteResult ? (
              <div
                style={{
                  padding: 16,
                  borderRadius: 12,
                  border: '1px solid color-mix(in oklab, #059669 35%, var(--border))',
                  background: 'color-mix(in oklab, #059669 10%, var(--card))',
                  display: 'grid',
                  gap: 10,
                }}
              >
                <p style={{ margin: 0, fontSize: 14, fontWeight: 700 }}>Invite email sent</p>
                <p style={{ margin: 0, fontSize: 13, color: 'var(--muted-foreground)', lineHeight: 1.5 }}>
                  <strong>{inviteResult.email}</strong> will set their password from the email link.
                </p>
                <Button className="mt-1 justify-self-start" onClick={() => setInviteOpen(false)}>
                  Done
                </Button>
              </div>
            ) : (
              <>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
                  <div style={{ display: 'grid', gap: 6 }}>
                    <Label>Email *</Label>
                    <Input
                      type="email"
                      value={inviteEmail}
                      onChange={(e) => setInviteEmail(e.target.value)}
                      placeholder="staff@example.com"
                      disabled={inviting}
                    />
                  </div>
                  <div style={{ display: 'grid', gap: 6 }}>
                    <Label>Display name *</Label>
                    <Input
                      value={inviteName}
                      onChange={(e) => setInviteName(e.target.value)}
                      placeholder="Sarah Nambi"
                      disabled={inviting}
                    />
                  </div>
                </div>

                <PermissionPicker
                  selected={invitePerms}
                  onChange={setInvitePerms}
                  onSelectAll={() => setInvitePerms(new Set(GRANTABLE_RENT_PERMISSIONS))}
                  onClearAll={() => setInvitePerms(new Set())}
                />

                {inviteError && (
                  <p className="scanny-error" style={{ margin: 0, fontSize: 13 }}>{inviteError}</p>
                )}
              </>
            )}
          </div>

          {!inviteResult && (
            <SheetFooter className="border-t px-6 py-4 flex flex-row justify-end gap-2 shrink-0 bg-popover">
              <Button type="button" variant="outline" onClick={() => setInviteOpen(false)} disabled={inviting}>
                Cancel
              </Button>
              <Button type="button" onClick={() => void submitInvite()} disabled={inviting} className="gap-2">
                <UserPlus size={14} />
                {inviting ? 'Sending…' : 'Send Invite'}
              </Button>
            </SheetFooter>
          )}
        </SheetContent>
      </Sheet>

      {/* Edit permissions sheet */}
      <Sheet open={Boolean(editTarget)} onOpenChange={(open) => !open && setEditTarget(null)}>
        <SheetContent className="w-full sm:max-w-xl flex flex-col gap-0 p-0 overflow-hidden">
          <SheetHeader className="border-b px-6 py-4 pr-12 shrink-0">
            <SheetTitle>Edit Permissions</SheetTitle>
            <SheetDescription className="mt-1">
              {editTarget?.accountName} · {editTarget?.accountEmail}
            </SheetDescription>
          </SheetHeader>

          <div className="flex-1 min-h-0 overflow-y-auto px-6 py-5">
            <PermissionPicker
              selected={editPerms}
              onChange={setEditPerms}
              onSelectAll={() => setEditPerms(new Set(GRANTABLE_RENT_PERMISSIONS))}
              onClearAll={() => setEditPerms(new Set())}
            />
          </div>

          <SheetFooter className="border-t px-6 py-4 flex flex-row justify-end gap-2 shrink-0 bg-popover">
            <Button type="button" variant="outline" onClick={() => setEditTarget(null)} disabled={saving}>
              Cancel
            </Button>
            <Button type="button" onClick={() => void submitEdit()} disabled={saving}>
              {saving ? 'Saving…' : 'Save Permissions'}
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      <AlertDialog open={Boolean(revokeTarget)} onOpenChange={(open) => !open && setRevokeTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Revoke access for {revokeTarget?.accountName}?</AlertDialogTitle>
            <AlertDialogDescription>
              They will no longer see this property. You can invite them again later.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={actioning}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={actioning}
              onClick={() => void confirmRevoke()}
            >
              {actioning ? 'Revoking…' : 'Revoke Access'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
