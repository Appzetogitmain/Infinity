import { useState } from 'react'
import type { DeskMonth } from '@shared/contracts/grocery/admin-desk'
import { rupees } from './parts'

/** The drawings of the dashboard. Each value is also in the words under the pointer and in the table for screen readers. */

const SALES = '#0ea5e9'
const COMMISSION = '#a855f7'
const W = 640
const H = 250
const LEFT = 52
const TOP = 12
const BOTTOM = 26
const plotHeight = H - TOP - BOTTOM

const monthName = (month: string, style: 'short' | 'long' = 'short') =>
  new Date(`${month}-01T00:00:00Z`).toLocaleDateString('en-IN', { month: style, ...(style === 'long' ? { year: 'numeric' } : {}), timeZone: 'UTC' })
const compact = new Intl.NumberFormat('en-IN', { notation: 'compact', maximumFractionDigits: 1 })

/** A round number at or above the largest value, so the lines of the chart have clean labels. */
function roundTop(value: number) {
  if (value <= 4) return 4
  const step = 10 ** Math.floor(Math.log10(value))
  return [1, 2, 4, 6, 8, 10].map((times) => times * step).find((top) => top >= value) ?? value
}

const Grid = ({ top, prefix = '' }: { top: number; prefix?: string }) =>
  [0, 0.25, 0.5, 0.75, 1].map((part) => {
    const y = TOP + plotHeight * (1 - part)
    return (
      <g key={part}>
        <line x1={LEFT} x2={W} y1={y} y2={y} stroke="#e5e7eb" />
        <text x={LEFT - 8} y={y + 4} textAnchor="end" fontSize={11} fill="#6b7280">
          {prefix}
          {compact.format(top * part)}
        </text>
      </g>
    )
  })

const Key = ({ colour, label, value }: { colour: string; label: string; value?: string }) => (
  <span className="inline-flex items-center gap-1.5">
    <span className="size-2.5 rounded-sm" style={{ background: colour }} />
    {value && <strong className="text-neutral-900">{value}</strong>}
    <span className="text-neutral-600">{label}</span>
  </span>
)

/** Sales and commission by month, as two lines on one scale. */
export function SalesChart({ months }: { months: DeskMonth[] }) {
  const [at, setAt] = useState<number>()
  const top = roundTop(Math.max(...months.map((month) => month.revenuePaise)) / 100)
  const slot = (W - LEFT) / months.length
  const x = (index: number) => LEFT + slot * (index + 0.5)
  const y = (paise: number) => TOP + plotHeight * (1 - paise / 100 / top)
  const series = [
    { colour: SALES, of: (month: DeskMonth) => month.revenuePaise },
    { colour: COMMISSION, of: (month: DeskMonth) => month.commissionPaise },
  ]
  const shown = at === undefined ? undefined : months[at]
  return (
    <figure className="space-y-3">
      <figcaption className="flex min-h-5 flex-wrap items-center gap-x-5 gap-y-1 text-xs">
        <Key colour={SALES} label="Gross revenue" value={shown && rupees(shown.revenuePaise)} />
        <Key colour={COMMISSION} label="Commission" value={shown && rupees(shown.commissionPaise)} />
        {shown && (
          <span className="text-neutral-600">
            {monthName(shown.month, 'long')} · {shown.orders} orders
          </span>
        )}
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Gross revenue and commission in the last 12 months" onPointerLeave={() => setAt(undefined)}>
        <Grid top={top} prefix="₹" />
        {at !== undefined && <line x1={x(at)} x2={x(at)} y1={TOP} y2={TOP + plotHeight} stroke="#9ca3af" />}
        {series.map(({ colour, of }) => {
          const line = months.map((month, index) => `${x(index)},${y(of(month))}`).join(' ')
          return (
            <g key={colour}>
              <polygon points={`${x(0)},${y(0)} ${line} ${x(months.length - 1)},${y(0)}`} fill={colour} opacity={0.1} />
              <polyline points={line} fill="none" stroke={colour} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
              {shown && at !== undefined && <circle cx={x(at)} cy={y(of(shown))} r={5} fill={colour} stroke="#fff" strokeWidth={2} />}
            </g>
          )
        })}
        {months.map((month, index) => (
          <g key={month.month}>
            <text x={x(index)} y={H - 8} textAnchor="middle" fontSize={11} fill="#6b7280">
              {monthName(month.month)}
            </text>
            <rect x={LEFT + slot * index} y={0} width={slot} height={H} fill="transparent" onPointerEnter={() => setAt(index)} />
          </g>
        ))}
      </svg>
      <table className="sr-only">
        <caption>Sales by month</caption>
        <thead>
          <tr>
            <th>Month</th>
            <th>Orders</th>
            <th>Gross revenue</th>
            <th>Commission</th>
          </tr>
        </thead>
        <tbody>
          {months.map((month) => (
            <tr key={month.month}>
              <td>{monthName(month.month, 'long')}</td>
              <td>{month.orders}</td>
              <td>{rupees(month.revenuePaise)}</td>
              <td>{rupees(month.commissionPaise)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  )
}

/** One bar for each month, with its number on top. Orders and money never share a scale, so each has its own chart. */
export function MonthBars({ months, label, of, format }: { months: DeskMonth[]; label: string; of: (month: DeskMonth) => number; format: (value: number) => string }) {
  const largest = Math.max(1, ...months.map(of))
  return (
    <div>
      <p className="text-xs font-medium text-neutral-600">{label}</p>
      <div className="mt-2 flex h-28 items-end gap-2 border-b border-neutral-300">
        {months.map((month) => (
          <div key={month.month} title={`${monthName(month.month, 'long')}: ${format(of(month))}`} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
            <span className="text-[10px] whitespace-nowrap text-neutral-700">{format(of(month))}</span>
            <span className="w-full max-w-6 rounded-t" style={{ height: `${(of(month) / largest) * 75}%`, background: SALES }} />
          </div>
        ))}
      </div>
      <div className="mt-1 flex gap-2">
        {months.map((month) => (
          <span key={month.month} className="flex-1 text-center text-[10px] text-neutral-500">
            {monthName(month.month)}
          </span>
        ))}
      </div>
    </div>
  )
}

export type Slice = { label: string; value: number; colour: string }

/** The parts of a whole as a ring. The names and numbers are beside it on the page. */
export function Ring({ slices }: { slices: Slice[] }) {
  const total = slices.reduce((sum, slice) => sum + slice.value, 0)
  const radius = 75
  const around = 2 * Math.PI * radius
  const parts = slices
    .filter((slice) => slice.value > 0)
    .map((slice, index, all) => ({ ...slice, before: all.slice(0, index).reduce((sum, other) => sum + other.value, 0) }))
  return (
    <svg viewBox="0 0 200 200" className="mx-auto h-52" role="img" aria-label={slices.map((slice) => `${slice.label}: ${slice.value}`).join(', ')}>
      {total === 0 && <circle cx={100} cy={100} r={radius} fill="none" stroke="#e5e7eb" strokeWidth={28} />}
      <g transform="rotate(-90 100 100)">
        {parts.map((part) => (
          <circle
            key={part.label}
            cx={100}
            cy={100}
            r={radius}
            fill="none"
            stroke={part.colour}
            strokeWidth={28}
            strokeDasharray={`${Math.max(1, (part.value / total) * around - (parts.length > 1 ? 3 : 0))} ${around}`}
            strokeDashoffset={-(part.before / total) * around}
          >
            <title>{`${part.label}: ${part.value}`}</title>
          </circle>
        ))}
      </g>
      <text x={100} y={98} textAnchor="middle" fontSize={24} fontWeight={700} fill="#171717">
        {total.toLocaleString('en-IN')}
      </text>
      <text x={100} y={116} textAnchor="middle" fontSize={11} fill="#737373">
        orders
      </text>
    </svg>
  )
}
