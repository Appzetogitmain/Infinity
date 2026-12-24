import { useState } from 'react'
import type { FoodDashboard } from '@shared/contracts/food/order-desk'

/* Two small charts, drawn by hand: no chart package is installed. */

type Month = FoodDashboard['months'][number]
export type Series = { key: 'orders' | 'revenuePaise' | 'commissionPaise'; label: string; color: string; isDashed?: boolean }

const names = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
export const monthName = (month: number) => names[month - 1] ?? ''

const WIDTH = 720
const HEIGHT = 260
const PAD = { left: 64, right: 16, top: 12, bottom: 28 }

/** The first round number at or above the highest value, so the lines of the grid are easy to read. */
function roundUp(value: number) {
  if (value <= 4) return 4
  const step = 10 ** Math.floor(Math.log10(value))
  return ([1, 2, 4, 5, 8, 10].find((n) => n * step >= value) ?? 10) * step
}

/** One value for each month, as lines or as bars. Point at a month, or tab to it, to read its numbers. */
export function MonthChart({ months, series, kind, format }: { months: Month[]; series: Series[]; kind: 'line' | 'bar'; format: (value: number) => string }) {
  const [at, setAt] = useState<number>()
  const top = roundUp(Math.max(0, ...months.flatMap((month) => series.map(({ key }) => month[key]))))
  const slot = (WIDTH - PAD.left - PAD.right) / months.length
  const base = HEIGHT - PAD.bottom
  const x = (index: number) => PAD.left + slot * (index + 0.5)
  const y = (value: number) => base - (value / top) * (base - PAD.top)
  const chosen = at === undefined ? undefined : months[at]

  return (
    <div className="space-y-2">
      {series.length > 1 && (
        <ul className="flex flex-wrap gap-4 text-xs text-slate-600">
          {series.map(({ key, label, color, isDashed }) => (
            <li key={key} className="flex items-center gap-2">
              <svg viewBox="0 0 20 4" className="h-1 w-5" aria-hidden>
                <path d="M0 2h20" stroke={color} strokeWidth={3} strokeDasharray={isDashed ? '6 3' : undefined} />
              </svg>
              {label}
            </li>
          ))}
        </ul>
      )}
      <div className="relative">
        <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className="w-full" role="group" aria-label={series.map(({ label }) => label).join(' and ')}>
          {[0, 0.25, 0.5, 0.75, 1].map((part) => (
            <g key={part}>
              <path d={`M${PAD.left} ${y(top * part)}H${WIDTH - PAD.right}`} className="stroke-slate-200" />
              <text x={PAD.left - 8} y={y(top * part) + 4} textAnchor="end" className="fill-slate-500 text-[11px]">
                {format(top * part)}
              </text>
            </g>
          ))}
          {at !== undefined && kind === 'line' && <path d={`M${x(at)} ${PAD.top}V${base}`} className="stroke-slate-300" />}
          {series.map(({ key, color, isDashed }) =>
            kind === 'line' ? (
              <g key={key}>
                <polygon points={`${x(0)},${base} ${months.map((month, i) => `${x(i)},${y(month[key])}`).join(' ')} ${x(months.length - 1)},${base}`} fill={color} opacity={0.08} />
                <polyline
                  points={months.map((month, i) => `${x(i)},${y(month[key])}`).join(' ')}
                  fill="none"
                  stroke={color}
                  strokeWidth={2}
                  strokeLinejoin="round"
                  strokeDasharray={isDashed ? '6 4' : undefined}
                />
                {at !== undefined && chosen && <circle cx={x(at)} cy={y(chosen[key])} r={5} fill={color} className="stroke-white" strokeWidth={2} />}
              </g>
            ) : (
              months.map((month, i) => {
                const height = base - y(month[key])
                const half = Math.min(slot * 0.3, 14)
                const round = Math.min(4, height)
                return height > 0 ? (
                  <path
                    key={month.month}
                    d={`M${x(i) - half} ${base}v${round - height}q0 ${-round} ${round} ${-round}h${2 * (half - round)}q${round} 0 ${round} ${round}v${height - round}z`}
                    fill={color}
                    opacity={at === undefined || at === i ? 1 : 0.5}
                  />
                ) : null
              })
            )
          )}
          {months.map((month, i) => (
            <g key={month.month}>
              <text x={x(i)} y={HEIGHT - 8} textAnchor="middle" className="fill-slate-500 text-[11px]">
                {monthName(month.month)}
              </text>
              <rect
                x={PAD.left + slot * i}
                y={PAD.top}
                width={slot}
                height={HEIGHT - PAD.top}
                fill="transparent"
                tabIndex={0}
                role="img"
                aria-label={`${monthName(month.month)}: ${series.map(({ key, label }) => `${label} ${format(month[key])}`).join(', ')}`}
                className="outline-none"
                onPointerEnter={() => setAt(i)}
                onPointerLeave={() => setAt(undefined)}
                onFocus={() => setAt(i)}
                onBlur={() => setAt(undefined)}
              />
            </g>
          ))}
        </svg>
        {at !== undefined && chosen && (
          <div
            className="pointer-events-none absolute top-0 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs whitespace-nowrap shadow-lg"
            style={at < months.length / 2 ? { left: `${((x(at) + 12) / WIDTH) * 100}%` } : { right: `${((WIDTH - x(at) + 12) / WIDTH) * 100}%` }}
          >
            <p className="mb-1 text-slate-500">{monthName(chosen.month)}</p>
            {series.map(({ key, label, color }) => (
              <p key={key} className="flex items-center gap-2">
                <span className="h-0.5 w-3" style={{ background: color }} />
                <span className="font-semibold text-slate-900">{format(chosen[key])}</span>
                <span className="text-slate-500">{label}</span>
              </p>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

export type Slice = { label: string; value: number; color: string }

/** Parts of a whole as a ring, with the total in the middle. The page lists the parts beside it. */
export function Ring({ slices }: { slices: Slice[] }) {
  const total = slices.reduce((sum, { value }) => sum + value, 0)
  const around = 2 * Math.PI * 70
  const parts = slices.map((slice, i) => ({
    ...slice,
    length: total ? (slice.value / total) * around : 0,
    start: total ? (slices.slice(0, i).reduce((sum, { value }) => sum + value, 0) / total) * around : 0,
  }))
  return (
    <svg viewBox="0 0 200 200" role="img" aria-label={slices.map(({ label, value }) => `${label} ${value}`).join(', ')} className="mx-auto w-52">
      <circle cx={100} cy={100} r={70} fill="none" strokeWidth={28} className="stroke-slate-100" />
      {parts
        .filter(({ value }) => value)
        .map(({ label, value, color, length, start }) => (
          <circle
            key={label}
            cx={100}
            cy={100}
            r={70}
            fill="none"
            stroke={color}
            strokeWidth={28}
            // A small gap keeps two slices apart; a slice that is the whole ring has none.
            strokeDasharray={`${value === total ? length : Math.max(length - 2, 1)} ${around}`}
            strokeDashoffset={-start}
            transform="rotate(-90 100 100)"
          >
            <title>{`${label}: ${value.toLocaleString('en-IN')} of ${total.toLocaleString('en-IN')}`}</title>
          </circle>
        ))}
      <text x={100} y={100} textAnchor="middle" className="fill-slate-900 text-2xl font-bold">
        {total.toLocaleString('en-IN')}
      </text>
      <text x={100} y={118} textAnchor="middle" className="fill-slate-500 text-xs">
        orders
      </text>
    </svg>
  )
}
