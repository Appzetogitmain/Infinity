import { useState, type FormEvent, type InputHTMLAttributes } from 'react'
import { businessSchema, type Business } from '@shared/contracts/grocery/admin-desk'
import { box, Panel, plainButton } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { ActionError, api, button, Field, useAction } from './parts'

const fetchBusiness = () => api('/business', businessSchema.nullable())

export function BusinessSetupPage() {
  const state = useLoad(fetchBusiness)
  const { run, busy, error } = useAction()
  const [isSaved, setIsSaved] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const body = Object.fromEntries(new FormData(event.currentTarget))
    setIsSaved(await run(async () => state.setData(await api('/business', businessSchema, { method: 'PUT', body }))))
  }

  const field = (label: string, name: keyof Business, data: Business | null, more: InputHTMLAttributes<HTMLInputElement> = {}) => (
    <Field label={`${label}${more.required ? ' *' : ''}`}>
      <input name={name} defaultValue={data?.[name] ?? ''} className={box} {...more} />
    </Field>
  )

  return (
    <LoadState {...state}>
      {(data) => (
        <form onSubmit={(e) => void submit(e)} onChange={() => setIsSaved(false)} onReset={() => setIsSaved(false)}>
          <Panel title="Company Information" note="Orders that you print carry these details. The Customer app does not show them yet.">
            <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
              {field('Company name', 'companyName', data, { required: true, minLength: 2, maxLength: 50 })}
              {field('Email', 'email', data, { required: true, type: 'email', maxLength: 100 })}
              <Field label="Region *">
                <select name="region" defaultValue="India" className={box}>
                  <option>India</option>
                </select>
              </Field>
              {field('Phone (+91)', 'phone', data, { required: true, type: 'tel', inputMode: 'numeric', maxLength: 13 })}
              {field('Address', 'address', data, { maxLength: 250 })}
              {field('State', 'state', data, { maxLength: 50 })}
              {field('Pincode', 'pincode', data, { inputMode: 'numeric', maxLength: 6, pattern: '[1-9][0-9]{5}', title: 'A 6-digit pincode' })}
            </div>
            <div className="mt-6 space-y-4">
              <ActionError error={error} />
              <div className="flex flex-wrap items-center justify-end gap-3">
                {isSaved && <span role="status" className="text-sm text-emerald-700">Saved.</span>}
                <button type="reset" className={plainButton}>
                  Reset
                </button>
                <button type="submit" disabled={busy} className={button}>
                  {busy ? 'Saving...' : 'Save Information'}
                </button>
              </div>
            </div>
          </Panel>
        </form>
      )}
    </LoadState>
  )
}
