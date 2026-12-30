import { useState } from 'react'
import { healthcareSettingsSchema, type HealthcareSettings } from '@shared/contracts/healthcare'
import { inForm, toBps } from '../../../admin/kit'
import { ActionError, box, button, Field, Panel, useAction } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { api } from './api'

type Name = keyof HealthcareSettings
type Line = [name: Name, label: string, note: string, limits: [min: number, max: number]]
const percents: Line[] = [
  ['commissionBps', 'Commission (%)', 'Of the fee of a completed appointment. 0 until you set it.', [0, 100]],
  ['lateFeeBps', 'Late cancellation fee (%)', 'Kept from an online payment when a patient cancels late or does not come. 0: everything goes back.', [0, 100]],
]
const payout: Line = ['minWithdrawalPaise', 'Smallest payout (₹)', 'The least a clinic owner can ask for.', [1, 100_000]]
const numbers: Line[] = [
  ['freeCancelHours', 'Free cancellation until (hours before)', '', [0, 72]],
  ['payWithinMinutes', 'Time to pay online (minutes)', 'After that the time is given to others.', [3, 60]],
  ['answerWithinMinutes', 'Time for the clinic to answer (minutes)', 'Only opening hours count. After that the request is refused and refunded.', [5, 1440]],
  ['maxDaysAhead', 'Book ahead (days)', '', [1, 180]],
]
/** Kept in hundredths: percent and rupees. */
const isPercent = (name: Name) => [...percents, payout].some(([one]) => one === name)
const fetchSettings = () => api('/settings', healthcareSettingsSchema)

export function SettingsPage() {
  const state = useLoad(fetchSettings)
  return <LoadState {...state}>{(settings) => <Form settings={settings} onSaved={state.setData} />}</LoadState>
}

function Form({ settings, onSaved }: { settings: HealthcareSettings; onSaved: (settings: HealthcareSettings) => void }) {
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(Object.entries(settings).map(([name, value]) => [name, isPercent(name as Name) ? inForm(value) : String(value)]))
  )
  const [isSaved, setIsSaved] = useState(false)
  const { run, busy, error } = useAction()
  const save = () =>
    run(async () => {
      const body = Object.fromEntries(Object.entries(values).map(([name, value]) => [name, isPercent(name as Name) ? toBps(value) : Number(value)]))
      onSaved(await api('/settings', healthcareSettingsSchema, { method: 'PUT', body }))
      setIsSaved(true)
    })
  const field = ([name, label, note, [min, max]]: Line) => (
    <Field key={name} label={label} note={note}>
      <input
        type="number" required min={min} max={max} step={isPercent(name) ? 0.01 : 1} value={values[name] ?? ''} className={box}
        onChange={(e) => {
          setValues({ ...values, [name]: e.target.value })
          setIsSaved(false)
        }}
      />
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
      <Panel title="Money" note="A change applies to new appointments only."><div className="grid gap-5 md:grid-cols-2">{[...percents, payout].map(field)}</div></Panel>
      <Panel title="Booking rules"><div className="grid gap-5 md:grid-cols-2">{numbers.map(field)}</div></Panel>
      <ActionError error={error} />
      <div className="flex items-center gap-3">
        <button type="submit" disabled={busy} className={button}>Save</button>
        {isSaved && <span role="status" className="text-sm text-emerald-700">Saved</span>}
      </div>
    </form>
  )
}
