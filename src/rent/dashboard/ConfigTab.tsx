import { type CSSProperties, type FormEvent, useEffect, useRef, useState } from 'react'
import { Building2, ChevronDown, Search } from 'lucide-react'
import { MoMoPhoneInput } from '../../components/MoMoPhoneInput'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { rentDashboardApi } from '../api'
import { CenteredDanceLoader } from './opsShared'
import { PropertyLogoCard } from './PropertyLogoCard'
import type { PropertyDashboard } from '../types'
import {
  btnPrimaryStyle,
  btnSecondaryStyle,
  fieldInputStyle,
  fieldLabelStyle,
  fieldSelectStyle,
  fieldSelectWrapStyle,
  selectChevronStyle,
} from './styles'
/** Numeric fields start empty instead of showing a "0". */
const blankZero = (n: number | null | undefined) => (n ? String(n) : '')

type ConfigTabProps = {
  dashboards: PropertyDashboard[]
  loading: boolean
  onSaved: () => Promise<void> | void
}

export function ConfigTab({ dashboards, loading, onSaved }: ConfigTabProps) {
  // ── Config tab state ──────────────────────────────────────────────────────

  const [configPropId, setConfigPropId] = useState<string | null>(null)
  const [configSearch, setConfigSearch] = useState('')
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
  const [cfgSaveOk, setCfgSaveOk] = useState(false)
  const [cfgSaveError, setCfgSaveError] = useState<string | null>(null)
  const [utilType, setUtilType] = useState('UTILITY')
  const [utilLabel, setUtilLabel] = useState('')
  const [utilAmount, setUtilAmount] = useState('')
  const [utilDue, setUtilDue] = useState(() => new Date().toISOString().slice(0, 10))
  const [utilBusy, setUtilBusy] = useState(false)
  const [utilMsg, setUtilMsg] = useState<string | null>(null)
  const [utilErr, setUtilErr] = useState<string | null>(null)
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
        : blankZero(p.lateFeeAmount)
    )
    setCfgGracePeriod(blankZero(p.gracePeriodDays))
    setCfgOverdueDays(blankZero(p.overdueAfterDays))
    setCfgMgmtFeePct(blankZero(p.managementFeePercent))
    setUtilMsg(null)
    setUtilErr(null)
  }

  async function handleSaveConfig(e: FormEvent, propertyId: string) {
    e.preventDefault()
    setCfgSaveError(null)
    setCfgSaveOk(false)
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
      cfgSeededRef.current = null // force re-seed on next visit
      setCfgSaveOk(true)
      await onSaved()
    } catch (err) {
      setCfgSaveError(err instanceof Error ? err.message : 'Could not save configuration')
    } finally {
      setCfgSaving(false)
    }
  }

  const activeConfigPd =
    dashboards.find((pd) => pd.property.id === configPropId) ??
    dashboards[0] ??
    null

  useEffect(() => {
    if (dashboards.length === 0) return
    const q = configSearch.trim().toLowerCase()
    const filtered = dashboards.filter((pd) => {
      if (!q) return true
      const prop = pd.property
      return [prop.name, prop.city, prop.address, prop.ownerName]
        .filter(Boolean)
        .some((v) => v.toLowerCase().includes(q))
    })
    if (filtered.length === 0) return
    const stillVisible = filtered.some((pd) => pd.property.id === configPropId)
    if (!stillVisible) {
      cfgSeededRef.current = null
      setConfigPropId(filtered[0].property.id)
      return
    }
    if (!activeConfigPd) return
    seedConfig(activeConfigPd)
  }, [activeConfigPd, configPropId, configSearch, dashboards])

  if (loading) {
    return (
      <CenteredDanceLoader label="Loading configuration…" size={100} />
    )
  }

    const searchQ = configSearch.trim().toLowerCase()
    const filteredConfigProps = dashboards.filter((pd) => {
      if (!searchQ) return true
      const p = pd.property
      return [p.name, p.city, p.address, p.ownerName]
        .filter(Boolean)
        .some((v) => v.toLowerCase().includes(searchQ))
    })

    // Keep selection valid against the filtered list; fall back to first match / overall first.
    const activePd =
      filteredConfigProps.find((pd) => pd.property.id === configPropId) ??
      filteredConfigProps[0] ??
      activeConfigPd

    if (!activePd) {
      return (
        <div>
          <div style={{ marginBottom: 20 }}>
            <h1 style={{ margin: 0, fontSize: 22, fontWeight: 800 }}>Config</h1>
            <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--muted-foreground)' }}>
              Property settings, fees and overdue timing
            </p>
          </div>
          <div
            className="overflow-hidden rounded-xl border border-border bg-card"
            style={{ padding: '48px 20px', textAlign: 'center' }}
          >
            <Building2 size={28} style={{ opacity: 0.25, display: 'block', margin: '0 auto 10px' }} />
            <p style={{ margin: 0, fontSize: 14, fontWeight: 600 }}>No properties found</p>
            <p style={{ margin: '6px 0 0', fontSize: 13, color: 'var(--muted-foreground)' }}>
              Add a property first, then configure it here.
            </p>
          </div>
        </div>
      )
    }

    const p = activePd.property
    const sectionCard: CSSProperties = {
      border: '1px solid var(--border)',
      borderRadius: 14,
      background: 'var(--card)',
      padding: '18px 18px 16px',
      display: 'flex',
      flexDirection: 'column',
      gap: 14,
    }
    const sectionTitle: CSSProperties = {
      margin: 0,
      fontSize: 13,
      fontWeight: 700,
      color: 'var(--foreground)',
      letterSpacing: '0.01em',
    }
    const sectionHint: CSSProperties = {
      margin: '2px 0 0',
      fontSize: 12,
      color: 'var(--muted-foreground)',
      lineHeight: 1.4,
    }

    return (
      <div style={{ width: '100%' }}>
        <div style={{ marginBottom: 18 }}>
          <h1 style={{ margin: 0, fontSize: 22, fontWeight: 800 }}>Config</h1>
          <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--muted-foreground)' }}>
            Property settings, fees and overdue timing
          </p>
        </div>

        {/* Search + property selector */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)',
            gap: 12,
            marginBottom: 16,
          }}
          className="config-prop-toolbar"
        >
          <label style={{ display: 'grid', gap: 6, minWidth: 0 }}>
            <span style={fieldLabelStyle}>Search properties</span>
            <div style={{ position: 'relative' }}>
              <Search
                size={15}
                style={{
                  position: 'absolute',
                  left: 12,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: 'var(--muted-foreground)',
                  pointerEvents: 'none',
                }}
              />
              <input
                className="scanny-input"
                value={configSearch}
                onChange={(e) => setConfigSearch(e.target.value)}
                placeholder="Name, city, address, owner…"
                style={{ ...fieldInputStyle, paddingLeft: 36, width: '100%' }}
              />
            </div>
          </label>
          <label style={{ display: 'grid', gap: 6, minWidth: 0 }}>
            <span style={fieldLabelStyle}>
              Property
              <span style={{ marginLeft: 6, fontWeight: 500, color: 'var(--muted-foreground)', textTransform: 'none', letterSpacing: 0 }}>
                {filteredConfigProps.length} of {dashboards.length}
              </span>
            </span>
            <div style={fieldSelectWrapStyle}>
              <select
                value={activePd.property.id}
                onChange={(e) => {
                  setConfigPropId(e.target.value)
                  cfgSeededRef.current = null
                  setCfgSaveOk(false)
                  setCfgSaveError(null)
                }}
                style={fieldSelectStyle}
                disabled={filteredConfigProps.length === 0}
              >
                {filteredConfigProps.length === 0 ? (
                  <option value="">No matches</option>
                ) : (
                  filteredConfigProps.map((pd) => (
                    <option key={pd.property.id} value={pd.property.id}>
                      {pd.property.name}
                      {pd.property.city ? ` · ${pd.property.city}` : ''}
                    </option>
                  ))
                )}
              </select>
              <ChevronDown size={16} aria-hidden="true" style={selectChevronStyle} />
            </div>
          </label>
        </div>

        {filteredConfigProps.length === 0 ? (
          <div
            className="overflow-hidden rounded-xl border border-border bg-card"
            style={{ padding: '40px 20px', textAlign: 'center' }}
          >
            <p style={{ margin: 0, fontSize: 14, fontWeight: 600 }}>No properties match “{configSearch.trim()}”</p>
            <button
              type="button"
              onClick={() => setConfigSearch('')}
              style={{ ...btnSecondaryStyle, marginTop: 12, fontSize: 12, padding: '6px 12px' }}
            >
              Clear search
            </button>
          </div>
        ) : (
          <>
            {/* Selected property strip + live summary */}
            <div
              style={{
                ...sectionCard,
                marginBottom: 14,
                background: 'var(--muted)',
                borderColor: 'transparent',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
                <div style={{ minWidth: 0 }}>
                  <p style={{ margin: 0, fontSize: 11, fontWeight: 600, color: 'var(--muted-foreground)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                    Editing
                  </p>
                  <p style={{ margin: '4px 0 0', fontSize: 17, fontWeight: 800, color: 'var(--foreground)' }}>
                    {p.name}
                  </p>
                  <p style={{ margin: '3px 0 0', fontSize: 12, color: 'var(--muted-foreground)' }}>
                    {[p.address, p.city].filter(Boolean).join(', ') || 'No address set'}
                    {' · '}
                    {p.currency}
                  </p>
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 8 }}>
                {[
                  {
                    label: 'Late fee',
                    value:
                      p.lateFeeType === 'FLAT'
                        ? `${(p.lateFeeAmount || 0).toLocaleString()} UGX`
                        : p.lateFeeType === 'PERCENT'
                          ? `${((p.lateFeeAmount || 0) / 100).toFixed(2)}%`
                          : 'None',
                  },
                  { label: 'Grace', value: `${p.gracePeriodDays || 0}d` },
                  { label: 'Late after', value: `${p.overdueAfterDays || 7}d` },
                  {
                    label: 'Mgmt fee / Koddly',
                    value: `${p.managementFeePercent ?? 0}% · Koddly ${p.platformSharePercent ?? 0}%`,
                  },
                ].map((s) => (
                  <div
                    key={s.label}
                    style={{
                      padding: '10px 12px',
                      borderRadius: 10,
                      background: 'var(--card)',
                      border: '1px solid var(--border)',
                    }}
                  >
                    <p style={{ margin: 0, fontSize: 10, color: 'var(--muted-foreground)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                      {s.label}
                    </p>
                    <p style={{ margin: '4px 0 0', fontSize: 13, fontWeight: 700, color: 'var(--foreground)' }}>
                      {s.value}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            <PropertyLogoCard
              propertyId={activePd.property.id}
              card={sectionCard}
              title={sectionTitle}
              hint={sectionHint}
            />

            <form
              onSubmit={(e) => void handleSaveConfig(e, activePd.property.id)}
              style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, alignItems: 'stretch' }}
              className="config-form-grid"
            >
              <div style={{ ...sectionCard, gridColumn: '1 / -1' }}>
                <div>
                  <p style={sectionTitle}>Property details</p>
                  <p style={sectionHint}>Basic identity and owner payout details for this building.</p>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 12 }} className="config-fields-3">
                  <label style={{ display: 'grid', gap: 6 }}>
                    <span style={fieldLabelStyle}>Property name</span>
                    <input className="scanny-input" value={cfgName} onChange={(e) => setCfgName(e.target.value)} style={fieldInputStyle} disabled={cfgSaving} />
                  </label>
                  <label style={{ display: 'grid', gap: 6 }}>
                    <span style={fieldLabelStyle}>City</span>
                    <input className="scanny-input" value={cfgCity} onChange={(e) => setCfgCity(e.target.value)} style={fieldInputStyle} disabled={cfgSaving} />
                  </label>
                  <label style={{ display: 'grid', gap: 6 }}>
                    <span style={fieldLabelStyle}>Address</span>
                    <input className="scanny-input" value={cfgAddress} onChange={(e) => setCfgAddress(e.target.value)} style={fieldInputStyle} disabled={cfgSaving} />
                  </label>
                  <label style={{ display: 'grid', gap: 6 }}>
                    <span style={fieldLabelStyle}>Owner name</span>
                    <input className="scanny-input" value={cfgOwnerName} onChange={(e) => setCfgOwnerName(e.target.value)} style={fieldInputStyle} disabled={cfgSaving} />
                  </label>
                  <label style={{ display: 'grid', gap: 6 }}>
                    <span style={fieldLabelStyle}>Owner MoMo number</span>
                    <MoMoPhoneInput
                      value={cfgOwnerMomo}
                      onChange={setCfgOwnerMomo}
                      inputClassName="scanny-input"
                      inputStyle={fieldInputStyle}
                      disabled={cfgSaving}
                      aria-label="Owner MoMo number"
                    />
                  </label>
                  <label style={{ display: 'grid', gap: 6 }}>
                    <span style={fieldLabelStyle}>Timezone</span>
                    <input className="scanny-input" value={cfgTimezone} onChange={(e) => setCfgTimezone(e.target.value)} style={fieldInputStyle} disabled={cfgSaving} placeholder="Africa/Kampala" />
                  </label>
                  <label style={{ display: 'grid', gap: 6 }}>
                    <span style={fieldLabelStyle}>Currency</span>
                    <input className="scanny-input" value={p.currency} style={fieldInputStyle} disabled readOnly />
                  </label>
                </div>
              </div>

              <div style={{ ...sectionCard, height: '100%', boxSizing: 'border-box' }}>
                <div>
                  <p style={sectionTitle}>Payment settings</p>
                  <p style={sectionHint}>Minimums and partial payment rules. Platform fee and public viewings are managed by Koddly admin.</p>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }} className="config-fields-2">
                  <label style={{ display: 'grid', gap: 6 }}>
                    <span style={fieldLabelStyle}>Min payment amount (UGX)</span>
                    <input className="scanny-input" type="number" min={0} value={cfgMinPayment} onChange={(e) => setCfgMinPayment(e.target.value)} style={fieldInputStyle} disabled={cfgSaving} />
                    <span style={{ fontSize: 11, color: 'var(--muted-foreground)' }}>0 = no minimum floor</span>
                  </label>
                </div>
                <label
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: 10,
                    cursor: 'pointer',
                    padding: '12px 14px',
                    borderRadius: 10,
                    border: '1px solid var(--border)',
                    background: 'var(--muted)',
                  }}
                >
                  <input type="checkbox" checked={cfgPartial} onChange={(e) => setCfgPartial(e.target.checked)} disabled={cfgSaving} style={{ width: 16, height: 16, marginTop: 2 }} />
                  <div>
                    <span style={{ fontSize: 14, fontWeight: 600 }}>Allow partial payments</span>
                    <p style={{ margin: '2px 0 0', fontSize: 12, color: 'var(--muted-foreground)', lineHeight: 1.4 }}>
                      Tenants can pay any amount between the minimum and the full balance.
                    </p>
                  </div>
                </label>
              </div>

              <div style={{ ...sectionCard, height: '100%', boxSizing: 'border-box' }}>
                <div>
                  <p style={sectionTitle}>Late fees</p>
                  <p style={sectionHint}>What gets added once a charge becomes overdue.</p>
                </div>
                <label style={{ display: 'grid', gap: 6, flex: 1 }}>
                  <span style={fieldLabelStyle}>Late fee type</span>
                  <div style={fieldSelectWrapStyle}>
                    <select
                      value={cfgLateFeeType}
                      onChange={(e) => { setCfgLateFeeType(e.target.value); setCfgLateFeeAmount('') }}
                      style={fieldSelectStyle}
                      disabled={cfgSaving}
                    >
                      <option value="NONE">None — no late fee</option>
                      <option value="FLAT">Flat amount (UGX)</option>
                      <option value="PERCENT">Percentage of rent</option>
                    </select>
                    <ChevronDown size={16} aria-hidden="true" style={selectChevronStyle} />
                  </div>
                </label>
                {cfgLateFeeType !== 'NONE' && (
                  <label style={{ display: 'grid', gap: 6 }}>
                    <span style={fieldLabelStyle}>{cfgLateFeeType === 'FLAT' ? 'Late fee amount (UGX)' : 'Late fee percentage'}</span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <input
                        className="scanny-input"
                        type="number"
                        min={0}
                        step={cfgLateFeeType === 'PERCENT' ? 0.01 : 1000}
                        value={cfgLateFeeAmount}
                        onChange={(e) => setCfgLateFeeAmount(e.target.value)}
                        style={{ ...fieldInputStyle, width: '100%', maxWidth: 220 }}
                        disabled={cfgSaving}
                      />
                      <span style={{ fontSize: 13, color: 'var(--muted-foreground)' }}>
                        {cfgLateFeeType === 'PERCENT' ? '%' : 'UGX'}
                      </span>
                    </div>
                    <span style={{ fontSize: 11, color: 'var(--muted-foreground)' }}>
                      {cfgLateFeeType === 'FLAT'
                        ? `Added once when a charge goes overdue. Tenant owes rent + ${Number(cfgLateFeeAmount).toLocaleString()} UGX.`
                        : `${Number(cfgLateFeeAmount).toFixed(2)}% of the rent charge added when overdue.`}
                    </span>
                  </label>
                )}
              </div>

              <div style={{ ...sectionCard, gridColumn: '1 / -1' }}>
                <div>
                  <p style={sectionTitle}>Grace period & overdue timing</p>
                  <p style={sectionHint}>How long after the due date before overdue and late fees kick in.</p>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }} className="config-fields-2">
                  <label style={{ display: 'grid', gap: 6 }}>
                    <span style={fieldLabelStyle}>Grace period (days)</span>
                    <input
                      className="scanny-input"
                      type="number"
                      min={0}
                      max={30}
                      value={cfgGracePeriod}
                      onChange={(e) => setCfgGracePeriod(e.target.value)}
                      style={fieldInputStyle}
                      disabled={cfgSaving}
                    />
                    <span style={{ fontSize: 11, color: 'var(--muted-foreground)' }}>
                      Days after due date before a charge can be marked overdue.
                    </span>
                  </label>
                  <label style={{ display: 'grid', gap: 6 }}>
                    <span style={fieldLabelStyle}>Mark overdue after (days)</span>
                    <input
                      className="scanny-input"
                      type="number"
                      min={0}
                      max={60}
                      value={cfgOverdueDays}
                      onChange={(e) => setCfgOverdueDays(e.target.value)}
                      style={fieldInputStyle}
                      disabled={cfgSaving}
                    />
                    <span style={{ fontSize: 11, color: 'var(--muted-foreground)' }}>
                      Total days past due before late fees apply. 0 = system default (7).
                    </span>
                  </label>
                </div>
                <div
                  style={{
                    padding: '12px 14px',
                    background: 'var(--muted)',
                    borderRadius: 10,
                    fontSize: 12,
                    color: 'var(--muted-foreground)',
                    lineHeight: 1.6,
                  }}
                >
                  Due date {'→'} <strong style={{ color: 'var(--foreground)' }}>{cfgGracePeriod || 0}d grace</strong>
                  {' → '}overdue possible{' → '}late fee after{' '}
                  <strong style={{ color: 'var(--foreground)' }}>{cfgOverdueDays || 7}d</strong> total
                  {cfgLateFeeType !== 'NONE' && (
                    <span>
                      {' '}
                      ({cfgLateFeeType === 'FLAT'
                        ? `${Number(cfgLateFeeAmount).toLocaleString()} UGX`
                        : `${Number(cfgLateFeeAmount).toFixed(2)}%`}{' '}
                      added)
                    </span>
                  )}
                </div>
              </div>

              <div style={{ ...sectionCard, gridColumn: '1 / -1' }}>
                <div>
                  <p style={sectionTitle}>Management fee &amp; Koddly platform share</p>
                  <p style={sectionHint}>
                    Set your management percentage on rent collected. Koddly deducts its configured share from your cut automatically.
                  </p>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                  <label style={{ display: 'grid', gap: 6 }}>
                    <span style={fieldLabelStyle}>Your management fee (% of rent)</span>
                    <input
                      className="scanny-input"
                      type="number"
                      min={0}
                      max={100}
                      step={0.5}
                      placeholder="e.g. 10 or 15"
                      value={cfgMgmtFeePct}
                      onChange={(e) => setCfgMgmtFeePct(e.target.value)}
                      style={fieldInputStyle}
                      disabled={cfgSaving}
                    />
                    <span style={{ fontSize: 11, color: 'var(--muted-foreground)' }}>
                      Percentage of rent collected that goes to your management cut.
                    </span>
                  </label>
                  <div style={{ display: 'grid', gap: 6 }}>
                    <span style={fieldLabelStyle}>Koddly share of your cut</span>
                    <div
                      style={{
                        ...fieldInputStyle,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        background: 'var(--muted)',
                        color: 'var(--foreground)',
                        fontWeight: 600,
                      }}
                    >
                      <span>{activeConfigPd.property.platformSharePercent ?? 0}%</span>
                      <span style={{ fontSize: 11, fontWeight: 400, color: 'var(--muted-foreground)' }}>Set by platform</span>
                    </div>
                    <span style={{ fontSize: 11, color: 'var(--muted-foreground)' }}>
                      Effective platform share:{' '}
                      {(((Math.max(0, Math.min(100, Number(cfgMgmtFeePct) || 0))) * (activeConfigPd.property.platformSharePercent ?? 0)) / 100).toFixed(2)}% of gross rent.
                    </span>
                  </div>
                </div>
                {(() => {
                  const sampleRent = 1_000_000
                  const mgmtPct = Math.max(0, Math.min(100, Number(cfgMgmtFeePct) || 0))
                  const platShare = activeConfigPd.property.platformSharePercent ?? 0
                  const mgmtCut = Math.round((sampleRent * mgmtPct) / 100)
                  const koddlyCut = Math.round((mgmtCut * platShare) / 100)
                  const netMgr = mgmtCut - koddlyCut
                  const landlordNet = sampleRent - mgmtCut
                  return (
                    <div
                      style={{
                        padding: '12px 14px',
                        background: 'var(--muted)',
                        borderRadius: 10,
                        fontSize: 12,
                        color: 'var(--muted-foreground)',
                        lineHeight: 1.6,
                      }}
                    >
                      Example on <strong style={{ color: 'var(--foreground)' }}>1,000,000 UGX</strong> rent:{' '}
                      Your cut <strong style={{ color: 'var(--foreground)' }}>{mgmtCut.toLocaleString()} UGX</strong>
                      {' − '}Koddly ({platShare}%) <strong style={{ color: 'var(--foreground)' }}>{koddlyCut.toLocaleString()} UGX</strong>
                      {' = '}Net to you <strong style={{ color: '#059669' }}>{netMgr.toLocaleString()} UGX</strong>
                      {' · '}Landlord <strong style={{ color: 'var(--foreground)' }}>{landlordNet.toLocaleString()} UGX</strong>
                    </div>
                  )
                })()}
              </div>

              <div style={{ ...sectionCard, gridColumn: '1 / -1' }}>
                <div>
                  <p style={sectionTitle}>Utility / other charges</p>
                  <p style={sectionHint}>
                    Bill every occupied unit on this property the same amount (water, power, garbage…). Vacant units are skipped.
                  </p>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12 }} className="config-fields-3">
                  <label style={{ display: 'grid', gap: 6 }}>
                    <span style={fieldLabelStyle}>Type</span>
                    <div style={fieldSelectWrapStyle}>
                      <select value={utilType} onChange={(e) => setUtilType(e.target.value)} style={fieldSelectStyle} disabled={utilBusy}>
                        <option value="UTILITY">Utility</option>
                        <option value="OTHER">Other</option>
                      </select>
                      <ChevronDown size={16} aria-hidden="true" style={selectChevronStyle} />
                    </div>
                  </label>
                  <label style={{ display: 'grid', gap: 6 }}>
                    <span style={fieldLabelStyle}>Amount (UGX)</span>
                    <input className="scanny-input" type="number" min={1} value={utilAmount} onChange={(e) => setUtilAmount(e.target.value)} style={fieldInputStyle} disabled={utilBusy} />
                  </label>
                  <label style={{ display: 'grid', gap: 6 }}>
                    <span style={fieldLabelStyle}>Due date</span>
                    <input className="scanny-input" type="date" value={utilDue} onChange={(e) => setUtilDue(e.target.value)} style={fieldInputStyle} disabled={utilBusy} />
                  </label>
                </div>
                <label style={{ display: 'grid', gap: 6 }}>
                  <span style={fieldLabelStyle}>Label</span>
                  <input className="scanny-input" value={utilLabel} onChange={(e) => setUtilLabel(e.target.value)} maxLength={255} placeholder="e.g. Water — December" style={fieldInputStyle} disabled={utilBusy} />
                </label>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
                  <p style={{ margin: 0, fontSize: 12, color: 'var(--muted-foreground)' }}>
                    {activeConfigPd
                      ? `${activeConfigPd.occupiedUnits} occupied unit${activeConfigPd.occupiedUnits !== 1 ? 's' : ''} will be billed`
                      : 'Select a property'}
                  </p>
                  <button
                    type="button"
                    disabled={utilBusy || !activeConfigPd || activeConfigPd.occupiedUnits < 1}
                    style={{ ...btnSecondaryStyle, minWidth: 200 }}
                    onClick={() => {
                      if (!activeConfigPd) return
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
                  </button>
                </div>
                {utilErr && <p className="scanny-error" style={{ margin: 0 }}>{utilErr}</p>}
                {utilMsg && <p className="scanny-hint scanny-hint-ok" style={{ margin: 0 }}>{utilMsg}</p>}
              </div>

              <div
                style={{
                  gridColumn: '1 / -1',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  flexWrap: 'wrap',
                  paddingTop: 4,
                }}
              >
                <div style={{ minHeight: 20 }}>
                  {cfgSaveError && <p className="scanny-error" style={{ margin: 0 }}>{cfgSaveError}</p>}
                  {cfgSaveOk && <p className="scanny-hint scanny-hint-ok" style={{ margin: 0 }}>Configuration saved.</p>}
                </div>
                <button type="submit" disabled={cfgSaving} style={{ ...btnPrimaryStyle, minWidth: 168 }}>
                  {cfgSaving ? 'Saving…' : 'Save configuration'}
                </button>
              </div>
            </form>
          </>
        )}

        <ConfirmDialog
          open={utilConfirmAmt !== null && activeConfigPd !== null}
          onOpenChange={(open) => { if (!open) setUtilConfirmAmt(null) }}
          title="Bill all occupied units?"
          description={
            utilConfirmAmt !== null && activeConfigPd
              ? `Bill ${activeConfigPd.occupiedUnits} occupied unit${activeConfigPd.occupiedUnits !== 1 ? 's' : ''} ${utilConfirmAmt.toLocaleString()} UGX each?`
              : ''
          }
          confirmLabel="Bill units"
          busy={utilBusy}
          onConfirm={async () => {
            if (!activeConfigPd || utilConfirmAmt === null) return
            setUtilBusy(true)
            setUtilErr(null)
            setUtilMsg(null)
            try {
              const res = await rentDashboardApi.createUtilityChargeForOccupied(activeConfigPd.property.id, {
                amount: utilConfirmAmt,
                chargeType: utilType,
                label: utilLabel.trim() || undefined,
                dueDate: utilDue || undefined,
              })
              setUtilMsg(`Created ${res.chargedUnits} charge${res.chargedUnits !== 1 ? 's' : ''} · ${res.amountEach.toLocaleString()} UGX each`)
              setUtilAmount('')
              setUtilConfirmAmt(null)
              await onSaved()
            } catch (e) {
              setUtilErr(e instanceof Error ? e.message : 'Could not create utility charges')
              setUtilConfirmAmt(null)
            } finally {
              setUtilBusy(false)
            }
          }}
        />

        <style>{`
          @media (max-width: 900px) {
            .config-prop-toolbar,
            .config-form-grid,
            .config-fields-3,
            .config-fields-2 {
              grid-template-columns: 1fr !important;
            }
          }
        `}</style>
      </div>
    )
}
