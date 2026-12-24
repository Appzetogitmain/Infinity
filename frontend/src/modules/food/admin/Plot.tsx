import { useMemo, useState, type PointerEvent, type ReactNode } from 'react'
import { polygonCentre, type ZonePoint } from '@shared/contracts/food/zones'
import { smallButton } from './parts'

/*
 * A plain drawing of places, without a map behind it: no map package is installed. Places are
 * laid out by their coordinates, north up, so shapes and distances look as they do on a map.
 */

const WIDTH = 800
const HEIGHT = 500
const KM_PER_DEGREE = 111.32

/** What is shown: the place in the middle and how many degrees of latitude fit from top to bottom. */
type View = { centre: ZonePoint; span: number }

/** Shown when there is nothing to fit to yet. */
const INDIA: View = { centre: { latitude: 22.5, longitude: 79 }, span: 30 }
/** About 200 metres and about half the earth. */
const SPAN = { min: 0.002, max: 90 }

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max)
/** A degree of longitude is shorter than a degree of latitude away from the equator. */
const narrowing = (latitude: number) => Math.max(0.05, Math.cos((latitude * Math.PI) / 180))

/** The view that shows all the places with some room around them. */
function fitView(places: ZonePoint[]): View {
  if (!places.length) return INDIA
  let [south, north, west, east] = [90, -90, 180, -180]
  for (const { latitude, longitude } of places) {
    south = Math.min(south, latitude)
    north = Math.max(north, latitude)
    west = Math.min(west, longitude)
    east = Math.max(east, longitude)
  }
  const centre = { latitude: (south + north) / 2, longitude: (west + east) / 2 }
  const across = (east - west) * narrowing(centre.latitude) * (HEIGHT / WIDTH)
  // One place alone still gets about 2 km around it.
  return { centre, span: clamp(Math.max(north - south, across, 0.016) * 1.25, SPAN.min, SPAN.max) }
}

const barLengthsKm = [500, 200, 100, 50, 20, 10, 5, 2, 1, 0.5, 0.2, 0.1, 0.05]

/**
 * Where places go on the drawing. It follows `fitTo` until the admin zooms or moves; "Fit" lets
 * it follow again. `fitTo` must be the same array between renders while the places are the same.
 */
export function usePlot(fitTo: ZonePoint[]) {
  const [chosen, setChosen] = useState<View>()
  const fitted = useMemo(() => fitView(fitTo), [fitTo])
  const view = chosen ?? fitted
  const perDegree = HEIGHT / view.span
  const narrow = narrowing(view.centre.latitude)

  return {
    toXY: ({ latitude, longitude }: ZonePoint) => ({
      x: WIDTH / 2 + (longitude - view.centre.longitude) * narrow * perDegree,
      y: HEIGHT / 2 - (latitude - view.centre.latitude) * perDegree,
    }),
    /** The place under a spot of the drawing, to about 10 cm. */
    toPlace: (x: number, y: number): ZonePoint => ({
      latitude: Number(clamp(view.centre.latitude - (y - HEIGHT / 2) / perDegree, -90, 90).toFixed(6)),
      longitude: Number(clamp(view.centre.longitude + (x - WIDTH / 2) / (narrow * perDegree), -180, 180).toFixed(6)),
    }),
    kmPerUnit: KM_PER_DEGREE / perDegree,
    zoom: (factor: number) => setChosen({ centre: view.centre, span: clamp(view.span * factor, SPAN.min, SPAN.max) }),
    /** Moves by a share of what is shown: (1, 0) is one full width to the east. */
    move: (east: number, north: number) =>
      setChosen({
        span: view.span,
        centre: {
          latitude: clamp(view.centre.latitude + north * view.span, -85, 85),
          longitude: clamp(view.centre.longitude + (east * view.span * (WIDTH / HEIGHT)) / narrow, -180, 180),
        },
      }),
    fit: () => setChosen(undefined),
  }
}
export type PlotState = ReturnType<typeof usePlot>

/** The place under the pointer. The handler must be on the drawing itself. */
export function placeUnder(event: PointerEvent<SVGSVGElement>, plot: PlotState) {
  const matrix = event.currentTarget.getScreenCTM()
  if (!matrix) return undefined
  const spot = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse())
  return plot.toPlace(spot.x, spot.y)
}

type Handlers = Partial<Record<'onPointerDown' | 'onPointerMove' | 'onPointerUp' | 'onPointerCancel', (event: PointerEvent<SVGSVGElement>) => void>>

/** The drawing with its zoom buttons and a bar that shows the scale. */
export function Plot({
  plot,
  label,
  onFit = plot.fit,
  isEditable = false,
  children,
  ...handlers
}: { plot: PlotState; label: string; onFit?: () => void; isEditable?: boolean; children: ReactNode } & Handlers) {
  const barKm = barLengthsKm.find((km) => km / plot.kmPerUnit <= 160) ?? 0.05
  const barUnits = barKm / plot.kmPerUnit
  const moves: [label: string, sign: string, east: number, north: number][] = [
    ['Move west', '←', -0.25, 0],
    ['Move north', '↑', 0, 0.25],
    ['Move south', '↓', 0, -0.25],
    ['Move east', '→', 0.25, 0],
  ]
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={smallButton} onClick={() => plot.zoom(0.6)}>
          Zoom in
        </button>
        <button type="button" className={smallButton} onClick={() => plot.zoom(1 / 0.6)}>
          Zoom out
        </button>
        {moves.map(([name, sign, east, north]) => (
          <button key={name} type="button" aria-label={name} title={name} className={smallButton} onClick={() => plot.move(east, north)}>
            {sign}
          </button>
        ))}
        <button type="button" className={smallButton} onClick={onFit}>
          Fit all
        </button>
        <span className="text-xs text-neutral-500">North is up. This is a plain drawing, not a street map.</span>
      </div>
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        role="img"
        aria-label={label}
        className={`w-full touch-none rounded-xl border border-slate-200 bg-slate-50 select-none ${isEditable ? 'cursor-crosshair' : ''}`}
        {...handlers}
      >
        {children}
        <g className="pointer-events-none">
          <path
            d={`M20 ${HEIGHT - 26}v6h${barUnits}v-6`}
            className="fill-none stroke-neutral-500"
            strokeWidth={1.5}
          />
          <text x={20 + barUnits / 2} y={HEIGHT - 28} textAnchor="middle" className="fill-neutral-600 text-[11px]">
            {barKm >= 1 ? `${barKm} km` : `${barKm * 1000} m`}
          </text>
        </g>
      </svg>
    </div>
  )
}

const shapes = {
  /** A zone that serves customers. */
  active: 'fill-emerald-500/15 stroke-emerald-600',
  /** A zone that is switched off. */
  inactive: 'fill-neutral-400/10 stroke-neutral-400',
  /** The zone being drawn. */
  draft: 'fill-amber-400/25 stroke-amber-600',
}
type Shape = keyof typeof shapes

/** A zone: its filled outline and its name in the middle. */
export function ZoneShape({ plot, name, polygon, shape }: { plot: PlotState; name: string; polygon: ZonePoint[]; shape: Shape }) {
  const centre = polygonCentre(polygon)
  if (!centre) return null
  const corners = polygon.map(plot.toXY)
  const middle = plot.toXY(centre)
  return (
    <g className="pointer-events-none">
      <polygon
        points={corners.map(({ x, y }) => `${x},${y}`).join(' ')}
        className={shapes[shape]}
        strokeWidth={2}
        strokeLinejoin="round"
        strokeDasharray={shape === 'inactive' ? '6 4' : undefined}
      />
      {name && (
        <text x={middle.x} y={middle.y} textAnchor="middle" className="fill-neutral-700 text-[12px] font-semibold">
          {name}
        </text>
      )}
    </g>
  )
}

/** A restaurant: a dark square. Its name shows when the pointer rests on it. */
export function RestaurantMark({ plot, place, name }: { plot: PlotState; place: ZonePoint; name: string }) {
  const { x, y } = plot.toXY(place)
  return (
    <rect x={x - 4} y={y - 4} width={8} height={8} rx={1.5} className="fill-neutral-800 stroke-white" strokeWidth={1}>
      <title>{name}</title>
    </rect>
  )
}

/** The one place that is being chosen. */
export function PlaceMark({ plot, place }: { plot: PlotState; place: ZonePoint }) {
  const { x, y } = plot.toXY(place)
  return (
    <g className="pointer-events-none">
      <circle cx={x} cy={y} r={14} className="fill-blue-600/20" />
      <circle cx={x} cy={y} r={7} className="fill-blue-600 stroke-white" strokeWidth={2} />
    </g>
  )
}

/** A delivery partner: a round mark, amber while they carry an order. */
export function DriverMark({
  plot,
  place,
  name,
  isBusy,
  isChosen,
  onChoose,
}: {
  plot: PlotState
  place: ZonePoint
  name: string
  isBusy: boolean
  isChosen: boolean
  onChoose: () => void
}) {
  const { x, y } = plot.toXY(place)
  return (
    <g className="cursor-pointer" onClick={onChoose}>
      <title>{name}</title>
      {isChosen && <circle cx={x} cy={y} r={15} className="fill-none stroke-neutral-900" strokeWidth={2} />}
      <circle cx={x} cy={y} r={8} className={`stroke-white ${isBusy ? 'fill-amber-500' : 'fill-emerald-600'}`} strokeWidth={2} />
      {isChosen && (
        <text x={x} y={y - 20} textAnchor="middle" className="fill-neutral-900 text-[12px] font-semibold">
          {name}
        </text>
      )}
    </g>
  )
}

const samples = {
  active: <rect x={2} y={4} width={16} height={12} rx={2} className={shapes.active} strokeWidth={2} />,
  inactive: <rect x={2} y={4} width={16} height={12} rx={2} className={shapes.inactive} strokeWidth={2} strokeDasharray="4 3" />,
  draft: <rect x={2} y={4} width={16} height={12} rx={2} className={shapes.draft} strokeWidth={2} />,
  restaurant: <rect x={6} y={6} width={8} height={8} rx={1.5} className="fill-neutral-800" />,
  free: <circle cx={10} cy={10} r={6} className="fill-emerald-600" />,
  busy: <circle cx={10} cy={10} r={6} className="fill-amber-500" />,
  corner: <circle cx={10} cy={10} r={5} className="fill-white stroke-amber-600" strokeWidth={2} />,
  place: <circle cx={10} cy={10} r={6} className="fill-blue-600" />,
} satisfies Record<string, ReactNode>

/** What each mark means. */
export function Legend({ items }: { items: [sample: keyof typeof samples, label: string][] }) {
  return (
    <ul className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-neutral-600">
      {items.map(([sample, label]) => (
        <li key={label} className="flex items-center gap-1.5">
          <svg viewBox="0 0 20 20" aria-hidden className="size-4">
            {samples[sample]}
          </svg>
          {label}
        </li>
      ))}
    </ul>
  )
}
