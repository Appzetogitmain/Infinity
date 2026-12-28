import { useState } from 'react'
import { ArrowDown, ArrowUp, Plus, Save, Trash2 } from 'lucide-react'
import {
  documentListsSchema,
  documentScopes,
  serviceNames,
  type DocumentLists,
  type DocumentRule,
  type DocumentScope,
} from '@shared/contracts/partners'
import { LoadState } from '../../shell/Page'
import { useLoad } from '../../shell/useLoad'
import { ActionError, box, button, card, Field, IconButton, plainButton, PillTabs, Switch } from '../look'
import { api } from './api'
import { useSingleAction } from './useSingleAction'

const MAX_DOCUMENTS = 15

const fetchLists = () => api('/document-lists', documentListsSchema)

export const scopeName = (scope: DocumentScope) => (scope === 'all' ? 'Every partner' : serviceNames[scope])

/** `id` is for this page only. A new document has no key yet: it is made from its name when it is saved. */
type Row = DocumentRule & { id: number }
type Rows = Record<DocumentScope, Row[]>

let nextId = 0
const toRows = (lists: DocumentLists) =>
  Object.fromEntries(documentScopes.map((scope) => [scope, (lists[scope] ?? []).map((rule) => ({ ...rule, id: ++nextId }))])) as Rows
const blank = (): Row => ({
  id: ++nextId, key: '', label: '', hint: '', isRequired: true, asksNumber: false, numberLabel: '', asksExpiry: false, photoOnly: false,
})

/** "Shop licence" → "shop_licence" */
const keyOf = (label: string) =>
  label.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').replace(/^(\d)/, 'd$1').slice(0, 40)

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

/**
 * The lists as they are saved. A new document with the name of one in another list gets its key, so the partner
 * sends that paper once. Any other new document gets a key that no list uses.
 */
function toLists(rows: Rows): DocumentLists {
  const known = documentScopes.flatMap((scope) => rows[scope].filter((row) => row.key).map(({ key, label }) => ({ key, label })))
  const keyFor = (label: string) => {
    const match = known.find((one) => sameName(one.label, label))
    if (match) return match.key
    const base = keyOf(label)
    let key = base
    for (let n = 2; known.some((one) => one.key === key); n++) key = `${base.slice(0, 37)}_${n}`
    known.push({ key, label })
    return key
  }
  return Object.fromEntries(
    documentScopes.map((scope) => [
      scope,
      rows[scope].map((row) => ({
        key: row.key || keyFor(row.label),
        label: row.label.trim(),
        hint: row.hint.trim(),
        isRequired: row.isRequired,
        asksNumber: row.asksNumber,
        numberLabel: row.asksNumber ? row.numberLabel.trim() : '',
        asksExpiry: row.asksExpiry,
        photoOnly: row.photoOnly,
      })),
    ])
  ) as DocumentLists
}

/** `scopes` are the lists shown. All of them are read and saved together, so the others stay as they are. */
export function DocumentListsEditor({ scopes }: { scopes: DocumentScope[] }) {
  const state = useLoad(fetchLists)
  return (
    <LoadState {...state}>
      {(lists) => <Editor key={JSON.stringify(lists)} saved={lists} scopes={scopes} onSaved={state.setData} />}
    </LoadState>
  )
}

type EditorProps = { saved: DocumentLists; scopes: DocumentScope[]; onSaved: (lists: DocumentLists) => void }

function Editor({ saved, scopes, onSaved }: EditorProps) {
  const { run, busy, error } = useSingleAction()
  const [rows, setRows] = useState(() => toRows(saved))
  const [scope, setScope] = useState<DocumentScope>(scopes[0] ?? 'all')
  const [problem, setProblem] = useState<string>()
  const [before] = useState(() => JSON.stringify(toLists(rows)))
  const isChanged = JSON.stringify(toLists(rows)) !== before
  const list = rows[scope]

  const setList = (next: Row[]) => {
    setProblem(undefined)
    setRows((now) => ({ ...now, [scope]: next }))
  }
  const change = (id: number, part: Partial<DocumentRule>) => setList(list.map((row) => (row.id === id ? { ...row, ...part } : row)))
  /** One paper in several lists has one name, so a new name goes to all of them. */
  const rename = (row: Row, label: string) => {
    if (!row.key) return change(row.id, { label })
    setProblem(undefined)
    setRows((now) =>
      Object.fromEntries(
        documentScopes.map((s) => [s, now[s].map((one) => (one.key === row.key ? { ...one, label } : one))])
      ) as Rows
    )
  }
  const move = (index: number, by: 1 | -1) => {
    const next = [...list]
    const [row] = next.splice(index, 1)
    if (row) next.splice(index + by, 0, row)
    setList(next)
  }

  const save = () => {
    const lists = toLists(rows)
    const checked = documentListsSchema.safeParse(lists)
    if (!checked.success) {
      const [issue] = checked.error.issues
      const at = issue?.path[0] as DocumentScope | undefined
      if (at) setScope(at)
      const message = issue?.path.at(-1) === 'key' ? 'Give every document a name with English letters.' : issue?.message
      return setProblem(`${at ? `${scopeName(at)}: ` : ''}${message ?? 'Check the list.'}`)
    }
    setProblem(undefined)
    void run(async () => onSaved(await api('/document-lists', documentListsSchema, { method: 'PUT', body: checked.data })))
  }

  const toggle = (row: Row, label: string, field: 'isRequired' | 'asksNumber' | 'asksExpiry' | 'photoOnly') => (
    <span className="flex items-center gap-2 text-sm text-slate-700">
      <Switch on={row[field]} label={`${row.label || 'New document'}: ${label}`} onChange={(on) => change(row.id, { [field]: on })} />
      {label}
    </span>
  )

  const alsoIn = (row: Row) =>
    row.key ? documentScopes.filter((s) => s !== scope && rows[s].some((one) => one.key === row.key)).map(scopeName) : []

  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-500">
        What a new partner uploads in the Vendor app. “Every partner” is one list for all modules, so a change there counts everywhere.
        Changes count for the next application.
      </p>
      <PillTabs
        value={scope}
        onChange={setScope}
        tabs={scopes.map((s) => ({ value: s, label: scopeName(s), count: rows[s].length }))}
      />

      {list.length === 0 && <p className="rounded-xl border border-dashed border-slate-300 px-4 py-8 text-center text-sm text-slate-500">No extra documents for this service.</p>}
      <ul className="space-y-3">
        {list.map((row, index) => {
          const others = alsoIn(row)
          return (
            <li key={row.id} className={`${card} space-y-4 p-4`}>
              <div className="flex items-start gap-3">
                <div className="grid min-w-0 flex-1 gap-3 md:grid-cols-2">
                  <Field label="Name" note={others.length ? `The same paper as in ${others.join(', ')}. A new name changes there too.` : undefined}>
                    <input maxLength={60} value={row.label} onChange={(e) => rename(row, e.target.value)} className={box} />
                  </Field>
                  <Field label="Hint shown to the partner">
                    <input maxLength={160} value={row.hint} onChange={(e) => change(row.id, { hint: e.target.value })} className={box} />
                  </Field>
                  {row.asksNumber && (
                    <Field label="What the number is called">
                      <input maxLength={60} value={row.numberLabel} onChange={(e) => change(row.id, { numberLabel: e.target.value })} className={box} />
                    </Field>
                  )}
                </div>
                <div className="flex shrink-0 gap-1">
                  <IconButton icon={ArrowUp} label="Move up" tone="grey" disabled={index === 0} onClick={() => move(index, -1)} />
                  <IconButton icon={ArrowDown} label="Move down" tone="grey" disabled={index === list.length - 1} onClick={() => move(index, 1)} />
                  <IconButton icon={Trash2} label={`Remove ${row.label || 'document'}`} tone="red" onClick={() => setList(list.filter((one) => one.id !== row.id))} />
                </div>
              </div>
              <div className="flex flex-wrap gap-x-6 gap-y-3">
                {toggle(row, 'Required', 'isRequired')}
                {toggle(row, 'Asks number', 'asksNumber')}
                {toggle(row, 'Asks expiry date', 'asksExpiry')}
                {toggle(row, 'Photo only', 'photoOnly')}
              </div>
            </li>
          )
        })}
      </ul>

      <ActionError error={problem ?? error} />
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" disabled={list.length >= MAX_DOCUMENTS} onClick={() => setList([...list, blank()])} className={plainButton}>
          <Plus className="size-4" /> Add document
        </button>
        <button type="button" disabled={busy || !isChanged} onClick={save} className={button}>
          <Save className="size-4" /> {busy ? 'Saving…' : 'Save'}
        </button>
        {isChanged && <span className="text-sm text-amber-700">Not saved yet.</span>}
      </div>
    </div>
  )
}
