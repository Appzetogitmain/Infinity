import { useCallback, useState, type FormEvent } from 'react'
import { businessSetupSchema, type BusinessSetup } from '@shared/contracts/business'
import { ActionError, box, button, Field, ImageField, Panel, plainButton, useAction } from '../look'
import { loadBrand } from '../../shell/brand'
import { LoadState } from '../../shell/Page'
import { adminSession } from '../../shell/session'
import { useLoad } from '../../shell/useLoad'

const PATH = '/business-setup'
const digits = (value: string) => value.replace(/\D/g, '')
/** Kept with the country code; the box shows only the number. */
const localPhone = (phone: string) => digits(phone.replace(/^\s*\+91/, ''))
const toDraft = (saved: BusinessSetup): BusinessSetup => ({ ...saved, region: saved.region || 'India', phone: localPhone(saved.phone) })

/** The logo, the brand and the company behind Infinity: one for every service. */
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
      <Panel title="Logo and brand" note="The logo shows in the admin panel, the browser tab, the partner panel and on the login screens of the Vendor and Captain apps.">
        <div className="grid gap-4 md:grid-cols-2">
          <ImageField
            label="Logo"
            folder="platform/brand"
            value={draft.logoUrl}
            onChange={(path) => set('logoUrl', path)}
            note="A square picture looks best. JPG, PNG or WebP, up to 5 MB. Press Save Information to use it."
          />
          <Field label="Brand name">
            <input maxLength={80} value={draft.brandName} onChange={(e) => set('brandName', e.target.value)} className={box} />
          </Field>
        </div>
      </Panel>
      <Panel title="Company Information" note="Printed at the top of grocery orders.">
        <div className="grid gap-4 md:grid-cols-2">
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
