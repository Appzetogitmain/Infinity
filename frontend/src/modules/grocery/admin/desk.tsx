import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { z } from 'zod'
import type { GroceryState } from '@shared/contracts/grocery'
import { card, control, Field, Pill, plainButton, type Tone } from '../../../admin/look'
import { useLoad } from '../../../shell/useLoad'
import { api, words } from './parts'

/** What the order, report and customer pages share. */

/* ---------- Requests ---------- */

/** "a=1&b=2", without the filters that are not set. */
export const queryOf = (filters: Record<string, string | number | undefined>) =>
  new URLSearchParams(Object.entries(filters).flatMap(([name, value]) => (value === undefined || value === '' ? [] : [[name, String(value)]]))).toString()
export const joinQuery = (...parts: string[]) => parts.filter(Boolean).join('&')

/** The same as useLoad, but an answer to an older question never replaces a newer one. For pages that filter or refresh. */
export function useNewest<T>(fetcher: () => Promise<T>) {
  const newest = useRef<Promise<T> | undefined>(undefined)
  const load = useCallback((): Promise<T> => {
    const mine = fetcher()
    newest.current = mine
    const isOld = () => newest.current !== undefined && newest.current !== mine
    return mine.then(
      (answer) => (isOld() ? newest.current! : answer),
      (reason: unknown) => {
        if (isOld()) return newest.current!
        throw reason
      }
    )
  }, [fetcher])
  return useLoad(load)
}

/** The value once nobody has typed for a moment. */
export function useSettled(value: string) {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value.trim()), 350)
    return () => clearTimeout(timer)
  }, [value])
  return settled
}

/** Runs again and again while the page is open and seen. */
export function useEvery(ms: number, run: () => unknown) {
  const latest = useRef(run)
  useEffect(() => {
    latest.current = run
  })
  useEffect(() => {
    const timer = setInterval(() => {
      if (!document.hidden) latest.current()
    }, ms)
    return () => clearInterval(timer)
  }, [ms])
}

/* ---------- Filters ---------- */

/** The white card with the filters of a page. */
export const Filters = ({ children, note, onReset }: { children: ReactNode; note?: ReactNode; onReset: () => void }) => (
  <div className={`${card} space-y-4 p-6`}>
    <div className="flex flex-wrap items-end gap-4">
      {children}
      <button type="button" onClick={onReset} className={plainButton}>
        Reset
      </button>
    </div>
    {note && <p className="text-sm text-slate-500">{note}</p>}
  </div>
)

const storeNamesSchema = z.array(z.object({ id: z.uuid(), name: z.string() }))
const fetchStores = () => api('/stores', storeNamesSchema)

export function StoreSelect({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const { data, error } = useLoad(fetchStores)
  return (
    <Field label="Seller" note={error && 'The sellers could not be loaded.'}>
      <select value={value} onChange={(e) => onChange(e.target.value)} className={control}>
        <option value="">All sellers</option>
        {data?.map((store) => (
          <option key={store.id} value={store.id}>
            {store.name}
          </option>
        ))}
      </select>
    </Field>
  )
}

/* ---------- Tables ---------- */

/** The pages of a list that the server splits. */
export function ServerPager({ page, size, total, noun, onPage }: { page: number; size: number; total: number; noun: string; onPage: (page: number) => void }) {
  const last = Math.max(1, Math.ceil(total / size))
  if (last === 1 && page === 1) return null
  const arrow = 'rounded-lg border border-slate-300 p-1.5 text-slate-600 hover:bg-slate-50 disabled:opacity-40'
  const start = (page - 1) * size
  return (
    <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3 text-sm text-slate-500">
      <span>
        {Math.min(start + 1, total)} to {Math.min(start + size, total)} of {total.toLocaleString('en-IN')} {noun}
      </span>
      <div className="flex items-center gap-2">
        <button type="button" aria-label="Previous page" disabled={page <= 1} onClick={() => onPage(Math.min(page - 1, last))} className={arrow}>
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

/* ---------- Words for an order ---------- */

const statuses: Record<GroceryState, [label: string, tone: Tone]> = {
  created: ['Pending', 'blue'],
  confirmed: ['Accepted', 'green'],
  preparing: ['Processing', 'amber'],
  ready_for_pickup: ['Packed / Ready', 'violet'],
  reached_pickup: ['Assigned to Delivery', 'violet'],
  picked_up: ['Out for Delivery', 'amber'],
  reached_drop: ['Out for Delivery', 'amber'],
  delivered: ['Delivered', 'green'],
  cancelled_by_customer: ['Cancelled by Customer', 'red'],
  cancelled_by_restaurant: ['Cancelled by Seller', 'red'],
  cancelled_by_admin: ['Cancelled', 'red'],
}
export const statusLabel = (status: string) => statuses[status as GroceryState]?.[0] ?? words(status)
export const StatusPill = ({ status }: { status: string }) => <Pill tone={statuses[status as GroceryState]?.[1]}>{statusLabel(status)}</Pill>
export const isCancelled = (status: string) => status.startsWith('cancelled')

const payment: Record<string, [label: string, colour: string]> = {
  due: ['Pending', 'text-amber-600'],
  paid: ['Paid', 'text-emerald-600'],
  not_needed: ['Not needed', 'text-slate-500'],
}
export const paymentLabel = (status: string) => payment[status]?.[0] ?? words(status)
export const PaymentStatus = ({ status }: { status: string }) => (
  <span className={`font-medium ${payment[status]?.[1] ?? 'text-slate-600'}`}>{paymentLabel(status)}</span>
)
export const methodLabel = (method: string) => (method === 'cash' ? 'Cash on Delivery' : words(method))

/** A place on Google Maps. Opens in a new tab and needs no key. */
export const mapUrl = ({ latitude, longitude }: { latitude: number; longitude: number }) =>
  `https://www.google.com/maps?q=${latitude},${longitude}`
/** A page of this module's admin. */
export const pageOf = (slug: string) => `/admin/modules/grocery/${slug}`
