import { useEffect, useRef, useState } from 'react'

/* The charts of the Food dashboard, drawn by hand: no chart package is installed. */

const names = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
export const monthName = (month: number) => names[month - 1] ?? ''

/** The width a chart has, so that its text is the same size on every screen. */
export function useWidth() {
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
export function scaleTop(highest: number) {
  if (highest <= 4) return 4
  const rough = highest / 4
  const unit = 10 ** Math.floor(Math.log10(rough))
  const step = ([1, 2, 2.5, 5, 10].find((n) => n * unit >= rough) ?? 10) * unit
  return Math.ceil(step) * 4
}

/** Labels that would run into each other are left out in turn. */
export const labelEvery = (labels: string[], slot: number) => Math.max(1, Math.ceil((Math.max(...labels.map((label) => label.length)) * 6 + 8) / (slot || 1)))

export const PAD = { left: 52, right: 12, top: 18, bottom: 28 }

/** One value for each label, as columns, or two side by side. Point at a label, or tab to it, to read its numbers. */
export function ColumnChart({ labels, name, color, values, other, detail, format, height: HEIGHT = 260 }: {
  labels: string[]
  /** What the values are, such as "Orders". */
  name: string
  color: string
  values: number[]
  /** A second column for each label, drawn before the first, such as the week before. */
  other?: { name: string; color: string; values: number[] }
  /** One more line in the box that opens on a label. */
  detail?: (index: number) => string
  format: (value: number) => string
  height?: number
}) {
  const { ref, width } = useWidth()
  const [at, setAt] = useState<number>()
  const highest = Math.max(0, ...values)
  const top = scaleTop(Math.max(highest, ...(other?.values ?? [])))
  const slot = Math.max(0, width - PAD.left - PAD.right) / labels.length
  const base = HEIGHT - PAD.bottom
  const x = (index: number) => PAD.left + slot * (index + 0.5)
  const y = (value: number) => base - (value / top) * (base - PAD.top)
  const bar = Math.min(24, slot * (other ? 0.35 : 0.55))
  const series = other ? [other, { name, color, values }] : [{ name, color, values }]
  /** Where the columns of a label start: together they stand in the middle of it, 2px apart. */
  const left = (index: number, nth: number) => x(index) - (series.length * bar + (series.length - 1) * 2) / 2 + nth * (bar + 2)
  const column = (from: number, value: number) => {
    const tall = base - y(value)
    const round = Math.min(4, tall, bar / 2)
    return `M${from} ${base}v${round - tall}q0 ${-round} ${round} ${-round}h${bar - 2 * round}q${round} 0 ${round} ${round}v${tall - round}z`
  }
  /** Counted from the newest, which is always named. */
  const every = labelEvery(labels, slot)

  return (
    <>
      {other && (
        <div className="mb-2 flex flex-wrap justify-end gap-4 text-xs text-slate-600">
          {series.map((one) => (
            <span key={one.name} className="flex items-center gap-1.5">
              <span className="size-2.5 rounded-sm" style={{ background: one.color }} /> {one.name}
            </span>
          ))}
        </div>
      )}
      <div ref={ref} className="relative" style={{ height: HEIGHT }}>
        {width > 0 && (
          <svg width={width} height={HEIGHT} role="group" aria-label={name}>
            {[0, 1, 2, 3, 4].map((step) => (
              <g key={step}>
                <path d={`M${PAD.left} ${y((top / 4) * step)}H${width - PAD.right}`} className={step ? 'stroke-slate-100' : 'stroke-slate-300'} />
                <text x={PAD.left - 10} y={y((top / 4) * step) + 4} textAnchor="end" className="fill-slate-400 text-[11px]">
                  {format((top / 4) * step)}
                </text>
              </g>
            ))}
            {labels.map((label, i) => (
              <g key={label} opacity={at === undefined || at === i ? 1 : 0.45}>
                {series.map((one, nth) => {
                  const value = one.values[i] ?? 0
                  return value > 0 ? <path key={one.name} d={column(left(i, nth), value)} style={{ fill: one.color }} /> : null
                })}
                {/* Only the best column of the main values is named on the chart. The others are read by pointing at them. */}
                {highest > 0 && i === values.indexOf(highest) && (
                  <text x={left(i, series.length - 1) + bar / 2} y={y(highest) - 5} textAnchor="middle" className="fill-slate-700 text-[11px] font-medium">
                    {format(highest)}
                  </text>
                )}
              </g>
            ))}
            {labels.map((label, i) => (
              <g key={label}>
                {(labels.length - 1 - i) % every === 0 && (
                  <text x={x(i)} y={HEIGHT - 8} textAnchor="middle" className="fill-slate-400 text-[11px]">
                    {label}
                  </text>
                )}
                <rect
                  x={PAD.left + slot * i}
                  y={PAD.top}
                  width={slot}
                  height={HEIGHT - PAD.top}
                  fill="transparent"
                  tabIndex={0}
                  role="img"
                  aria-label={`${label}: ${series.map((one) => `${one.name} ${format(one.values[i] ?? 0)}`).join(', ')}`}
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
            {series.map((one) => (
              <p key={one.name} className="flex items-center gap-2">
                <span className="h-0.5 w-3" style={{ background: one.color }} />
                <span className="font-semibold text-slate-900">{format(one.values[at] ?? 0)}</span>
                <span className="text-slate-500">{one.name}</span>
              </p>
            ))}
            {detail && <p className="mt-1 text-slate-500">{detail(at)}</p>}
          </div>
        )}
      </div>
    </>
  )
}
