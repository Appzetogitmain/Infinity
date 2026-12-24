import { useState, type FormEvent } from 'react'
import { grocerySettingsSchema, type GrocerySettings } from '@shared/contracts/grocery'
import { Panel } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { ActionError, api, button, control, Field, inForm, toPaise, useAction } from './parts'

const fetchSettings = () => api('/settings', grocerySettingsSchema)

export function FeeSettingsPage() {
  const state = useLoad(fetchSettings)
  const { run, busy, error } = useAction()
  const [isSaved, setIsSaved] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const count = (name: string) => Number(data.get(name) || 0)
    /** Rupees or percent in the form, paise or bps in the API. */
    const cents = (name: string) => toPaise(String(data.get(name) || '0'))
    const body: GrocerySettings = {
      gstBps: cents('gst'),
      platformFeePaise: cents('platformFee'),
      platformFeeGstBps: cents('platformFeeGst'),
      cashLimitPaise: cents('cashLimit'),
      delivery: { basePaise: cents('base'), includedKm: count('km'), perKmPaise: cents('perKm'), freeAbovePaise: cents('freeAbove') },
      maxQuantityPerItem: count('maxQuantity'),
      maxRadiusKm: count('radius'),
      unansweredMinutes: count('unanswered'),
    }
    setIsSaved(await run(async () => state.setData(await api('/settings', grocerySettingsSchema, { method: 'PUT', body }))))
  }

  const num = (label: string, name: string, value: string | number, limits: React.InputHTMLAttributes<HTMLInputElement> = {}, note?: string) => (
    <Field label={label} note={note}>
      <input name={name} type="number" min={0} step={0.01} defaultValue={value} className={control} {...limits} />
    </Field>
  )
  const grid = 'grid gap-4 sm:grid-cols-2 lg:grid-cols-4'

  return (
    <LoadState {...state}>
      {(s) => (
        <form className="space-y-6" onSubmit={(e) => void submit(e)} onChange={() => setIsSaved(false)}>
          <Panel title="Fee Configuration" note="All of these are 0 until you set them, except GST on the platform fee">
            <div className={grid}>
              {num('GST added to products (%)', 'gst', inForm(s.gstBps), { max: 100 }, '0 when prices already include it')}
              {num('Platform fee (₹)', 'platformFee', inForm(s.platformFeePaise))}
              {num('GST on platform fee (%)', 'platformFeeGst', inForm(s.platformFeeGstBps), { max: 100 })}
              {num('Cash order limit (₹)', 'cashLimit', inForm(s.cashLimitPaise), {}, '0 is no limit')}
            </div>
          </Panel>
          <Panel title="Delivery fee" note="The base covers the first kilometres. After that it is charged per kilometre.">
            <div className={grid}>
              {num('Base (₹)', 'base', inForm(s.delivery.basePaise))}
              {num('Kilometres in the base', 'km', s.delivery.includedKm, { max: 100 })}
              {num('Per km after that (₹)', 'perKm', inForm(s.delivery.perKmPaise))}
              {num('Free from order of (₹)', 'freeAbove', inForm(s.delivery.freeAbovePaise), {}, '0 is never free')}
            </div>
          </Panel>
          <Panel title="Order limits" note="They apply to every seller">
            <div className={grid}>
              {num('Most of one product', 'maxQuantity', s.maxQuantityPerItem, { step: 1, min: 1, max: 999 })}
              {num('Furthest delivery (km)', 'radius', s.maxRadiusKm, { min: 1, step: 0.1, max: 100 })}
              {num('Cancel unanswered after (minutes)', 'unanswered', s.unansweredMinutes, { step: 1, min: 1, max: 120 })}
            </div>
          </Panel>
          <ActionError error={error} />
          <div className="flex items-center gap-3">
            <button type="submit" disabled={busy} className={button}>
              {busy ? 'Saving...' : 'Save Settings'}
            </button>
            {isSaved && <span role="status" className="text-sm text-emerald-700">Saved. New orders use it.</span>}
          </div>
        </form>
      )}
    </LoadState>
  )
}
