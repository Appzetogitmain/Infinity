import { useCallback, useState, type ReactNode } from 'react'
import { foodReportSchema, type FoodReport, type FoodState } from '@shared/contracts/food'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { OrdersPage } from './Orders'
import { api, Cards, control, DataTable, Note, rupees, Two } from './parts'
import { totals } from './totals'

const periods = [['', 'All time'], ['1', 'Last 24 hours'], ['7', 'Last 7 days'], ['30', 'Last 30 days'], ['365', 'Last year']]

/** Loads the report for the period the admin picks. Money is counted from delivered orders. */
function Report({ children }: { children: (report: FoodReport, sums: ReturnType<typeof totals>) => ReactNode }) {
  const [days, setDays] = useState('')
  const fetchReport = useCallback(() => api(`/report${days && `?days=${days}`}`, foodReportSchema), [days])
  const state = useLoad(fetchReport)
  return (
    <>
      <select aria-label="Period" value={days} onChange={(e) => setDays(e.target.value)} className={control}>
        {periods.map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
      <LoadState {...state}>{(report) => <>{children(report, totals(report))}</>}</LoadState>
    </>
  )
}

const count = ({ byStatus }: FoodReport, ...states: FoodState[]) => states.reduce((sum, state) => sum + (byStatus[state] ?? 0), 0)
const allOrders = ({ byStatus }: FoodReport) => Object.values(byStatus).reduce((sum, n) => sum + n, 0)
const average = (total: number, by: number) => (by ? total / by : 0)
const inMinutes = (total: number, by: number) => (by ? `${Math.round(total / by)} min` : 'None yet')

const fetchAll = () => api('/report', foodReportSchema)

export function LiveOperationsPage() {
  return (
    <>
      <LoadState {...useLoad(fetchAll)}>
        {(report) => (
          <Cards
            cards={[
              ['Waiting for restaurant', count(report, 'created')],
              ['Preparing', count(report, 'confirmed', 'preparing', 'ready_for_pickup', 'reached_pickup')],
              ['Out for delivery', count(report, 'picked_up', 'reached_drop')],
              ['Open for over an hour', report.now.overAnHour],
              ['Riders online', report.now.ridersOnline],
              ['Restaurants open', report.now.restaurantsOpen],
            ]}
          />
        )}
      </LoadState>
      <OrdersPage group="live" />
    </>
  )
}

export const BusinessOverviewPage = () => (
  <Report>
    {(report, sums) => (
      <Cards
        cards={[
          ['Total orders', allOrders(report)],
          ['Delivered', count(report, 'delivered')],
          ['Gross revenue', rupees(sums.totalPaise)],
          ['Commission', rupees(sums.commissionPaise)],
          ['Platform total', rupees(sums.platformPaise)],
          ['Customers', report.customers.total],
        ]}
      />
    )}
  </Report>
)

export const RevenuePage = () => (
  <Report>
    {(_, sums) => (
      <Cards
        cards={[
          ['Gross revenue', rupees(sums.totalPaise)],
          ['Commission', rupees(sums.commissionPaise)],
          ['Platform fee', rupees(sums.platformFeePaise)],
          ['Delivery fee', rupees(sums.deliveryPaise)],
          ['Discounts given', rupees(sums.discountPaise + sums.waivedDeliveryPaise)],
          ['Platform total', rupees(sums.platformPaise)],
        ]}
      />
    )}
  </Report>
)

const riderSum = ({ riders }: FoodReport, key: 'deliveries' | 'earnedPaise' | 'cashPaise' | 'minutes' | 'overAnHour') =>
  riders.reduce((sum, rider) => sum + rider[key], 0)

export const DeliveryReportPage = () => (
  <Report>
    {(report) => (
      <Cards
        cards={[
          ['Delivered', count(report, 'delivered')],
          ['Average time', inMinutes(riderSum(report, 'minutes'), riderSum(report, 'deliveries'))],
          ['Took over an hour', riderSum(report, 'overAnHour')],
          ['Partners who delivered', report.riders.length],
        ]}
      />
    )}
  </Report>
)

export const CustomerReportPage = () => (
  <Report>
    {({ customers }, sums) => (
      <Cards
        cards={[
          ['Total customers', customers.total],
          ['Joined in this period', customers.new],
          ['Got an order', customers.ordered],
          ['Got more than one', customers.repeat],
          ['Average order value', rupees(Math.round(average(sums.totalPaise, sums.orders)))],
        ]}
      />
    )}
  </Report>
)

export const PerformancePage = () => (
  <Report>
    {({ riders }) => (
      <DataTable
        columns={['Partner', 'Deliveries', 'Average time', 'Over an hour', 'Earned', 'Cash collected']}
        rows={riders.map((r) => ({
          key: r.id,
          search: `${r.name} ${r.phone}`,
          cells: [
            <Two top={r.name} bottom={r.phone} />,
            r.deliveries,
            inMinutes(r.minutes, r.deliveries),
            r.overAnHour,
            rupees(r.earnedPaise),
            rupees(r.cashPaise),
          ],
        }))}
      />
    )}
  </Report>
)

export const RestaurantSalesPage = () => (
  <Report>
    {({ restaurants }) => (
      <DataTable
        columns={['Restaurant Name', 'Total Food', 'Total Order', 'Total Order Amount', 'Total Discount Given', 'Total Admin Commission', 'Total GST', 'Restaurant Gets']}
        rows={restaurants.map((r) => ({
          key: r.id,
          search: r.name,
          cells: [
            r.name,
            r.dishes,
            r.orders,
            rupees(r.totalPaise),
            rupees(r.discountPaise),
            rupees(r.commissionPaise),
            rupees(r.gstPaise),
            rupees(r.restaurantPaise),
          ],
        }))}
      />
    )}
  </Report>
)

export const CommissionReportPage = () => (
  <Report>
    {({ restaurants }) => (
      <DataTable
        columns={['Restaurant', 'Orders', 'Food Amount', 'Commission']}
        rows={restaurants.map((r) => ({
          key: r.id,
          search: r.name,
          cells: [r.name, r.orders, rupees(r.itemsPaise), rupees(r.commissionPaise)],
        }))}
      />
    )}
  </Report>
)

export const TaxPage = () => (
  <Report>
    {(_, sums) => (
      <>
        <DataTable
          columns={['Income Source', 'Total Income', 'Total Tax']}
          rows={[
            { key: 'food', search: 'food', cells: ['Food and packaging', rupees(sums.itemsPaise + sums.packagingPaise), rupees(sums.gstPaise)] },
            { key: 'fee', search: 'platform fee', cells: ['Platform fee', rupees(sums.platformFeePaise), rupees(sums.platformFeeGstPaise)] },
          ]}
        />
        <Note>GST collected from customers on delivered orders. GST on the commission is not worked out yet.</Note>
      </>
    )}
  </Report>
)

export const FinanceOverviewPage = () => (
  <Report>
    {(report, sums) => (
      <>
        <Cards
          cards={[
            ['Earned by restaurants', rupees(sums.restaurantPaise)],
            ['Earned by partners', rupees(riderSum(report, 'earnedPaise'))],
            ['Commission', rupees(sums.commissionPaise)],
            ['Tax collected', rupees(sums.gstPaise + sums.platformFeeGstPaise)],
          ]}
        />
        <Note>
          These are amounts earned on delivered orders. They do not go down when you pay someone: what was paid and what
          is still due is on the Restaurant Settlements and Delivery Partner Settlements pages.
        </Note>
      </>
    )}
  </Report>
)

export const PaymentsOverviewPage = () => (
  <Report>
    {(report, sums) => (
      <>
        <Cards
          cards={[
            ['Total collected', rupees(sums.totalPaise)],
            ['Still to collect now', rupees(report.now.cashDuePaise)],
            ['Cancelled orders', count(report, 'cancelled_by_customer', 'cancelled_by_restaurant', 'cancelled_by_admin')],
          ]}
        />
        <Note>Every order is cash on delivery. Failed and refunded payments appear once online payment is built.</Note>
      </>
    )}
  </Report>
)
