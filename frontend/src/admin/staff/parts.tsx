import { useState, type ReactNode } from 'react'
import type { z } from 'zod'
import { ApiRequestError } from '@shared/contracts/http'
import { Text } from '@shared/web-ui'
import { adminSession } from '../../shell/session'

/* Small parts of the staff screen. They look like the module pages, but this screen imports no module code. */

export const api = <T extends z.ZodType>(
  path: string,
  schema: T,
  options?: { method?: 'GET' | 'POST' | 'PUT' | 'DELETE'; body?: unknown }
) => adminSession.request(`/staff${path}`, schema, options)

export const control =
  'h-10 rounded-lg border border-neutral-300 bg-white px-3 text-sm font-normal outline-none focus:border-neutral-500 disabled:bg-neutral-100'
export const button =
  'inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-neutral-900 px-4 text-sm font-medium text-white disabled:opacity-50'
export const smallButton =
  'rounded-lg border border-neutral-300 px-3 py-1.5 text-xs font-medium hover:bg-neutral-50 disabled:opacity-50'

export const dateTime = (iso: string) => new Date(iso).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })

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
      const fields = reason instanceof ApiRequestError ? Object.values(reason.fieldErrors ?? {}) : []
      setError(fields.join(' ') || (reason as Error).message)
      return false
    } finally {
      setBusy(false)
    }
  }
  return { run, busy, error }
}

export const ActionError = ({ error }: { error?: string }) => (error ? <Text tone="danger">{error}</Text> : null)

export function Field({ label, note, children }: { label: string; note?: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1 text-sm font-medium">
      {label}
      {children}
      {note && <span className="text-xs font-normal text-neutral-500">{note}</span>}
    </label>
  )
}

export function Badge({ tone, children }: { tone: 'good' | 'plain'; children: ReactNode }) {
  const colour = tone === 'good' ? 'bg-emerald-50 text-emerald-700' : 'bg-neutral-100 text-neutral-600'
  return <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${colour}`}>{children}</span>
}

/** Two lines in one cell. */
export const Two = ({ top, bottom }: { top: ReactNode; bottom?: ReactNode }) => (
  <div>
    <div className="font-medium">{top}</div>
    <div className="text-xs text-neutral-500">{bottom}</div>
  </div>
)

export function Table({ columns, rows }: { columns: string[]; rows: { key: string; cells: ReactNode[] }[] }) {
  return (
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
          {rows.map((row) => (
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
    </div>
  )
}
