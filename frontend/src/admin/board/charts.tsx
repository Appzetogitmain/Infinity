import { useId, useState } from 'react'
import { labelEvery, PAD, scaleTop, useWidth } from './columns'

/* The charts of a dashboard. Every module may use them: columns with a track, a smooth line and a ring. Drawn by hand. */

export const ink = { red: '#ef4444', blue: '#3b82f6', amber: '#c98500', green: '#16a34a' }

/** The box that opens on a label, on the side of it that has room. */
const tip = (x: number, width: number, isLeft: boolean) => (isLeft ? { left: x + 12 } : { right: width - x + 12 })
const tipLook = 'pointer-events-none absolute top-0 z-10 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs whitespace-nowrap shadow-lg'

/* ---------- Columns ---------- */

/**
 * One column for each label, the best one red, with an optional second value behind it as a wider dark track with a line
 * at its top. Without one, the track is the empty room of the column.
 */
export function TrackBars({ labels, name, values, behind, detail, format, height = 250 }: {
  labels: string[]
  name: string
  values: number[]
  behind?: { name: string; values: number[] }
  detail?: (index: number) => string
  format: (value: number) => string
  height?: number
}) {
  const { ref, width } = useWidth()
  const [at, setAt] = useState<number>()
  const highest = Math.max(0, ...values)
  const top = scaleTop(Math.max(highest, ...(behind?.values ?? [])))
  const slot = Math.max(0, width - PAD.left - PAD.right) / labels.length
  const base = height - PAD.bottom
  const x = (index: number) => PAD.left + slot * (index + 0.5)
  const y = (value: number) => base - (value / top) * (base - PAD.top)
  const bar = Math.min(18, slot * 0.5)
  const wide = Math.min(bar + 8, slot - 2)
  const shown = at ?? (highest > 0 ? values.indexOf(highest) : -1)
  const every = labelEvery(labels, slot)

  return (
    <div ref={ref} className="relative" style={{ height }}>
      {width > 100 && (
        <svg width={width} height={height} role="group" aria-label={name}>
          {[0, 1, 2, 3, 4].map((step) => (
            <g key={step}>
              <path d={`M${PAD.left} ${y((top / 4) * step)}H${width - PAD.right}`} style={{ stroke: 'var(--chart-grid)' }} strokeDasharray="3 5" />
              <text x={PAD.left - 10} y={y((top / 4) * step) + 4} textAnchor="end" className="fill-slate-400 text-[11px]">
                {format((top / 4) * step)}
              </text>
            </g>
          ))}
          {labels.map((label, i) => {
            const value = values[i] ?? 0
            const back = behind ? (behind.values[i] ?? 0) : top
            return (
              <g key={label}>
                {back > 0 && <rect x={x(i) - wide / 2} y={y(back)} width={wide} height={base - y(back)} rx={3} style={{ fill: 'var(--chart-track)' }} opacity={behind ? 1 : 0.7} />}
                {value > 0 && <rect x={x(i) - bar / 2} y={y(value)} width={bar} height={base - y(value)} rx={3} style={{ fill: i === shown ? ink.red : 'var(--chart-bar)' }} />}
                {behind && back > 0 && <rect x={x(i) - wide / 2} y={y(back) - 1} width={wide} height={2} style={{ fill: 'var(--chart-mark)' }} />}
                {(labels.length - 1 - i) % every === 0 && (
                  <text x={x(i)} y={height - 8} textAnchor="middle" className={`text-[11px] ${i === shown ? 'fill-slate-900' : 'fill-slate-400'}`}>
                    {label}
                  </text>
                )}
              </g>
            )
          })}
          {/* The value of the red column, with a small arrow down to it. */}
          {shown >= 0 && (values[shown] ?? 0) > 0 && (
            <g>
              <text x={x(shown)} y={y(Math.max(values[shown]!, behind?.values[shown] ?? 0)) - 11} textAnchor="middle" className="fill-slate-900 text-[11px] font-semibold">
                {format(values[shown]!)}
              </text>
              <path d={`M${x(shown) - 4} ${y(Math.max(values[shown]!, behind?.values[shown] ?? 0)) - 8}h8l-4 5z`} fill={ink.red} />
            </g>
          )}
          {labels.map((label, i) => (
            <rect
              key={label}
              x={PAD.left + slot * i}
              y={0}
              width={slot}
              height={height}
              fill="transparent"
              tabIndex={0}
              role="img"
              aria-label={`${label}: ${name} ${format(values[i] ?? 0)}${behind ? `, ${behind.name} ${format(behind.values[i] ?? 0)}` : ''}`}
              className="outline-none"
              onPointerEnter={() => setAt(i)}
              onPointerLeave={() => setAt(undefined)}
              onFocus={() => setAt(i)}
              onBlur={() => setAt(undefined)}
            />
          ))}
        </svg>
      )}
      {at !== undefined && at < labels.length && (
        <div className={tipLook} style={tip(x(at), width, at < labels.length / 2)}>
          <p className="mb-1 text-slate-500">{labels[at]}</p>
          <p className="font-semibold text-slate-900">
            {format(values[at] ?? 0)} <span className="font-normal text-slate-500">{name}</span>
          </p>
          {behind && (
            <p className="font-semibold text-slate-900">
              {format(behind.values[at] ?? 0)} <span className="font-normal text-slate-500">{behind.name}</span>
            </p>
          )}
          {detail && <p className="mt-1 text-slate-500">{detail(at)}</p>}
        </div>
      )}
    </div>
  )
}

/* ---------- The smooth line ---------- */

/** A smooth curve through the points that never goes above or below the two it is between, so no value is made up. */
function curve(points: [number, number][]) {
  if (points.length < 2) return ''
  const slopes = points.slice(1).map(([x, y], i) => (y - points[i]![1]) / (x - points[i]![0]))
  const tangent = points.map((_, i) => {
    const a = slopes[i - 1]
    const b = slopes[i]
    if (a === undefined) return b!
    if (b === undefined) return a
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b)
  })
  return points.slice(1).reduce((path, [x, y], i) => {
    const [fromX, fromY] = points[i]!
    const third = (x - fromX) / 3
    return `${path}C${fromX + third} ${fromY + tangent[i]! * third} ${x - third} ${y - tangent[i + 1]! * third} ${x} ${y}`
  }, `M${points[0]![0]} ${points[0]![1]}`)
}

/**
 * A line over time with its area filled. One dot with a box stands on the point that is looked at, else on the chosen
 * one. With `loss`, what is under zero is red.
 */
export function SmoothArea({ labels, names, values, name, color, format, exact = format, detail, picked, onPick, loss, height = 250 }: {
  labels: string[]
  /** The whole name of each point, for screen readers. */
  names?: string[]
  values: number[]
  /** What a value is, or a function that says it for this value, such as "Loss". */
  name: string | ((value: number) => string)
  color: string
  format: (value: number) => string
  exact?: (value: number) => string
  detail?: (index: number) => string
  picked?: number
  onPick?: (index: number) => void
  loss?: boolean
  height?: number
}) {
  const id = useId()
  const { ref, width } = useWidth()
  const [at, setAt] = useState<number>()
  const highest = Math.max(0, ...values)
  const lowest = Math.min(0, ...values)
  const step = scaleTop(highest - lowest) / 4
  const top = Math.max(step, Math.ceil(highest / step) * step)
  const bottom = Math.floor(lowest / step) * step
  /** The last label stands under the last point, so it needs room at the right. */
  const room = Math.max(0, width - PAD.left - 24)
  const slot = room / Math.max(1, values.length - 1)
  const x = (index: number) => PAD.left + 4 + slot * index
  const y = (value: number) => PAD.top + ((top - value) / (top - bottom)) * (height - PAD.top - PAD.bottom)
  const line = curve(values.map((value, i) => [x(i), y(value)]))
  const zero = (y(0) - PAD.top) / (height - PAD.top - PAD.bottom)
  const under = loss && lowest < 0 ? ink.red : color
  const shown = at ?? (picked !== undefined && picked >= 0 ? picked : values.indexOf(highest))
  const value = values[shown]
  const inkOf = (one: number) => (one < 0 ? under : color)
  const nameOf = (one: number) => (typeof name === 'string' ? name : name(one))
  const every = labelEvery(labels, slot)

  return (
    <div ref={ref} className="relative" style={{ height }}>
      {width > 100 && (
        <svg width={width} height={height} role="group" aria-label={typeof name === 'string' ? name : 'Profit and loss'}>
          <defs>
            <linearGradient id={`${id}-line`} gradientUnits="userSpaceOnUse" x1="0" x2="0" y1={PAD.top} y2={height - PAD.bottom}>
              <stop offset={zero} stopColor={color} />
              <stop offset={zero} stopColor={under} />
            </linearGradient>
            <linearGradient id={`${id}-fill`} gradientUnits="userSpaceOnUse" x1="0" x2="0" y1={PAD.top} y2={height - PAD.bottom}>
              <stop offset="0" stopColor={color} stopOpacity={0.45} />
              <stop offset={zero} stopColor={color} stopOpacity={0.04} />
              <stop offset={zero} stopColor={under} stopOpacity={0.04} />
              <stop offset="1" stopColor={under} stopOpacity={0.45} />
            </linearGradient>
          </defs>
          {Array.from({ length: Math.round((top - bottom) / step) + 1 }, (_, i) => bottom + step * i).map((tick) => (
            <g key={tick}>
              <path d={`M${PAD.left} ${y(tick)}H${width - PAD.right}`} style={{ stroke: tick ? 'var(--chart-grid)' : 'var(--chart-axis)' }} strokeDasharray={tick ? '3 5' : undefined} />
              <text x={PAD.left - 10} y={y(tick) + 4} textAnchor="end" className="fill-slate-400 text-[11px]">
                {format(tick)}
              </text>
            </g>
          ))}
          {line && <path d={`${line}V${y(0)}H${x(0)}Z`} fill={`url(#${id}-fill)`} />}
          {line && <path d={line} fill="none" stroke={`url(#${id}-line)`} strokeWidth={2} />}
          {value !== undefined && values.some(Boolean) && (
            <g>
              <path d={`M${x(shown)} ${y(value)}V${y(0)}`} stroke={inkOf(value)} strokeDasharray="3 3" />
              <circle cx={x(shown)} cy={y(value)} r={5} fill={inkOf(value)} style={{ stroke: 'var(--chart-dot)' }} strokeWidth={2} />
            </g>
          )}
          {labels.map((label, i) => (
            <g key={label}>
              {(labels.length - 1 - i) % every === 0 && (
                <text x={x(i)} y={height - 8} textAnchor="middle" className="fill-slate-400 text-[11px]">
                  {label}
                </text>
              )}
              <rect
                x={x(i) - slot / 2}
                y={0}
                width={slot || room}
                height={height}
                fill="transparent"
                tabIndex={0}
                role={onPick ? 'button' : 'img'}
                aria-pressed={onPick ? i === picked : undefined}
                aria-label={`${names?.[i] ?? label}: ${nameOf(values[i] ?? 0)} ${exact(Math.abs(values[i] ?? 0))}`}
                className={`outline-none ${onPick ? 'cursor-pointer' : ''}`}
                onClick={() => onPick?.(i)}
                onKeyDown={(event) => onPick && (event.key === 'Enter' || event.key === ' ') && (event.preventDefault(), onPick(i))}
                onPointerEnter={() => setAt(i)}
                onPointerLeave={() => setAt(undefined)}
                onFocus={() => setAt(i)}
                onBlur={() => setAt(undefined)}
              />
            </g>
          ))}
        </svg>
      )}
      {width > 100 && value !== undefined && values.some(Boolean) && (
        <div
          className="pointer-events-none absolute z-10 rounded-lg px-3 py-1.5 text-center text-xs whitespace-nowrap shadow-lg"
          style={{
            background: value < 0 ? '#b4232b' : color === ink.green ? '#15803d' : color === ink.red ? '#dc2626' : '#2563eb',
            color: '#fff',
            left: Math.min(Math.max(x(shown), 60), width - 60),
            top: Math.max(0, y(value) - (detail && at !== undefined ? 66 : 52)),
            transform: 'translateX(-50%)',
          }}
        >
          <p className="opacity-90">
            {nameOf(value)} · {labels[shown]}
          </p>
          <p className="font-semibold">{exact(Math.abs(value))}</p>
          {detail && at !== undefined && <p className="opacity-90">{detail(shown)}</p>}
        </div>
      )}
    </div>
  )
}

/* ---------- The ring ---------- */

export type Slice = { label: string; value: number; color: string }

/** Parts of a whole, with the total in the middle. Point at a part, or at its name, to see that one there. */
export function Donut({ parts, title }: { parts: Slice[]; title: string }) {
  const [at, setAt] = useState<number>()
  const total = parts.reduce((sum, part) => sum + part.value, 0)
  const radius = 78
  const around = 2 * Math.PI * radius
  const drawn = parts.filter((part) => part.value > 0).length
  const chosen = at === undefined ? undefined : parts[at]
  const whole = (value: number) => value.toLocaleString('en-IN')

  return (
    <div className="flex flex-col items-center gap-4">
      <ul className="flex flex-wrap justify-center gap-x-4 gap-y-1.5 text-xs text-slate-600">
        {parts.map((part, i) => (
          <li key={part.label}>
            <button type="button" onPointerEnter={() => setAt(i)} onPointerLeave={() => setAt(undefined)} onFocus={() => setAt(i)} onBlur={() => setAt(undefined)} className="flex items-center gap-1.5">
              <span className="size-2.5 rounded-full" style={{ background: part.color }} />
              {part.label} <span className="font-semibold text-slate-900">{whole(part.value)}</span>
            </button>
          </li>
        ))}
      </ul>
      <div className="relative w-full max-w-52">
        <svg viewBox="0 0 200 200" className="w-full" role="img" aria-label={`${title}: ${parts.map((part) => `${part.label} ${part.value}`).join(', ')}`}>
          <circle cx={100} cy={100} r={radius} fill="none" style={{ stroke: 'var(--chart-track)' }} strokeWidth={24} />
          {parts.map((part, i) => {
            const length = total ? (part.value / total) * around : 0
            const before = total ? (parts.slice(0, i).reduce((sum, one) => sum + one.value, 0) / total) * around : 0
            return length ? (
              <circle
                key={part.label}
                cx={100}
                cy={100}
                r={radius}
                fill="none"
                style={{ stroke: part.color }}
                strokeWidth={at === i ? 30 : 24}
                strokeDasharray={`${Math.max(1, length - (drawn > 1 ? 3 : 0))} ${around}`}
                strokeDashoffset={-before}
                transform="rotate(-90 100 100)"
                onPointerEnter={() => setAt(i)}
                onPointerLeave={() => setAt(undefined)}
              />
            ) : null
          })}
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-xs text-slate-500">{chosen?.label ?? title}</span>
          <span className="text-2xl font-bold text-slate-900">{whole(chosen?.value ?? total)}</span>
          {chosen && total > 0 && <span className="text-xs text-slate-500">{Math.round((chosen.value / total) * 100)}%</span>}
        </div>
      </div>
    </div>
  )
}
