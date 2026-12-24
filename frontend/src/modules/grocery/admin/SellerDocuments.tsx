import { useState } from 'react'
import { ArrowDown, ArrowUp, Plus, Save, Trash2 } from 'lucide-react'
import { z } from 'zod'
import { builtInDocuments, documentKey, signUpDocumentSchema, type SignUpDocument } from '@shared/contracts/grocery/sellers'
import { ActionError, box, button, card, Field, IconButton, plainButton, Switch, Toolbar, useAction } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { api } from './parts'
import { ConfirmWindow } from './SellerParts'

const listSchema = z.array(signUpDocumentSchema)
const fetchDocuments = () => api('/sign-up-documents', listSchema)

/** `id` is for this page only. A new document has no key yet: it is made from its name when it is saved. */
type Row = SignUpDocument & { id: number }
const toRows = (documents: SignUpDocument[]): Row[] => documents.map((document, id) => ({ ...document, id }))
const blank = { key: '', label: '', isRequired: true, isActive: true, asksNumber: false, numberLabel: '', asksExpiry: false, foodOnly: false }

export function SignUpDocumentsPage() {
  const state = useLoad(fetchDocuments)
  return (
    <LoadState {...state}>
      {/* The form starts again from what was saved. */}
      {(documents) => <DocumentsForm key={JSON.stringify(documents)} saved={documents} onSaved={state.reload} />}
    </LoadState>
  )
}

function DocumentsForm({ saved, onSaved }: { saved: SignUpDocument[]; onSaved: () => Promise<void> }) {
  const { run, busy, error } = useAction()
  const [rows, setRows] = useState(() => toRows(saved))
  const [asking, setAsking] = useState<{ remove: Row } | 'switch off'>()
  const isChanged = JSON.stringify(rows) !== JSON.stringify(toRows(saved))
  const change = (id: number, part: Partial<SignUpDocument>) => setRows(rows.map((row) => (row.id === id ? { ...row, ...part } : row)))
  const move = (index: number, by: 1 | -1) => {
    const next = [...rows]
    const [row] = next.splice(index, 1)
    if (row) next.splice(index + by, 0, row)
    setRows(next)
  }

  const send = async () => {
    const body = rows.map((row) => ({ ...row, id: undefined, label: row.label.trim(), key: row.key || documentKey(row.label) }))
    await api('/sign-up-documents', listSchema, { method: 'PUT', body })
    await onSaved()
  }
  const switchedOff = rows.filter((row) => row.key in builtInDocuments && !row.isActive && saved.some((s) => s.key === row.key && s.isActive))
  const save = () => (switchedOff.length ? setAsking('switch off') : void run(send))

  const toggle = (row: Row, label: string, field: 'isActive' | 'isRequired' | 'asksNumber' | 'asksExpiry' | 'foodOnly', disabled = false) => (
    <span className={`flex items-center gap-2 text-sm ${disabled ? 'text-slate-400' : 'text-slate-700'}`}>
      <Switch
        on={row[field]}
        disabled={disabled}
        label={`${row.label || 'New document'}: ${label}`}
        onChange={(on) => change(row.id, field === 'isActive' && !on ? { isActive: false, isRequired: false } : { [field]: on })}
      />
      {label}
    </span>
  )

  return (
    <div className="space-y-4">
      <Toolbar note="What a new seller has to give before you review them. Required ones must be given; switched-off ones are not asked.">
        <button type="button" disabled={busy || !isChanged || rows.some((row) => row.label.trim().length < 2)} onClick={save} className={button}>
          <Save className="size-4" /> {busy ? 'Saving…' : 'Save'}
        </button>
      </Toolbar>
      <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
        The Vendor app does not ask Grocery sellers for documents yet, so this list is saved but not used.
      </p>
      <ActionError error={error} />
      {rows.map((row, index) => {
        const builtIn = builtInDocuments[row.key]
        return (
          <div key={row.id} className={`${card} flex flex-col gap-3 p-4 lg:flex-row lg:items-start ${row.isActive ? '' : 'opacity-70'}`}>
            <div className="flex shrink-0 lg:flex-col">
              <IconButton icon={ArrowUp} tone="grey" label="Move up" disabled={index === 0} onClick={() => move(index, -1)} />
              <IconButton icon={ArrowDown} tone="grey" label="Move down" disabled={index === rows.length - 1} onClick={() => move(index, 1)} />
            </div>
            <div className="min-w-0 flex-1 space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Document name (shown in the app)" note={builtIn ?? (row.key ? `Key: ${row.key}` : 'New document')}>
                  <input value={row.label} maxLength={60} placeholder="e.g. Shop licence" onChange={(e) => change(row.id, { label: e.target.value })} className={box} />
                </Field>
                {row.asksNumber && (
                  <Field label="Number label">
                    <input value={row.numberLabel} maxLength={60} placeholder={`${row.label || 'Document'} number`} onChange={(e) => change(row.id, { numberLabel: e.target.value })} className={box} />
                  </Field>
                )}
              </div>
              <div className="flex flex-wrap gap-x-6 gap-y-3">
                {toggle(row, 'Asked', 'isActive')}
                {toggle(row, 'Required', 'isRequired', !row.isActive)}
                {toggle(row, 'Ask a number', 'asksNumber', Boolean(builtIn))}
                {toggle(row, 'Ask an expiry date', 'asksExpiry', Boolean(builtIn) && row.key !== 'fssai')}
                {toggle(row, 'Only for stores selling food', 'foodOnly')}
              </div>
            </div>
            {!builtIn && (
              <IconButton
                icon={Trash2}
                tone="red"
                label={`Remove ${row.label || 'document'}`}
                onClick={() => (row.key ? setAsking({ remove: row }) : setRows(rows.filter((r) => r !== row)))}
              />
            )}
          </div>
        )
      })}
      <button
        type="button"
        disabled={rows.length >= 20}
        onClick={() => setRows([...rows, { ...blank, id: Math.max(...rows.map((row) => row.id)) + 1 }])}
        className={`${plainButton} border-dashed`}
      >
        <Plus className="size-4" /> Add document
      </button>
      {isChanged && <p className="text-xs text-amber-700">You have changes that are not saved yet.</p>}

      {asking === 'switch off' && (
        <ConfirmWindow
          title={`Switch off ${switchedOff.map((row) => row.label).join(', ')}?`}
          note="New sellers will not be asked for it. Without PAN, payouts cannot be reported for tax; without GST, GST invoices cannot be made; selling food without an FSSAI licence is against the law."
          submit="Switch off"
          onClose={() => setAsking(undefined)}
          onConfirm={send}
        />
      )}
      {typeof asking === 'object' && (
        <ConfirmWindow
          title={`Remove ${asking.remove.label}?`}
          note="New sellers will not be asked for it once you save. To stop asking for a while, switch it off instead."
          submit="Remove"
          onClose={() => setAsking(undefined)}
          onConfirm={() => Promise.resolve(setRows(rows.filter((row) => row !== asking.remove)))}
        />
      )}
    </div>
  )
}
