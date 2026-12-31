import { useState } from 'react'
import { bookableIds, services, type ServiceId } from '@shared/contracts/laundry'
import { sampleCommission, settingsSchema, type Settings } from '@shared/contracts/laundry/admin'
import { inForm, toBps } from '../../../admin/kit'
import { ActionError, box, button, Field, ImageField, Panel, plainButton, smallButton, useAction } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { api } from './api'

type Name = Exclude<keyof Settings, 'commission' | 'banners'>
type Line = [name: Name, label: string, note: string, isMoney?: boolean]
const amounts: Line[] = [
  ['platformPaise', 'Platform fee (₹)', 'On every order from the app. A pickup that a plan pays for has none.', true],
  ['tripFeePaise', 'Fee when a rider came for nothing (₹)', 'Kept when a customer cancels while a rider is on the way, or says no to the final price. Customers see it before they book. 0: none.', true],
]
const times: Line[] = [
  ['answerMinutes', 'Minutes a shop has to answer', 'After that the customer is told and nothing is charged.'], ['remindHours', 'Remind of a final price after (hours)', 'Silence is never a yes.'], ['escalateHours', 'Ask the shop to call after (hours)', 'The bags stay in the shop.'],
  ['claimHours', 'Time to report a problem (hours)', 'After the return. The money of the shop waits until then. 0: no limit, and the money is free at once.'], ['claimUpdateHours', 'Next answer on a complaint within (hours)', 'A lost bag: four hours at most.'], ['offerKm', 'Ask captains up to (km)', 'From where the bags are.'], ['daysAhead', 'Book ahead (days)', ''],
]
const isMoney = (name: Name) => amounts.some(([one]) => one === name) || ['renewalBps', 'ridePaise', 'rideKmPaise'].includes(name)
const priced: ServiceId[] = [...bookableIds, 'subscription']

const fetchSettings = () => api('/settings', settingsSchema)
type Part = 'fees' | 'rules' | 'banners'
function SettingsPage({ part }: { part: Part }) {
  const state = useLoad(fetchSettings)
  return <LoadState {...state}>{(settings) => <Form part={part} settings={settings} onSaved={state.setData} />}</LoadState>
}
export const FeeSettingsPage = () => <SettingsPage part="fees" />
export const OrderRulesPage = () => <SettingsPage part="rules" />
export const BannersPage = () => <SettingsPage part="banners" />

/** Each page shows one part, and saves the others as they are. */
function Form({ part, settings, onSaved }: { part: Part; settings: Settings; onSaved: (settings: Settings) => void }) {
  const { banners: first, commission: rates, ...rest } = settings
  const [values, setValues] = useState<Record<Name, string>>(() => Object.fromEntries(Object.entries(rest).map(([name, value]) => [name, isMoney(name as Name) ? inForm(value) : String(value)])) as Record<Name, string>)
  const [commission, setCommission] = useState<Record<string, string>>(() => Object.fromEntries(priced.map((id) => [id, inForm(rates[id] ?? sampleCommission[id])])))
  const [banners, setBanners] = useState(first)
  const [isSaved, setIsSaved] = useState(false)
  const { run, busy, error } = useAction()
  const touch = () => setIsSaved(false)
  const save = () =>
    run(async () => {
      const body = settingsSchema.safeParse({
        ...Object.fromEntries(Object.entries(values).map(([name, value]) => [name, isMoney(name as Name) ? toBps(value) : Number(value)])), banners: banners.filter(({ image, text, title }) => image || title || text), commission: { ...rates, ...Object.fromEntries(Object.entries(commission).map(([id, value]) => [id, toBps(value)])) },
      })
      if (!body.success) throw new Error(`Please check: ${body.error.issues[0]?.path.join(' ')}. ${body.error.issues[0]?.message ?? ''}`)
      onSaved(await api('/settings', settingsSchema, { method: 'PUT', body: body.data }))
      setIsSaved(true)
    })
  const field = ([name, label, note]: Line) => <Field key={name} label={label} note={note}><input type="number" required min={0} step={isMoney(name) ? 0.01 : 1} value={values[name]} onChange={(e) => { setValues({ ...values, [name]: e.target.value }); touch() }} className={box} /></Field>
  const setBanner = (at: number, change: Partial<Settings['banners'][number]>) => { setBanners(banners.map((one, i) => (i === at ? { ...one, ...change } : one))); touch() }
  return (
    <form className="space-y-6" onSubmit={(event) => { event.preventDefault(); void save() }}>
      {part !== 'banners' && <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">Until you save this page, the sample fees and commissions of the operating guide are used. Check them before real customers order. A change counts for new orders only.</p>}
      {part === 'fees' && <Panel title="Fees" note="What the captain gets for each journey is set in Global > Captain Commission > Delivery Commission. A pickup and a return are two journeys."><div className="grid gap-5 md:grid-cols-2">{amounts.map(field)}</div></Panel>}
      {part === 'fees' && <Panel title="Commission (%)" note="Of the price of the service, without the fees. One shop can have another rate, on the page of the shop. Nothing is taken from counter sales.">
        <div className="grid gap-5 md:grid-cols-3">
          {priced.map((id) => <Field key={id} label={services[id].name}><input type="number" required min={0} max={100} step={0.01} value={commission[id]} onChange={(e) => { setCommission({ ...commission, [id]: e.target.value }); touch() }} className={box} /></Field>)}
          {field(['renewalBps', 'Next plan of the same customer', 'Instead of the rate of Subscription Laundry.'])}
        </div>
      </Panel>}
      {part === 'rules' && <Panel title="Times and distances"><div className="grid gap-5 md:grid-cols-2">{times.map(field)}</div></Panel>}
      {part === 'banners' && <Panel title="Banners" note="On the first page of Laundry in the Customer app, at most 8." action={banners.length < 8 && <button type="button" className={plainButton} onClick={() => { setBanners([...banners, { image: '', text: '', title: '' }]); touch() }}>Add a banner</button>}>
        <div className="grid gap-6 md:grid-cols-2">
          {banners.map((banner, at) => (
            <div key={at} className="space-y-3 rounded-xl border border-slate-200 p-4">
              <ImageField label={`Picture ${at + 1}`} folder="laundry/banners" wide value={banner.image} onChange={(image) => setBanner(at, { image })} />
              <Field label="Title"><input maxLength={60} value={banner.title} onChange={(e) => setBanner(at, { title: e.target.value })} className={box} /></Field><Field label="Text"><input maxLength={120} value={banner.text} onChange={(e) => setBanner(at, { text: e.target.value })} className={box} /></Field>
              <button type="button" className={smallButton} onClick={() => { setBanners(banners.filter((_, i) => i !== at)); touch() }}>Remove</button>
            </div>
          ))}
          {!banners.length && <p className="text-sm text-slate-500">No banner yet.</p>}
        </div>
      </Panel>}
      <ActionError error={error} />
      <div className="flex items-center gap-3"><button type="submit" disabled={busy} className={button}>Save</button>{isSaved && <span role="status" className="text-sm text-emerald-700">Saved</span>}</div>
    </form>
  )
}
