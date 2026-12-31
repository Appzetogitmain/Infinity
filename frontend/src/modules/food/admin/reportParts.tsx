import { useEffect, useState } from 'react'
import { z } from 'zod'
import { foodOrderSchema } from '@shared/contracts/food'
import type { Overview } from '@shared/contracts/food/finance'
import { control, Window } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { api, Badge, dateTime, rupees, Two, words } from './parts'

/** What the payment, finance and report pages share. The parts that are not only for Food are in `admin/board`. */

export { ExportMenu, Filters, Fresh, indianDay, ListTitle, oneDay, PAGE_ROWS, Pages, usePage, usePeriod, useSearch, withQuery } from '../../../admin/board/lists'

/* ---------- Loading ---------- */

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
