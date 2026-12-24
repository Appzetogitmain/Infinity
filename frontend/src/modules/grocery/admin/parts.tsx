import { useState, type ReactNode } from 'react'
import type { z } from 'zod'
import { Text } from '@shared/web-ui'
import { downloadCsv } from '../../../admin/exports'
import { card, Cell, control, ExportButton, Pill, SearchBox, smallButton, StatCards, TableCard, usePager, type Tone } from '../../../admin/look'
import { adminSession, photoUrl } from '../../../shell/session'

export { ActionError, button, control, Field, smallButton, useAction } from '../../../admin/look'
export { downloadCsv } from '../../../admin/exports'

export const api = <T extends z.ZodType>(
  path: string,
  schema: T,
  options?: { method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'; body?: unknown }
) => adminSession.moduleRequest('grocery', path, schema, options)

const money = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 })
export const rupees = (paise: number) => money.format(paise / 100)
export const toPaise = (value: string) => Math.round(Number(value) * 100)
/** 15.5 in a form is 1550 in the API. The same sum as rupees to paise. */
export const toBps = toPaise
export const inForm = (value: number) => String(value / 100)
export const dateTime = (iso: string) =>
  new Date(iso).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })
/** "ready_for_pickup" → "Ready for pickup" */
export const words = (value: string) => value.charAt(0).toUpperCase() + value.slice(1).replaceAll('_', ' ')

const badgeTones: Record<string, Tone> = {
  approved: 'green',
  delivered: 'green',
  paid: 'green',
  on: 'green',
  rejected: 'red',
  failed: 'red',
  pending: 'amber',
  created: 'amber',
}
export const Badge = ({ value }: { value: string }) => (
  <Pill tone={value.startsWith('cancelled') ? 'red' : (badgeTones[value] ?? 'grey')}>{words(value)}</Pill>
)

type Row = { key: string; search: string; cells: ReactNode[]; /** The row in the export. */ csv?: (string | number)[] }

/** The table of the module pages, with search over the rows that are loaded. `exportTo` adds a button that saves the rows shown. */
export function DataTable({
  columns,
  rows,
  tools,
  exportTo,
}: {
  columns: string[]
  rows: Row[]
  tools?: ReactNode
  exportTo?: { file: string; columns: string[] }
}) {
  const [query, setQuery] = useState('')
  const shown = rows.filter((row) => row.search.toLowerCase().includes(query.trim().toLowerCase()))
  const { shown: visible, pager } = usePager(shown)
  return (
    <div className="space-y-6">
      <div className={`${card} flex flex-wrap items-center justify-between gap-4 p-6`}>
        <div className="flex flex-wrap items-center gap-3">
          {tools}
          {exportTo && (
            <ExportButton disabled={!shown.length} onClick={() => downloadCsv(exportTo.file, exportTo.columns, shown.map((row) => row.csv ?? []))} />
          )}
        </div>
        <SearchBox value={query} onChange={setQuery} />
      </div>
      <TableCard columns={columns} isEmpty={!shown.length} empty="No data found" footer={pager}>
        {visible.map((row) => (
          <tr key={row.key} className="hover:bg-slate-50/80">
            {row.cells.map((cell, index) => (
              <Cell key={columns[index]} className="whitespace-nowrap">
                {cell}
              </Cell>
            ))}
          </tr>
        ))}
      </TableCard>
    </div>
  )
}

export type Column<T> = {
  label: string
  show: (row: T) => ReactNode
  /** The same as plain text, for the search and the export. Not needed when `show` gives text or a number. `false`: not in the export. */
  text?: ((row: T) => string | number) | false
}

/** A money column: rupees with the sign on the page, a plain number in the export so a spreadsheet can add it up. */
export const amount = <T,>(label: string, paise: (row: T) => number): Column<T> => ({
  label,
  show: (row) => rupees(paise(row)),
  text: (row) => paise(row) / 100,
})

/** A table made from columns, with search and an "Export" button. */
export function Table<T>({
  rows,
  columns,
  id,
  file,
  tools,
}: {
  rows: T[]
  columns: Column<T>[]
  id: (row: T) => string
  /** The name of the exported file, without ".csv". */
  file: string
  tools?: ReactNode
}) {
  const exported = columns.filter((column) => column.text !== false)
  const plain = (column: Column<T>, row: T) => {
    const value = column.text ? column.text(row) : column.show(row)
    return typeof value === 'string' || typeof value === 'number' ? value : ''
  }
  return (
    <DataTable
      columns={columns.map((column) => column.label)}
      tools={tools}
      exportTo={{ file, columns: exported.map((column) => column.label) }}
      rows={rows.map((row) => {
        const csv = exported.map((column) => plain(column, row))
        return { key: id(row), search: csv.join(' '), cells: columns.map((column) => column.show(row)), csv }
      })}
    />
  )
}

/** A line that says what a list holds, or why it is empty. */
export const Note = ({ children }: { children: ReactNode }) => <p className="text-sm text-slate-500">{children}</p>

/** Two dates to choose. Both empty is all time. The server counts them as days in India. */
export function useDays() {
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const date = (label: string, value: string, onChange: (value: string) => void) => (
    <label className="flex items-center gap-2 text-sm font-medium">
      {label}
      <input type="date" max="9999-12-31" value={value} onChange={(e) => onChange(e.target.value)} className={control} />
    </label>
  )
  // The server refuses an end before the start. It also happens for a moment while a year is being typed.
  const isWrong = Boolean(from && to && to < from)
  const picker = (
    <div className="flex flex-wrap items-center gap-3">
      {date('From', from, setFrom)}
      {date('To', to, setTo)}
      {isWrong && <Text tone="danger">The end date is before the start date, so it is not used.</Text>}
      {(from || to) && (
        <button
          type="button"
          className={smallButton}
          onClick={() => {
            setFrom('')
            setTo('')
          }}
        >
          All time
        </button>
      )}
    </div>
  )
  /** For the address of a request: "" or "from=...&to=...". */
  const query = new URLSearchParams({ ...(from ? { from } : {}), ...(to && !isWrong ? { to } : {}) }).toString()
  return { picker, query }
}

/** Two lines in one cell. */
export const Two = ({ top, bottom }: { top: ReactNode; bottom?: ReactNode }) => (
  <div>
    <div className="font-medium">{top}</div>
    <div className="text-xs text-slate-500">{bottom}</div>
  </div>
)

export const Cards = ({ cards }: { cards: [label: string, value: string | number | undefined][] }) => (
  <StatCards stats={cards.map(([label, value]) => ({ label, value }))} />
)

export const Photo = ({ src }: { src: string }) =>
  src ? <img src={photoUrl(src)} alt="" className="size-10 rounded-lg object-cover" /> : <span className="text-slate-400">—</span>

/** A panel on the right, over the page. */
export function Drawer({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div role="dialog" aria-modal="true" aria-label={title} className="fixed inset-0 z-50 flex justify-end bg-black/40">
      <div className="h-full w-full max-w-2xl space-y-5 overflow-y-auto bg-white p-6 text-sm">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">{title}</h2>
          <button type="button" className={smallButton} onClick={onClose}>
            Close
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}
