import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import {
  Bell,
  CreditCard,
  Eye,
  Flag,
  KeyRound,
  Lock,
  PauseCircle,
  QrCode,
  Settings,
  ShieldAlert,
  ShoppingCart,
  Ticket,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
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
import { LoadingSpinner } from '@/components/LoadingSpinner'
import { useConfigs } from '@/hooks/usePlatform'
import { configsApi } from '@/api/services'
import type { ConfigAccessStatus, ConfigAction, ConfigMap, ConfigSection } from '@/api/types'

function asString(value: unknown, fallback = ''): string {
  if (value === null || value === undefined) return fallback
  return String(value)
}

function asNumber(value: unknown, fallback = 0): number {
  const n = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(n) ? n : fallback
}

function asBool(value: unknown, fallback = false): boolean {
  return typeof value === 'boolean' ? value : fallback
}

const FEATURE_FLAGS: Array<{ key: string; label: string; desc: string }> = [
  { key: 'merchantSelfRegistration', label: 'Merchant self-registration', desc: 'Allow merchants to sign up without approval' },
  { key: 'customerAccounts', label: 'Customer accounts', desc: 'Enable customer login and order history' },
  { key: 'mobileMoneyPayments', label: 'Mobile money payments', desc: 'MTN / Airtel Money integration active' },
  { key: 'cardPayments', label: 'Card payments', desc: 'Visa / Mastercard via payment gateway' },
  { key: 'qrScanAnalytics', label: 'QR scan analytics', desc: 'Track scan events and device metadata' },
  { key: 'multiBusinessMerchants', label: 'Multi-business merchants', desc: 'Allow one account to manage multiple shops' },
  { key: 'customerOrderHistory', label: 'Customer order history', desc: 'Let customers view past orders' },
  { key: 'maintenanceMode', label: 'Maintenance mode', desc: 'Show maintenance page to all users' },
]

const DANGER_ACTIONS: Array<{ action: ConfigAction; title: string; desc: string }> = [
  { action: 'purge-test-data', title: 'Purge test data', desc: 'Remove all sample/seed orders and merchants' },
  { action: 'clear-qr-scan-logs', title: 'Clear QR scan logs', desc: 'Delete all historical scan event records' },
  { action: 'revoke-all-sessions', title: 'Revoke all sessions', desc: 'Force sign-out all active user sessions' },
  { action: 'reset-platform', title: 'Reset platform', desc: 'Restore config factory defaults (business data kept)' },
]

type ConfigSheetId = ConfigSection | 'busy' | 'danger' | null

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="space-y-2">
      <Label>{label}</Label>
      {children}
      {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  )
}

function SummaryStat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="mt-1 text-xl font-semibold tracking-tight text-foreground">{value}</p>
    </div>
  )
}

function ToggleRow({
  title,
  description,
  checked,
  disabled,
  onCheckedChange,
}: {
  title: string
  description: string
  checked: boolean
  disabled?: boolean
  onCheckedChange: (value: boolean) => void
}) {
  return (
    <div className="flex items-start justify-between gap-4 rounded-lg border border-border bg-background p-4">
      <div>
        <p className="text-sm font-medium text-foreground">{title}</p>
        <p className="mt-1 text-xs text-muted-foreground">{description}</p>
      </div>
      <Switch className="" checked={checked} disabled={disabled} onCheckedChange={onCheckedChange} />
    </div>
  )
}

function ConfigsContent({ superAdmin, onLock }: { superAdmin: boolean; onLock: () => void }) {
  const { configs, loading, error, saving, updateSection, runAction, refresh } = useConfigs()

  useEffect(() => {
    if (error && /locked/i.test(error)) onLock()
  }, [error, onLock])
  const [draft, setDraft] = useState<Record<ConfigSection, ConfigMap> | null>(null)
  const [saved, setSaved] = useState<string | null>(null)
  const [actionMessage, setActionMessage] = useState<string | null>(null)
  const [sheet, setSheet] = useState<ConfigSheetId>(null)

  const [dangerAction, setDangerAction] = useState<(typeof DANGER_ACTIONS)[number] | null>(null)
  const [dangerPassword, setDangerPassword] = useState('')
  const [confirmText, setConfirmText] = useState('')
  const [dangerError, setDangerError] = useState<string | null>(null)

  function openDangerDialog(action: ConfigAction) {
    const d = DANGER_ACTIONS.find(a => a.action === action)
    if (d) {
      setDangerAction(d)
      setDangerPassword('')
      setConfirmText('')
      setDangerError(null)
    }
  }

  async function executeDangerAction() {
    if (!dangerAction) return
    if (confirmText !== dangerAction.action) {
      setDangerError('Type the action name exactly to confirm.')
      return
    }
    setDangerError(null)
    try {
      const result = await runAction(dangerAction.action, dangerPassword)
      setActionMessage(result.message)
      toast.success(result.message || `Action "${dangerAction.action}" completed`)
      if (dangerAction.action === 'reset-platform') await refresh()
      setDangerAction(null)
      setDangerPassword('')
      setConfirmText('')
    } catch (err) {
      const message = err instanceof Error ? err.message : `Failed to run ${dangerAction.action}`
      setDangerError(message)
      toast.error(message)
    }
  }

  const [systemBusy, setSystemBusy] = useState(false)
  const [busyMessage, setBusyMessage] = useState('')
  const [busyLoading, setBusyLoading] = useState(true)
  const [busyToggling, setBusyToggling] = useState(false)

  useEffect(() => {
    configsApi.getSystemBusy()
      .then((r) => {
        setSystemBusy(r.details.busyMode === true)
        setBusyMessage(typeof r.details.pauseMessage === 'string' ? r.details.pauseMessage : '')
      })
      .catch(() => { /* keep defaults */ })
      .finally(() => setBusyLoading(false))
  }, [])

  async function toggleSystemBusy(enable: boolean) {
    setBusyToggling(true)
    try {
      const result = await configsApi.setSystemBusy(enable, enable ? busyMessage : undefined)
      setSystemBusy(result.details.busyMode === true)
      toast[enable ? 'warning' : 'success'](result.message)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to toggle system busy mode')
    } finally {
      setBusyToggling(false)
    }
  }

  useEffect(() => {
    if (configs) {
      setDraft({
        platform: { ...configs.platform },
        auth: { ...configs.auth },
        payments: { ...configs.payments },
        orders: { ...configs.orders },
        qr: { ...configs.qr },
        notifications: { ...configs.notifications },
        features: { ...configs.features },
        ticketing: { ...(configs.ticketing ?? {}) },
        viewings: { ...(configs.viewings ?? {}) },
      })
    }
  }, [configs])

  function setField(section: ConfigSection, key: string, value: string | number | boolean) {
    setDraft((prev) => {
      if (!prev) return prev
      return {
        ...prev,
        [section]: { ...prev[section], [key]: value },
      }
    })
  }

  async function save(section: ConfigSection) {
    if (!draft) return
    try {
      await updateSection(section, draft[section])
      setSaved(section)
      setTimeout(() => setSaved(null), 2000)
      toast.success(`${section} settings saved`)
    } catch (err) {
      const message = err instanceof Error ? err.message : `Failed to save ${section}`
      setActionMessage(message)
      toast.error(message)
    }
  }

  async function toggleFeature(key: string, value: boolean) {
    if (!draft) return
    const next = { ...draft.features, [key]: value }
    setDraft({ ...draft, features: next })
    try {
      await updateSection('features', next)
      setSaved('features')
      setTimeout(() => setSaved(null), 2000)
      toast.success(`Feature "${key}" updated`)
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to update feature flag'
      setActionMessage(message)
      toast.error(message)
      refresh()
    }
  }

  if (loading && !draft) {
    return <LoadingSpinner fullPage label="Loading configs…" />
  }

  if (error && !draft) {
    return (
      <div style={{ display: 'grid', gap: 12 }}>
        <p style={{ color: 'var(--destructive)' }}>{error}</p>
        <Button size="sm" className="w-fit" onClick={() => refresh()}>Retry</Button>
      </div>
    )
  }

  if (!draft) return null

  const enabledFlags = FEATURE_FLAGS.filter((f) => asBool(draft.features[f.key])).length
  const viewingFee = asNumber(draft.viewings?.viewingFeeUgx) || 5000
  const serviceFee = asNumber(draft.payments.orderServiceFeeUgx, 700)

  const cards: Array<{
    id: Exclude<ConfigSheetId, null>
    icon: typeof Settings
    title: string
    description: string
  }> = [
    {
      id: 'platform',
      icon: Settings,
      title: 'Platform',
      description: asString(draft.platform.platformName, 'Core identity and URLs'),
    },
    {
      id: 'auth',
      icon: KeyRound,
      title: 'Authentication',
      description: asString(draft.auth.realm, 'Keycloak SSO configuration'),
    },
    {
      id: 'payments',
      icon: CreditCard,
      title: 'Payments',
      description: `${asString(draft.payments.defaultCurrency, 'UGX')} · ${serviceFee.toLocaleString()} UGX fee`,
    },
    {
      id: 'orders',
      icon: ShoppingCart,
      title: 'Orders',
      description: `${asString(draft.orders.orderTimeoutMinutes, '0')} min timeout · ${asString(draft.orders.orderIdPrefix, 'prefix')}`,
    },
    {
      id: 'qr',
      icon: QrCode,
      title: 'QR codes',
      description: `${asString(draft.qr.qrTokenPrefix, 'Token')} · ${asString(draft.qr.qrCodeSizePx, 'size')} px`,
    },
    {
      id: 'notifications',
      icon: Bell,
      title: 'Notifications',
      description: asBool(draft.notifications.orderSmsAlerts) ? 'Order SMS alerts on' : 'Order SMS alerts off',
    },
    {
      id: 'ticketing',
      icon: Ticket,
      title: 'Ticketing',
      description: `Local ${asNumber(draft.ticketing?.promoTierLocalFee, 40000).toLocaleString()} UGX`,
    },
    {
      id: 'viewings',
      icon: Eye,
      title: 'Public viewings',
      description: asBool(draft.viewings?.viewingsPaused)
        ? 'Paused'
        : `${viewingFee.toLocaleString()} UGX viewing fee`,
    },
    {
      id: 'busy',
      icon: PauseCircle,
      title: 'System busy mode',
      description: busyLoading ? 'Checking status…' : systemBusy ? 'All systems paused' : 'Operating normally',
    },
    {
      id: 'features',
      icon: Flag,
      title: 'Feature flags',
      description: `${enabledFlags} of ${FEATURE_FLAGS.length} enabled`,
    },
    {
      id: 'danger',
      icon: ShieldAlert,
      title: 'Danger zone',
      description: 'Irreversible platform actions',
    },
  ]

  const sheetTitle =
    sheet === 'platform' ? 'Platform'
      : sheet === 'auth' ? 'Authentication'
        : sheet === 'payments' ? 'Payments'
          : sheet === 'orders' ? 'Orders'
            : sheet === 'qr' ? 'QR codes'
              : sheet === 'notifications' ? 'Notifications'
                : sheet === 'ticketing' ? 'Ticketing'
                  : sheet === 'viewings' ? 'Public viewings'
                    : sheet === 'busy' ? 'System busy mode'
                      : sheet === 'features' ? 'Feature flags'
                        : sheet === 'danger' ? 'Danger zone'
                          : 'Configuration'

  const sheetDescription =
    sheet === 'platform' ? 'Core identity and URLs'
      : sheet === 'auth' ? 'Keycloak SSO configuration'
        : sheet === 'payments' ? 'Payment methods and limits'
          : sheet === 'orders' ? 'Order lifecycle settings'
            : sheet === 'qr' ? 'QR generation and scan settings'
              : sheet === 'notifications' ? 'SMS, email and push config'
                : sheet === 'ticketing' ? 'Event promotion tier fees shown to organisers'
                  : sheet === 'viewings' ? 'Paid viewing flow for property QR scans'
                    : sheet === 'busy' ? 'Halt orders, bookings and ticket purchases platform-wide'
                      : sheet === 'features' ? 'Toggle platform capabilities globally'
                        : sheet === 'danger' ? 'Irreversible actions require typed confirmation'
                          : ''

  const saveSection = sheet && sheet !== 'busy' && sheet !== 'danger' && sheet !== 'features' ? sheet : null

  return (
    <div className="space-y-6">
      {actionMessage && (
        <Card>
          <CardContent>
            <p className="m-0 text-sm">{actionMessage}</p>
          </CardContent>
        </Card>
      )}

      <div className="space-y-1">
        <p className="text-sm text-muted-foreground">Admin <span className="text-border">/</span> Configs</p>
        <h1 className="text-3xl font-semibold tracking-tight text-foreground">Platform configuration</h1>
        <p className="text-base text-muted-foreground">
          Settings, payments, and platform controls. Open a card to edit that section.
        </p>
      </div>

      <ConfigAccessCard superAdmin={superAdmin} onLock={onLock} />

      <Card>
        <CardHeader>
          <CardTitle className="text-2xl">Active platform policy</CardTitle>
          <CardDescription>Current payment, viewing, and availability rules</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          <SummaryStat label="Service fee" value={`${serviceFee.toLocaleString()} UGX`} />
          <SummaryStat label="Viewing fee" value={`${viewingFee.toLocaleString()} UGX`} />
          <SummaryStat label="Busy mode" value={systemBusy ? 'Paused' : 'Normal'} />
          <SummaryStat label="Feature flags" value={`${enabledFlags} on`} />
        </CardContent>
      </Card>

      <div>
        <h2 className="mb-3 text-lg font-semibold text-foreground">Configuration</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {cards.map((item) => {
            const Icon = item.icon
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSheet(item.id)}
                className="text-left"
              >
                <Card className={`h-full transition-colors hover:border-primary/40 ${item.id === 'danger' ? 'ring-destructive/30' : ''} ${item.id === 'busy' && systemBusy ? 'ring-destructive/40' : ''}`}>
                  <CardContent className="flex items-start gap-3 p-5">
                    <span className={`flex h-11 w-11 items-center justify-center rounded-lg ${item.id === 'danger' || (item.id === 'busy' && systemBusy) ? 'bg-destructive/10 text-destructive' : 'bg-primary/10 text-primary'}`}>
                      <Icon className="h-5 w-5" />
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <h3 className="font-semibold text-foreground">{item.title}</h3>
                        {saved === item.id && <Badge variant="secondary" className="bg-emerald-50 text-emerald-700">Saved</Badge>}
                      </div>
                      <p className="text-sm text-muted-foreground">{item.description}</p>
                    </div>
                  </CardContent>
                </Card>
              </button>
            )
          })}
        </div>
      </div>

      <Sheet open={sheet !== null} onOpenChange={(open) => { if (!open) setSheet(null) }}>
        <SheetContent className="flex w-full flex-col gap-0 overflow-hidden p-0 sm:max-w-[660px]">
          <SheetHeader className="border-b border-border bg-muted/40 px-6 py-4 pr-14">
            <SheetTitle>{sheetTitle}</SheetTitle>
            <SheetDescription>{sheetDescription}</SheetDescription>
          </SheetHeader>
          <div className="flex-1 space-y-4 overflow-y-auto bg-muted/20 px-6 py-4">
            {sheet === 'platform' && (
              <>
                <Field label="Platform Name">
                  <Input value={asString(draft.platform.platformName)} onChange={(e) => setField('platform', 'platformName', e.target.value)} aria-label="Platform Name" />
                </Field>
                <Field label="Support Email">
                  <Input value={asString(draft.platform.supportEmail)} type="email" onChange={(e) => setField('platform', 'supportEmail', e.target.value)} aria-label="Support Email" />
                </Field>
                <Field label="QR Scan Base URL">
                  <Input value={asString(draft.platform.qrScanBaseUrl)} onChange={(e) => setField('platform', 'qrScanBaseUrl', e.target.value)} aria-label="QR Scan Base URL" />
                </Field>
                <Field label="Merchant Portal URL">
                  <Input value={asString(draft.platform.merchantPortalUrl)} onChange={(e) => setField('platform', 'merchantPortalUrl', e.target.value)} aria-label="Merchant Portal URL" />
                </Field>
              </>
            )}

            {sheet === 'auth' && (
              <>
                <Field label="Keycloak Auth Server URL">
                  <Input value={asString(draft.auth.keycloakUrl)} onChange={(e) => setField('auth', 'keycloakUrl', e.target.value)} aria-label="Keycloak Auth Server URL" />
                </Field>
                <Field label="Realm">
                  <Input value={asString(draft.auth.realm)} onChange={(e) => setField('auth', 'realm', e.target.value)} aria-label="Realm" />
                </Field>
                <Field label="Merchant Client ID">
                  <Input value={asString(draft.auth.merchantClientId)} onChange={(e) => setField('auth', 'merchantClientId', e.target.value)} aria-label="Merchant Client ID" />
                </Field>
                <Field label="Admin Client ID">
                  <Input value={asString(draft.auth.adminClientId)} onChange={(e) => setField('auth', 'adminClientId', e.target.value)} aria-label="Admin Client ID" />
                </Field>
              </>
            )}

            {sheet === 'payments' && (
              <>
                <Field label="Default Currency">
                  <Input value={asString(draft.payments.defaultCurrency)} onChange={(e) => setField('payments', 'defaultCurrency', e.target.value)} aria-label="Default Currency" />
                </Field>
                <Field label="Flat Service Fee per Order (UGX)" hint="Flat platform fee added to every order (not a percentage). Default: 700 UGX.">
                  <Input
                    value={asString(draft.payments.orderServiceFeeUgx ?? 700)}
                    type="number"
                    min={0}
                    step={50}
                    onChange={(e) => setField('payments', 'orderServiceFeeUgx', Math.max(0, Math.round(Number(e.target.value)) || 0))}
                    aria-label="Flat Service Fee per Order (UGX)"
                  />
                </Field>
                <Field label="Min Order Amount (UGX)">
                  <Input value={asString(draft.payments.minOrderAmount)} type="number" onChange={(e) => setField('payments', 'minOrderAmount', asNumber(e.target.value))} aria-label="Min Order Amount (UGX)" />
                </Field>
                <Field label="Max Order Amount (UGX)">
                  <Input value={asString(draft.payments.maxOrderAmount)} type="number" onChange={(e) => setField('payments', 'maxOrderAmount', asNumber(e.target.value))} aria-label="Max Order Amount (UGX)" />
                </Field>
                <Field label="Payment Gateway URL">
                  <Input value={asString(draft.payments.paymentGatewayUrl)} onChange={(e) => setField('payments', 'paymentGatewayUrl', e.target.value)} aria-label="Payment Gateway URL" />
                </Field>
              </>
            )}

            {sheet === 'orders' && (
              <>
                <Field label="Order Timeout (minutes)">
                  <Input value={asString(draft.orders.orderTimeoutMinutes)} type="number" onChange={(e) => setField('orders', 'orderTimeoutMinutes', asNumber(e.target.value))} aria-label="Order Timeout (minutes)" />
                </Field>
                <Field label="Max Items Per Order">
                  <Input value={asString(draft.orders.maxItemsPerOrder)} type="number" onChange={(e) => setField('orders', 'maxItemsPerOrder', asNumber(e.target.value))} aria-label="Max Items Per Order" />
                </Field>
                <Field label="Auto-complete After (hours)">
                  <Input value={asString(draft.orders.autoCompleteAfterHours)} type="number" onChange={(e) => setField('orders', 'autoCompleteAfterHours', asNumber(e.target.value))} aria-label="Auto-complete After (hours)" />
                </Field>
                <Field label="Order ID Prefix">
                  <Input value={asString(draft.orders.orderIdPrefix)} onChange={(e) => setField('orders', 'orderIdPrefix', e.target.value)} aria-label="Order ID Prefix" />
                </Field>
              </>
            )}

            {sheet === 'qr' && (
              <>
                <Field label="QR Token Prefix">
                  <Input value={asString(draft.qr.qrTokenPrefix)} onChange={(e) => setField('qr', 'qrTokenPrefix', e.target.value)} aria-label="QR Token Prefix" />
                </Field>
                <Field label="QR Code Size (px)">
                  <Input value={asString(draft.qr.qrCodeSizePx)} type="number" onChange={(e) => setField('qr', 'qrCodeSizePx', asNumber(e.target.value))} aria-label="QR Code Size (px)" />
                </Field>
                <Field label="Scan Rate Limit (per min)">
                  <Input value={asString(draft.qr.scanRateLimitPerMin)} type="number" onChange={(e) => setField('qr', 'scanRateLimitPerMin', asNumber(e.target.value))} aria-label="Scan Rate Limit (per min)" />
                </Field>
                <ToggleRow
                  title="Track scan location"
                  description="Log GPS coordinates on scan"
                  checked={asBool(draft.qr.trackScanLocation)}
                  onCheckedChange={(v) => setField('qr', 'trackScanLocation', v)}
                />
              </>
            )}

            {sheet === 'notifications' && (
              <>
                <ToggleRow
                  title="Order SMS alerts"
                  description="Notify merchants on new orders"
                  checked={asBool(draft.notifications.orderSmsAlerts)}
                  onCheckedChange={(v) => setField('notifications', 'orderSmsAlerts', v)}
                />
                <ToggleRow
                  title="Payment confirmation email"
                  description="Send receipt to customer"
                  checked={asBool(draft.notifications.paymentConfirmationEmail)}
                  onCheckedChange={(v) => setField('notifications', 'paymentConfirmationEmail', v)}
                />
                <ToggleRow
                  title="System alert emails"
                  description="Send incidents to admin email"
                  checked={asBool(draft.notifications.systemAlertEmails)}
                  onCheckedChange={(v) => setField('notifications', 'systemAlertEmails', v)}
                />
                <Field label="SMS Gateway URL">
                  <Input value={asString(draft.notifications.smsGatewayUrl)} onChange={(e) => setField('notifications', 'smsGatewayUrl', e.target.value)} aria-label="SMS Gateway URL" />
                </Field>
              </>
            )}

            {sheet === 'ticketing' && (
              <>
                <Field label="Local fee — 5 km (UGX)">
                  <Input type="number" min={0} value={asNumber(draft.ticketing?.promoTierLocalFee, 40000)} onChange={(e) => setField('ticketing', 'promoTierLocalFee', Number(e.target.value))} aria-label="Local fee — 5 km (UGX)" />
                </Field>
                <Field label="City fee — 20 km (UGX)">
                  <Input type="number" min={0} value={asNumber(draft.ticketing?.promoTierCityFee, 80000)} onChange={(e) => setField('ticketing', 'promoTierCityFee', Number(e.target.value))} aria-label="City fee — 20 km (UGX)" />
                </Field>
                <Field label="Boost fee — all restaurants (UGX)">
                  <Input type="number" min={0} value={asNumber(draft.ticketing?.promoTierBoostFee, 150000)} onChange={(e) => setField('ticketing', 'promoTierBoostFee', Number(e.target.value))} aria-label="Boost fee — all restaurants (UGX)" />
                </Field>
                <Field label="Max active promos per organiser">
                  <Input type="number" min={1} value={asNumber(draft.ticketing?.promoMaxActivePerPhone, 10)} onChange={(e) => setField('ticketing', 'promoMaxActivePerPhone', Number(e.target.value))} aria-label="Max active promos per organiser" />
                </Field>
                <Field label="Max promotion duration (days)">
                  <Input type="number" min={1} value={asNumber(draft.ticketing?.promoMaxDays, 30)} onChange={(e) => setField('ticketing', 'promoMaxDays', Number(e.target.value))} aria-label="Max promotion duration (days)" />
                </Field>
              </>
            )}

            {sheet === 'viewings' && (
              <>
                <ToggleRow
                  title="Pause public viewings"
                  description="Stops prospects from paying the viewing fee and seeing vacant units"
                  checked={asBool(draft.viewings?.viewingsPaused)}
                  onCheckedChange={(v) => setField('viewings', 'viewingsPaused', v)}
                />
                <Field label="Viewing fee (UGX)" hint="Blank = default 5,000 UGX">
                  <Input
                    type="number"
                    min={0}
                    step={1}
                    value={asNumber(draft.viewings?.viewingFeeUgx) ? String(asNumber(draft.viewings?.viewingFeeUgx)) : ''}
                    placeholder="5000"
                    onChange={(e) => setField('viewings', 'viewingFeeUgx', Math.max(0, Math.round(Number(e.target.value)) || 0))}
                    aria-label="Viewing fee (UGX)"
                  />
                </Field>
              </>
            )}

            {sheet === 'busy' && (
              <>
                <ToggleRow
                  title={systemBusy ? 'All systems are currently PAUSED' : 'All systems are operating normally'}
                  description="Affects restaurants, hotels and ticket sales. Takes effect immediately — no restart needed."
                  checked={systemBusy}
                  disabled={busyLoading || busyToggling}
                  onCheckedChange={(v) => void toggleSystemBusy(v)}
                />
                {(systemBusy || busyMessage) ? (
                  <>
                    <Field label="Pause message shown to customers">
                      <Input
                        value={busyMessage}
                        aria-label="Pause message shown to customers"
                        onChange={(e) => setBusyMessage(e.target.value)}
                        disabled={busyToggling}
                      />
                    </Field>
                    {systemBusy && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="w-fit"
                        disabled={busyToggling}
                        onClick={() => void toggleSystemBusy(true)}
                      >
                        {busyToggling ? 'Updating…' : 'Update message'}
                      </Button>
                    )}
                  </>
                ) : null}
              </>
            )}

            {sheet === 'features' && FEATURE_FLAGS.map((f) => (
              <ToggleRow
                key={f.key}
                title={f.label}
                description={f.desc}
                checked={asBool(draft.features[f.key])}
                disabled={saving === 'features'}
                onCheckedChange={(v) => toggleFeature(f.key, v)}
              />
            ))}

            {sheet === 'danger' && DANGER_ACTIONS.map((d) => (
              <div key={d.action} className="flex items-center justify-between gap-3 rounded-lg border border-border bg-background p-4">
                <div>
                  <p className="text-sm font-medium text-foreground">{d.title}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{d.desc}</p>
                </div>
                <Button
                  variant="destructive"
                  size="sm"
                  disabled={saving === d.action}
                  onClick={() => openDangerDialog(d.action)}
                >
                  {saving === d.action ? 'Running…' : 'Run'}
                </Button>
              </div>
            ))}
          </div>
          <SheetFooter className="border-t border-border bg-background px-6 py-4 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" onClick={() => setSheet(null)}>Close</Button>
            {saveSection && (
              <Button type="button" disabled={saving === saveSection} onClick={() => void save(saveSection)}>
                {saving === saveSection ? 'Saving…' : saved === saveSection ? 'Saved' : 'Save Changes'}
              </Button>
            )}
          </SheetFooter>
        </SheetContent>
      </Sheet>

      <AlertDialog open={Boolean(dangerAction)} onOpenChange={(open) => { if (!open) { setDangerAction(null); setDangerPassword(''); setConfirmText(''); setDangerError(null) } }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle style={{ color: 'var(--destructive)', display: 'flex', alignItems: 'center', gap: 8 }}>
              <ShieldAlert size={16} />
              {dangerAction?.title}
            </AlertDialogTitle>
            <AlertDialogDescription>
              <strong>{dangerAction?.desc}</strong>
              <br /><br />
              This action is <strong>irreversible</strong>. You must provide the danger zone password
              and type the action name to confirm.
            </AlertDialogDescription>
          </AlertDialogHeader>

          <div style={{ display: 'grid', gap: 6 }}>
            <Label style={{ fontSize: 12, fontWeight: 600 }}>Danger zone password</Label>
            <Input
              type="password"
              value={dangerPassword}
              onChange={(e) => { setDangerPassword(e.target.value); setDangerError(null) }}
              aria-label="Danger zone password"
              autoFocus
              style={{ borderColor: dangerError ? 'var(--destructive)' : undefined }}
            />
          </div>

          <div style={{ display: 'grid', gap: 6 }}>
            <Label style={{ fontSize: 12, fontWeight: 600 }}>
              Type <code style={{ background: 'var(--muted)', padding: '1px 5px', borderRadius: 4, fontSize: 11 }}>{dangerAction?.action}</code> to confirm
            </Label>
            <Input
              value={confirmText}
              onChange={(e) => { setConfirmText(e.target.value); setDangerError(null) }}
              aria-label={dangerAction?.action ? `Type ${dangerAction.action} to confirm` : 'Type action name to confirm'}
            />
          </div>

          {dangerError && (
            <p style={{ margin: 0, fontSize: 12, color: 'var(--destructive)' }}>{dangerError}</p>
          )}

          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => { setDangerAction(null); setDangerPassword(''); setConfirmText(''); setDangerError(null) }}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={!dangerPassword || confirmText !== dangerAction?.action || saving === dangerAction?.action}
              onClick={() => void executeDangerAction()}
            >
              {saving === dangerAction?.action ? 'Running…' : 'I understand, run it'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

function ConfigAccessCard({ superAdmin, onLock }: { superAdmin: boolean; onLock: () => void }) {
  const [open, setOpen] = useState(false)
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [confirm, setConfirm] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (next !== confirm) {
      setErr('New passwords do not match.')
      return
    }
    setBusy(true)
    setErr(null)
    try {
      await configsApi.changePassword(current, next)
      toast.success('Config password changed')
      setCurrent('')
      setNext('')
      setConfirm('')
      setOpen(false)
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : 'Could not change password')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <CardTitle>Config access</CardTitle>
          <CardDescription>Configs are protected by a server-side password. The session locks automatically after 30 minutes.</CardDescription>
        </div>
        <div className="flex gap-2">
          {superAdmin && (
            <Button size="sm" variant="outline" onClick={() => setOpen((v) => !v)}>
              {open ? 'Cancel' : 'Change password'}
            </Button>
          )}
          <Button size="sm" variant="outline" onClick={onLock}>
            <Lock className="mr-1.5 h-3.5 w-3.5" />
            Lock now
          </Button>
        </div>
      </CardHeader>
      {superAdmin && open && (
        <CardContent>
          <form onSubmit={submit} className="grid max-w-sm gap-3">
            <Field label="Current password">
              <Input type="password" value={current} onChange={(e) => setCurrent(e.target.value)} aria-label="Current password" autoComplete="current-password" />
            </Field>
            <Field label="New password (min 8 characters)">
              <Input type="password" value={next} onChange={(e) => setNext(e.target.value)} aria-label="New password" autoComplete="new-password" />
            </Field>
            <Field label="Confirm new password">
              <Input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} aria-label="Confirm new password" autoComplete="new-password" />
            </Field>
            {err && <p className="m-0 text-xs text-destructive">{err}</p>}
            <Button type="submit" size="sm" className="w-fit" disabled={busy || !current || !next || !confirm}>
              {busy ? 'Saving…' : 'Update password'}
            </Button>
          </form>
        </CardContent>
      )}
    </Card>
  )
}

export default function ConfigsPage() {
  const [status, setStatus] = useState<ConfigAccessStatus | null>(null)
  const [statusError, setStatusError] = useState<string | null>(null)
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const loadStatus = useCallback(async () => {
    setStatusError(null)
    try {
      setStatus(await configsApi.accessStatus())
    } catch (e) {
      setStatusError(e instanceof Error ? e.message : 'Could not check config access')
    }
  }, [])

  useEffect(() => {
    void loadStatus()
  }, [loadStatus])

  const lock = useCallback(() => {
    void configsApi.lock().catch(() => { /* token cleared locally regardless */ })
    setPassword('')
    setConfirm('')
    setStatus((s) => (s ? { ...s, unlocked: false } : s))
    void loadStatus()
  }, [loadStatus])

  if (statusError) {
    return (
      <div style={{ display: 'grid', gap: 12 }}>
        <p style={{ color: 'var(--destructive)' }}>{statusError}</p>
        <Button size="sm" className="w-fit" onClick={() => void loadStatus()}>Retry</Button>
      </div>
    )
  }
  if (!status) return <LoadingSpinner fullPage label="Checking config access…" />

  if (status.unlocked) {
    return <ConfigsContent superAdmin={status.superAdmin} onLock={lock} />
  }

  const needsSetup = !status.passwordSet
  const canSetup = needsSetup && status.superAdmin

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    if (canSetup && password !== confirm) {
      setError('Passwords do not match.')
      return
    }
    setBusy(true)
    try {
      if (canSetup) {
        await configsApi.setupPassword(password)
        toast.success('Config password set')
      } else {
        await configsApi.unlock(password)
      }
      setPassword('')
      setConfirm('')
      setStatus(await configsApi.accessStatus())
    } catch (e2) {
      setError(e2 instanceof Error ? e2.message : 'Could not unlock configs')
      setPassword('')
    } finally {
      setBusy(false)
    }
  }

  const title = canSetup ? 'Set config password' : needsSetup ? 'Config password not set' : 'Access Locked'
  const subtitle = canSetup
    ? 'You are the super admin. Choose the password admins must enter to open Configs.'
    : needsSetup
      ? 'The super admin must set the config password first.'
      : 'Enter the config access password to continue'

  return (
    <div style={{ display: 'flex', justifyContent: 'center', paddingTop: '10vh' }}>
      <div className="admin-card" style={{ maxWidth: 400, width: '100%', padding: '32px 28px' }}>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14, marginBottom: 20 }}>
          <div style={{ width: 48, height: 48, borderRadius: 12, background: 'var(--muted)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Lock size={22} style={{ color: 'var(--muted-foreground)' }} />
          </div>
          <div style={{ textAlign: 'center' }}>
            <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>{title}</h3>
            <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--muted-foreground)' }}>{subtitle}</p>
          </div>
        </div>
        {(!needsSetup || canSetup) && (
          <form onSubmit={submit} style={{ display: 'grid', gap: 12 }}>
            <Input
              type="password"
              value={password}
              onChange={(e) => { setPassword(e.target.value); setError(null) }}
              aria-label="Password"
              autoComplete={canSetup ? 'new-password' : 'current-password'}
              placeholder={canSetup ? 'New password (min 8 characters)' : undefined}
              autoFocus
              style={{ borderColor: error ? 'var(--destructive)' : undefined, height: 40 }}
            />
            {canSetup && (
              <Input
                type="password"
                value={confirm}
                onChange={(e) => { setConfirm(e.target.value); setError(null) }}
                aria-label="Confirm password"
                autoComplete="new-password"
                placeholder="Confirm password"
                style={{ height: 40 }}
              />
            )}
            {error && <p style={{ margin: 0, fontSize: 12, color: 'var(--destructive)' }}>{error}</p>}
            <Button type="submit" className="w-full" disabled={busy || !password || (canSetup && !confirm)}>
              {busy ? 'Please wait…' : canSetup ? 'Set password & unlock' : 'Unlock'}
            </Button>
          </form>
        )}
      </div>
    </div>
  )
}
