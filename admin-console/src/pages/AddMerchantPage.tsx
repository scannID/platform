import { useState } from 'react'
import {
  ArrowLeft,
  Building2,
  FileText,
  Landmark,
  Loader2,
  Mail,
  ShieldCheck,
  Smartphone,
  Wallet,
} from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { MoMoPhoneInput } from '@shared/ui/MoMoPhoneInput'
import { detectMoMoProvider, toApiMoMoProvider } from '@shared/lib/phone'
import { adminApi } from '../api/services'

const ADMIN_INPUT_CLASS =
  'h-9 w-full min-w-0 rounded-lg border border-input bg-transparent px-3 py-1 text-base transition-colors outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:cursor-not-allowed disabled:bg-input/50 disabled:opacity-50 md:text-sm dark:bg-input/30'

type IdType = 'NATIONAL_ID' | 'PASSPORT' | 'DRIVING_PERMIT'
type PaymentType = 'MOBILE_MONEY' | 'BANK_ACCOUNT'

interface AddMerchantFormState {
  businessName: string
  businessType: string
  businessAddress: string
  businessCity: string
  ownerName: string
  email: string
  phoneNumber: string
  idType: IdType
  nationalIdNumber: string
  businessRegistrationNumber: string
  kycNotes: string
  paymentType: PaymentType
  mobileProvider: string
  mobileNumber: string
  mobileAccountName: string
  bankName: string
  bankAccountNumber: string
  bankBranchCode: string
  bankAccountName: string
}

const INITIAL_FORM: AddMerchantFormState = {
  businessName: '',
  businessType: 'RESTAURANT',
  businessAddress: '',
  businessCity: '',
  ownerName: '',
  email: '',
  phoneNumber: '',
  idType: 'NATIONAL_ID',
  nationalIdNumber: '',
  businessRegistrationNumber: '',
  kycNotes: '',
  paymentType: 'MOBILE_MONEY',
  mobileProvider: 'MTN',
  mobileNumber: '',
  mobileAccountName: '',
  bankName: '',
  bankAccountNumber: '',
  bankBranchCode: '',
  bankAccountName: '',
}

const BUSINESS_TYPES = [
  { value: 'RESTAURANT', label: 'Restaurant' },
  { value: 'HOTEL', label: 'Hotel' },
  { value: 'BAR', label: 'Bar / Lounge' },
  { value: 'RETAIL', label: 'Retail / Boutique' },
  { value: 'SALON', label: 'Salon / Spa' },
  { value: 'OTHER', label: 'Other' },
]

const ID_TYPE_META: Record<IdType, { label: string; placeholder: string }> = {
  NATIONAL_ID: { label: 'National ID (NIN)', placeholder: 'e.g. CM90012345678X' },
  PASSPORT: { label: 'Passport', placeholder: 'e.g. A01234567' },
  DRIVING_PERMIT: { label: 'Driving Permit', placeholder: 'e.g. DL-123456' },
}

function Section({
  icon,
  title,
  description,
  badge,
  children,
}: {
  icon: React.ReactNode
  title: string
  description: string
  badge?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <section className="admin-card" style={{ marginBottom: 16 }}>
      <div className="admin-card-header" style={{ alignItems: 'flex-start' }}>
        <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
          <div
            style={{
              width: 34,
              height: 34,
              borderRadius: 8,
              display: 'grid',
              placeItems: 'center',
              background: 'var(--muted)',
              color: 'var(--foreground)',
              flexShrink: 0,
            }}
          >
            {icon}
          </div>
          <div>
            <h3 style={{ margin: 0 }}>{title}</h3>
            <p style={{ margin: '4px 0 0' }}>{description}</p>
          </div>
        </div>
        {badge}
      </div>
      <div style={{ padding: '16px 20px 20px', display: 'grid', gap: 16 }}>{children}</div>
    </section>
  )
}

interface AddMerchantPageProps {
  onBack?: () => void
  onCreated?: () => void
}

export default function AddMerchantPage({ onBack, onCreated }: AddMerchantPageProps) {
  const [form, setForm] = useState<AddMerchantFormState>(INITIAL_FORM)
  const [errors, setErrors] = useState<Partial<Record<keyof AddMerchantFormState, string>>>({})
  const [submitting, setSubmitting] = useState(false)

  function setField<K extends keyof AddMerchantFormState>(key: K, value: AddMerchantFormState[K]) {
    setForm((prev) => ({ ...prev, [key]: value }))
    if (errors[key]) {
      setErrors((prev) => {
        const next = { ...prev }
        delete next[key]
        return next
      })
    }
  }

  function reset() {
    setForm(INITIAL_FORM)
    setErrors({})
  }

  function validate(): boolean {
    const next: Partial<Record<keyof AddMerchantFormState, string>> = {}

    if (form.businessName.trim().length < 2) {
      next.businessName = 'Enter the business name (at least 2 characters).'
    }
    if (!form.businessAddress.trim()) {
      next.businessAddress = 'Physical business address is required for KYC.'
    }
    if (!form.businessCity.trim()) {
      next.businessCity = 'City or district is required.'
    }
    if (form.ownerName.trim().length < 2) {
      next.ownerName = 'Enter the owner or primary contact full name.'
    }
    if (!form.email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      next.email = 'Enter a valid email address.'
    }
    if (!form.phoneNumber.trim()) {
      next.phoneNumber = 'Primary phone number is required.'
    }
    if (form.nationalIdNumber.trim().length < 5) {
      next.nationalIdNumber = 'Enter a valid ID number for basic KYC.'
    }

    if (form.paymentType === 'MOBILE_MONEY') {
      if (!form.mobileNumber.trim() || !detectMoMoProvider(form.mobileNumber)) {
        next.mobileNumber = 'Enter a valid MTN or Airtel MoMo number.'
      }
    } else {
      if (!form.bankName.trim()) {
        next.bankName = 'Bank name is required.'
      }
      if (!form.bankAccountNumber.trim()) {
        next.bankAccountNumber = 'Bank account number is required.'
      }
    }

    setErrors(next)
    return Object.keys(next).length === 0
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!validate()) {
      toast.error('Please fix the highlighted fields before creating the merchant')
      return
    }

    setSubmitting(true)
    try {
      const paymentDestination =
        form.paymentType === 'MOBILE_MONEY'
          ? {
              type: 'MOBILE_MONEY',
              provider:
                toApiMoMoProvider(detectMoMoProvider(form.mobileNumber)) ?? form.mobileProvider,
              number: form.mobileNumber.trim(),
              accountName: form.mobileAccountName.trim() || form.businessName.trim(),
            }
          : {
              type: 'BANK_ACCOUNT',
              bankName: form.bankName.trim(),
              bankAccountNumber: form.bankAccountNumber.trim(),
              bankBranchCode: form.bankBranchCode.trim() || undefined,
              accountName: form.bankAccountName.trim() || form.businessName.trim(),
            }

      await adminApi.merchants.register({
        businessName: form.businessName.trim(),
        businessType: form.businessType,
        businessAddress: form.businessAddress.trim(),
        businessCity: form.businessCity.trim(),
        ownerName: form.ownerName.trim(),
        email: form.email.trim(),
        phoneNumber: form.phoneNumber.trim(),
        idType: form.idType,
        nationalIdNumber: form.nationalIdNumber.trim().toUpperCase(),
        businessRegistrationNumber:
          form.businessRegistrationNumber.trim().toUpperCase() || undefined,
        kycNotes: form.kycNotes.trim() || undefined,
        paymentDestination,
        termsAccepted: true,
      })

      toast.success('Merchant created — verification email sent')
      reset()
      onCreated?.()
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to create merchant')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate>
      {/* Page header */}
      <div
        style={{
          marginBottom: 16,
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          gap: 12,
          flexWrap: 'wrap',
        }}
      >
        <div>
          <h2 style={{ margin: 0, fontSize: 22, fontWeight: 650, letterSpacing: '-0.02em' }}>
            Add New Merchant
          </h2>
          <p style={{ margin: '6px 0 0', color: 'var(--muted-foreground)', fontSize: 14 }}>
            Create a merchant account with low-level KYC. The owner will receive an email
            verification link to set their password.
          </p>
        </div>
        {onBack && (
          <Button type="button" variant="outline" size="sm" onClick={onBack} disabled={submitting}>
            <ArrowLeft size={14} />
            Back to Merchants
          </Button>
        )}
      </div>

      {/* Section 1: Business Details */}
      <Section
        icon={<Building2 size={16} />}
        title="Business details"
        description="Trading name, category, and physical premises"
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="m-businessName">Business name *</Label>
            <Input
              id="m-businessName"
              className="h-9"
              placeholder="e.g. Café Javas Acacia"
              value={form.businessName}
              onChange={(e) => setField('businessName', e.target.value)}
              aria-invalid={!!errors.businessName}
              disabled={submitting}
              required
            />
            {errors.businessName && (
              <p className="text-xs text-destructive">{errors.businessName}</p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="m-businessType">Business type *</Label>
            <Select
              value={form.businessType}
              onValueChange={(value) => setField('businessType', value)}
              disabled={submitting}
            >
              <SelectTrigger id="m-businessType" className="h-9 w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {BUSINESS_TYPES.map((t) => (
                  <SelectItem key={t.value} value={t.value}>
                    {t.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="m-businessAddress">Physical address *</Label>
            <Input
              id="m-businessAddress"
              className="h-9"
              placeholder="e.g. Plot 14, Acacia Avenue"
              value={form.businessAddress}
              onChange={(e) => setField('businessAddress', e.target.value)}
              aria-invalid={!!errors.businessAddress}
              disabled={submitting}
              required
            />
            {errors.businessAddress && (
              <p className="text-xs text-destructive">{errors.businessAddress}</p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="m-businessCity">City / District *</Label>
            <Input
              id="m-businessCity"
              className="h-9"
              placeholder="e.g. Kampala"
              value={form.businessCity}
              onChange={(e) => setField('businessCity', e.target.value)}
              aria-invalid={!!errors.businessCity}
              disabled={submitting}
              required
            />
            {errors.businessCity && (
              <p className="text-xs text-destructive">{errors.businessCity}</p>
            )}
          </div>
        </div>
      </Section>

      {/* Section 2: Owner & Low-Level KYC */}
      <Section
        icon={<ShieldCheck size={16} />}
        title="Owner & low-level KYC"
        description="Primary account holder identity and login credentials"
        badge={
          <Badge variant="secondary" className="text-[11px] font-medium">
            Tier 1 · Basic KYC
          </Badge>
        }
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="m-ownerName">Owner / contact full name *</Label>
            <Input
              id="m-ownerName"
              className="h-9"
              placeholder="e.g. Sarah Nakato"
              value={form.ownerName}
              onChange={(e) => setField('ownerName', e.target.value)}
              aria-invalid={!!errors.ownerName}
              disabled={submitting}
              required
            />
            {errors.ownerName && <p className="text-xs text-destructive">{errors.ownerName}</p>}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="m-phoneNumber">Primary phone *</Label>
            <Input
              id="m-phoneNumber"
              type="tel"
              className="h-9"
              placeholder="e.g. 0772 123 456"
              value={form.phoneNumber}
              onChange={(e) => setField('phoneNumber', e.target.value)}
              aria-invalid={!!errors.phoneNumber}
              disabled={submitting}
              required
            />
            {errors.phoneNumber && (
              <p className="text-xs text-destructive">{errors.phoneNumber}</p>
            )}
          </div>

          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="m-email">Login email *</Label>
            <Input
              id="m-email"
              type="email"
              className="h-9"
              placeholder="owner@business.com"
              value={form.email}
              onChange={(e) => setField('email', e.target.value)}
              aria-invalid={!!errors.email}
              disabled={submitting}
              required
            />
            {errors.email ? (
              <p className="text-xs text-destructive">{errors.email}</p>
            ) : (
              <p className="text-xs text-muted-foreground">
                Account verification and password setup link will be sent here.
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="m-idType">ID document type *</Label>
            <Select
              value={form.idType}
              onValueChange={(value: IdType) => setField('idType', value)}
              disabled={submitting}
            >
              <SelectTrigger id="m-idType" className="h-9 w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(ID_TYPE_META) as IdType[]).map((key) => (
                  <SelectItem key={key} value={key}>
                    {ID_TYPE_META[key].label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="m-nationalIdNumber">ID number *</Label>
            <Input
              id="m-nationalIdNumber"
              className="h-9 font-mono uppercase"
              placeholder={ID_TYPE_META[form.idType].placeholder}
              value={form.nationalIdNumber}
              onChange={(e) => setField('nationalIdNumber', e.target.value.toUpperCase())}
              aria-invalid={!!errors.nationalIdNumber}
              disabled={submitting}
              required
            />
            {errors.nationalIdNumber && (
              <p className="text-xs text-destructive">{errors.nationalIdNumber}</p>
            )}
          </div>

          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="m-brn">
              Business Reg. No. / TIN{' '}
              <span className="font-normal text-muted-foreground">(optional)</span>
            </Label>
            <Input
              id="m-brn"
              className="h-9 font-mono uppercase"
              placeholder="URSB BRN or URA TIN if registered"
              value={form.businessRegistrationNumber}
              onChange={(e) =>
                setField('businessRegistrationNumber', e.target.value.toUpperCase())
              }
              disabled={submitting}
            />
          </div>
        </div>
      </Section>

      {/* Section 3: Settlement Destination */}
      <Section
        icon={<Wallet size={16} />}
        title="Settlement destination"
        description="Where order payouts are sent"
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <button
            type="button"
            disabled={submitting}
            onClick={() => setField('paymentType', 'MOBILE_MONEY')}
            className={`flex items-start gap-3 rounded-lg border p-3.5 text-left transition-colors ${
              form.paymentType === 'MOBILE_MONEY'
                ? 'border-primary bg-primary/5 ring-1 ring-primary/30'
                : 'border-border hover:bg-muted/40'
            }`}
          >
            <div
              className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md ${
                form.paymentType === 'MOBILE_MONEY'
                  ? 'bg-primary text-primary-foreground'
                  : 'bg-muted text-muted-foreground'
              }`}
            >
              <Smartphone className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-medium leading-tight">Mobile Money</div>
              <div className="mt-0.5 text-xs text-muted-foreground">
                MTN MoMo or Airtel Money
              </div>
            </div>
          </button>

          <button
            type="button"
            disabled={submitting}
            onClick={() => setField('paymentType', 'BANK_ACCOUNT')}
            className={`flex items-start gap-3 rounded-lg border p-3.5 text-left transition-colors ${
              form.paymentType === 'BANK_ACCOUNT'
                ? 'border-primary bg-primary/5 ring-1 ring-primary/30'
                : 'border-border hover:bg-muted/40'
            }`}
          >
            <div
              className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md ${
                form.paymentType === 'BANK_ACCOUNT'
                  ? 'bg-primary text-primary-foreground'
                  : 'bg-muted text-muted-foreground'
              }`}
            >
              <Landmark className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-medium leading-tight">Bank Account</div>
              <div className="mt-0.5 text-xs text-muted-foreground">Direct bank settlement</div>
            </div>
          </button>
        </div>

        {form.paymentType === 'MOBILE_MONEY' ? (
          <div className="grid gap-4 sm:grid-cols-2 pt-2 border-t border-border">
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="m-mobileNumber">Mobile money number *</Label>
              <MoMoPhoneInput
                id="m-mobileNumber"
                value={form.mobileNumber}
                onChange={(v) => setField('mobileNumber', v)}
                onProvider={(p) => {
                  const api = toApiMoMoProvider(p)
                  if (api) setForm((prev) => ({ ...prev, mobileProvider: api }))
                }}
                placeholder="0772 000 000"
                required
                disabled={submitting}
                inputClassName={ADMIN_INPUT_CLASS}
                aria-label="Mobile Money Number"
              />
              {errors.mobileNumber ? (
                <p className="text-xs text-destructive">{errors.mobileNumber}</p>
              ) : (
                <p className="text-xs text-muted-foreground">
                  Provider is detected automatically from the number (MTN or Airtel).
                </p>
              )}
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="m-mobileAccountName">
                Registered account name{' '}
                <span className="font-normal text-muted-foreground">(optional)</span>
              </Label>
              <Input
                id="m-mobileAccountName"
                className="h-9"
                placeholder="Defaults to business name"
                value={form.mobileAccountName}
                onChange={(e) => setField('mobileAccountName', e.target.value)}
                disabled={submitting}
              />
            </div>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 pt-2 border-t border-border">
            <div className="space-y-1.5">
              <Label htmlFor="m-bankName">Bank name *</Label>
              <Input
                id="m-bankName"
                className="h-9"
                placeholder="e.g. Stanbic Bank Uganda"
                value={form.bankName}
                onChange={(e) => setField('bankName', e.target.value)}
                aria-invalid={!!errors.bankName}
                disabled={submitting}
                required
              />
              {errors.bankName && <p className="text-xs text-destructive">{errors.bankName}</p>}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="m-bankAccountNumber">Account number *</Label>
              <Input
                id="m-bankAccountNumber"
                className="h-9 font-mono"
                placeholder="e.g. 9030012345678"
                value={form.bankAccountNumber}
                onChange={(e) => setField('bankAccountNumber', e.target.value)}
                aria-invalid={!!errors.bankAccountNumber}
                disabled={submitting}
                required
              />
              {errors.bankAccountNumber && (
                <p className="text-xs text-destructive">{errors.bankAccountNumber}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="m-bankBranchCode">
                Branch code <span className="font-normal text-muted-foreground">(optional)</span>
              </Label>
              <Input
                id="m-bankBranchCode"
                className="h-9"
                placeholder="e.g. Kampala Main"
                value={form.bankBranchCode}
                onChange={(e) => setField('bankBranchCode', e.target.value)}
                disabled={submitting}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="m-bankAccountName">
                Account name <span className="font-normal text-muted-foreground">(optional)</span>
              </Label>
              <Input
                id="m-bankAccountName"
                className="h-9"
                placeholder="Defaults to business name"
                value={form.bankAccountName}
                onChange={(e) => setField('bankAccountName', e.target.value)}
                disabled={submitting}
              />
            </div>
          </div>
        )}
      </Section>

      {/* Section 4: Internal KYC Notes */}
      <Section
        icon={<FileText size={16} />}
        title="Internal KYC notes"
        description="Optional verification remarks for the admin team"
      >
        <div className="space-y-1.5">
          <Label htmlFor="m-kycNotes">Notes</Label>
          <Textarea
            id="m-kycNotes"
            rows={3}
            placeholder="e.g. Original ID sighted in person, premises verified…"
            value={form.kycNotes}
            onChange={(e) => setField('kycNotes', e.target.value)}
            disabled={submitting}
          />
        </div>
      </Section>

      {/* Sticky action bar */}
      <div
        className="admin-card"
        style={{
          padding: '14px 20px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          flexWrap: 'wrap',
          position: 'sticky',
          bottom: 12,
          zIndex: 5,
        }}
      >
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Mail className="h-3.5 w-3.5 shrink-0" />
          <span>Verification email sent automatically on create</span>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <Button type="button" variant="outline" onClick={reset} disabled={submitting}>
            Clear form
          </Button>
          <Button type="submit" disabled={submitting}>
            {submitting ? (
              <>
                <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                Creating merchant…
              </>
            ) : (
              'Create merchant'
            )}
          </Button>
        </div>
      </div>
    </form>
  )
}
