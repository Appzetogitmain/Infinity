import { useState } from 'react'
import { beautySettingsSchema, type BeautySettings } from '@shared/contracts/beauty'
import { CancelNumbers } from '../../../admin/cancelCard'
import { inForm, toBps } from '../../../admin/kit'
import { ActionError, box, button, Field, Panel, useAction } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { api } from './api'

type Name = keyof BeautySettings
type Line = [name: Name, label: string, note: string, limits: [min: number, max: number]]
const percents: Line[] = [
  ['newCustomerBps', 'Commission on the first visit (%)', 'The first completed visit of a customer to a salon.', [0, 100]],
  ['repeatCustomerBps', 'Commission on later visits (%)', 'A salon can also have its own commission, on the page All Salons.', [0, 100]],
  ['productBps', 'Commission on products (%)', 'Taken when the product is handed over.', [0, 100]],
  ['courseBps', 'Commission on courses (%)', 'Taken when the course is over.', [0, 100]],
  ['lateFeeBps', 'Late cancellation fee (%)', 'Kept when a customer cancels late or does not come. Never more than was paid.', [0, 100]],
]
const amounts: Line[] = [
  ['deliveryFeePaise', 'Delivery charge (₹)', 'What the customer pays for one home delivery.', [0, 1000]],
]
const payout: Line = ['minWithdrawalPaise', 'Smallest payout (₹)', 'The least a salon owner can ask for.', [1, 100_000]]
const distance: Line = ['deliveryKm', 'Deliver up to (km)', 'From the salon to the customer. 0: no home delivery, customers collect products.', [0, 50]]
const numbers: Line[] = [
  ['freeCancelHours', 'Free cancellation until (hours before)', 'Applies to new bookings only.', [0, 72]],
  ['payWithinMinutes', 'Time to pay online (minutes)', 'After that the time is given to others.', [3, 60]],
  ['answerWithinMinutes', 'Time for the salon to answer (minutes)', 'Only opening hours count.', [5, 240]],
  ['moveAnswerMinutes', 'Time for the customer to accept a new time (minutes)', 'After that the visit is cancelled and refunded.', [5, 1440]],
  ['patchTestHours', 'Patch test before the visit (hours)', 'For services that need one.', [0, 168]],
  ['maxDaysAhead', 'Book ahead (days)', '', [1, 180]],
  ['bridalDaysAhead', 'Book ahead for bridal (days)', 'Weddings are planned long before.', [1, 540]],
]
/** Kept in hundredths: percent and rupees. */
const isHundredths = (name: Name) => [...percents, ...amounts, payout].some(([one]) => one === name)

const fetchSettings = () => api('/settings', beautySettingsSchema)

/** On Global > Settings > Cancellation Rules. */
export function BeautyCancellation() {
  const state = useLoad(fetchSettings)
  return (
    <LoadState {...state}>
      {(settings) => (
        <CancelNumbers
          title="Beauty & Spa"
          note="Salon and home visits. A change applies to new bookings only."
          rules={[
            { name: 'hours', label: 'Free cancelling until (hours before)', value: settings.freeCancelHours, max: 72 },
            { name: 'fee', label: 'Kept when cancelled late (%)', value: inForm(settings.lateFeeBps), max: 100, step: 0.01, note: 'Also when the customer does not come.' },
          ]}
          onSave={async (typed) =>
            // Read again first, so what was changed on the Beauty settings page is kept.
            api('/settings', beautySettingsSchema, {
              method: 'PUT',
              body: { ...(await fetchSettings()), freeCancelHours: Number(typed('hours')), lateFeeBps: toBps(typed('fee')) },
            })
          }
        />
      )}
    </LoadState>
  )
}

export function SettingsPage() {
  const state = useLoad(fetchSettings)
  return <LoadState {...state}>{(settings) => <Form settings={settings} onSaved={state.setData} />}</LoadState>
}

function Form({ settings, onSaved }: { settings: BeautySettings; onSaved: (settings: BeautySettings) => void }) {
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(Object.entries(settings).map(([name, value]) => [name, isHundredths(name as Name) ? inForm(value) : String(value)]))
  )
  const [isSaved, setIsSaved] = useState(false)
  const { run, busy, error } = useAction()
  const set = (name: Name, value: string) => {
    setValues({ ...values, [name]: value })
    setIsSaved(false)
  }
  const save = () =>
    run(async () => {
      const body = Object.fromEntries(Object.entries(values).map(([name, value]) => [name, isHundredths(name as Name) ? toBps(value) : Number(value)]))
      onSaved(await api('/settings', beautySettingsSchema, { method: 'PUT', body }))
      setIsSaved(true)
    })
  const field = ([name, label, note, [min, max]]: Line) => (
    <Field key={name} label={label} note={note}>
      <input type="number" required min={min} max={max} step={isHundredths(name) ? 0.01 : 1} value={values[name] ?? ''} onChange={(e) => set(name, e.target.value)} className={box} />
    </Field>
  )
  return (
    <form
      className="space-y-6"
      onSubmit={(event) => {
        event.preventDefault()
        void save()
      }}
    >
      <Panel title="Money"><div className="grid gap-5 md:grid-cols-2">{[...percents, payout].map(field)}</div></Panel>
      <Panel title="Home delivery of products" note="What the captain gets is set in Global > Captain Commission > Delivery Commission."><div className="grid gap-5 md:grid-cols-2">{[distance, ...amounts].map(field)}</div></Panel>
      <Panel title="Booking rules">
        <div className="grid gap-5 md:grid-cols-2">
          {numbers.map(field)}
          <Field label="Free times start every" note="How the times are offered to customers.">
            <select value={values.slotStepMinutes} onChange={(e) => set('slotStepMinutes', e.target.value)} className={box}>
              {[5, 10, 15, 30].map((minutes) => <option key={minutes} value={minutes}>{minutes} minutes</option>)}
            </select>
          </Field>
        </div>
      </Panel>
      <ActionError error={error} />
      <div className="flex items-center gap-3">
        <button type="submit" disabled={busy} className={button}>Save</button>
        {isSaved && <span role="status" className="text-sm text-emerald-700">Saved</span>}
      </div>
    </form>
  )
}
