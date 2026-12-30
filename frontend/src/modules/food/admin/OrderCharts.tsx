import { useEffect, useId, useRef, useState } from 'react'

/* The charts of the Food dashboard, drawn by hand: no chart package is installed. */

const names = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
export const monthName = (month: number) => names[month - 1] ?? ''

/** The width a chart has, so that its text is the same size on every screen. */
function useWidth() {
  const ref = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  useEffect(() => {
    if (!ref.current) return
    const watcher = new ResizeObserver(([entry]) => setWidth(Math.floor(entry!.contentRect.width)))
    watcher.observe(ref.current)
    return () => watcher.disconnect()
  }, [])
  return { ref, width }
}

/** The top of the scale: four equal steps of a round number, so the lines of the grid are easy to read. */
function scaleTop(highest: number) {
  if (highest <= 4) return 4
  const rough = highest / 4
  const unit = 10 ** Math.floor(Math.log10(rough))
  const step = ([1, 2, 2.5, 5, 10].find((n) => n * unit >= rough) ?? 10) * unit
  return Math.ceil(step) * 4
}

/** A line through the points that bends smoothly and never goes past a point, so no value is invented. */
function smooth(points: [number, number][]) {
  return points.reduce((path, [x, y], i) => {
    if (!i) return `M${x} ${y}`
    const [fromX, fromY] = points[i - 1]!
    const half = (x - fromX) / 2
    return `${path}C${fromX + half} ${fromY} ${x - half} ${y} ${x} ${y}`
  }, '')
}

export type Series = { label: string; color: string; values: number[] }

const PAD = { left: 52, right: 12, top: 18, bottom: 28 }

/**
 * One value for each label, as areas or as columns. A series with fewer values than there are labels stops there, as this year does
 * at this month. Point at a label, or tab to it, to read its numbers.
 */
export function TimeChart({
  labels,
  series,
  kind,
  format,
  height: HEIGHT = 260,
}: {
  labels: string[]
  series: Series[]
  kind: 'area' | 'column'
  format: (value: number) => string
  height?: number
}) {
  const { ref, width } = useWidth()
  const [at, setAt] = useState<number>()
  const id = useId()
  const highest = Math.max(0, ...series.flatMap(({ values }) => values))
  const top = scaleTop(highest)
  const slot = Math.max(0, width - PAD.left - PAD.right) / labels.length
  const base = HEIGHT - PAD.bottom
  const x = (index: number) => PAD.left + slot * (index + 0.5)
  const y = (value: number) => base - (value / top) * (base - PAD.top)
  const bar = Math.min(24, slot * 0.55)

  return (
    <div ref={ref} className="relative" style={{ height: HEIGHT }}>
      {width > 0 && (
        <svg width={width} height={HEIGHT} role="group" aria-label={series.map(({ label }) => label).join(' and ')}>
          {[0, 1, 2, 3, 4].map((step) => (
            <g key={step}>
              <path d={`M${PAD.left} ${y((top / 4) * step)}H${width - PAD.right}`} className={step ? 'stroke-slate-100' : 'stroke-slate-300'} />
              <text x={PAD.left - 10} y={y((top / 4) * step) + 4} textAnchor="end" className="fill-slate-400 text-[11px]">
                {format((top / 4) * step)}
              </text>
            </g>
          ))}
          {at !== undefined && kind === 'area' && <path d={`M${x(at)} ${PAD.top}V${base}`} className="stroke-slate-300" />}
          {kind === 'area'
            ? series.map(({ label, color, values }, order) => {
                const points = values.map((value, i): [number, number] => [x(i), y(value)])
                const last = points[points.length - 1]
                if (!last) return null
                return (
                  <g key={label}>
                    <linearGradient id={`${id}${order}`} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0" stopColor={color} stopOpacity={0.22} />
                      <stop offset="1" stopColor={color} stopOpacity={0.02} />
                    </linearGradient>
                    <path d={`${smooth(points)}L${last[0]} ${base}L${x(0)} ${base}Z`} fill={`url(#${id}${order})`} />
                    <path d={smooth(points)} fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" />
                    <circle cx={last[0]} cy={last[1]} r={4} fill={color} className="stroke-white" strokeWidth={2} />
                    {at !== undefined && at < values.length && <circle cx={x(at)} cy={y(values[at]!)} r={5} fill={color} className="stroke-white" strokeWidth={2} />}
                  </g>
                )
              })
            : series[0]?.values.map((value, i) => {
                const tall = base - y(value)
                const round = Math.min(4, tall)
                return tall > 0 ? (
                  <g key={labels[i]} opacity={at === undefined || at === i ? 1 : 0.45}>
                    <path
                      d={`M${x(i) - bar / 2} ${base}v${round - tall}q0 ${-round} ${round} ${-round}h${bar - 2 * round}q${round} 0 ${round} ${round}v${tall - round}z`}
                      fill={series[0]!.color}
                    />
                    {/* Only the best month is named on the chart. The others are read by pointing at them. */}
                    {value === highest && (
                      <text x={x(i)} y={y(value) - 5} textAnchor="middle" className="fill-slate-700 text-[11px] font-medium">
                        {format(value)}
                      </text>
                    )}
                  </g>
                ) : null
              })}
          {labels.map((label, i) => (
            <g key={label}>
              <text x={x(i)} y={HEIGHT - 8} textAnchor="middle" className="fill-slate-400 text-[11px]">
                {slot < 30 ? label.slice(0, 1) : label}
              </text>
              <rect
                x={PAD.left + slot * i}
                y={PAD.top}
                width={slot}
                height={HEIGHT - PAD.top}
                fill="transparent"
                tabIndex={0}
                role="img"
                aria-label={`${label}: ${series.map((one) => `${one.label} ${format(one.values[i] ?? 0)}`).join(', ')}`}
                className="outline-none"
                onPointerEnter={() => setAt(i)}
                onPointerLeave={() => setAt(undefined)}
                onFocus={() => setAt(i)}
                onBlur={() => setAt(undefined)}
              />
            </g>
          ))}
        </svg>
      )}
      {at !== undefined && (
        <div
          className="pointer-events-none absolute top-0 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs whitespace-nowrap shadow-lg"
          style={at < labels.length / 2 ? { left: x(at) + 12 } : { right: width - x(at) + 12 }}
        >
          <p className="mb-1 text-slate-500">{labels[at]}</p>
          {series.map(({ label, color, values }) => (
            <p key={label} className="flex items-center gap-2">
              <span className="h-0.5 w-3" style={{ background: color }} />
              <span className="font-semibold text-slate-900">{format(values[at] ?? 0)}</span>
              <span className="text-slate-500">{label}</span>
            </p>
          ))}
        </div>
      )}
    </div>
  )
}

/** The shape of a row of values, without numbers: for a card. It stretches to the width of the card. */
export function Sparkline({ values, color }: { values: number[]; color: string }) {
  const highest = Math.max(1, ...values)
  const points = values.map((value, i): [number, number] => [values.length > 1 ? (i / (values.length - 1)) * 100 : 50, 30 - (value / highest) * 28])
  const line = smooth(points)
  return (
    <svg viewBox="0 0 100 32" preserveAspectRatio="none" className="h-9 w-full" aria-hidden>
      {points.length > 1 && <path d={`${line}L100 32L0 32Z`} fill={color} opacity={0.1} />}
      <path d={line} fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  )
}

export type Slice = { label: string; value: number; color: string }

/** Parts of a whole as a ring, with the total in the middle. The page lists the parts beside it. */
export function Ring({ slices }: { slices: Slice[] }) {
  const [at, setAt] = useState<string>()
  const total = slices.reduce((sum, { value }) => sum + value, 0)
  const around = 2 * Math.PI * 80
  const parts = slices.map((slice, i) => ({
    ...slice,
    length: total ? (slice.value / total) * around : 0,
    start: total ? (slices.slice(0, i).reduce((sum, { value }) => sum + value, 0) / total) * around : 0,
  }))
  const chosen = slices.find(({ label }) => label === at)
  return (
    <svg viewBox="0 0 200 200" role="img" aria-label={slices.map(({ label, value }) => `${label} ${value}`).join(', ')} className="mx-auto size-48">
      <circle cx={100} cy={100} r={80} fill="none" strokeWidth={20} className="stroke-slate-100" />
      {parts
        .filter(({ value }) => value)
        .map(({ label, value, color, length, start }) => (
          <circle
            key={label}
            cx={100}
            cy={100}
            r={80}
            fill="none"
            stroke={color}
            strokeWidth={at === label ? 26 : 20}
            // A small gap keeps two slices apart; a slice that is the whole ring has none.
            strokeDasharray={`${value === total ? length : Math.max(length - 2, 1)} ${around}`}
            strokeDashoffset={-start}
            transform="rotate(-90 100 100)"
            onPointerEnter={() => setAt(label)}
            onPointerLeave={() => setAt(undefined)}
          />
        ))}
      <text x={100} y={102} textAnchor="middle" className="fill-slate-900 text-3xl font-semibold">
        {(chosen?.value ?? total).toLocaleString('en-IN')}
      </text>
      <text x={100} y={122} textAnchor="middle" className="fill-slate-500 text-xs">
        {chosen?.label ?? 'orders'}
      </text>
    </svg>
  )
}

/** One bar cut into its parts. The page lists the parts, with their amounts, under it. A part below zero has no room on the bar. */
export function ShareBar({ parts }: { parts: Slice[] }) {
  const shown = parts.filter(({ value }) => value > 0)
  return (
    <div className="flex h-4 gap-0.5 overflow-hidden rounded-full bg-slate-100" role="img" aria-label={parts.map(({ label }) => label).join(', ')}>
      {shown.map(({ label, value, color }) => (
        <span key={label} title={label} style={{ flexGrow: value, flexBasis: 0, background: color }} />
      ))}
    </div>
  )
}
