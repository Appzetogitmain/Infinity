import { useState, type ReactNode } from 'react'
import type { z } from 'zod'
import type { Decision } from '@shared/contracts/accounts'
import { ApiRequestError } from '@shared/contracts/http'
import { Text } from '@shared/web-ui'
import { adminSession, photoUrl } from '../../../shell/session'

export const api = <T extends z.ZodType>(
  path: string,
  schema: T,
  options?: { method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'; body?: unknown }
) => adminSession.moduleRequest('food', path, schema, options)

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

type Row = { key: string; search: string; cells: ReactNode[] }

/** The table of the module pages, with search over the rows that are loaded. */
export function DataTable({ columns, rows, tools }: { columns: string[]; rows: Row[]; tools?: ReactNode }) {
  const [query, setQuery] = useState('')
  const shown = rows.filter((row) => row.search.toLowerCase().includes(query.trim().toLowerCase()))
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">{tools}</div>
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

/** Two lines in one cell. */
export const Two = ({ top, bottom }: { top: ReactNode; bottom?: ReactNode }) => (
  <div>
    <div className="font-medium">{top}</div>
    <div className="text-xs text-neutral-500">{bottom}</div>
  </div>
)

/** Small print under a table or cards that says how to read them. */
export const Note = ({ children }: { children: ReactNode }) => <p className="text-xs text-neutral-500">{children}</p>

/** Approve, or reject with a reason that the owner will see. */
export function Decide({ busy, onDecide }: { busy: boolean; onDecide: (decision: Decision) => void }) {
  const [reason, setReason] = useState<string>()
  if (reason === undefined) {
    return (
      <div className="flex gap-2">
        <button type="button" disabled={busy} className={smallButton} onClick={() => onDecide({ decision: 'approve' })}>
          Approve
        </button>
        <button type="button" disabled={busy} className={smallButton} onClick={() => setReason('')}>
          Reject
        </button>
      </div>
    )
  }
  return (
    <form
      className="flex gap-2"
      onSubmit={(e) => {
        e.preventDefault()
        onDecide({ decision: 'reject', reason })
      }}
    >
      <input
        autoFocus
        aria-label="Reason"
        placeholder="Reason"
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        className={`${control} h-8 w-44 text-xs`}
      />
      <button type="submit" disabled={busy || reason.trim().length < 3} className={smallButton}>
        Reject
      </button>
      <button type="button" className={smallButton} onClick={() => setReason(undefined)}>
        Back
      </button>
    </form>
  )
}

export function Field({ label, note, children }: { label: string; note?: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1 text-sm font-medium">
      {label}
      {children}
      {note && <span className="text-xs font-normal text-neutral-500">{note}</span>}
    </label>
  )
}

/** A stored photo in a table row. */
export const Photo = ({ src, wide = false }: { src: string; wide?: boolean }) =>
  src ? (
    <img src={photoUrl(src)} alt="" className={`${wide ? 'h-10 w-20' : 'size-10'} rounded-lg object-cover`} />
  ) : (
    <span className="text-neutral-400">—</span>
  )

/** Chooses a picture from this computer. It is sent to the server at once and `onChange` gets the path to save. */
export function PhotoInput({
  label,
  folder,
  value,
  onChange,
}: {
  label: string
  /** What the photo is for, such as "food/banners". */
  folder: string
  value: string
  onChange: (path: string) => void
}) {
  const { run, busy, error } = useAction()
  return (
    <div className="space-y-1">
      <Field label={label} note={busy ? 'Sending the photo…' : 'JPG, PNG or WebP, up to 5 MB'}>
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          disabled={busy}
          className={`${control} py-2 file:mr-3 file:rounded file:border-0 file:bg-neutral-100 file:px-2 file:py-0.5 file:text-xs`}
          onChange={(e) => {
            const file = e.target.files?.[0]
            if (file) void run(async () => onChange(await adminSession.upload(file, folder)))
          }}
        />
      </Field>
      {value && (
        <button type="button" className="text-xs text-neutral-500 underline" onClick={() => onChange('')}>
          Remove the photo
        </button>
      )}
      <ActionError error={error} />
    </div>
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
