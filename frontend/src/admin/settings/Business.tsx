import { useCallback, useState, type FormEvent } from 'react'
import { z } from 'zod'
import { ActionError, box, button, Field, ImageField, Panel, plainButton, tones, useAction } from '../look'
import { LoadState } from '../../shell/Page'
import { adminSession } from '../../shell/session'
import { useLoad } from '../../shell/useLoad'

const valuesSchema = z.record(z.string(), z.string())
type Values = z.infer<typeof valuesSchema>
type FormProps = { saved: Values; busy: boolean; error?: string; onSave: (body: Values) => Promise<boolean> }

/** Loads one of the two saved forms and gives it to its page, with a way to save it. */
function Saved({ path, Form }: { path: string; Form: (props: FormProps) => React.JSX.Element }) {
  const fetchSaved = useCallback(() => adminSession.request(path, valuesSchema), [path])
  const state = useLoad(fetchSaved)
  const { run, busy, error } = useAction()
  const save = (body: Values) => run(async () => state.setData(await adminSession.request(path, valuesSchema, { method: 'PUT', body })))
  return <LoadState {...state}>{(saved) => <Form saved={saved} busy={busy} error={error} onSave={save} />}</LoadState>
}

/* ---------- Business Setup, and Brand & Contact ---------- */

const notShown = <p className={`rounded-xl border px-4 py-3 text-sm ${tones.amber}`}>Saved on the server. The apps do not show these details yet.</p>
const digits = (value: string) => value.replace(/\D/g, '')
/** Kept with the country code; the box shows only the number. */
const localPhone = (phone = '') => digits(phone.replace(/^\s*\+91/, ''))

/** The buttons under both forms. */
function Actions({ busy, isSaved, onReset }: { busy: boolean; isSaved: boolean; onReset: () => void }) {
  return (
    <div className="flex flex-wrap items-center justify-end gap-3">
      {isSaved && <span role="status" className="text-sm text-emerald-700">Saved.</span>}
      <button type="button" disabled={busy} onClick={onReset} className={plainButton}>
        Reset
      </button>
      <button type="submit" disabled={busy} className={button}>
        {busy ? 'Saving...' : 'Save Information'}
      </button>
    </div>
  )
}

/** Keeps what is typed in one of the two forms. */
function useDraft({ saved, onSave }: FormProps, start: (saved: Values) => Values, toBody: (draft: Values) => Values) {
  const [draft, setDraft] = useState(() => start(saved))
  const [isSaved, setIsSaved] = useState(false)
  const set = (name: string, value: string) => {
    setIsSaved(false)
    setDraft((now) => ({ ...now, [name]: value }))
  }
  return {
    draft,
    set,
    isSaved,
    reset: () => {
      setIsSaved(false)
      setDraft(start(saved))
    },
    submit: (event: FormEvent) => {
      event.preventDefault()
      void onSave(toBody(draft)).then(setIsSaved)
    },
  }
}
const pick = (names: string[]) => (saved: Values) => Object.fromEntries(names.map((name) => [name, saved[name] ?? '']))

const businessStart = (saved: Values): Values => ({
  ...pick(['companyName', 'email', 'address', 'state', 'pincode'])(saved),
  region: saved.region || 'India',
  phone: localPhone(saved.phone),
})
const businessBody = (draft: Values): Values => ({ ...draft, phone: `+91${draft.phone}` })

function BusinessForm(props: FormProps) {
  const { draft, set, isSaved, reset, submit } = useDraft(props, businessStart, businessBody)
  return (
    <form onSubmit={submit} className="space-y-6">
      {notShown}
      <Panel title="Company Information" note="Click Save Information to keep your changes.">
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Company name *">
            <input required minLength={2} maxLength={50} placeholder="Enter your company name" value={draft.companyName} onChange={(e) => set('companyName', e.target.value)} className={box} />
          </Field>
          <Field label="Email *">
            <input type="email" required maxLength={100} placeholder="Enter your email" value={draft.email} onChange={(e) => set('email', e.target.value)} className={box} />
          </Field>
          <Field label="Region *">
            <select value={draft.region} onChange={(e) => set('region', e.target.value)} className={box}>
              {draft.region !== 'India' && <option>{draft.region}</option>}
              <option>India</option>
            </select>
          </Field>
          <Field label="Phone *">
            <span className="flex items-center gap-2">
              <span className="text-sm text-slate-500">+91</span>
              <input required inputMode="numeric" pattern="\d{7,15}" title="7 to 15 digits" maxLength={15} placeholder="Enter your phone number" value={draft.phone} onChange={(e) => set('phone', digits(e.target.value))} className={box} />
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
      <ActionError error={props.error} />
      <Actions busy={props.busy} isSaved={isSaved} onReset={reset} />
    </form>
  )
}
const brandStart = pick(['brandName', 'logoUrl', 'supportEmail', 'supportPhone', 'address'])
const sameBody = (draft: Values) => draft

function BrandForm(props: FormProps) {
  const { draft, set, isSaved, reset, submit } = useDraft(props, brandStart, sameBody)
  return (
    <form onSubmit={submit} className="space-y-6">
      {notShown}
      <Panel title="Brand" note="The name and logo of Infinity, for every service.">
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Brand name">
            <input maxLength={80} value={draft.brandName} onChange={(e) => set('brandName', e.target.value)} className={box} />
          </Field>
          <ImageField label="Logo" folder="platform/brand" value={draft.logoUrl ?? ''} onChange={(path) => set('logoUrl', path)} />
        </div>
      </Panel>
      <Panel title="Contact" note="Where people can reach you.">
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Support email">
            <input type="email" value={draft.supportEmail} onChange={(e) => set('supportEmail', e.target.value)} className={box} />
          </Field>
          <Field label="Support phone">
            <input type="tel" maxLength={20} value={draft.supportPhone} onChange={(e) => set('supportPhone', e.target.value)} className={box} />
          </Field>
          <div className="md:col-span-2">
            <Field label="Address">
              <textarea rows={3} maxLength={300} value={draft.address} onChange={(e) => set('address', e.target.value)} className={box} />
            </Field>
          </div>
        </div>
      </Panel>
      <ActionError error={props.error} />
      <Actions busy={props.busy} isSaved={isSaved} onReset={reset} />
    </form>
  )
}

export const BusinessSetupPage = () => <Saved path="/business-setup" Form={BusinessForm} />
export const BrandContactPage = () => <Saved path="/brand-contact" Form={BrandForm} />
