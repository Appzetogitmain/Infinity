import { useState, type ReactNode } from 'react'
import { IndianRupee, Plus, RefreshCw, ShoppingBag, type LucideIcon } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { rupees } from '../kit'
import { PillTabs, smallControl, tones, type Tone } from '../look'
import { MetricBox, type Metric } from '../metrics'
import { BarList, Nothing } from './bars'
import { Donut, ink, SmoothArea, TrackBars } from './charts'
import { ColumnChart, monthName } from './columns'
import { indianDay } from './lists'
import { boardPeriods, periodNames, type BoardPeriod, type ProfitChoice } from './periods'
import { Chip, Headline, Mini, More, pill, PillSelect, Tile } from './tiles'
import { dayName, shortRupees, total, weekday, whole } from './words'

/**
 * The panels of a module's dashboard, in the look of the Food dashboard. A module gives its numbers and its words, such as
 * "orders" or "bookings". Food has its own panels, because its restaurants, dishes and zones have no twin elsewhere.
 */

export type BoardDay = { day: string; orders: number; salesPaise: number }
export type BoardMonth = { month: string; orders: number; salesPaise: number; newCustomers: number; repeatCustomers: number }
const month = ({ month: key }: { month: string }) => monthName(Number(key.slice(5)))

/* ---------- The top ---------- */

/** The periods, what else narrows the numbers, and the button that asks for them again. */
export const BoardHead = ({ period, onPeriod, onRefresh, children }: { period: BoardPeriod; onPeriod: (period: BoardPeriod) => void; onRefresh: () => void; children?: ReactNode }) => (
  <div className="flex flex-wrap items-center justify-between gap-3">
    <PillTabs value={period} onChange={onPeriod} tabs={boardPeriods.map((value) => ({ value, label: periodNames[value] }))} />
    <div className="flex items-center gap-2">
      {children}
      <button type="button" onClick={onRefresh} className={`${smallControl} inline-flex items-center gap-1.5`}>
        <RefreshCw className="size-3.5" /> Refresh
      </button>
    </div>
  </div>
)

export type MainNumber = {
  title: string
  /** When it counts, such as "Overall". */
  when: string
  value: string
  /** How it moved, and whether that is bad. */
  change?: string | undefined
  isBad?: boolean | undefined
  icon: LucideIcon
  ink: string
  colour: Metric['colour']
  to: string
}

/** The three numbers that matter most, and the + that opens `children`: all the others. */
export function MainNumbers({ numbers, isDark, children }: { numbers: MainNumber[]; isDark: boolean; children: ReactNode }) {
  const [showAll, setShowAll] = useState(false)
  const go = useNavigate()
  return (
    <>
      <div className="flex flex-wrap gap-3">
        {numbers.map(({ title, when, value, change, isBad, icon, ink: tint, colour, to }) =>
          isDark ? (
            <Headline key={title} title={`${title}: ${when}`} value={value} icon={icon} ink={tint} chip={change && <Chip isBad={isBad}>{change}</Chip>} onClick={() => void go(to)} />
          ) : (
            <div key={title} className="min-w-0 flex-1 basis-60">
              <MetricBox title={title} value={value} helper={change ? `${when} · ${change}` : when} icon={icon} colour={colour} to={to} />
            </div>
          )
        )}
        <button
          type="button"
          aria-label="All numbers"
          aria-expanded={showAll}
          title={showAll ? 'Hide the numbers' : 'All numbers'}
          onClick={() => setShowAll(!showAll)}
          className="flex min-h-20 w-full shrink-0 items-center justify-center rounded-2xl border border-slate-200 bg-white text-slate-900 hover:border-slate-300 sm:w-20"
        >
          <Plus className={`size-6 transition-transform ${showAll ? 'rotate-45' : ''}`} />
        </button>
      </div>
      {showAll && <div className="space-y-5 rounded-2xl border border-slate-200 bg-white p-4">{children}</div>}
    </>
  )
}

/** This week against the one before, such as "▲ 12% on last week". Nothing when that one had nothing. */
export function onLastWeek(days: BoardDay[], value: (day: BoardDay) => number) {
  const before = total(days.slice(-14, -7), value)
  if (!before) return undefined
  const change = Math.round(((total(days.slice(-7), value) - before) / before) * 100)
  return { change: `${change < 0 ? '▼' : '▲'} ${Math.abs(change)}% on last week`, isBad: change < 0 }
}

/* ---------- Sales ---------- */

/** This week against last week, or the last 12 months, with three numbers above it. `third` is one of the module. */
export function SalesTile({ days, months, words, note, third, className }: {
  days: BoardDay[]
  months: BoardMonth[]
  /** Such as "orders", and "order" for one. */
  words: { many: string; one: string }
  note: string
  third: { label: string; value: string; icon: LucideIcon }
  className: string
}) {
  const [by, setBy] = useState<'week' | 'month'>('week')
  const now = days.slice(-7)
  const before = days.slice(-14, -7)
  const sold = total(now, (day) => day.salesPaise)
  const count = total(now, (day) => day.orders)
  const any = by === 'week' ? sold || total(before, (day) => day.salesPaise) : months.some((one) => one.salesPaise)
  return (
    <Tile
      title={by === 'week' ? 'This week vs last week' : 'Sales by month'}
      note={note}
      className={className}
      action={
        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
          {by === 'week' && (
            <>
              <span className="flex items-center gap-1.5">
                <span className="size-2.5 rounded-sm bg-(--chart-bar)" /> This week
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-0.5 w-3 bg-(--chart-mark)" /> Last week
              </span>
            </>
          )}
          <PillSelect label="Sales by" value={by} onChange={setBy} options={[{ value: 'week', label: 'Weekly' }, { value: 'month', label: 'Monthly' }]} />
        </div>
      }
    >
      <div className="mb-4 flex flex-wrap gap-3">
        <Mini label="Sales this week" value={rupees(sold)} icon={ShoppingBag} ink={ink.red} />
        <Mini label={`Average ${words.one} this week`} value={count ? rupees(Math.round(sold / count)) : '—'} icon={IndianRupee} ink={ink.amber} />
        <Mini {...third} ink={ink.green} />
      </div>
      {!any ? (
        <Nothing>Nothing was sold in this time</Nothing>
      ) : by === 'week' ? (
        <TrackBars
          labels={now.map(({ day }) => `${weekday(day)} ${Number(day.slice(8))}`)}
          name="This week"
          values={now.map((day) => day.salesPaise)}
          behind={{ name: 'Last week', values: before.map((day) => day.salesPaise) }}
          detail={(i) => `Last week is ${dayName(before[i]!.day)}`}
          format={shortRupees}
          height={230}
        />
      ) : (
        <TrackBars labels={months.map(month)} name="Sales" values={months.map((one) => one.salesPaise)} detail={(i) => `${whole(months[i]!.orders)} ${words.many}`} format={shortRupees} height={230} />
      )}
    </Tile>
  )
}

/** What is sold on average, month by month. */
export function AverageTile({ title, months, words, className }: { title: string; months: BoardMonth[]; words: { many: string; one: string }; className: string }) {
  const count = total(months, (one) => one.orders)
  return (
    <Tile
      title={title}
      note={count ? `${rupees(Math.round(total(months, (one) => one.salesPaise) / count))} on average over ${whole(count)} ${words.many}, 12 months` : 'The last 12 months'}
      className={className}
    >
      {count ? (
        <SmoothArea
          labels={months.map(month)}
          values={months.map((one) => (one.orders ? Math.round(one.salesPaise / one.orders) : 0))}
          name={`Average ${words.one}`}
          color={ink.red}
          format={shortRupees}
          exact={rupees}
          detail={(i) => `${whole(months[i]!.orders)} ${words.many}`}
        />
      ) : (
        <Nothing>Nothing was sold in the last 12 months</Nothing>
      )}
    </Tile>
  )
}

export const CustomersTile = ({ months, note, className }: { months: BoardMonth[]; note: string; className: string }) => (
  <Tile title="New vs returning customers" note={note} className={className}>
    {months.some((one) => one.newCustomers || one.repeatCustomers) ? (
      <ColumnChart
        labels={months.map(month)}
        name="Returning"
        color={ink.red}
        values={months.map((one) => one.repeatCustomers)}
        other={{ name: 'New', color: 'var(--chart-soft)', values: months.map((one) => one.newCustomers) }}
        format={whole}
        height={225}
      />
    ) : (
      <Nothing>No customers in the last 12 months</Nothing>
    )}
  </Tile>
)

/* ---------- States and the newest ---------- */

export type StatePart = { label: string; value: number; tone: 'done' | 'lost' | 'running' | 'waiting' }
const stateInk: Record<StatePart['tone'], string> = { done: 'var(--chart-soft)', lost: ink.red, running: ink.blue, waiting: ink.amber }
export const StatesTile = ({ title, ring, period, parts, to, className }: { title: string; ring: string; period: BoardPeriod; parts: StatePart[]; to: string; className: string }) => (
  <Tile title={title} note={periodNames[period]} className={className} action={<More to={to}>All</More>}>
    <Donut title={ring} parts={parts.map(({ label, value, tone }) => ({ label, value, color: stateInk[tone] }))} />
  </Tile>
)

export type Newest = { id: string; title: string; note: string; label: string; tone: Tone; icon: LucideIcon }
export const NewestTile = ({ title, rows, to, empty, className }: { title: string; rows: Newest[]; to: string; empty: string; className: string }) => (
  <Tile title={title} note="The newest, whatever the period" className={className} action={<More to={to}>All</More>}>
    {rows.length ? (
      <div className="relative min-h-80 flex-1">
        <ul className="absolute inset-0 space-y-2 overflow-y-auto">
          {rows.map(({ id, title: name, note, label, tone, icon: Icon }) => (
            <li key={id} className="flex items-center gap-3 rounded-xl border border-slate-200 p-2.5">
              <span className={`flex size-11 shrink-0 items-center justify-center rounded-lg border ${tones[tone]}`}>
                <Icon className="size-5" />
              </span>
              <div className="min-w-0">
                <span className={`inline-block max-w-full truncate rounded-md border px-1.5 text-[10px] font-medium ${tones[tone]}`}>{label}</span>
                <p className="truncate text-xs font-semibold text-slate-900">{name}</p>
                <p className="truncate text-[11px] text-slate-500">{note}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    ) : (
      <Nothing>{empty}</Nothing>
    )}
  </Tile>
)

/** A small table on the dashboard. The last cell is the state, with its colour. */
export const SmallTable = ({ heads, rows }: { heads: string[]; rows: { id: string; cells: string[]; tone?: 'good' | 'bad' | undefined }[] }) => (
  <div className="overflow-x-auto">
    <table className="w-full text-left text-xs">
      <thead>
        <tr className="bg-slate-50 text-slate-700">
          {heads.map((head) => (
            <th key={head} className="border-y border-rose-200 px-2 py-2.5 font-medium first:rounded-l-lg first:border-l last:rounded-r-lg last:border-r">
              {head}
            </th>
          ))}
        </tr>
      </thead>
      <tbody className="divide-y divide-slate-100 text-slate-700">
        {rows.map(({ id, cells, tone }) => (
          <tr key={id}>
            {cells.map((cell, i) => (
              <td key={heads[i]} className={`max-w-32 truncate px-2 py-3 ${i ? '' : 'font-medium text-slate-900'} ${i === cells.length - 1 && tone ? (tone === 'good' ? 'text-emerald-600' : 'text-rose-600') : ''}`}>
                {cell}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  </div>
)

/* ---------- The best and the slowest ---------- */

export type Ranked = { id: string; name: string; value: number; note?: string; figure: string }
export const RankTile = ({ title, note, rows, to, empty, action, foot, className }: { title: string; note: string; rows: Ranked[]; to?: string; empty: string; action?: ReactNode; foot?: string; className: string }) => (
  <Tile title={title} note={note} className={className} action={action ?? (to && <More to={to}>All</More>)}>
    {rows.length ? <BarList color="var(--chart-bar)" lead={ink.red} rows={rows.slice(0, 5)} /> : <Nothing>{empty}</Nothing>}
    {foot && <p className="mt-3 text-[11px] text-slate-500">{foot}</p>}
  </Tile>
)

/** What came in time, and what did not. */
export const LateTile = ({ title, ring, done, late, className }: { title: string; ring: string; done: number; late: number; className: string }) => (
  <Tile title={title} note="The last 30 days" className={className}>
    <Donut title={ring} parts={[{ label: 'On time', value: done - late, color: 'var(--chart-soft)' }, { label: 'Late', value: late, color: ink.red }]} />
  </Tile>
)

/** One line over the last 30 days, or another one that is chosen. */
export function DaysTile({ title, note, days, lines, empty, foot, className }: {
  title: string
  note: string
  days: string[]
  lines: { id: string; label: string; name: string; values: number[]; isBad?: boolean; format: (value: number) => string; detail?: (index: number) => string }[]
  empty: string
  foot?: string
  className: string
}) {
  const [id, setId] = useState(lines[0]!.id)
  const line = lines.find((one) => one.id === id) ?? lines[0]!
  return (
    <Tile title={title} note={note} className={className} action={lines.length > 1 && <PillSelect label={`${title}: which numbers`} value={id} onChange={setId} options={lines.map((one) => ({ value: one.id, label: one.label }))} />}>
      {lines.some((one) => one.values.some((value) => value > 0)) ? (
        <SmoothArea key={id} labels={days.map(dayName)} values={line.values} name={line.name} color={line.isBad ? ink.red : ink.blue} format={line.format} detail={line.detail} />
      ) : (
        <Nothing>{empty}</Nothing>
      )}
      {foot && <p className="mt-2 text-[11px] text-slate-500">{foot}</p>}
    </Tile>
  )
}

/* ---------- Profit ---------- */

/** "2026-12-24" → "24 Dec 2026", "2026-12" → "December 2026" */
const nameOf = (key: string) =>
  new Date(`${key.length === 7 ? `${key}-01` : key}T00:00:00`).toLocaleDateString('en-IN', key.length === 7 ? { month: 'long', year: 'numeric' } : { day: 'numeric', month: 'short', year: 'numeric' })

export type ProfitRow = { key: string; orders: number; profitPaise: number }
/** What Infinity earned or lost, on a chosen day or in a chosen month. `lines` are the sums that lead to it. */
export function ProfitTile<T extends ProfitRow>({ choice, rows, lines, note, many, isUpdating, className }: {
  choice: ProfitChoice
  rows: T[]
  lines: (row: T) => [label: string, paise: number][]
  note: string
  many: string
  isUpdating: boolean
  className: string
}) {
  const { by, setBy, day, setDay } = choice
  const chosen = by === 'day' ? day : day.slice(0, 7)
  const picked = rows.findIndex((row) => row.key === chosen)
  const row = rows[picked]
  const sum = total(rows, (one) => one.profitPaise)
  const isLoss = (row?.profitPaise ?? 0) < 0
  return (
    <Tile
      title="Profit and loss"
      note={note}
      className={className}
      action={
        <div className="flex flex-wrap items-center gap-2">
          <PillSelect label="Profit by" value={by} onChange={setBy} options={[{ value: 'day', label: 'Daily' }, { value: 'month', label: 'Monthly' }]} />
          {by === 'day' ? (
            <input type="date" aria-label="Day" value={day} max={indianDay()} onChange={(e) => e.target.value && setDay(e.target.value)} className={pill} />
          ) : (
            <input type="month" aria-label="Month" value={chosen} max={indianDay().slice(0, 7)} onChange={(e) => e.target.value && setDay(`${e.target.value}-01`)} className={pill} />
          )}
        </div>
      }
    >
      <div className={isUpdating ? 'opacity-60' : ''}>
        <p className="mb-2 text-xs text-slate-500">
          Whole {by === 'day' ? 'month' : 'year'}:{' '}
          <span className={`font-semibold ${sum < 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
            {sum < 0 ? 'loss' : 'profit'} {rupees(Math.abs(sum))}
          </span>
          . Click the line to pick a {by === 'day' ? 'day' : 'month'}.
        </p>
        <SmoothArea
          labels={rows.map(({ key }) => (key.length > 7 ? String(Number(key.slice(8))) : monthName(Number(key.slice(5)))))}
          names={rows.map(({ key }) => nameOf(key))}
          values={rows.map((one) => one.profitPaise)}
          name={(value) => (value < 0 ? 'Loss' : 'Profit')}
          color={ink.green}
          loss
          picked={picked}
          onPick={(i) => setDay(by === 'day' ? rows[i]!.key : `${rows[i]!.key}-01`)}
          format={shortRupees}
          exact={rupees}
          height={230}
        />
        {row && (
          <div className="mt-3 border-t border-slate-100 pt-3">
            <p className="flex items-baseline justify-between gap-2">
              <span className="text-xs text-slate-500">
                {isLoss ? 'Loss' : 'Profit'} {by === 'day' ? 'on' : 'in'} {nameOf(row.key)} · {whole(row.orders)} {many}
              </span>
              <span className={`text-lg font-bold ${isLoss ? 'text-rose-600' : 'text-emerald-600'}`}>{rupees(Math.abs(row.profitPaise))}</span>
            </p>
            <dl className="mt-1 space-y-1 text-[11px] text-slate-500">
              {lines(row).map(([label, paise]) => (
                <div key={label} className="flex justify-between gap-2">
                  <dt>{label}</dt>
                  <dd className="font-medium text-slate-800">
                    {paise < 0 ? '−' : ''}
                    {rupees(Math.abs(paise))}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        )}
      </div>
    </Tile>
  )
}
