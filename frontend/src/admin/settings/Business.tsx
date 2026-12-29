import { useCallback, useState, type FormEvent } from 'react'
import { businessSetupSchema, type BusinessSetup, type PublicBrand } from '@shared/contracts/business'
import { ActionError, box, button, Field, Panel, plainButton, smallButton, useAction } from '../look'
import { builtInLogo, loadBrand } from '../../shell/brand'
import { LoadState } from '../../shell/Page'
import { adminSession, photoUrl } from '../../shell/session'
import { useLoad } from '../../shell/useLoad'

const PATH = '/business-setup'
const digits = (value: string) => value.replace(/\D/g, '')
/** Kept with the country code; the box shows only the number. */
const localPhone = (phone: string) => digits(phone.replace(/^\s*\+91/, ''))
const toDraft = (saved: BusinessSetup): BusinessSetup => ({ ...saved, region: saved.region || 'India', phone: localPhone(saved.phone) })

/** One upload each. An empty one uses the brand logo, or the Infinity logo while there is none. */
const logos: [name: keyof PublicBrand, label: string, where: string][] = [
  ['logoUrl', 'Brand logo', 'Admin panel, and every place below without its own'],
  ['userLogoUrl', 'User app logo', 'Customer app: login and About'],
  ['partnerLogoUrl', 'Restaurant & partner logo', 'Vendor app login and the partner panel'],
  ['captainLogoUrl', 'Captain logo', 'Captain app login'],
  ['faviconUrl', 'Favicon', 'The small icon on the browser tab'],
]

function LogoSlot({ label, where, value, brandLogo, isNew, onChange }: {
  label: string
  where: string
  value: string
  /** Used while this place has no logo of its own. */
  brandLogo: string
  /** Chosen but not saved yet. */
  isNew: boolean
  onChange: (path: string) => void
}) {
  const { run, busy, error } = useAction()
  const shown = value || brandLogo
  return (
    <div role="group" aria-label={label} className="flex flex-col gap-3 rounded-2xl border border-slate-200 p-4">
      <div>
        <p className="text-sm font-bold text-slate-900">{label}</p>
        <p className="text-xs text-slate-500">{where}</p>
      </div>
      <div className="flex h-32 items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 p-3">
        <img src={shown ? photoUrl(shown) : builtInLogo} alt="" className="max-h-full max-w-full object-contain" />
      </div>
      <p className={`text-xs font-medium ${isNew ? 'text-amber-600' : 'text-slate-500'}`}>
        {isNew ? 'Not saved yet' : value ? 'Own logo' : brandLogo ? 'Uses the brand logo' : 'Infinity logo'}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <label className={`${smallButton} cursor-pointer focus-within:border-slate-900`}>
          {busy ? 'Uploading…' : value ? 'Change' : 'Upload'}
          <input
            type="file"
            aria-label={`Upload the ${label.toLowerCase()}`}
            accept="image/png,image/jpeg,image/webp"
            disabled={busy}
            className="sr-only"
            onChange={(e) => {
              const file = e.target.files?.[0]
              if (file) void run(async () => onChange(await adminSession.upload(file, 'platform/brand')))
              // So the same file can be chosen again.
              e.target.value = ''
            }}
          />
        </label>
        {value && !busy && (
          <button type="button" className={smallButton} onClick={() => onChange('')}>
            Remove
          </button>
        )}
      </div>
      <ActionError error={error} />
    </div>
  )
}

/** The logos, the brand and the company behind Infinity: one for every service. */
export function BusinessSetupPage() {
  const fetchSaved = useCallback(() => adminSession.request(PATH, businessSetupSchema), [])
  const state = useLoad(fetchSaved)
  const { run, busy, error } = useAction()
  const save = (draft: BusinessSetup) =>
    run(async () => {
      const body = { ...draft, phone: draft.phone && `+91${draft.phone}` }
      state.setData(await adminSession.request(PATH, businessSetupSchema, { method: 'PUT', body }))
      // The sidebar and the browser tab take the new logo at once.
      await loadBrand()
    })
  return <LoadState {...state}>{(saved) => <BusinessForm saved={saved} busy={busy} error={error} onSave={save} />}</LoadState>
}

function BusinessForm({ saved, busy, error, onSave }: {
  saved: BusinessSetup
  busy: boolean
  error?: string
  onSave: (draft: BusinessSetup) => Promise<boolean>
}) {
  const [draft, setDraft] = useState(() => toDraft(saved))
  const [isSaved, setIsSaved] = useState(false)
  const set = (name: keyof BusinessSetup, value: string) => {
    setIsSaved(false)
    setDraft((now) => ({ ...now, [name]: value }))
  }
  const reset = () => {
    setIsSaved(false)
    setDraft(toDraft(saved))
  }
  const submit = (event: FormEvent) => {
    event.preventDefault()
    void onSave(draft).then(setIsSaved)
  }

  return (
    <form onSubmit={submit} className="space-y-6">
      <Panel title="Logos" note="A square picture looks best. JPG, PNG or WebP, up to 5 MB. Press Save Information to use them.">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {logos.map(([name, label, where]) => (
            <LogoSlot
              key={name}
              label={label}
              where={where}
              value={draft[name]}
              brandLogo={name === 'logoUrl' ? '' : draft.logoUrl}
              isNew={draft[name] !== saved[name]}
              onChange={(path) => set(name, path)}
            />
          ))}
        </div>
      </Panel>
      <Panel title="Company Information" note="Printed at the top of grocery orders.">
        <div className="grid gap-4 md:grid-cols-2">
          <div className="md:col-span-2">
            <Field label="Brand name">
              <input maxLength={80} value={draft.brandName} onChange={(e) => set('brandName', e.target.value)} className={box} />
            </Field>
          </div>
          <Field label="Company name">
            <input minLength={2} maxLength={50} placeholder="Enter your company name" value={draft.companyName} onChange={(e) => set('companyName', e.target.value)} className={box} />
          </Field>
          <Field label="Email">
            <input type="email" maxLength={100} placeholder="Enter your email" value={draft.email} onChange={(e) => set('email', e.target.value)} className={box} />
          </Field>
          <Field label="Region">
            <select value={draft.region} onChange={(e) => set('region', e.target.value)} className={box}>
              {draft.region !== 'India' && <option>{draft.region}</option>}
              <option>India</option>
            </select>
          </Field>
          <Field label="Phone">
            <span className="flex items-center gap-2">
              <span className="text-sm text-slate-500">+91</span>
              <input inputMode="numeric" pattern="\d{7,15}" title="7 to 15 digits" maxLength={15} placeholder="Enter your phone number" value={draft.phone} onChange={(e) => set('phone', digits(e.target.value))} className={box} />
            </span>
          </Field>
          <div className="md:col-span-2">
            <Field label="Address">
              <textarea rows={2} maxLength={250} placeholder="Enter your address" value={draft.address} onChange={(e) => set('address', e.target.value)} className={box} />
            </Field>
          </div>
          <Field label="State">
            <input maxLength={50} placeholder="Enter your state" value={draft.state} onChange={(e) => set('state', e.target.value)} className={box} />
          </Field>
          <Field label="Pincode">
            <input inputMode="numeric" pattern="\d{4,10}" title="4 to 10 digits" maxLength={10} placeholder="Enter your pincode" value={draft.pincode} onChange={(e) => set('pincode', digits(e.target.value))} className={box} />
          </Field>
        </div>
      </Panel>
      <Panel title="Support contact" note="Where people can reach you. The apps do not show these yet.">
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Support email">
            <input type="email" value={draft.supportEmail} onChange={(e) => set('supportEmail', e.target.value)} className={box} />
          </Field>
          <Field label="Support phone">
            <input type="tel" maxLength={20} value={draft.supportPhone} onChange={(e) => set('supportPhone', e.target.value)} className={box} />
          </Field>
        </div>
      </Panel>
      <ActionError error={error} />
      <div className="flex flex-wrap items-center justify-end gap-3">
        {isSaved && <span role="status" className="text-sm text-emerald-700">Saved.</span>}
        <button type="button" disabled={busy} onClick={reset} className={plainButton}>
          Reset
        </button>
        <button type="submit" disabled={busy} className={button}>
          {busy ? 'Saving...' : 'Save Information'}
        </button>
      </div>
    </form>
  )
}
