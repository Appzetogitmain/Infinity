import { useCallback, useState } from 'react'
import { beautyReportSchema, type BeautyReport } from '@shared/contracts/beauty/admin'
import { rupees, words } from '../../../admin/kit'
import { Cell, control, Field, Panel, StatCards, TableCard, Toolbar, usePager } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { api, todayInIndia } from './api'

/** Sales and commission between two days, by day, by salon and by service. */
export function ReportsPage() {
  const today = todayInIndia()
  const [from, setFrom] = useState(`${today.slice(0, 8)}01`)
  const [to, setTo] = useState(today)
  const isRight = Boolean(from && to && from <= to)
  const path = `/report?from=${isRight ? from : today}&to=${isRight ? to : today}`
  const state = useLoad(useCallback(() => api(path, beautyReportSchema), [path]))
  return (
    <div className="space-y-6">
      <Toolbar note="A visit or order counts on the day it was finished. Sales are before coupons, without travel and delivery charges.">
        <Field label="From"><input type="date" max={to} value={from} onChange={(e) => setFrom(e.target.value)} className={control} /></Field>
        <Field label="To"><input type="date" min={from} max={today} value={to} onChange={(e) => setTo(e.target.value)} className={control} /></Field>
      </Toolbar>
      {isRight ? <LoadState {...state}>{(report) => <Report report={report} />}</LoadState> : <p className="text-sm text-slate-500">Choose a start and an end.</p>}
    </div>
  )
}

function Report({ report: { totals, days, salons, services } }: { report: BeautyReport }) {
  const dayPager = usePager([...days].reverse(), 31)
  const salonPager = usePager(salons)
  return (
    <>
      <StatCards
        stats={[
          { label: 'Sales', value: rupees(totals.salesPaise), tone: 'green' },
          { label: 'Our commission', value: rupees(totals.commissionPaise), tone: 'green' },
          { label: 'Visits', value: totals.visits, note: rupees(totals.visitsPaise) },
          { label: 'Products and courses', value: totals.orders, note: `${rupees(totals.productsPaise)} products, ${rupees(totals.coursesPaise)} courses` },
          { label: 'Packages sold', value: rupees(totals.packagesSoldPaise), note: 'Counted as sales when the visits are used' },
          { label: 'Customers', value: totals.customers },
          { label: 'Coupons', value: rupees(totals.couponPaise), note: 'Paid by the platform', tone: 'amber' },
          { label: 'Refunds to wallets', value: rupees(totals.refundPaise), tone: 'red' },
          { label: 'Delivery charges', value: rupees(totals.deliveryPaise), note: `Captains got ${rupees(totals.riderPayPaise)}` },
          { label: 'Cancelled or declined', value: totals.cancelled, tone: 'red' },
          { label: 'Did not come', value: totals.noShows, tone: 'red' },
        ]}
      />
      <Panel title="By salon">
        <TableCard columns={['Salon', 'Visits', 'Orders', 'Sales', 'Commission']} isEmpty={!salons.length} empty="No sales in this time" footer={salonPager.pager}>
          {salonPager.shown.map((salon) => (
            <tr key={salon.id}>
              <Cell className="font-semibold">{salon.name}<br /><span className="text-xs font-normal text-slate-500">{salon.city}</span></Cell>
              <Cell>{salon.visits}</Cell><Cell>{salon.orders}</Cell><Cell>{rupees(salon.salesPaise)}</Cell><Cell>{rupees(salon.commissionPaise)}</Cell>
            </tr>
          ))}
        </TableCard>
      </Panel>
      <Panel title="By day">
        <TableCard columns={['Day', 'Visits', 'Orders', 'Sales', 'Commission', 'Coupons']} isEmpty={!days.length} empty="No sales in this time" footer={dayPager.pager}>
          {dayPager.shown.map((day) => (
            <tr key={day.day}>
              <Cell className="font-semibold">{day.day}</Cell><Cell>{day.visits}</Cell><Cell>{day.orders}</Cell><Cell>{rupees(day.salesPaise)}</Cell><Cell>{rupees(day.commissionPaise)}</Cell><Cell>{rupees(day.couponPaise)}</Cell>
            </tr>
          ))}
        </TableCard>
      </Panel>
      <Panel title="Services booked most">
        <TableCard columns={['Service', 'Category', 'Done', 'Sales']} isEmpty={!services.length} empty="No services in this time">
          {services.map((service) => (
            <tr key={`${service.category} ${service.name}`}>
              <Cell className="font-semibold">{service.name}</Cell><Cell>{words(service.category)}</Cell><Cell>{service.count}</Cell><Cell>{rupees(service.salesPaise)}</Cell>
            </tr>
          ))}
        </TableCard>
      </Panel>
    </>
  )
}
