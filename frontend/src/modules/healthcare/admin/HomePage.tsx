import { useState, type ReactNode } from 'react'
import { ArrowDown, ArrowUp, Trash2 } from 'lucide-react'
import { healthcareHomeSchema, type HealthcareHome } from '@shared/contracts/healthcare'
import { ActionError, box, button, Field, IconButton, ImageField, Panel, plainButton, Switch, useAction } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { api } from './api'

const fetchHome = () => api('/home', healthcareHomeSchema)
const MAX_PROMISES = 6

/** The words, pictures and order of the first page of Healthcare in the Customer app. */
export function HomePage() {
  const state = useLoad(fetchHome)
  return <LoadState {...state}>{(home) => <Form saved={home} onSaved={state.setData} />}</LoadState>
}

function Form({ saved, onSaved }: { saved: HealthcareHome; onSaved: (home: HealthcareHome) => void }) {
  const [home, setHome] = useState(saved)
  const [isSaved, setIsSaved] = useState(false)
  const { run, busy, error } = useAction()
  const set = (change: Partial<HealthcareHome>) => {
    setHome((now) => ({ ...now, ...change }))
    setIsSaved(false)
  }
  const save = () =>
    run(async () => {
      const next = await api('/home', healthcareHomeSchema, { method: 'PUT', body: home })
      setHome(next)
      onSaved(next)
      setIsSaved(true)
    })
  const setPromise = (at: number, change: Partial<HealthcareHome['promises'][number]>) => set({ promises: home.promises.map((one, i) => (i === at ? { ...one, ...change } : one)) })

  return (
    <form
      className="space-y-6"
      onSubmit={(event) => {
        event.preventDefault()
        void save()
      }}
    >
      <Panel title="Top of the page" note="The emergency numbers 112 and 108 always show under it. They cannot be switched off.">
        <div className="grid gap-5 md:grid-cols-2">
          <Field label="Title"><input required minLength={2} maxLength={30} value={home.title} onChange={(e) => set({ title: e.target.value })} className={box} /></Field>
          <Field label="Words in the search box"><input required minLength={2} maxLength={50} value={home.searchHint} onChange={(e) => set({ searchHint: e.target.value })} className={box} /></Field>
          <Field label="Headline (its last word is blue)"><input maxLength={80} value={home.subtitle} onChange={(e) => set({ subtitle: e.target.value })} className={box} /></Field>
          <Field label="Line over the headline"><input maxLength={30} placeholder="Good morning, by the time of the day" value={home.greeting} onChange={(e) => set({ greeting: e.target.value })} className={box} /></Field>
          <div className="space-y-4">
            <ImageField label="Wide banner" wide folder="healthcare/home" value={home.banner} onChange={(banner) => set({ banner })} note="At least 1200 wide, and two to three times as wide as high. Press Save at the end of this page. It takes the place of the round picture. Without one the page shows the headline with the round picture." />
            {home.banner !== '' && (
              <div className="flex items-center gap-3 text-sm">
                <Switch on={home.bannerHasWords} label="Show the greeting and the headline on the banner" onChange={(bannerHasWords) => set({ bannerHasWords })} />
                <span aria-hidden>Show the greeting and the headline on the banner. Switch it off when the picture has its own words.</span>
              </div>
            )}
          </div>
          <ImageField label="Picture next to the headline" folder="healthcare/home" value={home.picture} onChange={(picture) => set({ picture })} note="Square, such as 600 × 600. It is cut into a circle by itself. A PNG or WebP without a background gets a pale blue one. Only a photo you may use, without a watermark. Without one the app shows its own." />
        </div>
      </Panel>

      <Panel title="Parts of the page" note="From top to bottom. A part without anything in it, such as doctors where there are none, hides by itself.">
        <Rows list={home.sections} nameOf={({ title }) => title} onChange={(sections) => set({ sections })}>
          {(one, change) => (
            <Field label={one.id === 'banners' ? 'Banners (this title is not shown)' : 'Title'}>
              <input required minLength={2} maxLength={40} value={one.title} onChange={(e) => change({ title: e.target.value })} className={box} />
            </Field>
          )}
        </Rows>
      </Panel>

      {([
        ['services', 'Services', 'The cards of the page: the first four show, the others behind View All. Online says "coming soon" until the Agora keys are in the developer panel. My records shows only while it is switched on there.'],
        ['specialties', 'Specialties', 'The names show on doctors and in the filters too. Without a picture the app draws an icon.'],
      ] as const).map(([part, title, note]) => (
        <Panel key={part} title={title} note={note}>
          <Rows<{ id: string; name: string; note?: string; image: string; isShown: boolean }> list={home[part]} nameOf={({ name }) => name} onChange={(list) => set({ [part]: list })}>
            {(one, change) => (
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-4">
                  <Field label="Name"><input required minLength={2} maxLength={40} value={one.name} onChange={(e) => change({ name: e.target.value })} className={box} /></Field>
                  {one.note !== undefined && <Field label="Small line under the name"><input maxLength={24} value={one.note} onChange={(e) => change({ note: e.target.value })} className={box} /></Field>}
                </div>
                <ImageField label="Picture" folder={`healthcare/${part}`} value={one.image} onChange={(image) => change({ image })} note="Square, such as 300 × 300." />
              </div>
            )}
          </Rows>
        </Panel>
      ))}

      <Panel title="Why book here" note={`Up to ${MAX_PROMISES} short points. Write only what is true for every booking.`}>
        <div className="space-y-4">
          {home.promises.map((one, i) => (
            <div key={i} className="flex items-end gap-3">
              <div className="grid flex-1 gap-4 md:grid-cols-2">
                <Field label="Title"><input required minLength={2} maxLength={40} value={one.title} onChange={(e) => setPromise(i, { title: e.target.value })} className={box} /></Field>
                <Field label="Text"><input maxLength={120} value={one.text} onChange={(e) => setPromise(i, { text: e.target.value })} className={box} /></Field>
              </div>
              <IconButton icon={Trash2} tone="red" label={`Remove ${one.title || `point ${i + 1}`}`} onClick={() => set({ promises: home.promises.filter((_, n) => n !== i) })} />
            </div>
          ))}
          <button type="button" disabled={home.promises.length >= MAX_PROMISES} onClick={() => set({ promises: [...home.promises, { title: '', text: '' }] })} className={plainButton}>Add a point</button>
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

/** A list whose order is the order in the app, each with its own switch. */
function Rows<T extends { id: string; isShown: boolean }>({ list, nameOf, onChange, children }: {
  list: T[]
  nameOf: (one: T) => string
  onChange: (list: T[]) => void
  children: (one: T, change: (part: Partial<T>) => void) => ReactNode
}) {
  const move = (from: number, to: number) => {
    const next = [...list]
    next.splice(to, 0, ...next.splice(from, 1))
    onChange(next)
  }
  return (
    <ul className="divide-y divide-slate-200">
      {list.map((one, i) => {
        const change = (part: Partial<T>) => onChange(list.map((other) => (other.id === one.id ? { ...other, ...part } : other)))
        return (
          <li key={one.id} className="flex flex-wrap items-center gap-4 py-4">
            <div className="flex gap-1">
              <IconButton icon={ArrowUp} label={`Move ${nameOf(one)} up`} disabled={i === 0} onClick={() => move(i, i - 1)} />
              <IconButton icon={ArrowDown} label={`Move ${nameOf(one)} down`} disabled={i === list.length - 1} onClick={() => move(i, i + 1)} />
            </div>
            <div className="min-w-60 flex-1">{children(one, change)}</div>
            <Switch on={one.isShown} label={`${nameOf(one)} is shown`} onChange={(isShown) => change({ isShown } as Partial<T>)} />
          </li>
        )
      })}
    </ul>
  )
}
