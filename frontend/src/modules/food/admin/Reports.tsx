import { useState, type ReactNode } from 'react'
import { orderReportSchema, shopReportSchema, type ShopReport } from '@shared/contracts/food/finance'
import { Cell, control, SearchBox, StatCards, TableCard, Thumb, usePager, Window } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { dateTime, Note, rupees, smallButton, Two } from './parts'
import {
  ExportMenu, Filters, Fresh, ListTitle, PAGE_ROWS, Pages, useAnswer, usePage, usePeriod, useSearch, withQuery, ZoneChoice,
} from './reportParts'

export {
  BusinessOverviewPage, CustomerReportPage, DeliveryReportPage, FinanceOverviewPage, PaymentsOverviewPage, RevenuePage,
} from './Overviews'

/* ---------- Restaurants: sales, commission and tax ---------- */

type Shop = ShopReport['rows'][number]
type Days = { from?: string; to?: string }

/** Loads the restaurants for the filters. `children` draws the table of one page. */
function ShopReportPage({ title, columns, cells, children }: {
  title: string
  columns: string[]
  /** One line of the export. Money in rupees. */
  cells: (shop: Shop) => (string | number)[]
  children: (report: ShopReport, days: Days, tools: ReactNode) => ReactNode
}) {
  const [zoneId, setZone] = useState('')
  const [isActive, setActive] = useState('')
  const { days, picker, reset } = usePeriod()
  const { query, setQuery, settled } = useSearch()
  const state = useAnswer(withQuery('/reports/restaurants', { ...days, zoneId, isActive, search: settled }), shopReportSchema)
  return (
    <>
      <Filters
        onReset={() => {
          setZone('')
          setActive('')
          setQuery('')
          reset()
        }}
      >
        <ZoneChoice value={zoneId} onChange={setZone} />
        <select aria-label="Active or not" value={isActive} onChange={(e) => setActive(e.target.value)} className={control}>
          <option value="">Active and inactive</option>
          <option value="true">Active</option>
          <option value="false">Inactive</option>
        </select>
        {picker}
      </Filters>
      <LoadState {...state}>
        {(report) => (
          <Fresh isLoading={state.isLoading}>
            {children(
              report,
              days,
              <ListTitle title={title} total={report.rows.length}>
                <SearchBox value={query} onChange={setQuery} label="Search restaurant name" />
                <ExportMenu
                  title={title}
                  columns={['SI', ...columns]}
                  disabled={!report.rows.length}
                  load={() => report.rows.map((shop, index) => [index + 1, ...cells(shop)])}
                />
              </ListTitle>
            )}
          </Fresh>
        )}
      </LoadState>
    </>
  )
}

const ShopName = ({ shop, note }: { shop: Shop; note?: string }) => (
  <div className="flex items-center gap-3">
    <Thumb src={shop.logo} name={shop.name} className="size-9" />
    <Two top={shop.name} bottom={note ?? (shop.isActive ? '' : 'Inactive')} />
  </div>
)
const rated = (shop: Shop) => (shop.ratingCount ? `★ ${shop.rating.toFixed(1)} (${shop.ratingCount.toLocaleString('en-IN')})` : 'Not rated')
const deliveredNote = 'Delivered orders only, each counted on the day it was delivered. Every approved restaurant is listed, also without an order.'

/** A table of restaurants with a line of totals at the end. */
function ShopTable({ report, columns, row, sums }: {
  report: ShopReport
  columns: string[]
  row: (shop: Shop) => ReactNode[]
  /** The totals, for the columns after the name. */
  sums: ReactNode[]
}) {
  const { shown, start, pager } = usePager(report.rows)
  return (
    <TableCard columns={['SI', ...columns]} isEmpty={!report.rows.length} empty="No Data Found" emptyNote="No restaurant matches these filters." footer={pager}>
      {shown.map((shop, index) => (
        <tr key={shop.id} className="hover:bg-slate-50/80">
          <Cell>{start + index + 1}</Cell>
          {row(shop).map((cell, column) => (
            <Cell key={columns[column]}>{cell}</Cell>
          ))}
        </tr>
      ))}
      {report.rows.length > 0 && (
        <tr className="bg-slate-50 font-bold">
          <Cell />
          <Cell className="whitespace-nowrap text-slate-900">All {report.rows.length.toLocaleString('en-IN')} restaurants</Cell>
          {sums.map((cell, column) => (
            <Cell key={columns[column + 1]} className="whitespace-nowrap text-slate-900">
              {cell}
            </Cell>
          ))}
        </tr>
      )}
    </TableCard>
  )
}

const salesColumns = [
  'Restaurant Name', 'Total Food', 'Total Order', 'Total Order Amount', 'Total Discount Given', 'Total Admin Commission', 'Total GST',
  'Restaurant Gets', 'Average Ratings',
]
export const RestaurantSalesPage = () => (
  <ShopReportPage
    title="Restaurant Report"
    columns={salesColumns}
    cells={(shop) => [
      shop.name, shop.dishes, shop.orders, shop.totalPaise / 100, shop.discountPaise / 100, shop.commissionPaise / 100,
      shop.gstPaise / 100, shop.restaurantPaise / 100, rated(shop),
    ]}
  >
    {(report, _, tools) => (
      <>
        {tools}
        <ShopTable
          report={report}
          columns={salesColumns}
          row={(shop) => [
            <ShopName shop={shop} />, shop.dishes, shop.orders, rupees(shop.totalPaise), rupees(shop.discountPaise),
            rupees(shop.commissionPaise), rupees(shop.gstPaise), rupees(shop.restaurantPaise), rated(shop),
          ]}
          sums={[
            report.totals.dishes, report.totals.orders, rupees(report.totals.totalPaise), rupees(report.totals.discountPaise),
            rupees(report.totals.commissionPaise), rupees(report.totals.gstPaise), rupees(report.totals.restaurantPaise), '',
          ]}
        />
        <Note>{deliveredNote} “Total Food” is the number of dishes sold.</Note>
      </>
    )}
  </ShopReportPage>
)

const commissionColumns = ['Restaurant', 'Rate Now', 'Orders', 'Food Amount', 'Commission', 'Restaurant Gets']
const percent = (bps: number) => `${bps / 100}%`
export const CommissionReportPage = () => (
  <ShopReportPage
    title="Commission Report"
    columns={commissionColumns}
    cells={(shop) => [shop.name, percent(shop.commissionBps), shop.orders, shop.itemsPaise / 100, shop.commissionPaise / 100, shop.restaurantPaise / 100]}
  >
    {(report, _, tools) => (
      <>
        <StatCards
          stats={[
            { label: 'Commission earned', value: rupees(report.totals.commissionPaise) },
            { label: 'Food sold', value: rupees(report.totals.itemsPaise) },
            { label: 'Restaurants get', value: rupees(report.totals.restaurantPaise) },
            { label: 'Delivered orders', value: report.totals.orders },
          ]}
        />
        {tools}
        <ShopTable
          report={report}
          columns={commissionColumns}
          row={(shop) => [
            <ShopName shop={shop} />, percent(shop.commissionBps), shop.orders, rupees(shop.itemsPaise), rupees(shop.commissionPaise),
            rupees(shop.restaurantPaise),
          ]}
          sums={['', report.totals.orders, rupees(report.totals.itemsPaise), rupees(report.totals.commissionPaise), rupees(report.totals.restaurantPaise)]}
        />
        <Note>
          {deliveredNote} Commission is on the food without GST, before any coupon. An order keeps the rate it was placed with, so it can
          differ from the rate now.
        </Note>
      </>
    )}
  </ShopReportPage>
)

/** The delivered orders behind one line of the tax report. */
function TaxDetail({ shop, days, onClose }: { shop: Shop; days: Days; onClose: () => void }) {
  const [page, setPage] = usePage(shop.id)
  const state = useAnswer(
    withQuery('/reports/orders', { ...days, by: 'delivered', restaurantId: shop.id, page, limit: PAGE_ROWS }),
    orderReportSchema
  )
  return (
    <Window title={`Tax Details: ${shop.name}`} wide onClose={onClose}>
      <LoadState {...state}>
        {({ rows, total }) => (
          <Fresh isLoading={state.isLoading}>
            <TableCard
              columns={['Order ID', 'Delivered', 'Amount', 'Tax']}
              isEmpty={!rows.length}
              empty="No orders in this period"
              footer={<Pages page={page} total={total} onPage={setPage} />}
            >
              {rows.map((row) => (
                <tr key={row.id}>
                  <Cell className="font-medium">{row.number}</Cell>
                  <Cell>{dateTime(row.deliveredAt ?? row.createdAt)}</Cell>
                  <Cell>{rupees(row.totalPaise)}</Cell>
                  <Cell className="font-semibold text-rose-600">{rupees(row.taxPaise)}</Cell>
                </tr>
              ))}
            </TableCard>
          </Fresh>
        )}
      </LoadState>
    </Window>
  )
}

const taxOf = (row: Pick<Shop, 'gstPaise' | 'platformFeeGstPaise'>) => row.gstPaise + row.platformFeeGstPaise
const taxColumns = ['Income Source', 'Total Income', 'GST on Food', 'GST on Platform Fee', 'Total Tax']
export function TaxPage() {
  const [open, setOpen] = useState<Shop>()
  return (
    <ShopReportPage
      title="Tax Report"
      columns={taxColumns}
      cells={(shop) => [shop.name, shop.totalPaise / 100, shop.gstPaise / 100, shop.platformFeeGstPaise / 100, taxOf(shop) / 100]}
    >
      {(report, days, tools) => (
        <>
          <StatCards
            stats={[
              { label: 'Total Income', value: rupees(report.totals.totalPaise), note: 'What customers paid' },
              { label: 'Total Tax', value: rupees(taxOf(report.totals)) },
              { label: 'GST on food and packaging', value: rupees(report.totals.gstPaise) },
              { label: 'GST on the platform fee', value: rupees(report.totals.platformFeeGstPaise) },
            ]}
          />
          {tools}
          <ShopTable
            report={report}
            columns={[...taxColumns, 'Action']}
            row={(shop) => [
              <ShopName shop={shop} />, rupees(shop.totalPaise), rupees(shop.gstPaise), rupees(shop.platformFeeGstPaise),
              <strong>{rupees(taxOf(shop))}</strong>,
              <button type="button" disabled={!shop.orders} onClick={() => setOpen(shop)} className={smallButton}>
                View
              </button>,
            ]}
            sums={[
              rupees(report.totals.totalPaise), rupees(report.totals.gstPaise), rupees(report.totals.platformFeeGstPaise),
              rupees(taxOf(report.totals)), '',
            ]}
          />
          <Note>
            {deliveredNote} This adds up the GST that was charged on each order. It is not worked out again at another rate. GST on the
            commission is not worked out yet.
          </Note>
          {open && <TaxDetail key={open.id} shop={open} days={days} onClose={() => setOpen(undefined)} />}
        </>
      )}
    </ShopReportPage>
  )
}
