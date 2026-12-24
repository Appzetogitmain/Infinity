import { useState } from 'react'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { z } from 'zod'
import {
  methodFieldTypes, withdrawMethodSchema, type MethodField, type MethodFieldType, type WithdrawMethodDto, type WithdrawMethodInput,
} from '@shared/contracts/grocery/withdrawals'
import { AddButton, box, Cell, IconButton, Pill, plainButton, SearchBox, Switch, TableCard, Toolbar, Window } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { ActionError, api, Field, useAction } from './parts'

const listSchema = z.array(withdrawMethodSchema)
const fetchMethods = () => api('/withdraw-methods', listSchema)
const typeNames: Record<MethodFieldType, string> = { text: 'Text', digits: 'Number', email: 'Email', phone: 'Phone' }

/** The ways a seller can be paid, and what they fill in for each. */
export function WithdrawalMethodsPage() {
  const state = useLoad(fetchMethods)
  const { run, busy, error } = useAction()
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState<WithdrawMethodDto | 'new'>()

  const save = (input: WithdrawMethodInput, id?: string) =>
    run(async () => {
      await api(`/withdraw-methods${id ? `/${id}` : ''}`, withdrawMethodSchema, { method: id ? 'PUT' : 'POST', body: input })
      await state.reload()
    })

  return (
    <LoadState {...state}>
      {(methods) => {
        const found = methods.filter((method) => method.name.toLowerCase().includes(query.trim().toLowerCase()))
        return (
          <div className="space-y-6">
            <Toolbar note="A seller chooses one of the active methods when they ask for a payout. Without one, nobody can ask.">
              <SearchBox label="Search method name" value={query} onChange={setQuery} />
              <AddButton label="Add Method" onClick={() => setOpen('new')} />
            </Toolbar>
            {!open && <ActionError error={error} />}
            <TableCard
              columns={['SI', 'Payment Method Name', 'Method Fields', 'Active Status', 'Default Method', 'Action']}
              isEmpty={!found.length}
              empty="No methods found"
              emptyNote="Add a method, such as a bank transfer with the account number and the IFSC."
            >
              {found.map((method, index) => (
                <tr key={method.id} className="align-top hover:bg-slate-50/80">
                  <Cell>{index + 1}</Cell>
                  <Cell className="font-semibold text-slate-900">{method.name}</Cell>
                  <Cell>
                    <ul className="space-y-2">
                      {method.fields.map((field) => (
                        <li key={field.name} className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-medium text-slate-900">{field.name}</span>
                          <span className="text-slate-500">
                            {typeNames[field.type]}
                            {field.placeholder && ` · ${field.placeholder}`}
                          </span>
                          <Pill tone={field.isRequired ? 'red' : 'blue'}>{field.isRequired ? 'Required' : 'Optional'}</Pill>
                        </li>
                      ))}
                    </ul>
                  </Cell>
                  <Cell>
                    <Switch
                      label={`${method.name} is active`}
                      on={method.isActive}
                      disabled={busy}
                      // A method that is off cannot stay the default.
                      onChange={(isActive) => void save({ ...method, isActive, isDefault: isActive && method.isDefault }, method.id)}
                    />
                  </Cell>
                  <Cell>
                    <Switch
                      label={`${method.name} is the default`}
                      on={method.isDefault}
                      disabled={busy || !method.isActive}
                      onChange={(isDefault) => void save({ ...method, isDefault }, method.id)}
                    />
                  </Cell>
                  <Cell>
                    <IconButton icon={Pencil} label={`Edit ${method.name}`} onClick={() => setOpen(method)} />
                  </Cell>
                </tr>
              ))}
            </TableCard>
            {open && (
              <MethodWindow
                method={open === 'new' ? undefined : open}
                busy={busy}
                error={error}
                onSave={(input) => void save(input, open === 'new' ? undefined : open.id).then((ok) => ok && setOpen(undefined))}
                onClose={() => setOpen(undefined)}
              />
            )}
          </div>
        )
      }}
    </LoadState>
  )
}

const emptyField: MethodField = { name: '', type: 'text', placeholder: '', isRequired: true }

function MethodWindow({
  method,
  busy,
  error,
  onSave,
  onClose,
}: {
  method?: WithdrawMethodDto
  busy: boolean
  error?: string
  onSave: (input: WithdrawMethodInput) => void
  onClose: () => void
}) {
  const [name, setName] = useState(method?.name ?? '')
  const [fields, setFields] = useState<MethodField[]>(method?.fields ?? [emptyField])
  const change = (index: number, part: Partial<MethodField>) =>
    setFields(fields.map((field, i) => (i === index ? { ...field, ...part } : field)))

  return (
    <Window
      wide
      title={method ? 'Edit Method' : 'Add Method'}
      note="Requests that were already made keep what the seller filled in."
      submit={method ? 'Update' : 'Add Method'}
      isBlocked={busy}
      onSubmit={() => onSave({ name, fields, isActive: method?.isActive ?? true, isDefault: method?.isDefault ?? false })}
      onClose={onClose}
    >
      <Field label="Payment method name">
        <input required minLength={2} maxLength={40} value={name} onChange={(e) => setName(e.target.value)} placeholder="Bank transfer" className={box} />
      </Field>
      {fields.map((field, index) => (
        <fieldset key={index} className="grid items-end gap-3 rounded-xl border border-slate-200 p-4 sm:grid-cols-[1fr_8rem_1fr_auto_auto]">
          <Field label="Field name">
            <input required minLength={2} maxLength={40} value={field.name} onChange={(e) => change(index, { name: e.target.value })} className={box} />
          </Field>
          <Field label="Type">
            <select value={field.type} onChange={(e) => change(index, { type: e.target.value as MethodFieldType })} className={box}>
              {methodFieldTypes.map((type) => (
                <option key={type} value={type}>
                  {typeNames[type]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Placeholder">
            <input maxLength={60} value={field.placeholder} onChange={(e) => change(index, { placeholder: e.target.value })} className={box} />
          </Field>
          <label className="flex h-11 items-center gap-2">
            <input type="checkbox" checked={field.isRequired} onChange={(e) => change(index, { isRequired: e.target.checked })} /> Required
          </label>
          <IconButton
            icon={Trash2}
            label={`Remove field ${index + 1}`}
            tone="red"
            disabled={fields.length === 1}
            onClick={() => setFields(fields.filter((_, i) => i !== index))}
          />
        </fieldset>
      ))}
      {fields.length < 8 && (
        <button type="button" className={plainButton} onClick={() => setFields([...fields, emptyField])}>
          <Plus className="size-4" /> Add Field
        </button>
      )}
      <ActionError error={error} />
    </Window>
  )
}
