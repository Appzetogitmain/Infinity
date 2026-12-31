import { useEffect, useState, type ReactNode } from 'react'
import { ChevronDown, ChevronLeft, ChevronRight, Download, RotateCcw } from 'lucide-react'
import { downloadCsv, printTable } from '../exports'
import { ActionError, card, control, plainButton, useAction } from '../look'

/** What the lists and reports of every module share: periods, filters, pages and export. */

/** The query of an address, without what is empty. */
export function withQuery(path: string, query: Record<string, string | number | undefined>) {
  const params = new URLSearchParams()
  for (const [name, value] of Object.entries(query)) if (value !== undefined && value !== '') params.set(name, String(value))
  return params.size ? `${path}?${params}` : path
}

/** A search box that waits until the typing stops. `settled` is what to look for. */
export function useSearch() {
  const [query, setQuery] = useState('')
  const [settled, setSettled] = useState('')
  useEffect(() => {
    const timer = setTimeout(() => setSettled(query.trim()), 400)
    return () => clearTimeout(timer)
  }, [query])
  return { query, setQuery, settled }
}

/** Grey while newer numbers are on their way, so old ones are not read as new. */
export const Fresh = ({ isLoading, children }: { isLoading: boolean; children: ReactNode }) => (
  <div aria-busy={isLoading} className={`space-y-6 ${isLoading ? 'opacity-60' : ''}`}>
    {children}
  </div>
)

/* ---------- Days ---------- */

const DAY = 86_400_000
/** The books are kept in Indian time, whatever the clock of this computer says. */
export const indianDay = (daysAgo = 0) => new Date(Date.now() + 5.5 * 3_600_000 - daysAgo * DAY).toISOString().slice(0, 10)
export const oneDay = (day: string) => new Date(`${day}T00:00:00`).toLocaleDateString('en-IN', { dateStyle: 'medium' })

const periodNames = {
  all: 'All Time',
  today: 'Today',
  week: 'This Week',
  month: 'This Month',
  year: 'This Year',
  custom: 'Choose days',
}
type Period = keyof typeof periodNames

function daysOf(period: Exclude<Period, 'custom'>): { from?: string; to?: string } {
  if (period === 'all') return {}
  const to = indianDay()
  if (period === 'today') return { from: to, to }
  // A week starts on Sunday.
  if (period === 'week') return { from: indianDay(new Date(to).getUTCDay()), to }
  return { from: period === 'month' ? `${to.slice(0, 7)}-01` : `${to.slice(0, 4)}-01-01`, to }
}

/** The period a report covers. Put `picker` among the filters and send `days` to the server. */
export function usePeriod(first: Period = 'all') {
  const [period, setPeriod] = useState<Period>(first)
  const [from, setFrom] = useState(() => indianDay(6))
  const [to, setTo] = useState(() => indianDay())
  // Days picked the wrong way round are still a range.
  const days = period === 'custom' ? (from <= to ? { from, to } : { from: to, to: from }) : daysOf(period)
  const picker = (
    <>
      <select aria-label="Period" value={period} onChange={(e) => setPeriod(e.target.value as Period)} className={control}>
        {Object.entries(periodNames).map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
      {period === 'custom' && (
        <>
          <input type="date" aria-label="From" value={from} onChange={(e) => e.target.value && setFrom(e.target.value)} className={control} />
          <input type="date" aria-label="Until" value={to} onChange={(e) => e.target.value && setTo(e.target.value)} className={control} />
        </>
      )}
    </>
  )
  return { days, picker, reset: () => setPeriod(first), label: days.from && days.to ? `${oneDay(days.from)} – ${oneDay(days.to)}` : 'All time' }
}

/** The white card with the filters of a report. */
export const Filters = ({ onReset, children }: { onReset: () => void; children: ReactNode }) => (
  <div className={`${card} flex flex-wrap items-center gap-3 p-6`}>
    {children}
    <button type="button" onClick={onReset} className={plainButton}>
      <RotateCcw className="size-4" /> Reset
    </button>
  </div>
)

/** A heading over a table, with how many rows there are. */
export const ListTitle = ({ title, total, children }: { title: string; total: number; children?: ReactNode }) => (
  <div className="flex flex-wrap items-center justify-between gap-3">
    <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
      {title}
      <span className="rounded-full bg-slate-100 px-3 py-1 text-sm font-semibold text-slate-700">{total.toLocaleString('en-IN')}</span>
    </h2>
    <div className="flex flex-wrap items-center gap-3">{children}</div>
  </div>
)

/* ---------- Pages and export ---------- */

export const PAGE_ROWS = 25

/** Pages of a list the server cuts. `page` starts at 1. */
export function Pages({ page, total, onPage }: { page: number; total: number; onPage: (page: number) => void }) {
  const last = Math.max(1, Math.ceil(total / PAGE_ROWS))
  if (last === 1 && page === 1) return null
  const arrow = 'rounded-lg border border-slate-300 p-1.5 text-slate-600 hover:bg-slate-50 disabled:opacity-40'
  return (
    <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3 text-sm text-slate-500">
      <span>{total.toLocaleString('en-IN')} in total</span>
      <div className="flex items-center gap-2">
        <button type="button" aria-label="Previous page" disabled={page <= 1} onClick={() => onPage(page - 1)} className={arrow}>
          <ChevronLeft className="size-4" />
        </button>
        <span className="font-medium text-slate-700">
          {page} / {last}
        </span>
        <button type="button" aria-label="Next page" disabled={page >= last} onClick={() => onPage(page + 1)} className={arrow}>
          <ChevronRight className="size-4" />
        </button>
      </div>
    </div>
  )
}

/** The page that is open. It goes back to the first when `key`, the filters, changes. */
export function usePage(key: string) {
  const [state, setState] = useState({ key, page: 1 })
  return [state.key === key ? state.page : 1, (page: number) => setState({ key, page })] as const
}

/** Saves a table as a file for Excel, or opens the print window, where it can be saved as a PDF. */
export function ExportMenu({
  title,
  columns,
  disabled,
  load,
}: {
  title: string
  columns: string[]
  disabled?: boolean
  /** Every row that matches the filters, not only the page that is open. */
  load: () => Promise<(string | number)[][]> | (string | number)[][]
}) {
  const [isOpen, setOpen] = useState(false)
  const { run, busy, error } = useAction()
  const save = (as: 'csv' | 'pdf') => {
    setOpen(false)
    void run(async () => {
      const rows = await load()
      if (as === 'csv') downloadCsv(title.toLowerCase().replaceAll(' ', '-'), columns, rows)
      else printTable(title, columns, rows.map((row) => row.map(String)))
    })
  }
  const choice = 'block w-full px-4 py-2.5 text-left text-sm text-slate-700 hover:bg-slate-50'
  return (
    <div className="relative">
      <button type="button" aria-expanded={isOpen} disabled={disabled || busy} onClick={() => setOpen(!isOpen)} className={plainButton}>
        <Download className="size-4" /> Export <ChevronDown className="size-3" />
      </button>
      {isOpen && (
        <div className="absolute right-0 z-20 mt-1 w-44 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg">
          <button type="button" onClick={() => save('csv')} className={choice}>
            Excel (CSV)
          </button>
          <button type="button" onClick={() => save('pdf')} className={choice}>
            Print or PDF
          </button>
        </div>
      )}
      <ActionError error={error} />
    </div>
  )
}
