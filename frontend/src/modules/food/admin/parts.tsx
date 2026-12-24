import { useState, type ReactNode } from 'react'
import type { z } from 'zod'
import type { Decision } from '@shared/contracts/accounts'
import { ActionError, card, Cell, control, Field, Pill, SearchBox, smallButton, StatCards, TableCard, useAction, usePager, type Tone } from '../../../admin/look'
import { adminSession, photoUrl } from '../../../shell/session'

export { ActionError, button, control, Field, smallButton, useAction } from '../../../admin/look'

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

type Row = { key: string; search: string; cells: ReactNode[] }

/** The table of the module pages, with search over the rows that are loaded. */
export function DataTable({ columns, rows, tools }: { columns: string[]; rows: Row[]; tools?: ReactNode }) {
  const [query, setQuery] = useState('')
  const shown = rows.filter((row) => row.search.toLowerCase().includes(query.trim().toLowerCase()))
  const { shown: visible, pager } = usePager(shown)
  return (
    <div className="space-y-6">
      <div className={`${card} flex flex-wrap items-center justify-between gap-4 p-6`}>
        <div className="flex flex-wrap items-center gap-3">{tools}</div>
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

/** Two lines in one cell. */
export const Two = ({ top, bottom }: { top: ReactNode; bottom?: ReactNode }) => (
  <div>
    <div className="font-medium">{top}</div>
    <div className="text-xs text-slate-500">{bottom}</div>
  </div>
)

/** Small print under a table or cards that says how to read them. */
export const Note = ({ children }: { children: ReactNode }) => <p className="text-xs text-slate-500">{children}</p>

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

/** A stored photo in a table row. */
export const Photo = ({ src, wide = false }: { src: string; wide?: boolean }) =>
  src ? (
    <img src={photoUrl(src)} alt="" className={`${wide ? 'h-10 w-20' : 'size-10'} rounded-lg object-cover`} />
  ) : (
    <span className="text-slate-400">—</span>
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
          className={`${control} py-2 file:mr-3 file:rounded file:border-0 file:bg-slate-100 file:px-2 file:py-0.5 file:text-xs`}
          onChange={(e) => {
            const file = e.target.files?.[0]
            if (file) void run(async () => onChange(await adminSession.upload(file, folder)))
          }}
        />
      </Field>
      {value && (
        <button type="button" className="text-xs text-slate-500 underline" onClick={() => onChange('')}>
          Remove the photo
        </button>
      )}
      <ActionError error={error} />
    </div>
  )
}

export const Cards = ({ cards }: { cards: [label: string, value: string | number | undefined][] }) => (
  <StatCards stats={cards.map(([label, value]) => ({ label, value }))} />
)
