import { useState, type FormEvent } from 'react'
import { Save } from 'lucide-react'
import { referralSettingsSchema, type ReferralSettings } from '@shared/contracts/food/marketing'
import { ActionError, box, button, Field, Panel, tones, useAction } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { api, inForm, toPaise } from './parts'

const fetchSettings = () => api('/referral-settings', referralSettingsSchema)

type Name = keyof ReferralSettings
const groups: [title: string, fields: [name: Name, label: string, example: string][]][] = [
  ['User Referral', [
    ['customerRewardPaise', 'Reward amount (₹)', '50'],
    ['friendRewardPaise', 'Reward for the invited friend (₹)', '50 (0 = friend gets nothing)'],
    ['customerLimit', 'Max credits per referrer', '10 (0 = off)'],
  ]],
  ['Delivery Partner Referral', [
    ['driverRewardPaise', 'Reward amount (₹)', '2000'],
    ['driverLimit', 'Max credits per referrer', '5 (0 = off)'],
  ]],
  ['Restaurant Referral', [
    ['restaurantRewardPaise', 'Restaurant referral reward (₹)', '500'],
    ['restaurantLimit', 'Restaurant referral limit', '5 (0 = off)'],
  ]],
]
const isMoney = (name: Name) => name.endsWith('Paise')

export function ReferralPage() {
  const state = useLoad(fetchSettings)
  return (
    <LoadState {...state}>
      {(settings) => <ReferralForm settings={settings} onSaved={state.setData} />}
    </LoadState>
  )
}

function ReferralForm({ settings, onSaved }: { settings: ReferralSettings; onSaved: (settings: ReferralSettings) => void }) {
  const { run, busy, error } = useAction()
  const [isSaved, setIsSaved] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const body = Object.fromEntries(
      groups.flatMap(([, fields]) => fields).map(([name]) => {
        const value = String(data.get(name) || 0)
        return [name, isMoney(name) ? toPaise(value) : Number(value)]
      })
    )
    setIsSaved(await run(async () => onSaved(await api('/referral-settings', referralSettingsSchema, { method: 'PUT', body }))))
  }

  return (
    <form onSubmit={(e) => void submit(e)} onChange={() => setIsSaved(false)} className="space-y-6">
      <p role="note" className={`rounded-xl border px-4 py-3 text-sm ${tones.amber}`}>
        No reward is paid yet, and the apps have no invite codes. These amounts are saved for when the customer wallet is ready.
      </p>
      <Panel
        title="Configuration"
        note="Referral reward amounts, and how many invites one person can be paid for."
        action={
          <div className="flex items-center gap-3">
            {isSaved && <span role="status" className="text-sm text-emerald-700">Saved.</span>}
            <button type="submit" disabled={busy} className={button}>
              <Save className="size-4" /> Save Settings
            </button>
          </div>
        }
      >
        <div className="grid gap-4 md:grid-cols-2">
          {groups.map(([title, fields]) => (
            <div key={title} className="space-y-3 rounded-xl border border-slate-200 p-4">
              <h3 className="font-semibold text-slate-900">{title}</h3>
              {fields.map(([name, label, example]) => (
                <Field key={name} label={label}>
                  <input
                    name={name}
                    type="number"
                    min={0}
                    max={100000}
                    step={isMoney(name) ? 0.01 : 1}
                    placeholder={`e.g. ${example}`}
                    defaultValue={settings[name] ? (isMoney(name) ? inForm(settings[name]) : settings[name]) : ''}
                    className={box}
                  />
                </Field>
              ))}
            </div>
          ))}
        </div>
        <div className="mt-4">
          <ActionError error={error} />
        </div>
      </Panel>
    </form>
  )
}
