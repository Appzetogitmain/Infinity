import { useId, useMemo, useState, type FormEvent } from 'react'
import { ArrowLeft, Circle, CircleCheck, Hexagon } from 'lucide-react'
import type { OwnedRestaurantDto } from '@shared/contracts/food'
import { circlePolygon, polygonProblem, zoneSchema, type ZoneDto, type ZoneInput, type ZonePoint } from '@shared/contracts/food/zones'
import { ActionError, box, button, card, Field, Panel, plainButton, Switch, useAction } from '../../../admin/look'
import { api } from './parts'
import { Legend, PlaceMark, placeUnder, Plot, RestaurantMark, usePlot, ZoneShape } from './Plot'
import { areaOf, ZoneEditor } from './ZoneEditor'

const empty: ZoneInput = { name: '', city: '', notes: '', isActive: true, polygon: [] }
const shapes = [
  { value: 'polygon', title: 'Polygon', icon: Hexagon, note: 'Draw any shape by clicking its corners. Best for a city or a custom area.' },
  { value: 'circle', title: 'Circle', icon: Circle, note: 'One centre and a radius. Best for a small, round area.' },
] as const
type Shape = (typeof shapes)[number]['value']
const radiusChoices = [1, 3, 5, 10]

/** Adds a zone, or changes one. */
export function ZoneForm({ zone, zones, restaurants, onClose, onSaved }: {
  zone: ZoneDto | undefined
  zones: ZoneDto[]
  restaurants: OwnedRestaurantDto[]
  onClose: () => void
  onSaved: () => Promise<unknown>
}) {
  const { run, busy, error } = useAction()
  const [form, setForm] = useState<ZoneInput>(() =>
    zone ? { name: zone.name, city: zone.city, notes: zone.notes, isActive: zone.isActive, polygon: zone.polygon } : empty
  )
  const [shape, setShape] = useState<Shape>('polygon')
  const cityList = useId()
  const set = (part: Partial<ZoneInput>) => setForm((now) => ({ ...now, ...part }))
  const cities = [...new Set([...restaurants, ...zones].map(({ city }) => city).filter(Boolean))].sort()
  const problem = form.polygon.length ? polygonProblem(form.polygon) : 'Add a name and draw the boundary to continue.'
  const inside = { restaurants, zones, skipId: zone?.id }

  async function submit(event: FormEvent) {
    event.preventDefault()
    await run(async () => {
      await api(`/zones${zone ? `/${zone.id}` : ''}`, zoneSchema, { method: zone ? 'PUT' : 'POST', body: form })
      await onSaved()
    })
  }

  return (
    <form onSubmit={(e) => void submit(e)} className="space-y-6">
      <div className={`${card} flex items-center gap-4 p-6`}>
        <button type="button" aria-label="Back to zones" onClick={onClose} className={`${plainButton} px-3`}>
          <ArrowLeft className="size-4" />
        </button>
        <div>
          <h2 className="text-lg font-bold text-slate-900">{zone ? 'Edit Zone' : 'Add New Zone'}</h2>
          <p className="text-sm text-slate-500">Name the area, choose a shape and draw it.</p>
        </div>
      </div>
      <div className="grid items-start gap-6 xl:grid-cols-12">
        <div className="space-y-6 xl:col-span-4">
          <Panel title="1. Basic details">
            <div className="space-y-4">
              <Field label="Zone name *">
                <input required maxLength={80} placeholder="Such as Vijay Nagar" value={form.name} onChange={(e) => set({ name: e.target.value })} className={box} />
              </Field>
              <Field label="City *">
                <input required maxLength={80} list={cityList} value={form.city} onChange={(e) => set({ city: e.target.value })} className={box} />
                <datalist id={cityList}>
                  {cities.map((city) => (
                    <option key={city} value={city} />
                  ))}
                </datalist>
              </Field>
              <Field label="Notes" note="For staff only.">
                <input maxLength={500} value={form.notes} onChange={(e) => set({ notes: e.target.value })} className={box} />
              </Field>
              <div className="flex items-center gap-3 text-sm text-slate-700">
                <Switch label="Zone is active" on={form.isActive} onChange={(isActive) => set({ isActive })} /> {form.isActive ? 'Active' : 'Inactive'}
              </div>
            </div>
          </Panel>
          <Panel title="2. Boundary shape">
            <div className="grid grid-cols-2 gap-3">
              {shapes.map(({ value, title, icon: Icon, note }) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={value === shape}
                  onClick={() => {
                    if (value !== shape) set({ polygon: [] })
                    setShape(value)
                  }}
                  className={`rounded-xl border-2 p-4 text-left ${value === shape ? 'border-blue-600 bg-blue-50' : 'border-slate-200 hover:bg-slate-50'}`}
                >
                  <Icon className={`mb-2 size-6 ${value === shape ? 'text-blue-600' : 'text-slate-400'}`} />
                  <p className="text-sm font-semibold text-slate-900">{title}</p>
                  <p className="mt-1 text-xs text-slate-500">{note}</p>
                </button>
              ))}
            </div>
          </Panel>
          <Panel title="Summary">
            <dl className="space-y-3 text-sm">
              {[
                ['Name', form.name.trim() || '—'],
                ['Shape', shape === 'circle' ? 'Circle' : 'Polygon'],
                ['Corners', form.polygon.length || '—'],
                ['Area', form.polygon.length >= 3 ? areaOf(form.polygon) : '—'],
              ].map(([label, value]) => (
                <div key={label} className="flex justify-between gap-3">
                  <dt className="text-slate-500">{label}</dt>
                  <dd className="font-medium text-slate-900">{value}</dd>
                </div>
              ))}
              <div className="flex justify-between gap-3">
                <dt className="text-slate-500">Boundary</dt>
                <dd className={`font-medium ${problem ? 'text-amber-600' : 'text-emerald-600'}`}>{problem ? 'Not ready yet' : 'Ready'}</dd>
              </div>
            </dl>
          </Panel>
        </div>
        <div className="xl:col-span-8">
          <Panel title="3. Draw the zone">
            {shape === 'polygon' ? (
              <ZoneEditor points={form.polygon} onChange={(polygon) => set({ polygon })} {...inside} />
            ) : (
              <CircleEditor polygon={form.polygon} onChange={(polygon) => set({ polygon })} {...inside} />
            )}
          </Panel>
        </div>
      </div>
      <div className={`${card} sticky bottom-0 z-10 flex flex-wrap items-center justify-between gap-4 p-4`}>
        <div className="min-w-0 flex-1 text-sm text-slate-500">
          {error ? (
            <ActionError error={error} />
          ) : (
            problem || (
              <span className="inline-flex items-center gap-1.5 text-emerald-600">
                <CircleCheck className="size-4" /> Ready to save
              </span>
            )
          )}
        </div>
        <button type="button" className={plainButton} onClick={onClose}>
          Cancel
        </button>
        <button type="submit" disabled={busy || !!problem} className={button}>
          {busy ? 'Saving…' : zone ? 'Update zone' : 'Create zone'}
        </button>
      </div>
    </form>
  )
}

/** A centre and a radius. The circle is saved as corners, so later it opens as a polygon. */
function CircleEditor({ polygon, onChange, restaurants, zones, skipId }: {
  polygon: ZonePoint[]
  onChange: (polygon: ZonePoint[]) => void
  restaurants: OwnedRestaurantDto[]
  zones: ZoneDto[]
  skipId?: string
}) {
  const [centre, setCentre] = useState<ZonePoint>()
  const [km, setKm] = useState('3')
  const others = useMemo(() => zones.filter((zone) => zone.id !== skipId), [zones, skipId])
  const fitTo = useMemo(() => [...restaurants.map((r) => r.location), ...others.flatMap((zone) => zone.polygon)], [restaurants, others])
  const plot = usePlot(fitTo)
  const isRadius = (value: string) => Number(value) >= 0.1 && Number(value) <= 100
  const draw = (place: ZonePoint | undefined, radius: string) => {
    setCentre(place)
    setKm(radius)
    onChange(place && isRadius(radius) ? circlePolygon(place, Number(radius)) : [])
  }
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Radius (km)">
          <input type="number" min={0.1} max={100} step={0.1} value={km} onChange={(e) => draw(centre, e.target.value)} className={`${box} w-32`} />
        </Field>
        {radiusChoices.map((choice) => (
          <button
            key={choice}
            type="button"
            aria-pressed={Number(km) === choice}
            onClick={() => draw(centre, String(choice))}
            className={`mb-2 rounded-full border px-3 py-1.5 text-xs font-semibold ${Number(km) === choice ? 'border-blue-600 bg-blue-600 text-white' : 'border-slate-300 text-slate-600 hover:bg-slate-50'}`}
          >
            {choice} km
          </button>
        ))}
      </div>
      <p className="rounded-xl bg-slate-50 px-4 py-2.5 text-sm text-slate-600">
        {centre ? 'Circle placed. Click another place to move it.' : 'Click the drawing to place the centre of the circle.'}
      </p>
      <Plot
        plot={plot}
        label="Drawing of the circle"
        isEditable
        onPointerDown={(event) => {
          const place = event.button === 0 && placeUnder(event, plot)
          if (place) draw(place, km)
        }}
      >
        {others.map((zone) => (
          <ZoneShape key={zone.id} plot={plot} name={zone.name} polygon={zone.polygon} shape={zone.isActive ? 'active' : 'inactive'} />
        ))}
        {restaurants.map((r) => (
          <RestaurantMark key={r.id} plot={plot} place={r.location} name={r.name} />
        ))}
        <ZoneShape plot={plot} name="" polygon={polygon} shape="draft" />
        {centre && <PlaceMark plot={plot} place={centre} />}
      </Plot>
      <Legend
        items={[['draft', 'This zone'], ['place', 'Centre'], ['restaurant', 'Approved restaurant'], ['active', 'Other zone'], ['inactive', 'Other zone, switched off']]}
      />
    </div>
  )
}
