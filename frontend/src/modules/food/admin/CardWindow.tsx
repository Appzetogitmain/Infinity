import { useCallback, type ReactNode } from 'react'
import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { z } from 'zod'
import type { FoodState } from '@shared/contracts/food'
import type { ShopReport } from '@shared/contracts/food/finance'
import { orderDeskSchema, type DashboardPeriod, type FoodDashboard } from '@shared/contracts/food/order-desk'
import { peopleCustomersSchema } from '@shared/contracts/food/people'
import { plainButton, Window } from '../../../admin/look'
import type { Metric } from '../../../admin/metrics'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { count, daysOf, soFar } from './dashboardData'
import { BarList, Nothing, Sum } from '../../../admin/board/bars'
import { ColumnChart, monthName } from '../../../admin/board/columns'
import { api, Badge, dateTime, rupees, words } from './parts'
import { withQuery } from './reportParts'

/** What opens over the dashboard when a number is picked: only what is behind that number. */

const blue = '#257de0'
const violet = '#6a4ce2'
const whole = (value: number) => value.toLocaleString('en-IN')
const short = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', notation: 'compact', maximumFractionDigits: 1 })
const shortRupees = (paise: number) => short.format(paise / 100)

const Part = ({ title, children }: { title: string; children: ReactNode }) => (
  <section>
    <h3 className="mb-3 text-sm font-semibold text-slate-800">{title}</h3>
    {children}
  </section>
)

/** This year by month, up to this month. */
function ByMonth({ title, months, pick, color, format }: {
  title: string
  months: FoodDashboard['months']
  pick: (month: FoodDashboard['months'][number]) => number
  color: string
  format: (value: number) => string
}) {
  const values = soFar(months).map(pick)
  return (
    <Part title={title}>
      {values.some(Boolean) ? (
        <ColumnChart labels={months.map((month) => monthName(month.month))} name={title} color={color} values={values} format={format} height={220} />
      ) : (
        <Nothing>Nothing yet this year</Nothing>
      )}
    </Part>
  )
}

type Sales = { data: ShopReport | undefined; error: string | undefined; reload: () => void }

/** The restaurants behind a sum of money, the biggest first. */
function ByRestaurant({ title, sales, pick }: { title: string; sales: Sales; pick: (row: ShopReport['rows'][number]) => number }) {
  return (
    <Part title={title}>
      <LoadState {...sales}>
        {({ rows }) => {
          const best = rows.filter((row) => pick(row) > 0).sort((a, b) => pick(b) - pick(a)).slice(0, 8)
          if (!best.length) return <Nothing>No restaurant has any in this period</Nothing>
          return <BarList color={blue} rows={best.map((row) => ({ id: row.id, name: row.name, value: pick(row), note: `${whole(row.orders)} orders`, figure: rupees(pick(row)) }))} />
        }}
      </LoadState>
    </Part>
  )
}

/* ---------- The lists ---------- */

type Row = { id: string; name: string; note: string; figure: ReactNode }
type List = { rows: Row[]; total: number }
const SHOWN = 10
const firstOf = (rows: Row[]): List => ({ rows: rows.slice(0, SHOWN), total: rows.length })

const restaurantsSchema = z.array(z.object({ id: z.uuid(), name: z.string(), area: z.string(), city: z.string(), isActive: z.boolean(), commissionBps: z.number() }))
const partnersSchema = z.array(z.object({ accountId: z.uuid(), name: z.string(), phone: z.string(), vehicleType: z.string(), isOnline: z.boolean() }))
const dishesSchema = z.array(z.object({ id: z.uuid(), name: z.string(), restaurantName: z.string(), pricePaise: z.number(), approvalStatus: z.string() }))

const orderList = (group: 'all' | 'pending' | 'delivered') => async (period: DashboardPeriod): Promise<List> => {
  const { orders, total } = await api(withQuery('/order-desk', { group, limit: SHOWN, ...daysOf(period) }), orderDeskSchema)
  return {
    total,
    rows: orders.map((order) => ({
      id: order.id,
      name: `${order.number} · ${order.customer.name}`,
      note: `${order.restaurant.name} · ${dateTime(order.createdAt)}`,
      figure: (
        <>
          <span className="font-semibold text-slate-900">{rupees(order.bill.totalPaise)}</span>
          <Badge value={order.status} />
        </>
      ),
    })),
  }
}

const restaurantList = (status: 'approved' | 'pending') => async () =>
  firstOf(
    (await api(`/restaurants?status=${status}`, restaurantsSchema)).map((shop) => ({
      id: shop.id,
      name: shop.name,
      note: [shop.area, shop.city].filter(Boolean).join(', '),
      figure: status === 'approved' ? <span className="text-xs text-slate-500">{shop.isActive ? 'On' : 'Off'} · {shop.commissionBps / 100}% commission</span> : <Badge value="pending" />,
    }))
  )

const partnerList = (status: 'approved' | 'pending') => async () => {
  const partners = await api(`/people/delivery-partners?status=${status}`, partnersSchema)
  return firstOf(
    partners
      .sort((a, b) => Number(b.isOnline) - Number(a.isOnline))
      .map((partner) => ({
        id: partner.accountId,
        name: partner.name,
        note: [partner.phone, words(partner.vehicleType)].filter(Boolean).join(' · '),
        figure: status === 'approved' ? <span className={`text-xs ${partner.isOnline ? 'text-emerald-600' : 'text-slate-400'}`}>{partner.isOnline ? 'Online' : 'Offline'}</span> : <Badge value="pending" />,
      }))
  )
}

const dishList = (path: '/items' | '/addons') => async () =>
  firstOf(
    (await api(path, dishesSchema))
      .filter((dish) => dish.approvalStatus === 'approved')
      .map((dish) => ({ id: dish.id, name: dish.name, note: dish.restaurantName, figure: <span className="font-semibold text-slate-900">{rupees(dish.pricePaise)}</span> }))
  )

const customerList = async (): Promise<List> => {
  const { rows, total } = await api(`/people/customers?sort=newest&limit=${SHOWN}`, peopleCustomersSchema)
  return {
    total,
    rows: rows.map((customer) => ({
      id: customer.id,
      name: customer.name || customer.phone,
      note: `${customer.phone} · ${whole(customer.orders)} orders`,
      figure: <span className="font-semibold text-slate-900">{rupees(customer.spentPaise)}</span>,
    })),
  }
}

/** The boxes that show a list, by their title. */
const lists: Record<string, { heading: string; load: (period: DashboardPeriod) => Promise<List> }> = {
  'All orders': { heading: 'The newest orders', load: orderList('all') },
  'Pending orders': { heading: 'Waiting for the restaurant', load: orderList('pending') },
  'Completed orders': { heading: 'The newest delivered orders', load: orderList('delivered') },
  'Total restaurants': { heading: 'Restaurants', load: restaurantList('approved') },
  'Restaurant requests': { heading: 'Waiting for approval', load: restaurantList('pending') },
  'Total delivery partners': { heading: 'Delivery partners, online first', load: partnerList('approved') },
  'Delivery partner requests': { heading: 'Waiting for verification', load: partnerList('pending') },
  'Total foods': { heading: 'Approved dishes', load: dishList('/items') },
  'Total add-ons': { heading: 'Approved add-ons', load: dishList('/addons') },
  'Total customers': { heading: 'The newest customers', load: customerList },
}

function Listed({ title, period }: { title: string; period: DashboardPeriod }) {
  const { heading, load } = lists[title]!
  const state = useLoad(useCallback(() => load(period), [load, period]))
  return (
    <Part title={heading}>
      <LoadState {...state}>
        {({ rows, total }) =>
          rows.length ? (
            <>
              <ul className="divide-y divide-slate-100">
                {rows.map((row) => (
                  <li key={row.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-slate-900">{row.name}</p>
                      <p className="truncate text-xs text-slate-500">{row.note}</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-3 text-sm">{row.figure}</div>
                  </li>
                ))}
              </ul>
              {total > rows.length && (
                <p className="mt-2 text-xs text-slate-500">
                  {whole(rows.length)} of {whole(total)} shown. The full page has all of them.
                </p>
              )}
            </>
          ) : (
            <Nothing>Nothing here</Nothing>
          )
        }
      </LoadState>
    </Part>
  )
}

/* ---------- The window ---------- */

/** What is behind each box of money, and the orders box. */
function behind(title: string, data: FoodDashboard, sales: Sales) {
  const { money, months } = data
  const delivery = (
    <Sum
      format={rupees}
      lines={[
        ['Customers paid for delivery', money.deliveryPaise],
        ['Less pay of delivery partners, tips included', money.riderPayPaise],
        ['Left after their pay', money.deliveryPaise - money.riderPayPaise],
      ]}
    />
  )
  switch (title) {
    case 'Gross revenue':
      return (
        <>
          <ByMonth title="Revenue by month" months={months} pick={(month) => month.revenuePaise} color={blue} format={shortRupees} />
          <ByRestaurant title="Restaurants by sales" sales={sales} pick={(row) => row.totalPaise} />
        </>
      )
    case 'Commission earned':
      return (
        <>
          <ByMonth title="Commission by month" months={months} pick={(month) => month.commissionPaise} color="#a855f7" format={shortRupees} />
          <ByRestaurant title="Restaurants by commission" sales={sales} pick={(row) => row.commissionPaise} />
        </>
      )
    case 'Delivery fee (from users)':
    case 'Delivery net':
      return delivery
    case 'Platform fee':
      return <ByRestaurant title="Platform fee by restaurant" sales={sales} pick={(row) => row.platformFeePaise} />
    case 'GST':
      return <ByRestaurant title="GST by restaurant" sales={sales} pick={(row) => row.gstPaise + row.platformFeeGstPaise} />
    case 'Platform Total':
      return (
        <>
          <Sum
            format={rupees}
            lines={[
              ['Customers paid', money.revenuePaise],
              ["Less restaurants' share", money.revenuePaise - money.riderPayPaise - money.platformPaise],
              ["Less delivery partners' pay", money.riderPayPaise],
              ['Left for the platform', money.platformPaise],
            ]}
          />
          <ByRestaurant title="Platform share by restaurant" sales={sales} pick={(row) => row.platformPaise} />
        </>
      )
    case 'All orders':
      return (
        <>
          <Part title="By status">
            {count(data) ? (
              <BarList
                color={violet}
                rows={(Object.keys(data.byStatus) as FoodState[]).map((status) => ({ id: status, name: words(status), value: count(data, status), figure: whole(count(data, status)) }))}
              />
            ) : (
              <Nothing>No orders in this period</Nothing>
            )}
          </Part>
          <ByMonth title="Orders by month" months={months} pick={(month) => month.orders} color={violet} format={whole} />
        </>
      )
    default:
      return null
  }
}

export function CardWindow({ box, data, sales, period, isZone, onClose }: {
  box: Metric
  data: FoodDashboard
  sales: Sales
  period: DashboardPeriod
  /** A zone is chosen. The lists of orders cannot be narrowed to it. */
  isZone: boolean
  onClose: () => void
}) {
  return (
    <Window title={box.title} note={box.helper} onClose={onClose} wide overPage>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-3xl font-semibold text-slate-900">{typeof box.value === 'number' ? whole(box.value) : box.value}</p>
        <Link to={box.to} className={plainButton}>
          Open full page <ArrowRight className="size-4" />
        </Link>
      </div>
      <div className="space-y-6 pt-2">
        {behind(box.title, data, sales)}
        {lists[box.title] && <Listed key={box.title} title={box.title} period={period} />}
        {isZone && box.title.endsWith('orders') && <p className="text-xs text-slate-500">The list of orders is of every zone.</p>}
      </div>
    </Window>
  )
}
