import { useCallback, useState } from 'react'
import { FileText, IndianRupee, ShoppingCart, Truck } from 'lucide-react'
import { Link } from 'react-router-dom'
import { b2bDashboardSchema, b2bOrderStateNames, type B2bDashboard } from '@shared/contracts/b2b'
import { downloadCsv } from '../../../admin/exports'
import { card, Cell, ExportButton, Panel, PillTabs, StatCards, TableCard, Toolbar } from '../../../admin/look'
import { pathOf } from '../../../admin/modules'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { api, rupees } from './api'

type Period = '7' | '30' | '90' | '365'
const periods: { value: Period; label: string }[] = [{ value: '7', label: '7 days' }, { value: '30', label: '30 days' }, { value: '90', label: '90 days' }, { value: '365', label: '1 year' }]

function Numbers({ note, children }: { note: string; children: (data: B2bDashboard) => React.ReactNode }) {
  const [days, setDays] = useState<Period>('30')
  const state = useLoad(useCallback(() => api(`/dashboard?days=${days}`, b2bDashboardSchema), [days]))
  return (
    <div className="space-y-6">
      <Toolbar note={note}><PillTabs value={days} onChange={setDays} tabs={periods} /></Toolbar>
      <LoadState {...state}>{(data) => <>{children(data)}</>}</LoadState>
    </div>
  )
}

const Totals = ({ data }: { data: B2bDashboard }) => (
  <StatCards
    stats={[
      { label: 'We sold to suppliers', value: rupees(data.suppliedPaise), note: data.supplierDuePaise ? `${rupees(data.supplierDuePaise)} due now` : 'Nothing due', icon: Truck, tone: 'violet' },
      { label: 'Suppliers sold to buyers', value: rupees(data.salesPaise), note: 'Paid orders, with GST', icon: IndianRupee, tone: 'green' },
      { label: 'Purchase orders', value: data.orders, icon: ShoppingCart },
      { label: 'Open requests (RFQ)', value: data.openRfqs, note: 'Now', icon: FileText, tone: 'amber' },
    ]}
  />
)

export const DashboardPage = () => (
  <Numbers note="B2B Procurement at a glance.">
    {(data) => {
      const most = Math.max(1, ...data.byDay.map((d) => d.salesPaise))
      const waiting = [['Supplier purchases to accept', data.waiting.purchases, 'purchases'], ['Goods not received', data.waiting.problems, 'orders'], ['Buyers to approve', data.waiting.buyers, 'buyers'], ['Bank transfers to check', data.waiting.transfers, 'transfers'], ['Withdrawals to pay', data.waiting.withdrawals, 'withdrawals']] as const
      return (
        <>
          <Totals data={data} />
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {waiting.map(([label, count, slug]) => (
              <Link key={slug} to={pathOf('b2b', slug)} className={`${card} flex items-center justify-between p-5 hover:border-blue-400`}>
                <span className="text-sm font-medium text-slate-700">{label}</span>
                <span className={`text-xl font-bold ${count ? 'text-amber-600' : 'text-slate-400'}`}>{count}</span>
              </Link>
            ))}
          </div>
          <Panel title="Sales of suppliers by day">
            <div className="flex h-44 items-end gap-px" role="img" aria-label={`Sales by day, ${rupees(data.salesPaise)} in total`}>
              {data.byDay.map((d) => (
                <div key={d.day} title={`${d.day}: ${rupees(d.salesPaise)}, ${d.orders} orders`} className="flex h-full min-w-0 flex-1 items-end hover:bg-slate-100">
                  <div className="w-full rounded-t bg-blue-600" style={{ height: `${(d.salesPaise / most) * 100}%` }} />
                </div>
              ))}
            </div>
            <div className="mt-2 flex justify-between text-xs text-slate-500"><span>{data.byDay[0]?.day}</span><span>{data.byDay.at(-1)?.day}</span></div>
          </Panel>
          <Panel title="Orders of buyers by status">
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              {data.byStatus.map((s) => <div key={s.status}><p className="text-xs text-slate-500">{b2bOrderStateNames[s.status]}</p><p className="text-xl font-bold text-slate-900">{s.count}</p></div>)}
            </div>
          </Panel>
        </>
      )
    }}
  </Numbers>
)

export const ReportsPage = () => (
  <Numbers note="Sales of the period by supplier, product and day.">
    {(data) => (
      <>
        <Totals data={data} />
        <TableCard columns={['Supplier', 'Paid orders', 'Sales']} isEmpty={!data.topSuppliers.length} empty="No sales in this period">
          {data.topSuppliers.map((s) => <tr key={s.id}><Cell className="font-medium text-slate-900">{s.name}</Cell><Cell>{s.orders}</Cell><Cell>{rupees(s.salesPaise)}</Cell></tr>)}
        </TableCard>
        <TableCard columns={['Product', 'Quantity', 'Sales before GST']} isEmpty={!data.topProducts.length} empty="No sales in this period">
          {data.topProducts.map((p, i) => <tr key={i}><Cell className="font-medium text-slate-900">{p.name}</Cell><Cell>{p.quantity.toLocaleString('en-IN')}</Cell><Cell>{rupees(p.salesPaise)}</Cell></tr>)}
        </TableCard>
        <Panel title="By day" action={<ExportButton onClick={() => downloadCsv('b2b-sales', ['Day', 'Orders', 'Sales'], data.byDay.map((d) => [d.day, d.orders, d.salesPaise / 100]))} />}>
          <p className="text-sm text-slate-500">Download the orders and sales of each day as a sheet.</p>
        </Panel>
      </>
    )}
  </Numbers>
)
