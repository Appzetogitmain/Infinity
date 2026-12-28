import {
  ArrowUpRight, Boxes, CreditCard, IndianRupee, Receipt,
  ShoppingBag, Tags, Truck, UserCircle, type LucideIcon,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { z } from 'zod'
import { adminOverviewSchema } from '@shared/contracts/admin'
import { adminApplicationRowSchema, type PartnerService } from '@shared/contracts/partners'
import { LoadState } from '../shell/Page'
import { adminSession } from '../shell/session'
import { useLoad } from '../shell/useLoad'
import { moduleNames } from './menu'
import { moduleAdmins, modulePages, pathOf } from './modules'
import { AdminPage, EmptyState, Section } from './ui'

const fetchOverview = () => adminSession.request('/overview', adminOverviewSchema)

type Metric = {
  title: string
  value?: number
  helper: string
  icon: LucideIcon
  tint: string
  ink: string
  to: string
}

function MetricCard({ title, value, helper, icon: Icon, tint, ink, to }: Metric) {
  return (
    <Link to={to} className="group relative overflow-hidden rounded-xl border border-neutral-200 bg-white px-4 py-4 transition-all duration-300 hover:-translate-y-1 hover:shadow-xl">
      <div className={`absolute inset-0 opacity-40 group-hover:opacity-60 ${tint}`} />
      <div className="relative flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="mb-1 truncate text-[10px] font-bold tracking-[0.18em] text-neutral-500 uppercase">{title}</p>
          <p className="mb-1 text-xl leading-tight font-bold text-neutral-900">{value?.toLocaleString('en-IN') ?? '—'}</p>
          <p className="truncate text-[10px] font-medium text-neutral-500">{value === undefined ? 'Not available yet' : helper}</p>
        </div>
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-white/90 shadow-sm ring-1 ring-neutral-200 transition-transform group-hover:scale-110 group-hover:rotate-6">
          <Icon size={20} className={ink} />
        </span>
      </div>
      <ArrowUpRight size={12} className="absolute right-2 bottom-2 text-neutral-400 opacity-0 group-hover:opacity-100" />
    </Link>
  )
}

const metric = (title: string, icon: LucideIcon, color: [string, string], to: string, value?: number, helper = ''): Metric => ({
  title, icon, to, value, helper, tint: color[0], ink: color[1],
})

const emerald: [string, string] = ['bg-emerald-200/40', 'text-emerald-600']
const indigo: [string, string] = ['bg-indigo-200/40', 'text-indigo-600']
const blue: [string, string] = ['bg-blue-200/40', 'text-blue-600']
const purple: [string, string] = ['bg-purple-200/40', 'text-purple-600']
const orange: [string, string] = ['bg-orange-200/40', 'text-orange-600']
const cyan: [string, string] = ['bg-cyan-200/40', 'text-cyan-600']

const waitingSchema = z.array(adminApplicationRowSchema)
const fetchWaiting = () => adminSession.request('/partners/applications?status=pending', waitingSchema)
/** Food and Grocery have their own name for the service; every other service is named as its module. */
const moduleOf = (service: PartnerService) => (service === 'restaurant' ? 'food' : service === 'seller' ? 'grocery' : service)

/** Partner sign-ups are answered inside each module, so this shows which modules have some waiting. */
function WaitingSignups() {
  const state = useLoad(fetchWaiting)
  return (
    <Section title="Partner sign-ups waiting" note="Open a module to check the papers">
      <LoadState {...state}>
        {(rows) => {
          const counts = new Map<string, number>()
          for (const { service } of rows) counts.set(moduleOf(service), (counts.get(moduleOf(service)) ?? 0) + 1)
          if (!counts.size) return <p className="text-sm text-neutral-500">Nothing is waiting.</p>
          return (
            <div className="flex flex-wrap gap-2">
              {[...counts].map(([id, count]) => (
                <Link
                  key={id}
                  to={pathOf(id, moduleAdmins[id] && modulePages(moduleAdmins[id]).some((page) => page.slug === 'partner-signups') ? 'partner-signups' : '')}
                  className="rounded-lg border border-neutral-200 bg-white px-4 py-2 text-sm font-medium hover:bg-neutral-50"
                >
                  {moduleNames[id] ?? id}: <span className="font-bold text-orange-600">{count}</span>
                </Link>
              ))}
            </div>
          )
        }}
      </LoadState>
    </Section>
  )
}

export function Dashboard() {
  const state = useLoad(fetchOverview)

  return (
    <AdminPage eyebrow="Admin Overview" title="Operations Command">
      <LoadState {...state}>
        {(data) => (
          <>
            <Section title="Financial Overview" note="Revenue, commissions, fees and total platform earnings">
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                {[
                  metric('Gross revenue', ShoppingBag, emerald, '/admin/payments'),
                  metric('Commission earned', ArrowUpRight, indigo, '/admin/commission'),
                  metric('Delivery fee', Truck, blue, '/admin/payments'),
                  metric('Platform fee', CreditCard, purple, '/admin/settings'),
                  metric('GST', Receipt, orange, '/admin/reports-analytics'),
                  metric('Platform total', IndianRupee, emerald, '/admin/reports-analytics'),
                ].map((card) => <MetricCard key={card.title} {...card} />)}
              </div>
            </Section>

            <Section title="Platform & Operations" note="Captains, customers, catalog and staff. Orders and partners are in each module.">
              <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-3 2xl:grid-cols-5">
                {[
                  metric('Total captains', Truck, indigo, '/admin/captains'),
                  metric('Total customers', UserCircle, cyan, '/admin/customers'),
                  metric('Categories', Tags, purple, '/admin/categories', data.categories, 'Main and sub'),
                  metric('Modules on', Boxes, blue, '/admin', data.modules.filter((m) => m.enabled).length, `Of ${data.modules.length}`),
                  metric('Staff accounts', UserCircle, emerald, '/admin/roles', data.staff, 'Active'),
                ].map((card) => <MetricCard key={card.title} {...card} />)}
              </div>
            </Section>

            <WaitingSignups />

            <div className="grid gap-4 lg:grid-cols-3">
              <div className="rounded-xl border border-neutral-200 p-4 lg:col-span-2">
                <h2 className="text-lg font-semibold">Revenue trajectory</h2>
                <p className="mb-4 text-sm text-neutral-500">Commission and gross revenue with monthly order volume</p>
                <EmptyState title="No data yet" note="The chart starts once payments are built." />
              </div>
              <div className="rounded-xl border border-neutral-200 p-4">
                <h2 className="mb-3 text-lg font-semibold">Modules</h2>
                {data.modules.map((module) => (
                  <div key={module.id} className="flex justify-between gap-3 border-b border-neutral-100 py-2 text-sm last:border-0">
                    <span>{module.name}</span>
                    <span className={`rounded-full px-2 text-xs font-medium ${module.enabled ? 'bg-emerald-50 text-emerald-700' : 'bg-neutral-100 text-neutral-500'}`}>
                      {module.enabled ? 'On' : 'Off'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </>
        )}
      </LoadState>
    </AdminPage>
  )
}
