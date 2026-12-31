import type { ReactNode } from 'react'
import { RefreshCw } from 'lucide-react'
import { Link } from 'react-router-dom'
import { rupees } from '../kit'
import { plainButton, tones, type Tone } from '../look'
import { monthName } from './columns'
import { whole } from './words'

/** The overview pages of every module, in the look of those of Food: cards with one number each. */

export type NumberCard = { label: string; value: string; hint?: string | undefined; to?: string | undefined; tone?: Tone | undefined }

/** A card with `to` opens that page. */
export const NumberCards = ({ cards }: { cards: NumberCard[] }) => (
  <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
    {cards.map(({ label, value, hint, to, tone }) => {
      const look = `block rounded-2xl border p-5 text-slate-900 shadow-sm ${tone ? tones[tone] : 'border-slate-200 bg-white'}`
      const body = (
        <>
          <span className="block text-xs font-medium tracking-wide text-slate-500 uppercase">{label}</span>
          <span className="mt-1 block text-2xl font-bold text-slate-900">{value}</span>
          {hint && <span className="mt-1 block text-xs text-slate-500">{hint}</span>}
        </>
      )
      return to ? (
        <Link key={label} to={to} className={`${look} hover:shadow-md`}>
          {body}
        </Link>
      ) : (
        <div key={label} className={look}>
          {body}
        </div>
      )
    })}
  </div>
)

/** What the page is about, what narrows it, and the button that asks for the numbers again. */
export const SummaryHead = ({ about, isLoading, onRefresh, children }: { about: string; isLoading: boolean; onRefresh: () => void; children?: ReactNode }) => (
  <div className="flex flex-wrap items-center justify-between gap-3">
    <p className="text-sm text-slate-500">{about}</p>
    <div className="flex flex-wrap items-center gap-2">
      {children}
      <button type="button" disabled={isLoading} onClick={onRefresh} className={plainButton}>
        <RefreshCw className={`size-4 ${isLoading ? 'animate-spin' : ''}`} /> Refresh
      </button>
    </div>
  </div>
)

/** One bar for each month, with its amount and count beside it. */
export function MonthBars({ months, many }: { months: { month: string; orders: number; salesPaise: number }[]; many: string }) {
  const most = Math.max(1, ...months.map((one) => one.salesPaise))
  return (
    <div className="space-y-2">
      {months.map(({ month, orders, salesPaise }) => (
        <div key={month} className="flex items-center gap-3 text-xs">
          <span className="w-14 text-slate-500">
            {monthName(Number(month.slice(5)))} {month.slice(2, 4)}
          </span>
          <div className="h-3 flex-1 rounded bg-slate-100">
            <div className="h-3 rounded bg-sky-500" style={{ width: `${(salesPaise / most) * 100}%` }} />
          </div>
          <span className="w-24 text-right font-medium text-slate-700">{rupees(salesPaise)}</span>
          <span className="w-24 text-right text-slate-500">
            {whole(orders)} {many}
          </span>
        </div>
      ))}
    </div>
  )
}

/** What the page says under its numbers. */
export const SmallNote = ({ children }: { children: ReactNode }) => <p className="text-xs text-slate-500">{children}</p>
