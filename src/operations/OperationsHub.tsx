import { useCallback, useEffect, useRef, useState } from 'react'
import { Building2, Clock3, MapPin, Phone, Plus, Store, TimerReset } from 'lucide-react'
import { toast } from 'sonner'
import { PaginationBar } from '../components/PaginationBar'
import { usePagination } from '../hooks/usePagination'
import { operationsApi, type Branch, type OperationsSettings } from '../api/operations'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { RolesPermissionsHub } from './RolesPermissionsHub'
import { hasPermission } from './roleCatalog'
import type { StaffRole } from '../api/operations'

export type OperationsTab = 'roles' | 'settings' | 'branches'
const BUSY_TIMER_STORAGE_PREFIX = 'Kodte:busy-until:'

type BusyTimerSnapshot = {
  busyUntilMs: number
  etaMinutes: number
  pauseMessage: string
}

function busyTimerKeyFor(businessId: string): string {
  return `${BUSY_TIMER_STORAGE_PREFIX}${businessId}`
}

function readBusyTimer(key: string): BusyTimerSnapshot | null {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<BusyTimerSnapshot>
    if (
      typeof parsed.busyUntilMs !== 'number'
      || typeof parsed.etaMinutes !== 'number'
      || typeof parsed.pauseMessage !== 'string'
    ) return null
    return {
      busyUntilMs: parsed.busyUntilMs,
      etaMinutes: parsed.etaMinutes,
      pauseMessage: parsed.pauseMessage,
    }
  } catch {
    return null
  }
}

function writeBusyTimer(key: string, snapshot: BusyTimerSnapshot) {
  try {
    localStorage.setItem(key, JSON.stringify(snapshot))
  } catch {
    // ignore storage failures
  }
}

function clearBusyTimer(key: string) {
  try {
    localStorage.removeItem(key)
  } catch {
    // ignore storage failures
  }
}

function formatCountdown(totalSeconds: number): string {
  const safe = Math.max(0, totalSeconds)
  const mins = Math.floor(safe / 60)
  const secs = safe % 60
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
}

export function OperationsHub({
  businessId,
  staffMode = false,
  staffRole,
  onBranchCreated,
  activeTab,
  showTabs = true,
}: {
  businessId: string
  staffMode?: boolean
  staffRole?: string | null
  onBranchCreated?: (branchId: string) => void
  activeTab?: OperationsTab
  showTabs?: boolean
}) {
  const [tab, setTab] = useState<OperationsTab>('roles')
  const [settings, setSettings] = useState<OperationsSettings | null>(null)
  const [branches, setBranches] = useState<Branch[]>([])
  const branchesPg = usePagination(branches, { initialPageSize: 10 })
  const [branchName, setBranchName] = useState('')
  const [branchLabel, setBranchLabel] = useState('')
  const [branchAddress, setBranchAddress] = useState('')
  const [branchPhone, setBranchPhone] = useState('')
  const [creatingBranch, setCreatingBranch] = useState(false)
  const [buildingCatalogFor, setBuildingCatalogFor] = useState<string | null>(null)
  const [busyCountdownSec, setBusyCountdownSec] = useState<number | null>(null)
  const autoStoppingBusyRef = useRef(false)

  const syncBusyCountdown = useCallback((next: OperationsSettings, forceReset = false) => {
    const key = busyTimerKeyFor(businessId)
    const etaMinutes = Math.max(0, Math.round(Number(next.busyEtaMinutes) || 0))
    const pauseMessage = next.pauseMessage?.trim() || ''
    const isBusy = Boolean(next.busyMode) && etaMinutes > 0
    if (!isBusy) {
      clearBusyTimer(key)
      setBusyCountdownSec(null)
      return
    }
    const now = Date.now()
    const existing = readBusyTimer(key)
    const needsReset = forceReset
      || !existing
      || existing.etaMinutes !== etaMinutes
      || existing.pauseMessage !== pauseMessage
      || existing.busyUntilMs <= now
    const busyUntilMs = needsReset ? now + etaMinutes * 60_000 : existing.busyUntilMs
    if (needsReset) {
      writeBusyTimer(key, {
        busyUntilMs,
        etaMinutes,
        pauseMessage,
      })
    }
    const remaining = Math.max(0, Math.ceil((busyUntilMs - now) / 1000))
    setBusyCountdownSec(remaining)
  }, [businessId])

  useEffect(() => {
    void operationsApi
      .getSettings(businessId)
      .then((next) => {
        setSettings(next)
        syncBusyCountdown(next)
      })
      .catch((err) => toast.error(err instanceof Error ? err.message : 'Failed to load venue settings'))
  }, [businessId, syncBusyCountdown])

  useEffect(() => {
    if (staffMode) return
    void operationsApi
      .listBranches(businessId)
      .then(setBranches)
      .catch(() => setBranches([]))
  }, [businessId, staffMode])

  async function saveSettings(patch: Partial<OperationsSettings>) {
    try {
      const next = await operationsApi.updateSettings(businessId, patch)
      setSettings(next)
      syncBusyCountdown(next, true)
      toast.success('Settings saved')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save settings')
    }
  }

  useEffect(() => {
    if (busyCountdownSec == null) return
    if (busyCountdownSec <= 0) return
    const id = window.setInterval(() => {
      setBusyCountdownSec((seconds) => {
        if (seconds == null) return seconds
        if (seconds <= 0) return 0
        return seconds - 1
      })
    }, 1000)
    return () => window.clearInterval(id)
  }, [busyCountdownSec])

  useEffect(() => {
    if (busyCountdownSec !== 0 || !settings?.busyMode) return
    if (autoStoppingBusyRef.current) return
    autoStoppingBusyRef.current = true
    void operationsApi
      .updateSettings(businessId, {
        busyMode: false,
        acceptingOrders: true,
        busyEtaMinutes: 0,
      })
      .then((next) => {
        setSettings(next)
        syncBusyCountdown(next)
        toast.success('Busy mode ended automatically')
      })
      .catch((err) => {
        toast.error(err instanceof Error ? err.message : 'Failed to auto-end busy mode')
      })
      .finally(() => {
        autoStoppingBusyRef.current = false
      })
  }, [busyCountdownSec, settings?.busyMode, businessId, syncBusyCountdown])

  async function createBranch() {
    if (!branchName.trim() || !branchLabel.trim()) {
      toast.error('Branch name and label are required')
      return
    }
    setCreatingBranch(true)
    try {
      const branch = await operationsApi.createBranch(businessId, {
        name: branchName.trim(),
        branchLabel: branchLabel.trim(),
        address: branchAddress.trim() || undefined,
        phone: branchPhone.trim() || undefined,
      })
      setBranches((current) => [...current, branch])
      setBranchName('')
      setBranchLabel('')
      setBranchAddress('')
      setBranchPhone('')
      toast.success(`Branch “${branch.branchLabel}” created`)
      onBranchCreated?.(branch.id)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to create branch')
    } finally {
      setCreatingBranch(false)
    }
  }

  async function buildCatalog(branchId: string) {
    setBuildingCatalogFor(branchId)
    try {
      const res = await operationsApi.buildCatalog(branchId)
      if (res.built && res.itemsAdded > 0 && res.existingItems > 0) {
        toast.success(`Synced ${res.itemsAdded} photos from Main`)
      } else if (res.built) {
        toast.success(`Catalog built (${res.itemsAdded} items)`)
      } else {
        toast.success(`Catalog already built (${res.existingItems} items)`)
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to build catalog')
    } finally {
      setBuildingCatalogFor(null)
    }
  }

  const currentTab = activeTab ?? tab

  function handleTabChange(nextTab: string) {
    if (nextTab === 'roles' || nextTab === 'settings' || nextTab === 'branches') {
      setTab(nextTab)
    }
  }

  return (
    <div className="operations-hub">
      <Tabs value={currentTab} onValueChange={handleTabChange}>
        {showTabs ? (
          <TabsList>
            <TabsTrigger value="roles">Staff</TabsTrigger>
            {(!staffMode || !staffRole || hasPermission(staffRole as StaffRole, 'venue:settings')) ? (
              <TabsTrigger value="settings">Busy mode</TabsTrigger>
            ) : null}
            {!staffMode ? <TabsTrigger value="branches">Branches</TabsTrigger> : null}
          </TabsList>
        ) : null}

        <TabsContent value="roles">
          <RolesPermissionsHub businessId={businessId} />
        </TabsContent>

        <TabsContent value="settings">
          {settings ? (
            <section className="busy-page">
              <header className="branches-header">
                <div className="branches-title">
                  <TimerReset size={18} />
                  <div>
                    <h2>Busy mode</h2>
                    <p>Pause new orders when the kitchen is slammed. Guests see your message and ETA.</p>
                  </div>
                </div>
                <span className={`busy-status-pill${settings.busyMode ? ' busy-status-pill--active' : ''}`}>
                  {settings.busyMode ? 'Busy active' : 'Open for orders'}
                </span>
              </header>

              <div className="busy-layout">
                <article className="busy-status-card">
                  <div className="busy-status-card-icon">
                    <Clock3 size={18} />
                  </div>
                  <div>
                    <span className="busy-status-label">Live status</span>
                    <strong>{settings.busyMode ? 'Kitchen paused' : 'Accepting orders'}</strong>
                    <p>
                      {settings.busyMode
                        ? busyCountdownSec != null
                          ? `Ends in ${formatCountdown(busyCountdownSec)}`
                          : `${settings.busyEtaMinutes || 0} min ETA`
                        : 'Customers can place new orders normally'}
                    </p>
                  </div>
                </article>

                <div className="busy-form-card">
                  <div className="busy-form-head">
                    <h3>Configure pause</h3>
                    <p>Set how long you’ll be busy and what guests should see.</p>
                  </div>

                  <div className="busy-form-grid">
                    <div className="operations-field">
                      <Label>Busy ETA (minutes)</Label>
                      <Input
                        type="number"
                        min={0}
                        value={settings.busyEtaMinutes || ''}
                        placeholder="e.g. 15"
                        onChange={(e) => setSettings({ ...settings, busyEtaMinutes: Math.max(0, Number(e.target.value) || 0) })}
                      />
                      {busyCountdownSec != null ? (
                        <span className="busy-countdown">Countdown {formatCountdown(busyCountdownSec)}</span>
                      ) : (
                        <span className="busy-countdown">0 keeps the venue open</span>
                      )}
                    </div>
                    <div className="operations-field busy-form-message">
                      <Label>Pause message</Label>
                      <Textarea
                        value={settings.pauseMessage}
                        onChange={(e) => setSettings({ ...settings, pauseMessage: e.target.value })}
                        placeholder="We're slammed — try again shortly"
                        rows={3}
                      />
                    </div>
                  </div>

                  <div className="busy-actions">
                    <Button
                      className="busy-action-btn"
                      onClick={() => settings && void saveSettings({
                        acceptingOrders: (Math.round(Number(settings.busyEtaMinutes) || 0) <= 0),
                        busyMode: (Math.round(Number(settings.busyEtaMinutes) || 0) > 0),
                        busyEtaMinutes: Math.max(0, Math.round(Number(settings.busyEtaMinutes) || 0)),
                        pauseMessage: settings.pauseMessage,
                        dailyDigestEnabled: settings.dailyDigestEnabled,
                      })}
                    >
                      Save busy mode
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      className="busy-action-btn"
                      disabled={!settings.busyMode}
                      onClick={() => void saveSettings({
                        busyMode: false,
                        acceptingOrders: true,
                        busyEtaMinutes: 0,
                      })}
                    >
                      Revoke busy mode
                    </Button>
                  </div>
                </div>
              </div>
            </section>
          ) : null}
        </TabsContent>

        {!staffMode ? (
          <TabsContent value="branches">
            <section className="branches-page">
              <header className="branches-header">
                <div className="branches-title">
                  <Store size={18} />
                  <div>
                    <h2>Branches</h2>
                    <p>Locations under this business. Switch branches from the sidebar profile menu.</p>
                  </div>
                </div>
                <span className="branches-count">{branches.length} location{branches.length === 1 ? '' : 's'}</span>
              </header>

              <div className="branches-grid">
                {branches.length === 0 ? (
                  <div className="branches-empty">
                    <Building2 size={22} />
                    <p>No branches loaded yet.</p>
                  </div>
                ) : (
                  branchesPg.pageItems.map((branch) => (
                    <article
                      key={branch.id}
                      className={`branches-card${branch.primary ? ' branches-card--primary' : ''}`}
                    >
                      <div className="branches-card-top">
                        <div className="branches-card-icon">
                          <Building2 size={16} />
                        </div>
                        <div className="branches-card-heading">
                          <div className="branches-card-name-row">
                            <h3>{branch.branchLabel}</h3>
                            {branch.primary ? <span className="branches-pill">Main</span> : null}
                          </div>
                          <p>{branch.name}</p>
                        </div>
                      </div>

                      <div className="branches-card-meta">
                        {branch.address ? (
                          <div>
                            <MapPin size={13} />
                            <span>{branch.address}</span>
                          </div>
                        ) : (
                          <div className="branches-card-meta-muted">
                            <MapPin size={13} />
                            <span>No address set</span>
                          </div>
                        )}
                        {branch.phone ? (
                          <div>
                            <Phone size={13} />
                            <span>{branch.phone}</span>
                          </div>
                        ) : null}
                      </div>

                      {!branch.primary ? (
                        <div className="branches-card-actions">
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-8"
                            disabled={buildingCatalogFor === branch.id}
                            onClick={() => void buildCatalog(branch.id)}
                          >
                            {buildingCatalogFor === branch.id ? 'Building…' : 'Build catalog from Main'}
                          </Button>
                        </div>
                      ) : (
                        <p className="branches-card-note">Primary location · catalog source for new branches</p>
                      )}
                    </article>
                  ))
                )}
              </div>
              <PaginationBar pagination={branchesPg} hideWhenEmpty={false} />

              <div className="branches-create">
                <div className="branches-create-head">
                  <div>
                    <h3>Add a branch</h3>
                    <p>
                      New branches start with an empty catalog. Invite a Branch Manager under Roles after switching into that branch.
                    </p>
                  </div>
                </div>

                <div className="branches-create-grid">
                  <div className="operations-field">
                    <Label>Branch display name</Label>
                    <Input value={branchName} onChange={(e) => setBranchName(e.target.value)} placeholder="Koddly Kololo" />
                  </div>
                  <div className="operations-field">
                    <Label>Branch label</Label>
                    <Input value={branchLabel} onChange={(e) => setBranchLabel(e.target.value)} placeholder="Kololo" />
                  </div>
                  <div className="operations-field">
                    <Label>Address (optional)</Label>
                    <Input value={branchAddress} onChange={(e) => setBranchAddress(e.target.value)} placeholder="Street, city" />
                  </div>
                  <div className="operations-field">
                    <Label>Phone (optional)</Label>
                    <Input value={branchPhone} onChange={(e) => setBranchPhone(e.target.value)} placeholder="07XX XXX XXX" />
                  </div>
                </div>

                <Button className="branches-create-btn" disabled={creatingBranch} onClick={() => void createBranch()}>
                  <Plus size={15} />
                  {creatingBranch ? 'Creating…' : 'Create branch'}
                </Button>
              </div>
            </section>
          </TabsContent>
        ) : null}
      </Tabs>
    </div>
  )
}
