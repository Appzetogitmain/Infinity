import { useState, type ReactNode } from 'react'
import type { z } from 'zod'
import { ApiRequestError } from '@shared/contracts/http'
import { Text } from '@shared/web-ui'
import { adminSession, photoUrl } from '../../../shell/session'

export const api = <T extends z.ZodType>(
  path: string,
  schema: T,
  options?: { method?: 'GET' | 'POST' | 'PUT'; body?: unknown }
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

export const control =
  'h-10 rounded-lg border border-neutral-300 bg-white px-3 text-sm font-normal outline-none focus:border-neutral-500 disabled:bg-neutral-100'
export const button =
  'inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-neutral-900 px-4 text-sm font-medium text-white disabled:opacity-50'
export const smallButton =
  'rounded-lg border border-neutral-300 px-3 py-1.5 text-xs font-medium hover:bg-neutral-50 disabled:opacity-50'

/** Runs one change at a time and keeps its error for the page to show. */
export function useAction() {
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)
  async function run(action: () => Promise<unknown>) {
    setBusy(true)
    setError(undefined)
    try {
      await action()
      return true
    } catch (reason) {
      const fields = reason instanceof ApiRequestError ? Object.entries(reason.fieldErrors ?? {}) : []
      setError(fields.map(([name, message]) => `${name}: ${message}`).join(' ') || (reason as Error).message)
      return false
    } finally {
      setBusy(false)
    }
  }
  return { run, busy, error }
}

export const ActionError = ({ error }: { error?: string }) => (error ? <Text tone="danger">{error}</Text> : null)

const tones: Record<string, string> = {
  approved: 'bg-emerald-50 text-emerald-700',
  delivered: 'bg-emerald-50 text-emerald-700',
  on: 'bg-emerald-50 text-emerald-700',
  rejected: 'bg-red-50 text-red-700',
  pending: 'bg-amber-50 text-amber-800',
  created: 'bg-amber-50 text-amber-800',
}
export function Badge({ value }: { value: string }) {
  const tone = value.startsWith('cancelled') ? tones.rejected : (tones[value] ?? 'bg-neutral-100 text-neutral-600')
  return <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${tone}`}>{words(value)}</span>
}

/** A spreadsheet runs a cell that starts with one of these as a formula, and customers choose their own names. */
const csvCell = (value: string | number) => {
  const text = typeof value === 'number' ? String(value) : /^[=+\-@\t\r]/.test(value) ? `'${value}` : value
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
}

/** Saves rows as a file that Excel and Google Sheets open. Built in the browser, so it holds what is on the page. */
export function downloadCsv(file: string, columns: string[], rows: (string | number)[][]) {
  const lines = [columns, ...rows].map((row) => row.map(csvCell).join(','))
  // The mark at the start tells Excel the file is UTF-8, so names in Hindi stay readable.
  const url = URL.createObjectURL(new Blob([`\uFEFF${lines.join('\r\n')}`], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = `${file}.csv`
  link.click()
  URL.revokeObjectURL(url)
}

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
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {tools}
          {exportTo && (
            <button
              type="button"
              disabled={!shown.length}
              className={smallButton}
              onClick={() => downloadCsv(exportTo.file, exportTo.columns, shown.map((row) => row.csv ?? []))}
            >
              Export
            </button>
          )}
        </div>
        <input
          aria-label="Search"
          placeholder="Search..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className={`${control} w-64`}
        />
      </div>
      <div className="overflow-x-auto rounded-xl border border-neutral-200">
        <table className="w-full text-left text-sm whitespace-nowrap">
          <thead className="bg-neutral-50 text-[11px] tracking-wider text-neutral-500 uppercase">
            <tr>
              {columns.map((column) => (
                <th key={column} className="px-4 py-3 font-semibold">
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map((row) => (
              <tr key={row.key} className="border-t border-neutral-100 hover:bg-neutral-50">
                {row.cells.map((cell, index) => (
                  <td key={columns[index]} className="px-4 py-3">
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {!shown.length && (
          <p className="border-t border-neutral-100 px-4 py-12 text-center text-sm text-neutral-500">No data found.</p>
        )}
      </div>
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
export const Note = ({ children }: { children: ReactNode }) => <p className="text-sm text-neutral-500">{children}</p>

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
    <div className="text-xs text-neutral-500">{bottom}</div>
  </div>
)

export function Field({ label, note, children }: { label: string; note?: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1 text-sm font-medium">
      {label}
      {children}
      {note && <span className="text-xs font-normal text-neutral-500">{note}</span>}
    </label>
  )
}

export function Cards({ cards }: { cards: [label: string, value: string | number | undefined][] }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {cards.map(([label, value]) => (
        <div key={label} className="rounded-xl border border-neutral-200 bg-neutral-50 px-4 py-4">
          <p className="mb-1 truncate text-[10px] font-bold tracking-[0.18em] text-neutral-500 uppercase">{label}</p>
          <p className="text-xl font-bold">{typeof value === 'number' ? value.toLocaleString('en-IN') : (value ?? '—')}</p>
          {value === undefined && <p className="text-[10px] text-neutral-500">Not available yet</p>}
        </div>
      ))}
    </div>
  )
}

export const Photo = ({ src }: { src: string }) =>
  src ? <img src={photoUrl(src)} alt="" className="size-10 rounded-lg object-cover" /> : <span className="text-neutral-400">—</span>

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
