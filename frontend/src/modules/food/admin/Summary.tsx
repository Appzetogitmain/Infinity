import type { ReactNode } from 'react'
import { RefreshCw } from 'lucide-react'
import { Link } from 'react-router-dom'
import { dashboardPeriods, type DashboardPeriod, type FoodDashboard } from '@shared/contracts/food/order-desk'
import { card, control, plainButton, tones, type Tone } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { cancelled, count, home, onTheWay, periodNames, useDashboard } from './dashboardData'
import { monthName } from '../../../admin/board/columns'
import { rupees } from './parts'

const PeriodSelect = ({
  value,
  onChange,
}: {
  value: DashboardPeriod
  onChange: (period: DashboardPeriod) => void
}) => (
  <select aria-label="Period" value={value} onChange={(e) => onChange(e.target.value as DashboardPeriod)} className={control}>
    {dashboardPeriods.map((period) => (
      <option key={period} value={period}>
        {periodNames[period]}
      </option>
    ))}
  </select>
)

const whole = (value: number) => value.toLocaleString('en-IN')

const OverviewCard = ({ label, value, hint, to, tone }: { label: string; value: number; hint?: string; to: string; tone?: Tone }) => (
  <Link to={`${home}${to}`} className={`rounded-xl border p-4 shadow-sm hover:shadow ${tone ? tones[tone] : 'border-slate-200 bg-white'}`}>
    <p className="text-xs font-medium tracking-wide text-slate-500 uppercase">{label}</p>
    <p className="mt-1 text-2xl font-bold text-slate-900">{whole(value)}</p>
    {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
  </Link>
)

function Months({ months }: { months: FoodDashboard['months'] }): ReactNode {
  const highest = Math.max(1, ...months.map((month) => month.revenuePaise))
  return (
    <div className={`${card} p-4`}>
      <h2 className="mb-3 text-sm font-semibold text-slate-800">This year, month by month</h2>
      <ul className="space-y-2 text-xs">
        {months.map((month) => (
          <li key={month.month} className="flex items-center gap-3">
            <span className="w-8 text-slate-500">{monthName(month.month)}</span>
            <span className="h-3 flex-1 rounded bg-slate-100">
              <span className="block h-3 rounded bg-sky-600" style={{ width: `${(month.revenuePaise / highest) * 100}%` }} />
            </span>
            <span className="w-28 text-right font-medium text-slate-700">{rupees(month.revenuePaise)}</span>
            <span className="w-20 text-right text-slate-500">{whole(month.orders)} orders</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

export function OrdersOverviewPage() {
  const { period, setPeriod, state } = useDashboard()
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-500">Where every order stands right now.</p>
        <div className="flex items-center gap-2">
          <PeriodSelect value={period} onChange={setPeriod} />
          <button type="button" onClick={() => void state.reload()} className={plainButton}>
            <RefreshCw className="size-4" /> Refresh
          </button>
        </div>
      </div>
      <LoadState {...state}>
        {(data) => (
          <>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
              <OverviewCard label="Total orders" value={count(data)} to="/orders/all" tone="blue" />
              <OverviewCard label="Pending" value={count(data, 'created')} hint="Waiting on the restaurant" to="/orders/pending" tone="amber" />
              <OverviewCard label="Delivered" value={count(data, 'delivered')} to="/orders/delivered" tone="green" />
              <OverviewCard label="Cancelled" value={count(data, ...cancelled)} to="/orders/all?show=cancelled" tone="red" />
              <OverviewCard label="Accepted" value={count(data, 'confirmed')} to="/orders/all?status=confirmed" />
              <OverviewCard label="Preparing" value={count(data, 'preparing')} to="/orders/all?status=preparing" />
              <OverviewCard label="Ready for pickup" value={count(data, 'ready_for_pickup')} to="/orders/all?status=ready_for_pickup" />
              <OverviewCard label="Out for delivery" value={count(data, ...onTheWay)} hint="From the restaurant's door to the customer's" to="/orders/all?show=live" />
            </div>
            {data.months.some((month) => month.orders) && <Months months={data.months} />}
          </>
        )}
      </LoadState>
    </div>
  )
}
