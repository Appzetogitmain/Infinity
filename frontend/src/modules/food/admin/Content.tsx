import { useCallback, useState, type FormEvent } from 'react'
import { z } from 'zod'
import { foodContentKeys, type FoodContentKey } from '@shared/contracts/food'
import { ActionError, box, button, Field, ImageField, Panel, PillTabs, plainButton, tones, useAction } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { api, dateTime } from './parts'
import { PlainText } from './PlainText'

const valuesSchema = z.record(z.string(), z.string())
type Values = z.infer<typeof valuesSchema>
type FormProps = { saved: Values; busy: boolean; error?: string; onSave: (body: Values) => Promise<boolean> }

/** Loads one saved text and gives it to its form, with a way to save it. */
function Saved({ id, Form }: { id: FoodContentKey; Form: (props: FormProps) => React.JSX.Element }) {
  const fetchContent = useCallback(() => api(`/content/${id}`, valuesSchema), [id])
  const state = useLoad(fetchContent)
  const { run, busy, error } = useAction()
  const save = (body: Values) => run(async () => state.setData(await api(`/content/${id}`, valuesSchema, { method: 'PUT', body })))
  return <LoadState {...state}>{(saved) => <Form saved={saved} busy={busy} error={error} onSave={save} />}</LoadState>
}

/* ---------- CMS pages ---------- */

export type TextPage = Exclude<FoodContentKey, 'business-setup' | 'brand'>
/** What each page is for. The third part is true when the Vendor app shows it. */
const pages: Record<TextPage, [name: string, hint: string, isInVendorApp?: true]> = {
  'about-us': ['About Us', 'Who you are and what the platform does.'],
  'terms-and-conditions': ['Terms & Conditions', 'The terms customers accept when they use the app.'],
  'privacy-policy': ['Privacy Policy', 'What data is collected and how it is used.', true],
  'cancellation-policy': ['Cancellation Policy', 'When and how an order can be cancelled, and any charges.', true],
  'refund-policy': ['Refund Policy', 'When a refund is given and how long it takes.', true],
  'delivery-policy': ['Delivery Policy', 'Delivery areas, timings, fees and what happens on a delay.', true],
  faq: ['FAQ', 'Common questions and their answers.'],
  'how-it-works': ['How It Works', 'The steps from choosing food to getting it delivered.'],
  'restaurant-partner-terms': ['Restaurant Partner Terms', 'The agreement a restaurant accepts to join the platform.', true],
  'delivery-partner-terms': ['Delivery Partner Terms', 'The agreement a delivery partner accepts to ride with the platform.'],
  'commission-policy': ['Commission Policy', 'The commission charged to partners and how it is settled.', true],
  'packaging-policy': ['Packaging Policy', 'Packaging standards and packaging charges.', true],
}

function PageEditor({ id, saved, busy, error, onSave }: FormProps & { id: TextPage }) {
  const [name, hint, isInVendorApp] = pages[id]
  const [title, setTitle] = useState(saved.title || name)
  const [content, setContent] = useState(saved.content ?? '')
  const [mode, setMode] = useState<'edit' | 'preview'>('edit')
  const isChanged = title !== (saved.title || name) || content !== (saved.content ?? '')

  return (
    <form
      className="space-y-5"
      onSubmit={(event) => {
        event.preventDefault()
        // The server trims both. Doing it here too keeps "Unsaved changes" right after saving.
        const body = { title: title.trim(), content: content.trim() }
        void onSave(body).then((isDone) => {
          if (!isDone) return
          setTitle(body.title)
          setContent(body.content)
        })
      }}
    >
      <div className="space-y-1 text-sm text-slate-600">
        <p>{hint}</p>
        <p className="text-xs text-slate-500">
          {saved.updatedAt ? `Last saved ${dateTime(saved.updatedAt)}. ` : 'Not published yet. '}
          {isInVendorApp
            ? 'The Vendor app shows it under Rules & policies, as plain text: signs such as # and ** are shown as typed.'
            : 'The apps do not show this page yet.'}
        </p>
      </div>
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <Field label="Page title">
          <input required maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} className={box} />
        </Field>
        <div className="mt-5 mb-3 flex flex-wrap items-center justify-between gap-3">
          <p className="max-w-xl text-sm text-slate-600">
            Use <code>#</code>, <code>##</code> for headings, <code>-</code> for bullet points and <code>**text**</code> for bold. A blank
            line starts a new paragraph.
          </p>
          <PillTabs value={mode} onChange={setMode} tabs={[{ value: 'edit', label: 'Edit' }, { value: 'preview', label: 'Preview' }]} />
        </div>
        {mode === 'edit' ? (
          <textarea aria-label="Content" maxLength={50000} placeholder={`Write the ${name} here...`} value={content} onChange={(e) => setContent(e.target.value)} className={`${box} min-h-130 resize-y leading-relaxed`} />
        ) : (
          <div className="min-h-130 rounded-xl border border-slate-200 p-4 text-sm">
            {content.trim() ? <PlainText text={content} /> : <p className="text-slate-500">Nothing written yet.</p>}
          </div>
        )}
      </div>
      <ActionError error={error} />
      <div className="flex items-center justify-end gap-3">
        {isChanged && <span className="text-xs text-amber-600">Unsaved changes</span>}
        <button type="submit" disabled={busy || !isChanged} className={button}>
          {busy ? 'Saving...' : 'Save changes'}
        </button>
      </div>
    </form>
  )
}

export const textPages = Object.fromEntries(
  foodContentKeys
    .filter((id): id is TextPage => id in pages)
    .map((id) => {
      const Form = (props: FormProps) => <PageEditor id={id} {...props} />
      return [id, () => <Saved id={id} Form={Form} />]
    })
) as Record<TextPage, () => React.JSX.Element>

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
export const BusinessSetupPage = () => <Saved id="business-setup" Form={BusinessForm} />

const brandStart = pick(['brandName', 'logoUrl', 'supportEmail', 'supportPhone', 'address'])
const sameBody = (draft: Values) => draft

function BrandForm(props: FormProps) {
  const { draft, set, isSaved, reset, submit } = useDraft(props, brandStart, sameBody)
  return (
    <form onSubmit={submit} className="space-y-6">
      {notShown}
      <Panel title="Brand" note="The name and logo of Food.">
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Brand name">
            <input maxLength={80} value={draft.brandName} onChange={(e) => set('brandName', e.target.value)} className={box} />
          </Field>
          <ImageField label="Logo" folder="food/brand" value={draft.logoUrl ?? ''} onChange={(path) => set('logoUrl', path)} />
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
export const BrandPage = () => <Saved id="brand" Form={BrandForm} />
