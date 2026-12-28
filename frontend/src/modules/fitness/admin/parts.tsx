import { useState, type ReactNode } from 'react'
import type { z } from 'zod'
import { ActionError, box, Cell, Field, Pill, SearchBox, TableCard, Toolbar, useAction, usePager, Window, type Head, type Tone } from '../../../admin/look'
import { adminSession } from '../../../shell/session'

export { dateTime, inForm, rupees, toBps, toPaise } from '../../../admin/kit'

export const api = <T extends z.ZodType>(path: string, schema: T, options?: { method?: 'GET' | 'POST' | 'PUT'; body?: unknown }) =>
  adminSession.moduleRequest('fitness', path, schema, options)

/** "2026-12-24" → "24 Dec 2026" */
export const day = (value: string) => new Date(`${value}T00:00:00Z`).toLocaleDateString('en-IN', { dateStyle: 'medium', timeZone: 'UTC' })

const statuses: Record<string, [string, Tone]> = {
  requested: ['To answer', 'amber'],
  awaiting_payment: ['Awaiting payment', 'amber'],
  waitlisted: ['Waitlisted', 'violet'],
  confirmed: ['Confirmed', 'green'],
  checked_in: ['Checked in', 'blue'],
  completed: ['Completed', 'green'],
  no_show: ['No show', 'red'],
  active: ['Active', 'green'],
  frozen: ['Frozen', 'blue'],
  expired: ['Expired', 'grey'],
  cancelled: ['Cancelled', 'red'],
  pending: ['Pending', 'amber'],
  approved: ['Approved', 'green'],
  rejected: ['Rejected', 'red'],
}
export const StatusPill = ({ value }: { value: string }) => <Pill tone={statuses[value]?.[1]}>{statuses[value]?.[0] ?? value}</Pill>
export const statusOptions = (values: readonly string[]) => values.map((value) => [value, statuses[value]?.[0] ?? value] as const)

/** Two lines in one cell. */
export const Two = ({ top, bottom }: { top: ReactNode; bottom?: ReactNode }) => (
  <div>
    <div className="font-semibold text-slate-900">{top}</div>
    <div className="text-xs text-slate-500">{bottom}</div>
  </div>
)

/** A searchable table with pages. `cells` gives one row, `words` is what the search looks in. */
export function List<T extends { id: string }>({ rows, columns, cells, words, note, label, empty, tools }: {
  rows: T[]
  columns: Head[]
  cells: (row: T) => ReactNode[]
  words: (row: T) => string
  note?: string
  label: string
  empty: string
  tools?: ReactNode
}) {
  const [search, setSearch] = useState('')
  const found = rows.filter((row) => words(row).toLowerCase().includes(search.trim().toLowerCase()))
  const { shown, pager } = usePager(found)
  return (
    <div className="space-y-6">
      <Toolbar note={note}>
        <SearchBox label={label} value={search} onChange={setSearch} />
        {tools}
      </Toolbar>
      <TableCard columns={columns} isEmpty={!found.length} empty="No Data Found" emptyNote={rows.length ? 'Nothing matches your search' : empty} footer={pager}>
        {shown.map((row) => (
          <tr key={row.id} className="hover:bg-slate-50/80">
            {cells(row).map((cell, i) => (
              <Cell key={i}>{cell}</Cell>
            ))}
          </tr>
        ))}
      </TableCard>
    </div>
  )
}

/** Asks before something is done. With `asks` a reason is needed, and the partner or the customer reads it. */
export function AskWindow({ title, note, submit, asks = false, onClose, onSend }: {
  title: string
  note: string
  submit: string
  asks?: boolean
  onClose: () => void
  onSend: (reason: string) => Promise<unknown>
}) {
  const { run, busy, error } = useAction()
  const [reason, setReason] = useState('')
  const send = async () => {
    if (await run(() => onSend(reason.trim()))) onClose()
  }
  return (
    <Window title={title} onClose={onClose} onSubmit={() => void send()} submit={busy ? 'Saving…' : submit} isBlocked={busy || (asks && reason.trim().length < 3)}>
      <p className="text-slate-600">{note}</p>
      {asks && (
        <Field label="Reason">
          <textarea autoFocus required rows={4} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} className={box} />
        </Field>
      )}
      <ActionError error={error} />
    </Window>
  )
}
