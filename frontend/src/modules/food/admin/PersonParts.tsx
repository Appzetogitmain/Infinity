import { useEffect, useState, type ReactNode } from 'react'
import { FileSpreadsheet, FileText } from 'lucide-react'
import { Link } from 'react-router-dom'
import type { PersonOrder } from '@shared/contracts/food/people'
import { downloadCsv, printTable } from '../../../admin/exports'
import { Pill, plainButton, smallButton } from '../../../admin/look'
import { Badge, dateTime, rupees } from './parts'

/** Pieces shared by the windows of delivery partners and customers. */

export const date = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { dateStyle: 'medium' })
export const count = (amount: number) => amount.toLocaleString('en-IN')

/** A round picture made of the first letters of a name. The apps do not take profile photos. */
export function Initials({ name, className = 'size-10 text-xs' }: { name: string; className?: string }) {
  const letters = name.trim().split(/\s+/).slice(0, 2).map((word) => word.charAt(0).toUpperCase()).join('')
  return (
    <span className={`flex shrink-0 items-center justify-center rounded-full bg-slate-200 font-bold text-slate-600 ${className}`}>{letters || '?'}</span>
  )
}

/** The name in a table row. It opens the window with the details. */
export const NameButton = ({ name, onOpen, children }: { name: string; onOpen: () => void; children?: ReactNode }) => (
  <button type="button" onClick={onOpen} className="flex items-center gap-3 text-left">
    <Initials name={name} />
    <span>
      <span className="block font-medium text-slate-900 hover:text-blue-600">{name || 'No name yet'}</span>
      {children}
    </span>
  </button>
)

export const Contact = ({ phone, email }: { phone: string; email: string | null }) => (
  <div>
    <div>{phone}</div>
    {email && <div className="text-xs text-slate-500">{email}</div>}
  </div>
)

export const Block = ({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) => (
  <section className="space-y-3 border-t border-slate-200 pt-4">
    <div className="flex items-center justify-between gap-3">
      <h3 className="text-base font-semibold text-slate-900">{title}</h3>
      {action}
    </div>
    {children}
  </section>
)

/** Names and values, two in a line. */
export const Facts = ({ facts }: { facts: [label: string, value: ReactNode][] }) => (
  <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
    {facts.map(([label, value]) => (
      <div key={label}>
        <dt className="text-xs font-semibold text-slate-500 uppercase">{label}</dt>
        <dd className="mt-1 text-sm font-medium break-words text-slate-900">{value}</dd>
      </div>
    ))}
  </dl>
)

export const AccountPill = ({ isActive }: { isActive: boolean }) => <Pill tone={isActive ? 'green' : 'red'}>{isActive ? 'Active' : 'Blocked'}</Pill>

export const RecentOrders = ({ orders }: { orders: PersonOrder[] }) =>
  orders.length ? (
    <ul className="space-y-2">
      {orders.map((order) => (
        <li key={order.id} className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 px-4 py-3">
          <div>
            <p className="font-medium text-slate-900">{order.number}</p>
            <p className="text-xs text-slate-500">
              {order.restaurantName} · {dateTime(order.createdAt)}
            </p>
          </div>
          <div className="space-y-1 text-right">
            <p className="font-semibold text-slate-900">{rupees(order.totalPaise)}</p>
            <Badge value={order.status} />
          </div>
        </li>
      ))}
    </ul>
  ) : (
    <p className="text-sm text-slate-500">No food orders yet.</p>
  )

/** A link to another page of the Food admin. */
export const PageLink = ({ slug, children }: { slug: string; children: ReactNode }) => (
  <Link to={`/admin/modules/food/${slug}`} className="text-xs font-semibold text-blue-600 hover:underline">
    {children}
  </Link>
)

/** The rows on the page as a printed table or PDF, and as a file for Excel. */
export function ExportButtons({ title, file, columns, rows }: { title: string; file: string; columns: string[]; rows: (string | number)[][] }) {
  return (
    <>
      <button type="button" disabled={!rows.length} className={plainButton} onClick={() => printTable(title, columns, rows.map((row) => row.map(String)))}>
        <FileText className="size-4" /> PDF
      </button>
      <button type="button" disabled={!rows.length} className={plainButton} onClick={() => downloadCsv(file, columns, rows)}>
        <FileSpreadsheet className="size-4" /> Excel
      </button>
    </>
  )
}

/** The page buttons under a table whose pages come from the server. */
export function ServerPager({ page, size, total, onPage }: { page: number; size: number; total: number; onPage: (page: number) => void }) {
  if (total <= size) return null
  const last = Math.ceil(total / size) - 1
  return (
    <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3 text-sm text-slate-500">
      <span>
        {count(page * size + 1)} to {count(Math.min((page + 1) * size, total))} of {count(total)}
      </span>
      <div className="flex items-center gap-2">
        <button type="button" disabled={page === 0} onClick={() => onPage(page - 1)} className={smallButton}>
          Previous
        </button>
        <span className="font-medium text-slate-700">
          {page + 1} / {last + 1}
        </span>
        <button type="button" disabled={page >= last} onClick={() => onPage(page + 1)} className={smallButton}>
          Next
        </button>
      </div>
    </div>
  )
}

/** What is typed, a moment after the typing stops, so the server is not asked at every key. */
export function useSettled(value: string) {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(value), 300)
    return () => window.clearTimeout(timer)
  }, [value])
  return settled
}
