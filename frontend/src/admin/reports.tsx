import { createElement, useCallback, useState, type ComponentType } from 'react'
import { overallReportSchema, type OverallReport } from '@shared/contracts/admin'
import { LoadState } from '../shell/Page'
import { adminSession } from '../shell/session'
import { useLoad } from '../shell/useLoad'
import { downloadCsv, printTable } from './exports'
import { Cell, control, Field, plainButton, TableCard } from './look'
import { moduleNames } from './menu'
import { moduleAdmins } from './modules'
import { tabbed } from './tabbed'

const rupees = (paise: number) => (paise / 100).toLocaleString('en-IN', { style: 'currency', currency: 'INR' })
const columns = ['Module', 'Orders', 'Completed', 'Cancelled', 'Sales']
const nameOf = (module: string) => moduleNames[module] ?? module

const cells = (row: OverallReport['modules'][number]) => [
  nameOf(row.module), String(row.orders), String(row.completed), String(row.cancelled), rupees(row.salesPaise),
]
const total = (rows: OverallReport['modules']) =>
  rows.reduce(
    (sum, row) => ({
      module: 'All modules',
      orders: sum.orders + row.orders,
      completed: sum.completed + row.completed,
      cancelled: sum.cancelled + row.cancelled,
      salesPaise: sum.salesPaise + row.salesPaise,
    }),
    { module: 'All modules', orders: 0, completed: 0, cancelled: 0, salesPaise: 0 }
  )

/** Every module together, one line each. */
function Overall() {
  const [days, setDays] = useState({ from: '', to: '' })
  const fetchReport = useCallback(() => {
    const query = new URLSearchParams(Object.entries(days).filter(([, value]) => value))
    return adminSession.request(`/reports/overall?${query}`, overallReportSchema)
  }, [days])
  const state = useLoad(fetchReport)
  const set = (name: 'from' | 'to') => (e: { target: { value: string } }) => setDays({ ...days, [name]: e.target.value })
  const rows = state.data ? [...state.data.modules, total(state.data.modules)].map(cells) : []

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <Field label="From">
          <input type="date" max="9999-12-31" value={days.from} onChange={set('from')} className={control} />
        </Field>
        <Field label="To">
          <input type="date" max="9999-12-31" value={days.to} onChange={set('to')} className={control} />
        </Field>
        <button type="button" className={plainButton} onClick={() => setDays({ from: '', to: '' })}>
          All time
        </button>
        <button type="button" disabled={!rows.length} className={plainButton} onClick={() => printTable('Overall report', columns, rows)}>
          PDF
        </button>
        <button type="button" disabled={!rows.length} className={plainButton} onClick={() => downloadCsv('overall-report', columns, rows)}>
          Excel
        </button>
      </div>
      <LoadState {...state}>
        {() => (
          <TableCard columns={columns} isEmpty={rows.length <= 1} empty="No orders in these days">
            {rows.map((row) => (
              <tr key={row[0]} className={row[0] === 'All modules' ? 'font-bold' : ''}>
                {row.map((value, index) => (
                  <Cell key={columns[index]}>{value}</Cell>
                ))}
              </tr>
            ))}
          </TableCard>
        )}
      </LoadState>
      <p className="text-xs text-slate-500">Sales are the totals of delivered and completed orders. Money of bookings that are not orders is not counted.</p>
    </div>
  )
}

/** The report pages of each module's own menu, so a report added there shows here too. */
const byModule = Object.values(moduleAdmins).flatMap((admin): [string, ComponentType][] => {
  const pages = [
    ...admin.links.filter((page) => page.slug === 'reports'),
    ...admin.groups.flatMap((group) => group.pages.filter((page) => group.label === 'Reports & Analytics' || page.slug === 'reports')),
  ]
  const reports = pages.flatMap((page): [string, ComponentType][] => (page.Content ? [[page.label, page.Content]] : []))
  if (!reports.length) return []
  const Content = reports.length === 1 ? reports[0]![1] : tabbed(reports)
  return [[nameOf(admin.id), () => createElement(Content)]]
})

export const GlobalReports = tabbed([['Overall', Overall], ...byModule])
