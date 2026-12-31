import { useCallback, useState } from 'react'
import { AlarmClock, IndianRupee, Percent, ShoppingBag, Store } from 'lucide-react'
import { adminBoardSchema, type AdminBoard } from '@shared/contracts/laundry/board'
import { ExportMenu, Filters, Fresh, ListTitle, usePeriod, withQuery } from '../../../admin/board/lists'
import { SmallNote } from '../../../admin/board/summary'
import { whole } from '../../../admin/board/words'
import { rupees } from '../../../admin/kit'
import { Cell, control, SearchBox, StatCards, TableCard, usePager, type Stat } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { api, useCities } from './api'

type Shop = AdminBoard['shops'][number]
type Column = { head: string; show: (shop: Shop) => string; save?: (shop: Shop) => string | number }
const money = (head: string, value: (shop: Shop) => number): Column => ({ head, show: (shop) => rupees(value(shop)), save: (shop) => value(shop) / 100 })
const number = (head: string, value: (shop: Shop) => number): Column => ({ head, show: (shop) => whole(value(shop)), save: value })
const share = (part: number, of: number) => (of ? `${Math.round((part / of) * 100)}%` : '—')

/** One line for each shop that had an order in the period. */
function ShopReport({ title, columns, stats, note }: { title: string; columns: Column[]; stats: (data: AdminBoard) => Stat[]; note: string }) {
  const { days: { from, to }, picker, reset, label } = usePeriod()
  const [city, setCity] = useState('')
  const [search, setSearch] = useState('')
  const cities = useCities()
  const state = useLoad(useCallback(() => api(withQuery('/board', { from, to, city }), adminBoardSchema), [from, to, city]))
  const rows = (state.data?.shops ?? []).filter((shop) => `${shop.name} ${shop.city}`.toLowerCase().includes(search.trim().toLowerCase()))
  const { shown, start, pager } = usePager(rows)
  return (
    <div className="space-y-6">
      <Filters onReset={() => { reset(); setCity(''); setSearch('') }}>
        {picker}
        <select aria-label="City" value={city} onChange={(e) => setCity(e.target.value)} className={control}><option value="">All cities</option>{cities.map((one) => <option key={one}>{one}</option>)}</select>
        <SearchBox label="Shop or city" value={search} onChange={setSearch} />
      </Filters>
      <LoadState {...state}>
        {(data) => (
          <Fresh isLoading={state.isUpdating}>
            <StatCards stats={stats(data)} />
            <ListTitle title={title} total={rows.length}><span className="text-sm text-slate-500">{label}</span><ExportMenu title={title} columns={['SI', 'Shop', 'City', ...columns.map(({ head }) => head)]} disabled={!rows.length} load={() => rows.map((shop, i) => [i + 1, shop.name, shop.city, ...columns.map(({ show, save }) => (save ?? show)(shop))])} /></ListTitle>
            <TableCard columns={['SI', 'Shop', ...columns.map(({ head }) => ({ label: head, className: 'text-right' }))]} isEmpty={!rows.length} empty="No Data Found" emptyNote="No shop had an order in this period." footer={pager}>
              {shown.map((shop, i) => (
                <tr key={shop.id} className="hover:bg-slate-50/80">
                  <Cell>{start + i + 1}</Cell><Cell><p className="font-medium text-slate-900">{shop.name}</p><p className="text-xs text-slate-500">{shop.city}</p></Cell>
                  {columns.map(({ head, show }) => <Cell key={head} className="text-right whitespace-nowrap">{show(shop)}</Cell>)}
                </tr>
              ))}
            </TableCard>
            <SmallNote>{note}</SmallNote>
          </Fresh>
        )}
      </LoadState>
    </div>
  )
}

const sold = 'An order counts on the day it was placed, and its money once it is delivered.'
export const ShopSalesPage = () => (
  <ShopReport title="Shop Sales" note={`${sold} Lost orders are those cancelled, declined, not answered or given back.`}
    columns={[number('Orders', (one) => one.orders), number('Delivered', (one) => one.delivered), number('Lost', (one) => one.cancelled), { head: 'Late', show: (one) => `${whole(one.late)} (${share(one.late, one.delivered)})`, save: (one) => one.late }, { head: 'Accepts in', show: (one) => (one.accepted ? `${one.acceptMinutes} min` : '—') }, money('Sales', (one) => one.revenuePaise), { head: 'Average', show: (one) => (one.delivered ? rupees(Math.round(one.revenuePaise / one.delivered)) : '—'), save: (one) => (one.delivered ? Math.round(one.revenuePaise / one.delivered) / 100 : 0) }]}
    stats={({ shops, money: all }) => [{ label: 'Shops with orders', value: shops.length, icon: Store }, { label: 'Delivered orders', value: all.orders, icon: ShoppingBag, tone: 'green' }, { label: 'Sales', value: rupees(all.revenuePaise), icon: IndianRupee, tone: 'green' }, { label: 'Late', value: shops.reduce((sum, one) => sum + one.late, 0), icon: AlarmClock, tone: 'red' }]} />
)
export const CommissionReportPage = () => (
  <ShopReport title="Commission Report" note={`${sold} The shop gets its services less discounts and commission, and the fees of journeys that it makes itself. Refunds that it pays are taken from its payout. Plans are not in this list.`}
    columns={[number('Delivered', (one) => one.delivered), money('Sales', (one) => one.revenuePaise), money('Commission', (one) => one.commissionPaise), { head: 'Of sales', show: (one) => share(one.commissionPaise, one.revenuePaise) }, money('Shop gets', (one) => one.shopPaise), money('Refunds', (one) => one.claimsPaise)]}
    stats={({ money: all }) => [{ label: 'Sales', value: rupees(all.revenuePaise), icon: IndianRupee, tone: 'green' }, { label: 'Commission', value: rupees(all.commissionPaise), icon: Percent }, { label: 'Shops get', value: rupees(all.shopPaise), icon: Store, tone: 'violet' }, { label: 'Commission on plans', value: rupees(all.planCommissionPaise), icon: Percent, tone: 'amber' }]} />
)
