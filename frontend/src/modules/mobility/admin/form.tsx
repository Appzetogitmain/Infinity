import { Plus, X } from 'lucide-react'
import { useCallback, useState, type FormEvent, type ReactNode } from 'react'
import { z } from 'zod'
import { ImageField } from '../../../admin/look'
import { Section } from '../../../admin/ui'
import { ActionError, button, control, DataTable, Field, smallButton, useAction } from '../../../admin/kit'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { api } from './api'
import { ZoneMap } from './ZoneMap'

/**
 * Forms described by a list of fields. `name` is the path in the API, such as "rule.basePaise".
 * Money and percent are typed in rupees and percent, and sent as whole paise and bps.
 */
type Option = { value: string; label: string }
type Cell = { name: string; label: string; isOptional?: boolean } & ({ kind: 'text' | 'money' | 'number' | 'image' } | { kind: 'select'; options: Option[] })
export type FieldSpec = {
  name: string
  label: string
  note?: string
  /** An empty value is sent as null. */
  isOptional?: boolean
} & (
  | { kind: 'text' | 'long' | 'lines' | 'money' | 'percent' | 'number' | 'check' | 'date' | 'time' | 'charge' | 'corners' | 'image' }
  | { kind: 'select'; options: Option[] }
  | { kind: 'checks'; options: Option[]; isNumber?: boolean }
  | { kind: 'rows'; cells: Cell[] }
)
type Values = Record<string, unknown>

const get = (source: unknown, path: string) =>
  path.split('.').reduce<unknown>((value, key) => (value as Values | null | undefined)?.[key], source)
function set(target: Values, path: string, value: unknown) {
  const keys = path.split('.')
  const last = keys.pop()!
  const parent = keys.reduce<Values>((at, key) => (at[key] = { ...((at[key] as Values | null) ?? {}) }) as Values, target)
  parent[last] = value
}

const cents = (value: string) => Math.round(Number(value || 0) * 100)
const shown = (value: unknown) => (typeof value === 'number' ? String(value / 100) : '')
/** The local time that <input type="datetime-local"> wants. */
const localTime = (iso: string) => {
  const at = new Date(iso)
  return new Date(at.getTime() - at.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
}

/** Reads the form over what was loaded, so values without a field are kept. */
export function readForm(form: HTMLFormElement, fields: FieldSpec[], start: Values): Values {
  const data = new FormData(form)
  const body = { ...start }
  for (const field of fields) {
    const text = String(data.get(field.name) ?? '').trim()
    const read = (): unknown => {
      if (field.isOptional && !text) return null
      switch (field.kind) {
        case 'money':
        case 'percent':
          return cents(text)
        case 'number':
          return Number(text || 0)
        case 'check':
          return data.has(field.name)
        case 'checks':
          return data.getAll(field.name).map((value) => (field.isNumber ? Number(value) : String(value)))
        case 'date':
          return new Date(text).toISOString()
        case 'lines':
          return text.split('\n').map((line) => line.trim()).filter(Boolean)
        case 'rows':
        case 'corners':
          return JSON.parse(text || '[]')
        case 'charge': {
          const amount = cents(String(data.get(`${field.name}.amount`)))
          return text === 'percent' ? { type: 'percent', bps: amount } : { type: 'flat', paise: amount }
        }
        default:
          return text
      }
    }
    set(body, field.name, read())
  }
  return body
}

/** A small table inside a form, such as the weights of a goods type. */
/** The server keeps no id for some rows, such as banners. The form needs one to tell them apart. */
const withIds = (rows: Values[]) => rows.map((row) => ({ id: crypto.randomUUID(), ...row }))
const emptyCell = (cell: Cell) => (cell.kind === 'select' ? (cell.options[0]?.value ?? '') : cell.kind === 'text' || cell.kind === 'image' ? '' : 0)
function Rows({ name, cells, start }: { name: string; cells: Cell[]; start: Values[] }) {
  const [rows, setRows] = useState<Values[]>(() => withIds(start))
  const change = (index: number, key: string, value: unknown) =>
    setRows((now) => now.map((row, at) => (at === index ? { ...row, [key]: value } : row)))
  return (
    <div className="space-y-2 sm:col-span-2 lg:col-span-4">
      <input type="hidden" name={name} value={JSON.stringify(rows)} />
      {rows.map((row, index) => (
        <div key={String(row.id)} className="flex flex-wrap items-end gap-2">
          {cells.map((cell) => cell.kind === 'image' ? (
            <ImageField key={cell.name} label={cell.label} folder="mobility" value={String(row[cell.name] ?? '')} onChange={(path) => change(index, cell.name, path)} />
          ) : cell.kind === 'select' ? (
            <Field key={cell.name} label={cell.label}>
              <select className={`${control} w-36`} value={String(row[cell.name] ?? '')} onChange={(e) => change(index, cell.name, e.target.value)}>
                {cell.options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select>
            </Field>
          ) : (
            <Field key={cell.name} label={cell.label}>
              <input
                className={`${control} w-36`}
                type={cell.kind === 'text' ? 'text' : 'number'}
                step={cell.kind === 'money' ? 0.01 : 1}
                min={0}
                required={cell.kind === 'text' && !cell.isOptional}
                defaultValue={cell.kind === 'money' ? shown(row[cell.name]) : String(row[cell.name] ?? '')}
                onChange={({ target: { value } }) =>
                  change(index, cell.name, cell.kind === 'text' ? value : cell.kind === 'money' ? cents(value) : Number(value || 0))
                }
              />
            </Field>
          ))}
          <button type="button" aria-label="Remove" className={smallButton} onClick={() => setRows(rows.filter((_, at) => at !== index))}>
            <X size={14} />
          </button>
        </div>
      ))}
      <button
        type="button"
        className={smallButton}
        onClick={() => setRows([...rows, Object.fromEntries([['id', crypto.randomUUID()], ...cells.map((cell) => [cell.name, emptyCell(cell)])])])}
      >
        Add a row
      </button>
    </div>
  )
}

type Point = { latitude: number; longitude: number }
const KM_PER_DEGREE = 111.32
/** The edge of a zone: typed corner by corner, or a circle around a place. */
function Corners({ name, start }: { name: string; start: Point[] }) {
  const [text, setText] = useState(start.map((point) => `${point.latitude}, ${point.longitude}`).join('\n'))
  const [around, setAround] = useState('')
  const [km, setKm] = useState('5')
  const toPoint = (line: string): Point[] => {
    const [latitude, longitude] = line.split(',').map((part) => (part.trim() ? Number(part) : NaN))
    return Number.isFinite(latitude) && Number.isFinite(longitude) ? [{ latitude: latitude!, longitude: longitude! }] : []
  }
  const polygon = text.split('\n').flatMap(toPoint)
  const [centre] = toPoint(around)
  function draw() {
    if (!centre) return
    const steps = Array.from({ length: 24 }, (_, step) => (step / 24) * 2 * Math.PI)
    const radius = Number(km) / KM_PER_DEGREE
    const squeeze = Math.cos((centre.latitude * Math.PI) / 180)
    setText(
      steps
        .map((angle) => `${(centre.latitude + radius * Math.cos(angle)).toFixed(6)}, ${(centre.longitude + (radius * Math.sin(angle)) / squeeze).toFixed(6)}`)
        .join('\n')
    )
  }
  return (
    <div className="grid gap-4 sm:col-span-2 lg:col-span-4 lg:grid-cols-2">
      <input type="hidden" name={name} value={JSON.stringify(polygon)} />
      <div className="space-y-3">
        <div className="flex flex-wrap items-end gap-2">
          <Field label="Centre" note="Latitude, longitude. Right-click a place on Google Maps to copy it.">
            <input value={around} onChange={(e) => setAround(e.target.value)} placeholder="22.7196, 75.8577" className={control} />
          </Field>
          <Field label="Radius (km)">
            <input type="number" min={0.1} step={0.1} value={km} onChange={(e) => setKm(e.target.value)} className={`${control} w-28`} />
          </Field>
          <button type="button" disabled={!centre || !(Number(km) > 0)} className={smallButton} onClick={draw}>
            Draw a circle
          </button>
        </div>
        <Field label="Corners" note={`One corner on each line. ${polygon.length} read.`}>
          <textarea rows={8} value={text} onChange={(e) => setText(e.target.value)} className={`${control} h-auto py-2 font-mono text-xs`} />
        </Field>
      </div>
      <ZoneMap zones={[{ id: 'new', name: '', polygon }]} />
    </div>
  )
}

/** A picture that is sent to the server when it is chosen. The form saves its path. */
function Picture({ name, label, note, start }: { name: string; label: string; note?: string; start: string }) {
  const [path, setPath] = useState(start)
  return (
    <div>
      <input type="hidden" name={name} value={path} />
      <ImageField label={label} folder="mobility" value={path} onChange={setPath} {...(note ? { note } : {})} />
    </div>
  )
}

function Input({ field, start }: { field: FieldSpec; start: Values }) {
  const { name, label } = field
  const value = get(start, name)
  const plain = value === null || value === undefined ? '' : String(value)
  const wide = 'sm:col-span-2 lg:col-span-4'
  switch (field.kind) {
    case 'rows':
      return (
        <fieldset className={wide}>
          <legend className="mb-2 text-sm font-medium">{label}</legend>
          <Rows name={name} cells={field.cells} start={(value as Values[] | undefined) ?? []} />
        </fieldset>
      )
    case 'image':
      return <Picture name={name} label={label} start={plain} {...(field.note ? { note: field.note } : {})} />
    case 'corners':
      return <Corners name={name} start={(value as Point[] | undefined) ?? []} />
    case 'check':
      return (
        <label className="flex h-10 items-center gap-2 self-end text-sm font-medium">
          <input name={name} type="checkbox" defaultChecked={value === true} /> {label}
        </label>
      )
    case 'checks':
      return (
        <fieldset className="text-sm">
          <legend className="mb-1 font-medium">{label}</legend>
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            {field.options.map((option) => (
              <label key={option.value} className="flex items-center gap-1.5">
                <input name={name} type="checkbox" value={option.value} defaultChecked={(value as unknown[] | undefined)?.map(String).includes(option.value)} />
                {option.label}
              </label>
            ))}
          </div>
          {field.note && <p className="mt-1 text-xs text-neutral-500">{field.note}</p>}
        </fieldset>
      )
    case 'charge': {
      const charge = (value ?? { type: 'flat', paise: 0 }) as { type: string; bps?: number; paise?: number }
      return (
        <Field label={label} {...(field.note ? { note: field.note } : {})}>
          <span className="flex gap-2">
            <select name={name} defaultValue={charge.type} aria-label={`${label}: type`} className={control}>
              <option value="percent">%</option>
              <option value="flat">₹</option>
            </select>
            <input name={`${name}.amount`} type="number" min={0} step={0.01} defaultValue={shown(charge.bps ?? charge.paise)} aria-label={`${label}: amount`} className={`${control} w-full`} />
          </span>
        </Field>
      )
    }
  }
  const input = () => {
    switch (field.kind) {
      case 'long':
        return <textarea name={name} rows={3} defaultValue={plain} className={`${control} h-auto py-2`} />
      case 'lines':
        return <textarea name={name} rows={8} defaultValue={((value as string[] | undefined) ?? []).join('\n')} className={`${control} h-auto py-2`} />
      case 'select':
        return (
          <select name={name} defaultValue={plain} className={control}>
            {field.isOptional && <option value="">All</option>}
            {field.options.map((option) => (
              <option key={option.value} value={option.value}>{option.label}</option>
            ))}
          </select>
        )
      case 'money':
      case 'percent':
        return <input name={name} type="number" min={0} step={0.01} max={field.kind === 'percent' ? 100 : undefined} defaultValue={shown(value)} className={control} />
      case 'number':
        return <input name={name} type="number" step="any" defaultValue={plain} placeholder={field.isOptional ? 'No limit' : undefined} className={control} />
      case 'date':
        return <input name={name} type="datetime-local" defaultValue={plain && localTime(plain)} className={control} />
      case 'time':
        return <input name={name} type="time" defaultValue={plain} className={control} />
      default:
        return <input name={name} defaultValue={plain} className={control} />
    }
  }
  const field_ = <Field label={label} {...(field.note ? { note: field.note } : {})}>{input()}</Field>
  return field.kind === 'lines' || field.kind === 'long' ? <div className="sm:col-span-2">{field_}</div> : field_
}

export const Fields = ({ fields, start }: { fields: FieldSpec[]; start: Values }) => (
  <div className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-4">
    {fields.map((field) => (
      <Input key={field.name} field={field} start={start} />
    ))}
  </div>
)

type Entry = { id: string; isActive: boolean }
type EntriesProps<T extends Entry> = {
  path: string
  schema: z.ZodType<T>
  /** "vehicle type" gives "Add a vehicle type". */
  noun: string
  note: string
  fields: FieldSpec[]
  /** The values of a new entry. */
  start: Values
  columns: string[]
  cells: (entry: T) => ReactNode[]
  searchOf: (entry: T) => string
  only?: (entry: T) => boolean
  /** A last change to what is sent. */
  finish?: (body: Values) => Values
  /** Entries made on another page: here they are only changed, never added or switched off. */
  onlyChange?: boolean
  /** Says which entry is being changed, in place of the note. */
  noteOf?: (entry: T) => string
}

/** A list that the admin adds to and changes. Entries are switched off, never deleted, because old rides use them. */
export function Entries<T extends Entry>({ path, schema, noun, note, fields, start, columns, cells, searchOf, only, finish, onlyChange, noteOf }: EntriesProps<T>) {
  const fetchAll = useCallback(() => api(path, z.array(schema)), [path, schema])
  const state = useLoad(fetchAll)
  const { run, busy, error } = useAction()
  const [open, setOpen] = useState<Values>()
  const id = open?.id as string | undefined

  const save = (body: Values, entryId?: string) =>
    run(async () => {
      await api(`${path}${entryId ? `/${entryId}` : ''}`, z.unknown(), { method: entryId ? 'PUT' : 'POST', body })
      await state.reload()
    })
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!open) return
    const body = readForm(event.currentTarget, fields, open)
    if (await save(finish?.(body) ?? body, id)) setOpen(undefined)
  }

  return (
    <LoadState {...state}>
      {(entries) => (
        <>
          {open ? (
            <Section title={id ? `Change this ${noun}` : `New ${noun}`} note={noteOf && id ? noteOf(open as unknown as T) : note}>
              <form key={id ?? 'new'} onSubmit={submit} className="space-y-4">
                <Fields fields={fields} start={open} />
                <ActionError error={error} />
                <div className="flex gap-2">
                  <button type="submit" disabled={busy} className={button}>Save</button>
                  <button type="button" className={smallButton} onClick={() => setOpen(undefined)}>Close</button>
                </div>
              </form>
            </Section>
          ) : (
            <>
              {onlyChange ? <p className="text-sm text-neutral-500">{note}</p> : (
                <button type="button" className={button} onClick={() => setOpen({ isActive: true, ...start })}>
                  <Plus size={16} /> Add a {noun}
                </button>
              )}
              <ActionError error={error} />
            </>
          )}
          <DataTable
            columns={[...columns, 'Status', 'Action']}
            rows={entries.filter((entry) => only?.(entry) ?? true).map((entry) => ({
              key: entry.id,
              search: searchOf(entry),
              cells: [
                ...cells(entry),
                entry.isActive ? 'On' : 'Off',
                <span className="flex gap-2">
                  <button type="button" className={smallButton} onClick={() => setOpen(entry)}>Change</button>
                  {!onlyChange && (
                    <button type="button" disabled={busy} className={smallButton} onClick={() => void save({ ...entry, isActive: !entry.isActive }, entry.id)}>
                      {entry.isActive ? 'Switch off' : 'Switch on'}
                    </button>
                  )}
                </span>,
              ],
            }))}
          />
        </>
      )}
    </LoadState>
  )
}
