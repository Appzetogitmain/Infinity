import { useMemo, useState, type PointerEvent } from 'react'
import type { OwnedRestaurantDto } from '@shared/contracts/food'
import { polygonAreaKm2, ZONE_MAX_POINTS, type ZoneDto, type ZonePoint } from '@shared/contracts/food/zones'
import { Field, smallButton } from '../../../admin/look'
import { Legend, placeUnder, Plot, RestaurantMark, usePlot, ZoneShape } from './Plot'

export const areaOf = (points: ZonePoint[]) => `${polygonAreaKm2(points).toLocaleString('en-IN', { maximumFractionDigits: 2 })} km²`

/* ---------- Corners as text ---------- */

export const toText = (points: ZonePoint[]) =>
  points.map(({ latitude, longitude }) => `${latitude.toFixed(6)}, ${longitude.toFixed(6)}`).join('\n')

/** One "latitude, longitude" per line. Empty lines are skipped. */
export function fromText(text: string): { points: ZonePoint[]; problem: string } {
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
  'w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-xs font-normal outline-none focus:border-slate-900'

/**
 * Draws one zone by its corners. The restaurants are shown so the admin can click around them.
 * The corners can also be typed or pasted; the drawing and the text always say the same.
 */
export function ZoneEditor({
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
    <div className="space-y-5">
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
              <text x={x + 10} y={y - 8} className="pointer-events-none fill-slate-700 text-[11px] font-semibold">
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
        <p className="text-xs text-slate-500">
          Click the map to add a corner. Drag a corner to move it. Click the small mark on an edge to add a corner
          there. The corners are joined in the order of their numbers, and the last joins the first.
        </p>
        {!restaurants.length && !zones.length && (
          <p className="text-xs text-slate-500">
            No approved restaurant has a place yet, so there is nothing to draw around. Paste the corners as text instead.
          </p>
        )}
      </div>
      <div className="space-y-3">
        <Field label="Corners as text" note='One "latitude, longitude" per line. In Google Maps, right-click a place to copy both.'>
          <textarea
            rows={6}
            spellCheck={false}
            placeholder={'22.719600, 75.857700\n22.731200, 75.882400\n22.705900, 75.889100'}
            value={text}
            onChange={(e) => typed(e.target.value)}
            className={textBox}
          />
        </Field>
        {textProblem && <p className="text-xs text-rose-700">{textProblem}</p>}
        <p className="text-xs text-slate-500">
          {points.length} of {ZONE_MAX_POINTS} corners{points.length >= 3 && ` · ${areaOf(points)}`}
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
