import { useCallback, useState } from 'react'
import { foodTrendsSchema, type DashboardPeriod, type FoodTops, type FoodTrends } from '@shared/contracts/food/order-desk'
import { useLoad } from '../../../shell/useLoad'
import { Donut, ink, SmoothArea } from '../../../admin/board/charts'
import { PillSelect, Tile } from '../../../admin/board/tiles'
import { dayName, shortRupees, total } from './boardPanels'
import { periodNames } from './dashboardData'
import { BarList, Nothing } from '../../../admin/board/bars'
import { ColumnChart, monthName } from '../../../admin/board/columns'
import { api, rupees } from './parts'

/** How things move over time, and how the restaurants answer. */

const whole = (value: number) => value.toLocaleString('en-IN')
const month = ({ month }: { month: string }) => monthName(Number(month.slice(5)))

export function useTrends(zoneId: string) {
  const fetchTrends = useCallback(() => api(`/dashboard/trends${zoneId && `?zoneId=${zoneId}`}`, foodTrendsSchema), [zoneId])
  return useLoad(fetchTrends)
}

/** The delivery times of the last 30 days. `late` is how many took longer than the time shown at checkout. */
export function delivery(days: FoodTrends['days']) {
  const timed = total(days, (day) => day.timed)
  const late = total(days, (day) => day.late)
  return { timed, late, average: timed ? Math.round(total(days, (day) => day.minutes * day.timed) / timed) : 0 }
}

export function DeliveryTile({ days, className }: { days: FoodTrends['days']; className: string }) {
  const [by, setBy] = useState<'minutes' | 'late'>('minutes')
  const { timed, late, average } = delivery(days)
  return (
    <Tile
      title="Delivery time"
      note={timed ? `${average} min on average in the last 30 days` : 'The last 30 days'}
      className={className}
      action={<PillSelect label="Delivery numbers" value={by} onChange={setBy} options={[{ value: 'minutes', label: 'Minutes' }, { value: 'late', label: 'Late orders' }]} />}
    >
      {timed ? (
        <SmoothArea
          key={by}
          labels={days.map(({ day }) => dayName(day))}
          values={days.map((day) => (by === 'minutes' ? day.minutes : day.late))}
          name={by === 'minutes' ? 'Average time' : 'Late orders'}
          color={by === 'minutes' ? ink.blue : ink.red}
          format={by === 'minutes' ? (value) => `${value} min` : whole}
          detail={(i) => `${whole(days[i]!.late)} of ${whole(days[i]!.timed)} late`}
        />
      ) : (
        <Nothing>No order was delivered in the last 30 days</Nothing>
      )}
      {late > 0 && <p className="mt-2 text-[11px] text-slate-500">Late means longer than the time shown at checkout: cooking and ride.</p>}
    </Tile>
  )
}

export function LateTile({ days, className }: { days: FoodTrends['days']; className: string }) {
  const { timed, late } = delivery(days)
  return (
    <Tile title="Late deliveries" note="The last 30 days" className={className}>
      <Donut
        title="Delivered"
        parts={[
          { label: 'On time', value: timed - late, color: 'var(--chart-soft)' },
          { label: 'Late', value: late, color: ink.red },
        ]}
      />
    </Tile>
  )
}

export function OrderValueTile({ months, className }: { months: FoodTrends['months']; className: string }) {
  const values = months.map((one) => (one.orders ? Math.round(one.salesPaise / one.orders) : 0))
  const orders = total(months, (one) => one.orders)
  return (
    <Tile
      title="Average order value"
      note={orders ? `${rupees(Math.round(total(months, (one) => one.salesPaise) / orders))} on average over ${whole(orders)} orders, 12 months` : 'The last 12 months'}
      className={className}
    >
      {orders ? (
        <SmoothArea
          labels={months.map(month)}
          values={values}
          name="Average order"
          color={ink.red}
          format={shortRupees}
          exact={rupees}
          detail={(i) => `${whole(months[i]!.orders)} orders`}
        />
      ) : (
        <Nothing>No delivered orders in the last 12 months</Nothing>
      )}
    </Tile>
  )
}

export function CustomersTile({ months, className }: { months: FoodTrends['months']; className: string }) {
  const any = months.some((one) => one.newCustomers || one.repeatCustomers)
  return (
    <Tile title="New vs returning customers" note="Returning: had ordered in an earlier month." className={className}>
      {any ? (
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
        <Nothing>No delivered orders in the last 12 months</Nothing>
      )}
    </Tile>
  )
}

/** The restaurants that are slow to say yes, or lose the most orders. */
export function SlowTile({ kitchens, period, className }: { kitchens: FoodTops['kitchens']; period: DashboardPeriod; className: string }) {
  const [by, setBy] = useState<'slow' | 'missed'>('slow')
  const share = (one: FoodTops['kitchens'][number]) => one.missed / one.orders
  const rows = (
    by === 'slow'
      ? kitchens.filter((one) => one.accepted).sort((a, b) => b.acceptMinutes - a.acceptMinutes)
      : kitchens.filter((one) => one.missed).sort((a, b) => share(b) - share(a) || b.missed - a.missed)
  ).slice(0, 5)
  return (
    <Tile
      title="Slow restaurants"
      note={periodNames[period]}
      className={className}
      action={<PillSelect label="Slow restaurants by" value={by} onChange={setBy} options={[{ value: 'slow', label: 'Slow to accept' }, { value: 'missed', label: 'Rejects most' }]} />}
    >
      {rows.length ? (
        <BarList
          color="var(--chart-bar)"
          lead={ink.red}
          rows={rows.map((one) => ({
            id: one.id,
            name: one.name,
            value: by === 'slow' ? one.acceptMinutes : share(one),
            note: `${whole(one.missed)} of ${whole(one.orders)} lost`,
            figure: by === 'slow' ? `${one.acceptMinutes} min` : `${Math.round(share(one) * 100)}%`,
          }))}
        />
      ) : (
        <Nothing>{by === 'slow' ? 'No order was accepted in this period' : 'No order was turned down in this period'}</Nothing>
      )}
      <p className="mt-3 text-[11px] text-slate-500">Lost: turned down, or not answered in time.</p>
    </Tile>
  )
}
