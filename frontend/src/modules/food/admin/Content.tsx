import { useCallback, useState } from 'react'
import { z } from 'zod'
import { foodContentKeys, type FoodContentKey } from '@shared/contracts/food'
import { ActionError, box, button, Field, PillTabs, useAction } from '../../../admin/look'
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

export type TextPage = FoodContentKey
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
