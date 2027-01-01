import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  Building2,
  CalendarClock,
  Clock,
  Coins,
  Edit,
  Landmark,
  Receipt,
  Search,
  Wallet,
} from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import { Switch } from '@/components/ui/switch'
import { MoMoPhoneInput } from '../../components/MoMoPhoneInput'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { rentDashboardApi } from '../api'
import { CenteredDanceLoader } from './opsShared'
import { PropertyLogoCard } from './PropertyLogoCard'
import type { PropertyDashboard, RentProperty } from '../types'

const blankZero = (n: number | null | undefined) => (n ? String(n) : '')

type ConfigTabProps = {
  dashboards: PropertyDashboard[]
  loading: boolean
  onSaved: () => Promise<void> | void
}

type ConfigSheet = 'details' | 'payments' | 'lateFees' | 'timing' | 'management' | 'utilities' | null

const fieldClass = 'h-11 text-base'
const selectTriggerClass = 'h-11 w-full text-base'

function lateFeeLabel(property: RentProperty) {
  if (property.lateFeeType === 'FLAT') return `${(property.lateFeeAmount || 0).toLocaleString()} ${property.currency || 'UGX'}`
  if (property.lateFeeType === 'PERCENT') return `${((property.lateFeeAmount || 0) / 100).toFixed(2)}%`
  return 'None'
}

function Field({
  label,
  hint,
  children,
}: {
  label: string
  hint?: string
  children: ReactNode
}) {
  return (
    <div className="space-y-2">
      <Label className="text-base">{label}</Label>
      {children}
      {hint ? <p className="text-sm text-muted-foreground">{hint}</p> : null}
    </div>
  )
}

function SummaryStat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-semibold tracking-tight text-foreground">{value}</p>
    </div>
  )
}

export function ConfigTab({ dashboards, loading, onSaved }: ConfigTabProps) {
  const [configPropId, setConfigPropId] = useState<string | null>(null)
  const [configSearch, setConfigSearch] = useState('')
  const [sheet, setSheet] = useState<ConfigSheet>(null)
  const [cfgName, setCfgName] = useState('')
  const [cfgAddress, setCfgAddress] = useState('')
  const [cfgCity, setCfgCity] = useState('')
  const [cfgOwnerName, setCfgOwnerName] = useState('')
  const [cfgOwnerMomo, setCfgOwnerMomo] = useState('')
  const [cfgTimezone, setCfgTimezone] = useState('Africa/Kampala')
  const [cfgPartial, setCfgPartial] = useState(true)
  const [cfgMinPayment, setCfgMinPayment] = useState('')
  const [cfgLateFeeType, setCfgLateFeeType] = useState('NONE')
  const [cfgLateFeeAmount, setCfgLateFeeAmount] = useState('')
  const [cfgGracePeriod, setCfgGracePeriod] = useState('')
  const [cfgOverdueDays, setCfgOverdueDays] = useState('')
  const [cfgMgmtFeePct, setCfgMgmtFeePct] = useState('')
  const [cfgSaving, setCfgSaving] = useState(false)
  const [cfgSaveError, setCfgSaveError] = useState<string | null>(null)
  const [utilType, setUtilType] = useState('UTILITY')
  const [utilLabel, setUtilLabel] = useState('')
  const [utilAmount, setUtilAmount] = useState('')
  const [utilDue, setUtilDue] = useState(() => new Date().toISOString().slice(0, 10))
  const [utilBusy, setUtilBusy] = useState(false)
  const [utilErr, setUtilErr] = useState<string | null>(null)
  const [utilMsg, setUtilMsg] = useState<string | null>(null)
  const [utilConfirmAmt, setUtilConfirmAmt] = useState<number | null>(null)
  const cfgSeededRef = useRef<string | null>(null)

  function seedConfig(pd: PropertyDashboard) {
    if (cfgSeededRef.current === pd.property.id) return
    cfgSeededRef.current = pd.property.id
    const p = pd.property
    setCfgName(p.name)
    setCfgAddress(p.address)
    setCfgCity(p.city)
    setCfgOwnerName(p.ownerName)
    setCfgOwnerMomo(p.ownerMomo)
    setCfgTimezone(p.timezone || 'Africa/Kampala')
    setCfgPartial(p.partialPaymentAllowed)
    setCfgMinPayment(blankZero(p.minPaymentAmount))
    setCfgLateFeeType(p.lateFeeType || 'NONE')
    setCfgLateFeeAmount(
      p.lateFeeType === 'PERCENT'
        ? blankZero((p.lateFeeAmount ?? 0) / 100)
        : blankZero(p.lateFeeAmount),
    )
    setCfgGracePeriod(blankZero(p.gracePeriodDays))
    setCfgOverdueDays(blankZero(p.overdueAfterDays))
    setCfgMgmtFeePct(blankZero(p.managementFeePercent))
    setUtilMsg(null)
    setUtilErr(null)
    setCfgSaveError(null)
  }

  async function handleSaveConfig(propertyId: string) {
    setCfgSaveError(null)
    setCfgSaving(true)
    try {
      const storedAmount = cfgLateFeeType === 'PERCENT'
        ? Math.round(Number(cfgLateFeeAmount) * 100)
        : Math.round(Number(cfgLateFeeAmount))
      await rentDashboardApi.updateProperty(propertyId, {
        name: cfgName.trim(),
        address: cfgAddress.trim(),
        city: cfgCity.trim(),
        ownerName: cfgOwnerName.trim(),
        ownerMomo: cfgOwnerMomo.trim(),
        timezone: cfgTimezone.trim(),
        partialPaymentAllowed: cfgPartial,
        minPaymentAmount: Number(cfgMinPayment) || 0,
        lateFeeType: cfgLateFeeType,
        lateFeeAmount: storedAmount,
        gracePeriodDays: Number(cfgGracePeriod) || 0,
        overdueAfterDays: Number(cfgOverdueDays) || 0,
        managementFeePercent: Math.max(0, Math.min(100, Number(cfgMgmtFeePct) || 0)),
      })
      cfgSeededRef.current = null
      setSheet(null)
      toast.success('Configuration saved')
      await onSaved()
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not save configuration'
      setCfgSaveError(message)
      toast.error(message)
    } finally {
      setCfgSaving(false)
    }
  }

  const searchQ = configSearch.trim().toLowerCase()
  const filteredConfigProps = useMemo(
    () =>
      dashboards.filter((pd) => {
        if (!searchQ) return true
        const prop = pd.property
        return [prop.name, prop.city, prop.address, prop.ownerName]
          .filter(Boolean)
          .some((v) => v.toLowerCase().includes(searchQ))
      }),
    [dashboards, searchQ],
  )

  const activeConfigPd =
    dashboards.find((pd) => pd.property.id === configPropId) ??
    dashboards[0] ??
    null

  const activePd =
    filteredConfigProps.find((pd) => pd.property.id === configPropId) ??
    filteredConfigProps[0] ??
    activeConfigPd

  useEffect(() => {
    if (dashboards.length === 0) return
    if (filteredConfigProps.length === 0) return
    const stillVisible = filteredConfigProps.some((pd) => pd.property.id === configPropId)
    if (!stillVisible) {
      cfgSeededRef.current = null
      setConfigPropId(filteredConfigProps[0].property.id)
      return
    }
    if (!activeConfigPd) return
    seedConfig(activeConfigPd)
  }, [activeConfigPd, configPropId, dashboards, filteredConfigProps])

  if (loading) {
    return <CenteredDanceLoader label="Loading configuration…" size={100} />
  }

  if (!activePd) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight text-foreground">Config</h1>
          <p className="mt-1 text-base text-muted-foreground">Property settings, fees and overdue timing</p>
        </div>
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-12 text-center">
            <Building2 className="mb-4 h-12 w-12 text-muted-foreground" />
            <h3 className="mb-1 text-lg font-semibold">No properties found</h3>
            <p className="text-muted-foreground">Add a property first, then configure it here.</p>
          </CardContent>
        </Card>
      </div>
    )
  }

  const p = activePd.property
  const currency = p.currency || 'UGX'
  const sampleRent = 1_000_000
  const mgmtPct = Math.max(0, Math.min(100, Number(cfgMgmtFeePct) || 0))
  const platShare = p.platformSharePercent ?? 0
  const mgmtCut = Math.round((sampleRent * mgmtPct) / 100)
  const koddlyCut = Math.round((mgmtCut * platShare) / 100)
  const netMgr = mgmtCut - koddlyCut
  const landlordNet = sampleRent - mgmtCut

  const closeSheet = (open: boolean) => {
    if (!open && (cfgSaving || utilBusy)) return
    if (!open) {
      setSheet(null)
      setCfgSaveError(null)
      cfgSeededRef.current = null
      seedConfig(activePd)
    }
  }

  const openSheet = (next: ConfigSheet) => {
    cfgSeededRef.current = null
    seedConfig(activePd)
    setCfgSaveError(null)
    setSheet(next)
  }

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <p className="text-sm text-muted-foreground">
          Config <span className="text-border">/</span> {p.name}
        </p>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-1">
            <h1 className="text-3xl font-semibold tracking-tight text-foreground">Property configuration</h1>
            <p className="text-base text-muted-foreground">
              Settings, fees, and overdue timing for the selected property.
            </p>
          </div>
        </div>
      </div>

      <Card>
        <CardContent className="grid gap-4 md:grid-cols-2">
          <Field label="Search properties">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={configSearch}
                onChange={(e) => setConfigSearch(e.target.value)}
                placeholder="Name, city, address, owner…"
                className={`${fieldClass} pl-9`}
              />
            </div>
          </Field>
          <Field label={`Property · ${filteredConfigProps.length} of ${dashboards.length}`}>
            <Select
              value={filteredConfigProps.length === 0 ? undefined : activePd.property.id}
              onValueChange={(id) => {
                setConfigPropId(id)
                cfgSeededRef.current = null
                setSheet(null)
              }}
              disabled={filteredConfigProps.length === 0}
            >
              <SelectTrigger className={selectTriggerClass}>
                <SelectValue placeholder="No matches" />
              </SelectTrigger>
              <SelectContent>
                {filteredConfigProps.map((pd) => (
                  <SelectItem key={pd.property.id} value={pd.property.id} className="text-base">
                    {pd.property.name}
                    {pd.property.city ? ` · ${pd.property.city}` : ''}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        </CardContent>
      </Card>

      {filteredConfigProps.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-12 text-center">
            <h3 className="mb-1 text-lg font-semibold">No properties match “{configSearch.trim()}”</h3>
            <Button type="button" variant="outline" className="mt-4" onClick={() => setConfigSearch('')}>
              Clear search
            </Button>
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="flex flex-col gap-4 rounded-xl border border-border bg-card p-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 items-center gap-4">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <Building2 className="h-6 w-6" />
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="truncate text-2xl font-semibold tracking-tight text-foreground">{p.name}</h2>
                  <Badge variant="outline">{currency}</Badge>
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
                  <span className="break-words">{[p.address, p.city].filter(Boolean).join(', ') || 'No address set'}</span>
                  <span aria-hidden className="text-border">|</span>
                  <span className="flex items-center gap-1.5">
                    <Clock className="h-3.5 w-3.5" />
                    {p.timezone || 'Africa/Kampala'}
                  </span>
                  {p.ownerName ? (
                    <>
                      <span aria-hidden className="text-border">|</span>
                      <span>{p.ownerName}</span>
                    </>
                  ) : null}
                </div>
              </div>
            </div>
            <Button type="button" variant="outline" className="self-start sm:self-auto" onClick={() => openSheet('details')}>
              <Edit className="mr-2 h-4 w-4" />
              Edit
            </Button>
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="text-2xl">Active rent policy</CardTitle>
              <CardDescription>
                Current payment and overdue rules for {p.name}
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
              <SummaryStat label="Late fee" value={lateFeeLabel(p)} />
              <SummaryStat label="Grace period" value={`${p.gracePeriodDays || 0} days`} />
              <SummaryStat label="Late after" value={`${p.overdueAfterDays || 7} days`} />
              <SummaryStat
                label="Management fee"
                value={`${p.managementFeePercent ?? 0}% · Koddly ${p.platformSharePercent ?? 0}%`}
              />
            </CardContent>
          </Card>

          <div>
            <h2 className="mb-3 text-lg font-semibold text-foreground">Configuration</h2>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {[
                {
                  id: 'details' as const,
                  icon: Building2,
                  title: 'Property details',
                  description: p.ownerMomo ? `Owner MoMo ${p.ownerMomo}` : 'Name, address, owner and timezone',
                },
                {
                  id: 'payments' as const,
                  icon: Wallet,
                  title: 'Payment settings',
                  description: p.partialPaymentAllowed
                    ? `Partial payments on · min ${(p.minPaymentAmount || 0).toLocaleString()} ${currency}`
                    : 'Partial payments off',
                },
                {
                  id: 'lateFees' as const,
                  icon: Receipt,
                  title: 'Late fees',
                  description: lateFeeLabel(p),
                },
                {
                  id: 'timing' as const,
                  icon: CalendarClock,
                  title: 'Grace and overdue',
                  description: `${p.gracePeriodDays || 0}d grace · late after ${p.overdueAfterDays || 7}d`,
                },
                {
                  id: 'management' as const,
                  icon: Landmark,
                  title: 'Management fee',
                  description: `${p.managementFeePercent ?? 0}% of rent · Koddly ${p.platformSharePercent ?? 0}% of your cut`,
                },
                {
                  id: 'utilities' as const,
                  icon: Coins,
                  title: 'Utility charges',
                  description: `${activePd.occupiedUnits} occupied unit${activePd.occupiedUnits !== 1 ? 's' : ''} can be billed`,
                },
              ].map((item) => {
                const Icon = item.icon
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => openSheet(item.id)}
                    className="text-left"
                  >
                    <Card className="h-full transition-colors hover:border-primary/40">
                      <CardContent className="flex items-start gap-3 p-5">
                        <span className="flex h-11 w-11 items-center justify-center rounded-lg bg-primary/10 text-primary">
                          <Icon className="h-5 w-5" />
                        </span>
                        <div className="min-w-0">
                          <h3 className="font-semibold text-foreground">{item.title}</h3>
                          <p className="text-sm text-muted-foreground">{item.description}</p>
                        </div>
                      </CardContent>
                    </Card>
                  </button>
                )
              })}
            </div>
          </div>

          <PropertyLogoCard propertyId={p.id} />
        </>
      )}

      <Sheet open={sheet === 'details'} onOpenChange={closeSheet}>
        <SheetContent className="flex w-full flex-col gap-0 overflow-hidden p-0 sm:max-w-[660px]">
          <SheetHeader className="border-b border-border bg-muted/40 px-6 py-4 pr-14">
            <SheetTitle className="flex items-center gap-2">
              <Building2 className="h-5 w-5 text-primary" />
              Edit property details
            </SheetTitle>
            <SheetDescription>Update the property name, address, owner payout details, and timezone.</SheetDescription>
          </SheetHeader>
          <div className="flex-1 space-y-4 overflow-y-auto bg-muted/20 px-6 py-4">
            <div className="rounded-lg border border-border bg-background p-4">
              <p className="text-sm font-medium text-foreground">Property scope</p>
              <p className="text-sm text-muted-foreground">These details apply to {p.name} only.</p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Property name *">
                <Input className={fieldClass} value={cfgName} onChange={(e) => setCfgName(e.target.value)} disabled={cfgSaving} />
              </Field>
              <Field label="City">
                <Input className={fieldClass} value={cfgCity} onChange={(e) => setCfgCity(e.target.value)} disabled={cfgSaving} />
              </Field>
              <Field label="Address">
                <Input className={fieldClass} value={cfgAddress} onChange={(e) => setCfgAddress(e.target.value)} disabled={cfgSaving} />
              </Field>
              <Field label="Owner name">
                <Input className={fieldClass} value={cfgOwnerName} onChange={(e) => setCfgOwnerName(e.target.value)} disabled={cfgSaving} />
              </Field>
              <Field label="Owner MoMo number">
                <MoMoPhoneInput
                  value={cfgOwnerMomo}
                  onChange={setCfgOwnerMomo}
                  inputClassName="scanny-input h-11 text-base"
                  disabled={cfgSaving}
                  aria-label="Owner MoMo number"
                />
              </Field>
              <Field label="Timezone">
                <Input className={fieldClass} value={cfgTimezone} onChange={(e) => setCfgTimezone(e.target.value)} disabled={cfgSaving} placeholder="Africa/Kampala" />
              </Field>
              <Field label="Currency" hint="Currency is set when the property is created.">
                <Input className={fieldClass} value={currency} disabled readOnly />
              </Field>
            </div>
            {cfgSaveError && <p className="text-sm text-destructive">{cfgSaveError}</p>}
          </div>
          <SheetFooter className="border-t border-border bg-background px-6 py-4 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" onClick={() => closeSheet(false)} disabled={cfgSaving}>Cancel</Button>
            <Button type="button" onClick={() => void handleSaveConfig(p.id)} disabled={cfgSaving}>
              {cfgSaving ? 'Saving…' : 'Save Changes'}
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      <Sheet open={sheet === 'payments'} onOpenChange={closeSheet}>
        <SheetContent className="flex w-full flex-col gap-0 overflow-hidden p-0 sm:max-w-[660px]">
          <SheetHeader className="border-b border-border bg-muted/40 px-6 py-4 pr-14">
            <SheetTitle className="flex items-center gap-2">
              <Wallet className="h-5 w-5 text-primary" />
              Edit payment settings
            </SheetTitle>
            <SheetDescription>Minimums and partial payment rules. Platform fee and public viewings are managed by Koddly admin.</SheetDescription>
          </SheetHeader>
          <div className="flex-1 space-y-4 overflow-y-auto bg-muted/20 px-6 py-4">
            <Field label={`Min payment amount (${currency})`} hint="0 = no minimum floor">
              <Input className={fieldClass} type="number" min={0} value={cfgMinPayment} onChange={(e) => setCfgMinPayment(e.target.value)} disabled={cfgSaving} />
            </Field>
            <div className="flex items-start justify-between gap-4 rounded-lg border border-border bg-background p-4">
              <div>
                <p className="text-base font-medium">Allow partial payments</p>
                <p className="mt-1 text-sm text-muted-foreground">Tenants can pay any amount between the minimum and the full balance.</p>
              </div>
              <Switch className="" checked={cfgPartial} onCheckedChange={setCfgPartial} disabled={cfgSaving} />
            </div>
            {cfgSaveError && <p className="text-sm text-destructive">{cfgSaveError}</p>}
          </div>
          <SheetFooter className="border-t border-border bg-background px-6 py-4 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" onClick={() => closeSheet(false)} disabled={cfgSaving}>Cancel</Button>
            <Button type="button" onClick={() => void handleSaveConfig(p.id)} disabled={cfgSaving}>
              {cfgSaving ? 'Saving…' : 'Save Changes'}
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      <Sheet open={sheet === 'lateFees'} onOpenChange={closeSheet}>
        <SheetContent className="flex w-full flex-col gap-0 overflow-hidden p-0 sm:max-w-[660px]">
          <SheetHeader className="border-b border-border bg-muted/40 px-6 py-4 pr-14">
            <SheetTitle className="flex items-center gap-2">
              <Receipt className="h-5 w-5 text-primary" />
              Edit late fees
            </SheetTitle>
            <SheetDescription>What gets added once a charge becomes overdue.</SheetDescription>
          </SheetHeader>
          <div className="flex-1 space-y-4 overflow-y-auto bg-muted/20 px-6 py-4">
            <Field label="Late fee type">
              <Select
                value={cfgLateFeeType}
                onValueChange={(value) => {
                  setCfgLateFeeType(value)
                  setCfgLateFeeAmount('')
                }}
                disabled={cfgSaving}
              >
                <SelectTrigger className={selectTriggerClass}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="NONE" className="text-base">None — no late fee</SelectItem>
                  <SelectItem value="FLAT" className="text-base">Flat amount ({currency})</SelectItem>
                  <SelectItem value="PERCENT" className="text-base">Percentage of rent</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            {cfgLateFeeType !== 'NONE' && (
              <Field
                label={cfgLateFeeType === 'FLAT' ? `Late fee amount (${currency})` : 'Late fee percentage'}
                hint={
                  cfgLateFeeType === 'FLAT'
                    ? `Added once when a charge goes overdue. Tenant owes rent + ${Number(cfgLateFeeAmount || 0).toLocaleString()} ${currency}.`
                    : `${Number(cfgLateFeeAmount || 0).toFixed(2)}% of the rent charge added when overdue.`
                }
              >
                <Input
                  className={fieldClass}
                  type="number"
                  min={0}
                  step={cfgLateFeeType === 'PERCENT' ? 0.01 : 1000}
                  value={cfgLateFeeAmount}
                  onChange={(e) => setCfgLateFeeAmount(e.target.value)}
                  disabled={cfgSaving}
                />
              </Field>
            )}
            {cfgSaveError && <p className="text-sm text-destructive">{cfgSaveError}</p>}
          </div>
          <SheetFooter className="border-t border-border bg-background px-6 py-4 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" onClick={() => closeSheet(false)} disabled={cfgSaving}>Cancel</Button>
            <Button type="button" onClick={() => void handleSaveConfig(p.id)} disabled={cfgSaving}>
              {cfgSaving ? 'Saving…' : 'Save Changes'}
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      <Sheet open={sheet === 'timing'} onOpenChange={closeSheet}>
        <SheetContent className="flex w-full flex-col gap-0 overflow-hidden p-0 sm:max-w-[660px]">
          <SheetHeader className="border-b border-border bg-muted/40 px-6 py-4 pr-14">
            <SheetTitle className="flex items-center gap-2">
              <CalendarClock className="h-5 w-5 text-primary" />
              Edit grace and overdue timing
            </SheetTitle>
            <SheetDescription>How long after the due date before overdue and late fees kick in.</SheetDescription>
          </SheetHeader>
          <div className="flex-1 space-y-4 overflow-y-auto bg-muted/20 px-6 py-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Grace period (days)" hint="Days after due date before a charge can be marked overdue.">
                <Input className={fieldClass} type="number" min={0} max={30} value={cfgGracePeriod} onChange={(e) => setCfgGracePeriod(e.target.value)} disabled={cfgSaving} />
              </Field>
              <Field label="Mark overdue after (days)" hint="Total days past due before late fees apply. 0 = system default (7).">
                <Input className={fieldClass} type="number" min={0} max={60} value={cfgOverdueDays} onChange={(e) => setCfgOverdueDays(e.target.value)} disabled={cfgSaving} />
              </Field>
            </div>
            <div className="rounded-lg border border-border bg-background p-4 text-sm text-muted-foreground">
              Due date → <strong className="text-foreground">{cfgGracePeriod || 0}d grace</strong>
              {' → '}overdue possible → late fee after{' '}
              <strong className="text-foreground">{cfgOverdueDays || 7}d</strong> total
            </div>
            {cfgSaveError && <p className="text-sm text-destructive">{cfgSaveError}</p>}
          </div>
          <SheetFooter className="border-t border-border bg-background px-6 py-4 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" onClick={() => closeSheet(false)} disabled={cfgSaving}>Cancel</Button>
            <Button type="button" onClick={() => void handleSaveConfig(p.id)} disabled={cfgSaving}>
              {cfgSaving ? 'Saving…' : 'Save Changes'}
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      <Sheet open={sheet === 'management'} onOpenChange={closeSheet}>
        <SheetContent className="flex w-full flex-col gap-0 overflow-hidden p-0 sm:max-w-[660px]">
          <SheetHeader className="border-b border-border bg-muted/40 px-6 py-4 pr-14">
            <SheetTitle className="flex items-center gap-2">
              <Landmark className="h-5 w-5 text-primary" />
              Edit management fee
            </SheetTitle>
            <SheetDescription>Set your management percentage on rent collected. Koddly deducts its configured share from your cut automatically.</SheetDescription>
          </SheetHeader>
          <div className="flex-1 space-y-4 overflow-y-auto bg-muted/20 px-6 py-4">
            <Field label="Your management fee (% of rent)" hint="Percentage of rent collected that goes to your management cut.">
              <Input
                className={fieldClass}
                type="number"
                min={0}
                max={100}
                step={0.5}
                placeholder="e.g. 10 or 15"
                value={cfgMgmtFeePct}
                onChange={(e) => setCfgMgmtFeePct(e.target.value)}
                disabled={cfgSaving}
              />
            </Field>
            <Field label="Koddly share of your cut" hint={`Effective platform share: ${(((Math.max(0, Math.min(100, Number(cfgMgmtFeePct) || 0))) * platShare) / 100).toFixed(2)}% of gross rent.`}>
              <div className="flex h-11 items-center justify-between rounded-lg border border-input bg-muted px-3 text-base font-medium">
                <span>{platShare}%</span>
                <span className="text-sm font-normal text-muted-foreground">Set by platform</span>
              </div>
            </Field>
            <div className="rounded-lg border border-border bg-background p-4 text-sm text-muted-foreground">
              Example on <strong className="text-foreground">1,000,000 {currency}</strong> rent:{' '}
              Your cut <strong className="text-foreground">{mgmtCut.toLocaleString()} {currency}</strong>
              {' − '}Koddly ({platShare}%) <strong className="text-foreground">{koddlyCut.toLocaleString()} {currency}</strong>
              {' = '}Net to you <strong className="text-emerald-600">{netMgr.toLocaleString()} {currency}</strong>
              {' · '}Landlord <strong className="text-foreground">{landlordNet.toLocaleString()} {currency}</strong>
            </div>
            {cfgSaveError && <p className="text-sm text-destructive">{cfgSaveError}</p>}
          </div>
          <SheetFooter className="border-t border-border bg-background px-6 py-4 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" onClick={() => closeSheet(false)} disabled={cfgSaving}>Cancel</Button>
            <Button type="button" onClick={() => void handleSaveConfig(p.id)} disabled={cfgSaving}>
              {cfgSaving ? 'Saving…' : 'Save Changes'}
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      <Sheet
        open={sheet === 'utilities'}
        onOpenChange={(open) => {
          if (!open && utilBusy) return
          if (!open) setSheet(null)
        }}
      >
        <SheetContent className="flex w-full flex-col gap-0 overflow-hidden p-0 sm:max-w-[660px]">
          <SheetHeader className="border-b border-border bg-muted/40 px-6 py-4 pr-14">
            <SheetTitle className="flex items-center gap-2">
              <Coins className="h-5 w-5 text-primary" />
              Bill utility charges
            </SheetTitle>
            <SheetDescription>
              Bill every occupied unit on this property the same amount. Vacant units are skipped.
            </SheetDescription>
          </SheetHeader>
          <div className="flex-1 space-y-4 overflow-y-auto bg-muted/20 px-6 py-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Type">
                <Select value={utilType} onValueChange={setUtilType} disabled={utilBusy}>
                  <SelectTrigger className={selectTriggerClass}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="UTILITY" className="text-base">Utility</SelectItem>
                    <SelectItem value="OTHER" className="text-base">Other</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
              <Field label={`Amount (${currency})`}>
                <Input className={fieldClass} type="number" min={1} value={utilAmount} onChange={(e) => setUtilAmount(e.target.value)} disabled={utilBusy} />
              </Field>
              <Field label="Due date">
                <Input className={fieldClass} type="date" value={utilDue} onChange={(e) => setUtilDue(e.target.value)} disabled={utilBusy} />
              </Field>
              <Field label="Label">
                <Input className={fieldClass} value={utilLabel} onChange={(e) => setUtilLabel(e.target.value)} maxLength={255} placeholder="e.g. Water — December" disabled={utilBusy} />
              </Field>
            </div>
            <p className="text-sm text-muted-foreground">
              {activePd.occupiedUnits} occupied unit{activePd.occupiedUnits !== 1 ? 's' : ''} will be billed
            </p>
            {utilErr && <p className="text-sm text-destructive">{utilErr}</p>}
            {utilMsg && <p className="text-sm text-emerald-600">{utilMsg}</p>}
          </div>
          <SheetFooter className="border-t border-border bg-background px-6 py-4 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" onClick={() => setSheet(null)} disabled={utilBusy}>Cancel</Button>
            <Button
              type="button"
              disabled={utilBusy || activePd.occupiedUnits < 1}
              onClick={() => {
                const amt = Math.round(Number(utilAmount))
                if (!amt || amt < 1) {
                  setUtilErr('Enter an amount of at least 1')
                  setUtilMsg(null)
                  return
                }
                setUtilErr(null)
                setUtilConfirmAmt(amt)
              }}
            >
              {utilBusy ? 'Billing…' : 'Bill all occupied units'}
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      <ConfirmDialog
        open={utilConfirmAmt !== null}
        onOpenChange={(open) => { if (!open) setUtilConfirmAmt(null) }}
        title="Bill all occupied units?"
        description={
          utilConfirmAmt !== null
            ? `Bill ${activePd.occupiedUnits} occupied unit${activePd.occupiedUnits !== 1 ? 's' : ''} ${utilConfirmAmt.toLocaleString()} ${currency} each?`
            : ''
        }
        confirmLabel="Bill units"
        busy={utilBusy}
        onConfirm={async () => {
          if (utilConfirmAmt === null) return
          setUtilBusy(true)
          setUtilErr(null)
          setUtilMsg(null)
          try {
            const res = await rentDashboardApi.createUtilityChargeForOccupied(activePd.property.id, {
              amount: utilConfirmAmt,
              chargeType: utilType,
              label: utilLabel.trim() || undefined,
              dueDate: utilDue || undefined,
            })
            setUtilMsg(`Created ${res.chargedUnits} charge${res.chargedUnits !== 1 ? 's' : ''} · ${res.amountEach.toLocaleString()} ${currency} each`)
            setUtilAmount('')
            setUtilConfirmAmt(null)
            toast.success('Utility charges created')
            await onSaved()
          } catch (e) {
            const message = e instanceof Error ? e.message : 'Could not create utility charges'
            setUtilErr(message)
            toast.error(message)
            setUtilConfirmAmt(null)
          } finally {
            setUtilBusy(false)
          }
        }}
      />
    </div>
  )
}
