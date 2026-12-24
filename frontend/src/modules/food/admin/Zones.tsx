import { useId, useMemo, useState, type FormEvent, type PointerEvent } from 'react'
import { z } from 'zod'
import { ownedRestaurantSchema, type OwnedRestaurantDto } from '@shared/contracts/food'
import {
  polygonAreaKm2, polygonProblem, ZONE_MAX_POINTS, zoneSchema, type ZoneDto, type ZoneInput, type ZonePoint,
} from '@shared/contracts/food/zones'
import { Switch } from '@shared/web-ui'
import { Section } from '../../../admin/ui'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { ActionError, api, button, control, DataTable, Field, smallButton, Two, useAction } from './parts'
import { Legend, placeUnder, Plot, RestaurantMark, usePlot, ZoneShape } from './Plot'

const zonesSchema = z.array(zoneSchema)
const restaurantsSchema = z.array(ownedRestaurantSchema)
const fetchPage = async () => {
  const [zones, restaurants] = await Promise.all([
    api('/zones', zonesSchema),
    api('/restaurants?status=approved', restaurantsSchema),
  ])
  return { zones, restaurants }
}

const empty: ZoneInput = { name: '', city: '', notes: '', isActive: true, polygon: [] }
const area = (points: ZonePoint[]) => `${polygonAreaKm2(points).toLocaleString('en-IN', { maximumFractionDigits: 2 })} km²`

/* ---------- Corners as text ---------- */

const toText = (points: ZonePoint[]) =>
  points.map(({ latitude, longitude }) => `${latitude.toFixed(6)}, ${longitude.toFixed(6)}`).join('\n')

/** One "latitude, longitude" per line. Empty lines are skipped. */
function fromText(text: string): { points: ZonePoint[]; problem: string } {
  const points: ZonePoint[] = []
  for (const [index, line] of text.split('\n').entries()) {
    const parts = line.split(/[\s,;]+/).filter(Boolean)
    if (!parts.length) continue
    const [latitude, longitude] = parts.map(Number)
    const no = (problem: string) => ({ points: [], problem: `Line ${index + 1}: ${problem}` })
    if (parts.length !== 2 || latitude === undefined || longitude === undefined || !Number.isFinite(latitude + longitude)) {
      return no('write "latitude, longitude", such as 22.719600, 75.857700.')
    }
    if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) {
      return no('latitude is between -90 and 90, longitude between -180 and 180.')
    }
    points.push({ latitude, longitude })
  }
  return { points, problem: '' }
}

/* ---------- Drawing ---------- */

const textBox =
  'rounded-lg border border-neutral-300 bg-white px-3 py-2 font-mono text-xs font-normal outline-none focus:border-neutral-500'

/**
 * Draws one zone by its corners. The restaurants are shown so the admin can click around them.
 * The corners can also be typed or pasted; the drawing and the text always say the same.
 */
function ZoneEditor({
  points,
  onChange,
  restaurants,
  zones,
  skipId,
}: {
  points: ZonePoint[]
  onChange: (points: ZonePoint[]) => void
  restaurants: OwnedRestaurantDto[]
  zones: ZoneDto[]
  /** The zone being changed: it is drawn from `points`, not from its saved shape. */
  skipId?: string
}) {
  const [text, setText] = useState(() => toText(points))
  const [chosen, setChosen] = useState<number>()
  const [dragging, setDragging] = useState<number>()
  /** The corners the view was last fitted to. Not every change, or the drawing would move under the pointer. */
  const [fitted, setFitted] = useState(points)
  const others = useMemo(() => zones.filter((zone) => zone.id !== skipId), [zones, skipId])
  const fitTo = useMemo(
    () => [...restaurants.map((restaurant) => restaurant.location), ...others.flatMap((zone) => zone.polygon), ...fitted],
    [restaurants, others, fitted]
  )
  const plot = usePlot(fitTo)
  const textProblem = fromText(text).problem
  const isFull = points.length >= ZONE_MAX_POINTS

  const change = (next: ZonePoint[]) => {
    onChange(next)
    setText(toText(next))
  }
  /** Text that cannot be read yet stays in the box; the drawing keeps the last corners that could. */
  function typed(value: string) {
    setText(value)
    const read = fromText(value)
    if (read.problem) return
    onChange(read.points)
    setFitted(read.points)
    setChosen(undefined)
  }
  const remove = (index: number) => {
    change(points.filter((_, i) => i !== index))
    setChosen(undefined)
  }

  /** On a corner: take hold of it. On the small mark of an edge: a new corner there. Anywhere else: a new last corner. */
  function press(event: PointerEvent<SVGSVGElement>) {
    if (event.button !== 0) return
    const place = placeUnder(event, plot)
    if (!place) return
    const mark = (name: string) => (event.target as Element).closest(`[${name}]`)?.getAttribute(name)
    const corner = mark('data-corner')
    const edge = mark('data-edge')
    let index = Number(corner)
    if (corner == null) {
      if (isFull) return
      index = edge == null ? points.length : Number(edge) + 1
      change([...points.slice(0, index), place, ...points.slice(index)])
    }
    setChosen(index)
    setDragging(index)
    // The corner keeps following the pointer when it leaves the drawing.
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  function drag(event: PointerEvent<SVGSVGElement>) {
    if (dragging === undefined) return
    const place = placeUnder(event, plot)
    if (place) change(points.map((point, index) => (index === dragging ? place : point)))
  }
  const release = () => setDragging(undefined)

  const corners = points.map(plot.toXY)
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_18rem]">
      <div className="space-y-2">
        <Plot
          plot={plot}
          label="Drawing of the zone"
          isEditable
          onFit={() => {
            setFitted(points)
            plot.fit()
          }}
          onPointerDown={press}
          onPointerMove={drag}
          onPointerUp={release}
          onPointerCancel={release}
        >
          {others.map((zone) => (
            <ZoneShape key={zone.id} plot={plot} name={zone.name} polygon={zone.polygon} shape={zone.isActive ? 'active' : 'inactive'} />
          ))}
          {restaurants.map((restaurant) => (
            <RestaurantMark key={restaurant.id} plot={plot} place={restaurant.location} name={restaurant.name} />
          ))}
          <ZoneShape plot={plot} name="" polygon={points} shape="draft" />
          {corners.length >= 3 &&
            !isFull &&
            corners.map((from, index) => {
              const to = corners[(index + 1) % corners.length]!
              return (
                <circle key={index} data-edge={index} cx={(from.x + to.x) / 2} cy={(from.y + to.y) / 2} r={4.5} className="cursor-copy fill-white stroke-amber-600/60" strokeWidth={1.5}>
                  <title>Add a corner here</title>
                </circle>
              )
            })}
          {corners.map(({ x, y }, index) => (
            <g key={index}>
              <circle
                data-corner={index}
                cx={x}
                cy={y}
                r={index === chosen ? 8 : 6.5}
                className={`cursor-move stroke-amber-600 ${index === chosen ? 'fill-amber-600' : 'fill-white'}`}
                strokeWidth={2}
              />
              <text x={x + 10} y={y - 8} className="pointer-events-none fill-neutral-700 text-[11px] font-semibold">
                {index + 1}
              </text>
            </g>
          ))}
        </Plot>
        <Legend
          items={[
            ['draft', 'This zone'],
            ['corner', 'Corner'],
            ['restaurant', 'Approved restaurant'],
            ['active', 'Other zone'],
            ['inactive', 'Other zone, switched off'],
          ]}
        />
        <p className="text-xs text-neutral-500">
          Click the drawing to add a corner. Drag a corner to move it. Click the small mark on an edge to add a corner
          there. The corners are joined in the order of their numbers, and the last joins the first.
        </p>
        {!restaurants.length && !zones.length && (
          <p className="text-xs text-neutral-500">
            No approved restaurant has a place yet, so there is nothing to draw around. Paste the corners as text instead.
          </p>
        )}
      </div>
      <div className="space-y-3">
        <Field label="Corners as text" note='One "latitude, longitude" per line. In Google Maps, right-click a place to copy both.'>
          <textarea
            rows={10}
            spellCheck={false}
            placeholder={'22.719600, 75.857700\n22.731200, 75.882400\n22.705900, 75.889100'}
            value={text}
            onChange={(e) => typed(e.target.value)}
            className={textBox}
          />
        </Field>
        {textProblem && <p className="text-xs text-red-700">{textProblem}</p>}
        <p className="text-xs text-neutral-500">
          {points.length} of {ZONE_MAX_POINTS} corners{points.length >= 3 && ` · ${area(points)}`}
        </p>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={smallButton} disabled={chosen === undefined} onClick={() => chosen !== undefined && remove(chosen)}>
            {chosen === undefined ? 'Remove a corner: click it first' : `Remove corner ${chosen + 1}`}
          </button>
          <button type="button" className={smallButton} disabled={!points.length} onClick={() => remove(points.length - 1)}>
            Remove the last corner
          </button>
          <button type="button" className={smallButton} disabled={!points.length} onClick={() => change([])}>
            Clear
          </button>
        </div>
      </div>
    </div>
  )
}

/* ---------- Page ---------- */

function Zones({ zones, restaurants, reload }: Awaited<ReturnType<typeof fetchPage>> & { reload: () => Promise<void> }) {
  const { run, busy, error } = useAction()
  const [form, setForm] = useState<ZoneInput>(empty)
  /** The zone being changed. Without one, the form adds a new zone. */
  const [editing, setEditing] = useState<string>()
  /** A new number starts the drawing afresh, with its text and view. */
  const [round, setRound] = useState(0)
  const cityList = useId()
  const set = (change: Partial<ZoneInput>) => setForm((now) => ({ ...now, ...change }))
  const start = (zone?: ZoneDto) => {
    setEditing(zone?.id)
    setForm(zone ? { name: zone.name, city: zone.city, notes: zone.notes, isActive: zone.isActive, polygon: zone.polygon } : empty)
    setRound((now) => now + 1)
  }

  const cities = [...new Set([...restaurants, ...zones].map(({ city }) => city).filter(Boolean))].sort()
  const problem = form.polygon.length ? polygonProblem(form.polygon) : 'Draw the zone or paste its corners first.'

  const save = (body: ZoneInput, id?: string) =>
    run(async () => {
      await api(`/zones${id ? `/${id}` : ''}`, zoneSchema, { method: id ? 'PUT' : 'POST', body })
      await reload()
    })
  async function submit(event: FormEvent) {
    event.preventDefault()
    if (await save(form, editing)) start()
  }
  const remove = ({ id, name }: ZoneDto) => {
    if (!window.confirm(`Delete the zone "${name}"? This cannot be undone.`)) return
    void run(async () => {
      await api(`/zones/${id}`, z.null(), { method: 'DELETE' })
      if (editing === id) start()
      await reload()
    })
  }

  const active = zones.filter((zone) => zone.isActive).length
  return (
    <>
      <Section
        title={editing ? 'Change the zone' : 'Add a zone'}
        note={
          active
            ? `A place outside the ${active === 1 ? 'active zone' : `${active} active zones`} is answered as "not served"`
            : 'No zone is active, so every place counts as served. The first active zone limits that to the zones.'
        }
      >
        <form onSubmit={(e) => void submit(e)} className="space-y-5">
          <div className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Name">
              <input required maxLength={80} placeholder="Central" value={form.name} onChange={(e) => set({ name: e.target.value })} className={control} />
            </Field>
            <Field label="City">
              <input required maxLength={80} list={cityList} value={form.city} onChange={(e) => set({ city: e.target.value })} className={control} />
              <datalist id={cityList}>
                {cities.map((city) => (
                  <option key={city} value={city} />
                ))}
              </datalist>
            </Field>
            <Field label="Notes" note="For staff only">
              <input maxLength={500} value={form.notes} onChange={(e) => set({ notes: e.target.value })} className={control} />
            </Field>
            <label className="flex h-10 items-center gap-2 self-end text-sm">
              <input type="checkbox" checked={form.isActive} onChange={(e) => set({ isActive: e.target.checked })} /> Active
            </label>
          </div>
          <ZoneEditor
            key={round}
            points={form.polygon}
            onChange={(polygon) => set({ polygon })}
            restaurants={restaurants}
            zones={zones}
            skipId={editing}
          />
          <div className="flex flex-wrap items-center gap-3">
            <button type="submit" disabled={busy || !!problem} className={button}>
              {editing ? 'Save' : 'Add'}
            </button>
            {editing && (
              <button type="button" className={smallButton} onClick={() => start()}>
                Cancel
              </button>
            )}
            {problem && <p className="text-xs text-neutral-500">{problem}</p>}
          </div>
        </form>
        <ActionError error={error} />
      </Section>
      <DataTable
        columns={['Zone', 'City', 'Points', 'Restaurants inside', 'Drivers inside', 'Active', 'Actions']}
        rows={zones.map((zone) => ({
          key: zone.id,
          search: `${zone.name} ${zone.city} ${zone.notes}`,
          cells: [
            <Two top={zone.name} bottom={zone.notes} />,
            zone.city,
            <Two top={zone.polygon.length} bottom={area(zone.polygon)} />,
            zone.restaurantCount,
            <Two top={zone.driverCount} bottom="Online now" />,
            <Switch
              label={`${zone.name} is active`}
              checked={zone.isActive}
              disabled={busy}
              onChange={(isActive) => {
                const { name, city, notes, polygon } = zone
                if (editing === zone.id) set({ isActive })
                void save({ name, city, notes, polygon, isActive }, zone.id)
              }}
            />,
            <div className="flex gap-2">
              <button
                type="button"
                className={smallButton}
                onClick={() => {
                  start(zone)
                  window.scrollTo({ top: 0, behavior: 'smooth' })
                }}
              >
                Edit
              </button>
              <button type="button" disabled={busy} className={smallButton} onClick={() => remove(zone)}>
                Delete
              </button>
            </div>,
          ],
        }))}
      />
    </>
  )
}

export function DeliveryZonesPage() {
  const state = useLoad(fetchPage)
  return <LoadState {...state}>{(data) => <Zones {...data} reload={state.reload} />}</LoadState>
}
