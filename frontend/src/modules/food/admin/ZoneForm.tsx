import { useId, useMemo, useState, type FormEvent } from 'react'
import { Circle, Hexagon, LocateFixed, Save, Shapes, X } from 'lucide-react'
import type { OwnedRestaurantDto } from '@shared/contracts/food'
import { circlePolygon, polygonCentre, polygonProblem, ZONE_MAX_POINTS, ZONE_MIN_POINTS, zoneSchema, type ZoneDto, type ZoneInput, type ZonePoint } from '@shared/contracts/food/zones'
import { ActionError, box, Field, Switch, useAction } from '../../../admin/look'
import { api } from './parts'
import { Legend, PlaceMark, placeUnder, Plot, RestaurantMark, useGoogleKey, usePlot, ZoneShape } from './Plot'
import { areaOf, fromText, toText, ZoneEditor } from './ZoneEditor'
import { GoogleZoneMap, zoneButton, zoneCard, ZoneHeader, zoneInput, type MapMark, type MapZone } from './ZoneMap'

const empty: ZoneInput = { name: '', city: '', notes: '', isActive: true, polygon: [] }
const shapes = [
  { value: 'polygon', title: 'Polygon', icon: Hexagon },
  { value: 'circle', title: 'Circle', icon: Circle },
] as const
type Shape = (typeof shapes)[number]['value']
const radiusChoices = [1, 3, 5, 10]
const isRadius = (value: string) => Number(value) >= 0.1 && Number(value) <= 100

/** Adds a zone, or changes one: the details on the left, the map on the right. */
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
  const [mapKey, toFreeMap] = useGoogleKey()
  const [isDrawing, setIsDrawing] = useState(false)
  /** The centre and radius of a circle, on the Google map. */
  const [centre, setCentre] = useState<ZonePoint>()
  const [km, setKm] = useState('3')
  const [textProblem, setTextProblem] = useState('')
  const cityList = useId()
  const set = (part: Partial<ZoneInput>) => setForm((now) => ({ ...now, ...part }))
  const cities = [...new Set([...restaurants, ...zones].map(({ city }) => city).filter(Boolean))].sort()
  const problem = isDrawing ? 'Click Finish Drawing to continue.' : form.polygon.length ? polygonProblem(form.polygon) : 'Add a name and draw the boundary to continue.'
  const inside = { restaurants, zones, skipId: zone?.id }
  const isCircle = shape === 'circle'
  const middle = form.polygon.length >= ZONE_MIN_POINTS ? polygonCentre(form.polygon) : undefined

  const others = useMemo<MapZone[]>(
    () => zones.filter((one) => one.id !== zone?.id).map((one) => ({ id: one.id, name: one.name, polygon: one.polygon, color: one.isActive ? '#3b82f6' : '#94a3b8' })),
    [zones, zone]
  )
  const marks = useMemo<MapMark[]>(() => restaurants.map((r) => ({ id: r.id, name: r.name, location: r.location })), [restaurants])
  const fitTo = zone?.polygon ?? [...others.flatMap((one) => one.polygon), ...marks.map((mark) => mark.location)]

  const drawCircle = (place: ZonePoint | undefined, radius: string) => {
    setCentre(place)
    setKm(radius)
    set({ polygon: place && isRadius(radius) ? circlePolygon(place, Number(radius)) : [] })
  }
  const clear = () => {
    setCentre(undefined)
    setTextProblem('')
    set({ polygon: [] })
  }
  const toggleDrawing = () => {
    if (!isDrawing) clear()
    setIsDrawing(!isDrawing)
  }
  const typed = (value: string) => {
    const read = fromText(value)
    setTextProblem(read.problem)
    if (!read.problem) set({ polygon: read.points })
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (problem) return
    await run(async () => {
      await api(`/zones${zone ? `/${zone.id}` : ''}`, zoneSchema, { method: zone ? 'PUT' : 'POST', body: form })
      await onSaved()
    })
  }

  return (
    <form onSubmit={(e) => void submit(e)} className="space-y-6">
      <ZoneHeader
        title={zone ? 'Edit Zone' : 'Add New Zone'}
        note={zone ? 'Change the details or the boundary of this delivery zone' : 'Create a delivery zone on the map'}
        onBack={onClose}
      />
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <div className="space-y-6">
          <section className={`${zoneCard} space-y-4 p-6`}>
            <h3 className="text-lg font-semibold text-slate-900">Zone Details</h3>
            <Field label="Zone name *">
              <input required maxLength={80} placeholder="Enter zone name" value={form.name} onChange={(e) => set({ name: e.target.value })} className={zoneInput} />
            </Field>
            <Field label="City *">
              <input required maxLength={80} placeholder="Enter city" list={cityList} value={form.city} onChange={(e) => set({ city: e.target.value })} className={zoneInput} />
              <datalist id={cityList}>
                {cities.map((city) => (
                  <option key={city} value={city} />
                ))}
              </datalist>
            </Field>
            <Field label="Notes" note="For staff only.">
              <input maxLength={500} value={form.notes} onChange={(e) => set({ notes: e.target.value })} className={zoneInput} />
            </Field>
            <div className="flex items-center gap-3 text-sm text-slate-700">
              <Switch label="Zone is active" on={form.isActive} onChange={(isActive) => set({ isActive })} /> {form.isActive ? 'Active' : 'Inactive'}
            </div>
          </section>
          <section className={`${zoneCard} space-y-4 p-6`}>
            <div>
              <h3 className="text-lg font-semibold text-slate-900">Zone Shape</h3>
              <p className="mt-1 text-sm text-slate-600">Draw the boundary corner by corner, or a circle around one centre.</p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              {shapes.map(({ value, title, icon: Icon }) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={value === shape}
                  onClick={() => {
                    if (value === shape) return
                    clear()
                    setIsDrawing(false)
                    setShape(value)
                  }}
                  className={`flex items-center justify-center gap-2 rounded-lg border px-4 py-2.5 text-sm font-medium ${value === shape ? 'border-blue-600 bg-blue-50 text-blue-700' : 'border-slate-300 text-slate-600 hover:bg-slate-50'}`}
                >
                  <Icon className="size-4" /> {title}
                </button>
              ))}
            </div>
            {isCircle && !!mapKey && (
              <div className="flex flex-wrap items-end gap-2">
                <Field label="Radius (km)">
                  <input type="number" min={0.1} max={100} step={0.1} value={km} onChange={(e) => drawCircle(centre, e.target.value)} className={`${zoneInput} w-32`} />
                </Field>
                {radiusChoices.map((choice) => (
                  <button
                    key={choice}
                    type="button"
                    aria-pressed={Number(km) === choice}
                    onClick={() => drawCircle(centre, String(choice))}
                    className={`mb-1 rounded-full border px-3 py-1.5 text-xs font-semibold ${Number(km) === choice ? 'border-blue-600 bg-blue-600 text-white' : 'border-slate-300 text-slate-600 hover:bg-slate-50'}`}
                  >
                    {choice} km
                  </button>
                ))}
              </div>
            )}
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">
              <p className="mb-2 flex items-center gap-2 font-semibold text-slate-800">
                <LocateFixed className="size-4" /> Center from the boundary
              </p>
              {middle ? (
                <div className="space-y-1">
                  <p>Lat: <span className="font-medium text-slate-900">{middle.latitude.toFixed(6)}</span></p>
                  <p>Lng: <span className="font-medium text-slate-900">{middle.longitude.toFixed(6)}</span></p>
                  <p>Area: <span className="font-medium text-slate-900">{areaOf(form.polygon)}</span></p>
                </div>
              ) : (
                <p>Draw the zone to calculate the center.</p>
              )}
            </div>
            <p className="rounded-lg border border-emerald-100 bg-emerald-50 p-3 text-sm text-emerald-800">
              Customers see restaurants only when they are inside an active zone.
            </p>
          </section>
        </div>
        <section className={`${zoneCard} space-y-4 p-6`}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-lg font-semibold text-slate-900">Draw Zone on Map</h3>
            {!!mapKey && (
              <div className="flex gap-2">
                {!isCircle && (
                  <button type="button" onClick={toggleDrawing} className={`${zoneButton} ${isDrawing ? 'bg-red-600 hover:bg-red-700' : 'bg-blue-600 hover:bg-blue-700'}`}>
                    <Shapes className="size-4" /> {isDrawing ? 'Finish Drawing' : 'Start Drawing'}
                  </button>
                )}
                {form.polygon.length > 0 && (
                  <button type="button" onClick={clear} className={`${zoneButton} bg-slate-600 hover:bg-slate-700`}>
                    <X className="size-4" /> Clear
                  </button>
                )}
              </div>
            )}
          </div>
          {mapKey === undefined && <p className="flex h-[600px] items-center justify-center rounded-lg bg-slate-100 text-slate-600">Loading map...</p>}
          {!!mapKey && (
            <>
              {(isDrawing || isCircle) && (
                <p className="rounded border border-blue-100 bg-blue-50 p-3 text-sm text-slate-600">
                  {isCircle
                    ? centre ? 'Circle placed. Click another place to move it.' : 'Click on the map to place the centre of the circle.'
                    : <>Click on the map to add corners (at least {ZONE_MIN_POINTS}), then click <b>Finish Drawing</b>.</>}
                </p>
              )}
              <GoogleZoneMap
                mapKey={mapKey}
                onFail={toFreeMap}
                hasSearch
                zones={others}
                marks={marks}
                fitTo={fitTo}
                draft={{
                  points: form.polygon,
                  hasDots: isDrawing,
                  onEdit: isDrawing || isCircle ? undefined : (polygon) => set({ polygon }),
                  onClick: isCircle
                    ? (place) => drawCircle(place, km)
                    : isDrawing
                      ? (place) => setForm((now) => (now.polygon.length < ZONE_MAX_POINTS ? { ...now, polygon: [...now.polygon, place] } : now))
                      : undefined,
                }}
              />
              {form.polygon.length > 0 && !isCircle && (
                <p className="text-xs text-slate-600">
                  Points drawn: <strong>{form.polygon.length}</strong>
                  {!isDrawing && '. Drag a corner to move it, drag the small dot on an edge to add one, right-click a corner to remove it.'}
                </p>
              )}
              {!isCircle && !isDrawing && (
                <details className="text-sm text-slate-600">
                  <summary className="cursor-pointer font-medium">Type or paste corners</summary>
                  <textarea
                    key={toText(form.polygon)}
                    rows={5}
                    spellCheck={false}
                    aria-label="Corners as text"
                    placeholder={'22.719600, 75.857700\n22.731200, 75.882400\n22.705900, 75.889100'}
                    defaultValue={toText(form.polygon)}
                    onBlur={(e) => typed(e.target.value)}
                    className={`${box} mt-2 font-mono text-xs`}
                  />
                  {textProblem && <p className="text-xs text-rose-700">{textProblem}</p>}
                </details>
              )}
            </>
          )}
          {/* The free map, when no Google key is saved or Google refuses it. */}
          {mapKey === null &&
            (isCircle ? (
              <CircleEditor polygon={form.polygon} onChange={(polygon) => set({ polygon })} {...inside} />
            ) : (
              <ZoneEditor points={form.polygon} onChange={(polygon) => set({ polygon })} {...inside} />
            ))}
        </section>
      </div>
      <div className="flex flex-wrap items-center justify-end gap-3">
        <div className="min-w-0 flex-1 text-sm text-slate-500">{error ? <ActionError error={error} /> : problem}</div>
        <button type="button" onClick={onClose} className="rounded-lg border border-slate-300 bg-white px-6 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
          Cancel
        </button>
        <button type="submit" disabled={busy || !!problem} className={`${zoneButton} bg-blue-600 px-6 hover:bg-blue-700`}>
          <Save className="size-4" /> {busy ? 'Saving…' : zone ? 'Update Zone' : 'Save Zone'}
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
        {centre ? 'Circle placed. Click another place to move it.' : 'Click the map to place the centre of the circle.'}
      </p>
      <Plot
        plot={plot}
        label="Map of the circle"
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
