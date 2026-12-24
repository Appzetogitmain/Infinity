import { useEffect, useState, type ReactNode } from 'react'
import { ChevronDown, ChevronLeft, ChevronRight, Download, RotateCcw } from 'lucide-react'
import { z } from 'zod'
import { foodOrderSchema } from '@shared/contracts/food'
import type { Overview } from '@shared/contracts/food/finance'
import { downloadCsv, printTable } from '../../../admin/exports'
import { ActionError, card, control, plainButton, useAction, Window } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { api, Badge, dateTime, rupees, Two, words } from './parts'

/** What the payment, finance and report pages share. */

/* ---------- Loading ---------- */

/** The query of an address, without what is empty. */
export function withQuery(path: string, query: Record<string, string | number | undefined>) {
  const params = new URLSearchParams()
  for (const [name, value] of Object.entries(query)) if (value !== undefined && value !== '') params.set(name, String(value))
  return params.size ? `${path}?${params}` : path
}

/**
 * Loads an address that changes with the filters. The old answer stays on the page until the new one is here,
 * and an answer to filters that have changed since is thrown away.
 */
export function useAnswer<T extends z.ZodType>(path: string, schema: T) {
  const [tick, setTick] = useState(0)
  const [state, setState] = useState<{ key?: string; data?: z.infer<T>; error?: string }>({})
  const key = `${tick} ${path}`
  useEffect(() => {
    let isWanted = true
    api(path, schema).then(
      (data) => isWanted && setState({ key, data }),
      (reason: Error) => isWanted && setState((old) => ({ key, data: old.data, error: reason.message }))
    )
    return () => {
      isWanted = false
    }
  }, [key, path, schema])
  return { data: state.data, error: state.error, isLoading: state.key !== key, reload: () => setTick((now) => now + 1) }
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

/* ---------- Filters ---------- */

const namesSchema = z.array(z.object({ id: z.uuid(), name: z.string() }))
const fetchZones = () => api('/zones', namesSchema)
const fetchShops = () => api('/restaurants', namesSchema)

function Choice({ label, value, onChange, options }: { label: string; value: string; onChange: (id: string) => void; options?: { id: string; name: string }[] }) {
  return (
    <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className={`${control} max-w-55`}>
      <option value="">{label}</option>
      {options?.map(({ id, name }) => (
        <option key={id} value={id}>
          {name}
        </option>
      ))}
    </select>
  )
}
type ChoiceProps = { value: string; onChange: (id: string) => void }
export const ZoneChoice = (props: ChoiceProps) => <Choice label="All Zones" {...props} options={useLoad(fetchZones).data} />
export const ShopChoice = (props: ChoiceProps) => <Choice label="All Restaurants" {...props} options={useLoad(fetchShops).data} />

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

/* ---------- Charts ---------- */

/** One bar for each month, with its amount and orders beside it. */
export function MonthBars({ months }: { months: Overview['months'] }) {
  const most = Math.max(1, ...months.map((month) => month.totalPaise))
  return (
    <div className="space-y-2">
      {months.map(({ month, orders, totalPaise }) => (
        <div key={month} className="flex items-center gap-3 text-xs">
          <span className="w-8 text-slate-500">{new Date(`${month}-01T00:00:00`).toLocaleDateString('en-IN', { month: 'short' })}</span>
          <div className="h-3 flex-1 rounded bg-slate-100">
            <div className="h-3 rounded bg-sky-500" style={{ width: `${(totalPaise / most) * 100}%` }} />
          </div>
          <span className="w-24 text-right font-medium text-slate-700">{rupees(totalPaise)}</span>
          <span className="w-20 text-right text-slate-500">{orders.toLocaleString('en-IN')} orders</span>
        </div>
      ))}
    </div>
  )
}

/* ---------- One order ---------- */

export const paymentTypes = (method: string) => (method === 'cash' ? 'Cash on Delivery' : words(method))

/** The bill of one order and who got what. */
export function BillWindow({ id, onClose }: { id: string; onClose: () => void }) {
  const state = useAnswer(`/orders/${id}`, foodOrderSchema)
  return (
    <Window title="Order Payment" onClose={onClose}>
      <LoadState {...state}>
        {({ bill, ...order }) => {
          const lines: [string, number][] = [
            ['Items', bill.itemsPaise],
            ['Discount', -bill.discountPaise],
            ['Packaging', bill.packagingPaise],
            ['GST', bill.gstPaise],
            ['Delivery', bill.deliveryPaise],
            ['Platform fee', bill.platformFeePaise],
            ['GST on platform fee', bill.platformFeeGstPaise],
            ['Tip', bill.tipPaise],
            ['Round off', bill.roundOffPaise],
          ]
          const shares: [string, number | null][] = [
            ['Restaurant gets', order.restaurantPaise],
            ['Delivery partner gets', order.riderPayPaise],
          ]
          return (
            <>
              <div className="flex items-start justify-between gap-4">
                <Two top={order.number} bottom={dateTime(order.createdAt)} />
                <Badge value={order.status} />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <Two top={order.customer.name} bottom={order.customer.phone} />
                <Two top={order.restaurant.name} bottom={order.restaurant.phone} />
                <Two top={paymentTypes(order.paymentMethod)} bottom="Payment type" />
                <Two top={words(order.paymentStatus)} bottom="Payment status" />
              </div>
              <dl className="space-y-2 border-t border-slate-200 pt-4">
                {lines.filter(([, paise]) => paise !== 0).map(([label, paise]) => (
                  <div key={label} className="flex justify-between text-slate-600">
                    <dt>{label}</dt>
                    <dd>{rupees(paise)}</dd>
                  </div>
                ))}
                <div className="flex justify-between border-t border-slate-200 pt-2 font-bold text-slate-900">
                  <dt>Total</dt>
                  <dd>{rupees(bill.totalPaise)}</dd>
                </div>
              </dl>
              {order.status === 'delivered' && (
                <dl className="space-y-2 rounded-xl bg-slate-50 p-4 text-slate-600">
                  {shares.map(([label, paise]) => (
                    <div key={label} className="flex justify-between">
                      <dt>{label}</dt>
                      <dd>{paise === null ? '—' : rupees(paise)}</dd>
                    </div>
                  ))}
                </dl>
              )}
            </>
          )
        }}
      </LoadState>
    </Window>
  )
}
