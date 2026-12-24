import { useCallback, useState, type FormEvent } from 'react'
import { z } from 'zod'
import { foodContentKeys, type FoodContentKey } from '@shared/contracts/food'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { ActionError, api, button, control, Field, useAction } from './parts'

const valuesSchema = z.record(z.string(), z.string())
type FieldSpec = [name: string, label: string, rows?: number]

function ContentForm({ id, fields }: { id: FoodContentKey; fields: FieldSpec[] }) {
  const fetchContent = useCallback(() => api(`/content/${id}`, valuesSchema), [id])
  const state = useLoad(fetchContent)
  const { run, busy, error } = useAction()
  const [isSaved, setIsSaved] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const body = Object.fromEntries(new FormData(event.currentTarget))
    setIsSaved(await run(async () => state.setData(await api(`/content/${id}`, valuesSchema, { method: 'PUT', body }))))
  }

  return (
    <LoadState {...state}>
      {(values) => (
        <form className="grid gap-4 md:grid-cols-2" onSubmit={(e) => void submit(e)} onChange={() => setIsSaved(false)}>
          {fields.map(([name, label, rows]) => (
            <div key={name} className={rows ? 'md:col-span-2' : ''}>
              <Field label={label}>
                {rows ? (
                  <textarea name={name} rows={rows} defaultValue={values[name]} className={`${control} h-auto py-2`} />
                ) : (
                  <input name={name} defaultValue={values[name]} className={control} />
                )}
              </Field>
            </div>
          ))}
          <div className="space-y-3 md:col-span-2">
            <ActionError error={error} />
            <div className="flex items-center gap-3">
              <button type="submit" disabled={busy} className={button}>
                Save
              </button>
              {isSaved && <span role="status" className="text-sm text-emerald-700">Saved.</span>}
            </div>
            <p className="text-xs text-neutral-500">Saved on the server. The apps do not show it yet.</p>
          </div>
        </form>
      )}
    </LoadState>
  )
}

export type TextPage = Exclude<FoodContentKey, 'business-setup' | 'brand'>
const textFields: FieldSpec[] = [['title', 'Title'], ['content', 'Content', 16]]
export const textPages = Object.fromEntries(
  foodContentKeys.map((id) => [id, () => <ContentForm id={id} fields={textFields} />])
) as Record<TextPage, () => React.JSX.Element>

const business: FieldSpec[] = [
  ['companyName', 'Company name'], ['email', 'Email'], ['region', 'Region'], ['phone', 'Phone'],
  ['address', 'Address', 3], ['state', 'State'], ['pincode', 'Pincode'],
]
export const BusinessSetupPage = () => <ContentForm id="business-setup" fields={business} />

const brand: FieldSpec[] = [
  ['brandName', 'Brand name'], ['logoUrl', 'Logo URL'], ['supportEmail', 'Support email'], ['supportPhone', 'Support phone'],
  ['address', 'Address', 3],
]
export const BrandPage = () => <ContentForm id="brand" fields={brand} />
