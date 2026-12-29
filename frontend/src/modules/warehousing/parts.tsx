import { useState, type ReactNode } from 'react'
import { reasonNames, stateNames, type ContractDto, type MovementDto, type ZoneKind } from '@shared/contracts/warehousing'
import { photoUrl } from '../../shell/session'
import { dateTime, Two } from '../../admin/kit'
import { ActionError, box, Cell, Field, Pill, SearchBox, TableCard, Toolbar, useAction, usePager, Window, type Head, type Tone } from '../../admin/look'

/** Small parts of the Warehousing pages, for the admin and for partners. */
export { dateTime, inForm, rupees, toPaise, Two } from '../../admin/kit'

/** "2026-12-24" → "24 Dec 2026" */
export const day = (value: string | null) => (value ? new Date(`${value}T00:00:00Z`).toLocaleDateString('en-IN', { dateStyle: 'medium', timeZone: 'UTC' }) : '')
/** Today in India, for a date field. */
export const today = () => new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10)
export const kilos = (grams: number) => `${(grams / 1000).toLocaleString('en-IN')} kg`

/** What is rented by the day: pallet places, whole racks, or one closed space. */
const rented = { rack: ['rack', 'racks'], space: ['space', 'spaces'], storage: ['pallet place', 'pallet places'] } as const
export const unitsOf = ({ kind, units }: Pick<ContractDto, 'kind' | 'units'>) => `${units} ${rented[kind][units === 1 ? 0 : 1]}`
export const unitName = (kind: ZoneKind, isMany = true) => rented[kind][isMany ? 1 : 0]

/** "4.5" degrees → 45 tenths, and back. Empty is null: not set. */
export const toTenths = (value: string) => (value.trim() === '' ? null : Math.round(Number(value) * 10))
export const fromTenths = (tenths: number | null | undefined) => (tenths === null || tenths === undefined ? '' : String(tenths / 10))

/** Photos in a row. A click opens the whole picture. */
export const Shots = ({ paths, name }: { paths: string[]; name: string }) =>
  paths.length ? <div className="flex flex-wrap gap-3">{paths.map((path) => <a key={path} href={photoUrl(path)} target="_blank" rel="noreferrer"><img src={photoUrl(path)} alt={name} className="size-24 rounded-xl border border-slate-200 object-cover" /></a>)}</div> : null

/** How far something is, as a bar. */
export const Bar = ({ value, of, tone = 'bg-emerald-600' }: { value: number; of: number; tone?: string }) => (
  <div role="progressbar" aria-valuenow={value} aria-valuemax={of} className="h-2 w-full min-w-24 overflow-hidden rounded-full bg-slate-100"><div className={`h-full rounded-full ${tone}`} style={{ width: `${of ? Math.min(100, (value / of) * 100) : 0}%` }} /></div>
)

type State = keyof typeof stateNames
const tones: Partial<Record<State, Tone>> = {
  enquiry: 'amber', quoted: 'blue', active: 'green', suspended: 'red', notice_given: 'violet', planned: 'amber', arrived: 'blue', checking: 'blue', difference_found: 'red', put_away: 'violet', closed: 'green', rejected: 'red',
  received: 'amber', on_hold: 'red', allocated: 'blue', picking: 'violet', packed: 'violet', dispatched: 'blue', delivered: 'green', returning: 'amber', cancelled: 'red',
}
export const StatusPill = ({ value }: { value: State }) => <Pill tone={tones[value]}>{stateNames[value]}</Pill>

/** What happened, newest last. */
export const History = ({ events }: { events: { status: string; at: string; reason: string }[] }) => (
  <ol className="space-y-2 border-l border-slate-200 pl-4 text-sm">
    {events.map(({ status, at, reason }, index) => (
      <li key={index}>
        <span className="font-semibold text-slate-900">{stateNames[status as State] ?? status}</span>
        <span className="text-slate-500"> · {new Date(at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}{reason && ` · ${reason}`}</span>
      </li>
    ))}
  </ol>
)

/** A label and its value on one line. */
export const Line = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="flex items-baseline justify-between gap-4 border-b border-slate-100 py-2 text-sm last:border-0">
    <span className="shrink-0 text-slate-500">{label}</span>
    <span className="text-right font-semibold text-slate-900">{children}</span>
  </div>
)

/** A searchable table with pages. `cells` gives one row, `words` is what the search looks in. */
export function List<T extends { id: string }>({ rows, columns, cells, words, note, label = 'Search', empty, tools }: {
  rows: T[]
  columns: Head[]
  cells: (row: T) => ReactNode[]
  words: (row: T) => string
  note?: string
  label?: string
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
      <TableCard columns={columns} isEmpty={!found.length} empty={rows.length ? 'Nothing matches your search' : empty} footer={pager}>
        {shown.map((row) => (
          <tr key={row.id} className="hover:bg-slate-50/80">
            {cells(row).map((cell, i) => <Cell key={i}>{cell}</Cell>)}
          </tr>
        ))}
      </TableCard>
    </div>
  )
}

export function MovementList({ movements }: { movements: MovementDto[] }) {
  return (
    <List
      rows={movements} label="SKU, bin or reason" empty="No movements yet" note="Every change of stock, newest first. The stock is the sum of these." words={(row) => `${row.sku} ${row.batch} ${row.from} ${row.to} ${reasonNames[row.reason]} ${row.note}`}
      columns={['When', 'Product', 'Quantity', 'From', 'To', 'Why']}
      cells={(row) => [dateTime(row.at), <Two top={row.sku} bottom={row.batch} />, row.quantity, row.from || '—', row.to || '—', <Two top={`${reasonNames[row.reason]}${row.state === 'damaged' ? ' (damaged)' : ''}`} bottom={[row.note, row.person].filter(Boolean).join(' · ')} />]}
    />
  )
}

/** Asks before something is done. With `asks` a reason is needed, which the other side reads. */
export function AskWindow({ title, note, submit, asks = true, label = 'Reason', onClose, onSend }: {
  title: string
  note: string
  submit: string
  asks?: boolean
  label?: string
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
        <Field label={label}>
          <textarea autoFocus required rows={3} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} className={box} />
        </Field>
      )}
      <ActionError error={error} />
    </Window>
  )
}

/** The fields of an address, a business or a warehouse: one list, so all forms look the same. */
export type Fields = Record<string, string>
export function TextFields({ fields, values, onChange }: { fields: readonly (readonly [name: string, label: string, note?: string])[]; values: Fields; onChange: (values: Fields) => void }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {fields.map(([name, label, note]) => (
        <Field key={name} label={label} note={note}>
          <input className={box} value={values[name] ?? ''} onChange={(e) => onChange({ ...values, [name]: e.target.value })} />
        </Field>
      ))}
    </div>
  )
}
export const placeFields = [['addressLine', 'Address'], ['city', 'City'], ['state', 'State'], ['pincode', 'PIN code']] as const
export const warehouseFields = [['name', 'Name of the warehouse'], ['contactName', 'Contact person'], ['phone', 'Contact phone'], ...placeFields, ['about', 'About it', 'Sellers read this: security, hours, what you handle.']] as const
export const pickFields = (source: object, fields: readonly (readonly [string, ...unknown[]])[]): Fields => Object.fromEntries(fields.map(([name]) => [name, String((source as Record<string, unknown>)[name] ?? '')]))
