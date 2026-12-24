import { useCallback, useState, type FormEvent } from 'react'
import { Send, Trash2 } from 'lucide-react'
import { z } from 'zod'
import {
  notificationAudiences, notificationSchema, recipientSchema, type NotificationAudience, type NotificationDto, type RecipientDto,
} from '@shared/contracts/food/notifications'
import { ActionError, box, button, Cell, Field, IconButton, Panel, SearchBox, smallButton, TableCard, useAction, usePager } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { api, dateTime } from './parts'

const listSchema = z.array(notificationSchema)
const recipientsSchema = z.array(recipientSchema)
const fetchHistory = () => api('/notifications', listSchema)

const audiences: Record<NotificationAudience, string> = {
  all: 'All', customers: 'Users', restaurants: 'Restaurants', drivers: 'Delivery Partners', selected: 'Particular Persons',
}
const kinds = { customer: 'User', restaurant: 'Restaurant', driver: 'Delivery partner' }

/** Sends one message to many people. They read it in the app; nothing is pushed to their phones. */
export function NotificationsPage() {
  const state = useLoad(fetchHistory)
  const sending = useAction()
  const deleting = useAction()
  const [title, setTitle] = useState('')
  const [message, setMessage] = useState('')
  const [audience, setAudience] = useState<NotificationAudience>('all')
  const [chosen, setChosen] = useState<RecipientDto[]>([])
  const [sentTo, setSentTo] = useState<number>()

  async function submit(event: FormEvent) {
    event.preventDefault()
    setSentTo(undefined)
    if (audience === 'all' && !window.confirm('Send this to every customer, restaurant and delivery partner?')) return
    const accountIds = audience === 'selected' ? chosen.map((one) => one.accountId) : []
    const isSent = await sending.run(async () => {
      const sent = await api('/notifications', notificationSchema, { method: 'POST', body: { title, message, audience, accountIds } })
      setSentTo(sent.recipientCount)
      await state.reload()
    })
    if (!isSent) return
    setTitle('')
    setMessage('')
    setAudience('all')
    setChosen([])
  }
  const remove = ({ id, title: name }: NotificationDto) => {
    if (!window.confirm(`Delete "${name}"? It also leaves the apps.`)) return
    void deleting.run(async () => {
      await api(`/notifications/${id}`, z.null(), { method: 'DELETE' })
      await state.reload()
    })
  }

  return (
    <div className="space-y-6">
      <Panel title="Broadcast Notification" note="A message inside the apps, for everyone, one group or chosen people. It is not sent to phones as a push, an SMS or an e-mail.">
        <form onSubmit={(e) => void submit(e)} className="space-y-5">
          <div className="grid gap-5 lg:grid-cols-2">
            <Field label="Title">
              <input required minLength={2} maxLength={120} placeholder="Enter notification title" value={title} onChange={(e) => setTitle(e.target.value)} className={box} />
            </Field>
            <Field label="Target Type">
              <select value={audience} onChange={(e) => setAudience(e.target.value as NotificationAudience)} className={box}>
                {notificationAudiences.map((one) => (
                  <option key={one} value={one}>
                    {audiences[one]}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <Field label="Message">
            <textarea required minLength={2} maxLength={1000} rows={5} placeholder="Enter notification message" value={message} onChange={(e) => setMessage(e.target.value)} className={box} />
          </Field>
          {audience === 'selected' && <RecipientPicker chosen={chosen} onChange={setChosen} />}
          <ActionError error={sending.error} />
          <div className="flex items-center justify-end gap-4">
            {sentTo !== undefined && (
              <span role="status" className="text-sm text-emerald-700">
                Saved in the inbox of {sentTo.toLocaleString('en-IN')} {sentTo === 1 ? 'person' : 'people'}.
              </span>
            )}
            <button type="submit" disabled={sending.busy || (audience === 'selected' && !chosen.length)} className={button}>
              <Send className="size-4" /> Send Broadcast
            </button>
          </div>
        </form>
      </Panel>
      <ActionError error={deleting.error} />
      <LoadState {...state}>{(rows) => <History rows={rows} busy={deleting.busy} onRemove={remove} />}</LoadState>
    </div>
  )
}

function History({ rows, busy, onRemove }: { rows: NotificationDto[]; busy: boolean; onRemove: (row: NotificationDto) => void }) {
  const { shown, pager } = usePager(rows)
  return (
    <TableCard
      columns={['Title', 'Message', 'Target', 'Recipients', 'Date', { label: 'Action', className: 'text-right' }]}
      isEmpty={!rows.length}
      empty="No broadcast notifications found"
      footer={pager}
    >
      {shown.map((row) => (
        <tr key={row.id} className="align-top hover:bg-slate-50/80">
          <Cell className="font-semibold">{row.title}</Cell>
          <Cell className="max-w-sm whitespace-pre-line">{row.message}</Cell>
          <Cell className="whitespace-nowrap">{audiences[row.audience]}</Cell>
          <Cell>{row.recipientCount.toLocaleString('en-IN')}</Cell>
          <Cell className="whitespace-nowrap">{dateTime(row.createdAt)}</Cell>
          <Cell className="text-right">
            <IconButton icon={Trash2} tone="red" label={`Delete ${row.title}`} disabled={busy} onClick={() => onRemove(row)} />
          </Cell>
        </tr>
      ))}
    </TableCard>
  )
}

function RecipientPicker({ chosen, onChange }: { chosen: RecipientDto[]; onChange: (chosen: RecipientDto[]) => void }) {
  const [typed, setTyped] = useState('')
  /** What was searched for: the server is asked on Enter or Search, not on every key. */
  const [search, setSearch] = useState('')
  const fetchPeople = useCallback(() => api(`/notifications/recipients?search=${encodeURIComponent(search)}`, recipientsSchema), [search])
  const state = useLoad(fetchPeople)
  const isChosen = (person: RecipientDto) => chosen.some((one) => one.accountId === person.accountId)
  const toggle = (person: RecipientDto) =>
    onChange(isChosen(person) ? chosen.filter((one) => one.accountId !== person.accountId) : [...chosen, person])
  const line = (person: RecipientDto) => (
    <label key={person.accountId} className="flex cursor-pointer items-start gap-3 px-4 py-3 hover:bg-slate-50">
      <input type="checkbox" checked={isChosen(person)} onChange={() => toggle(person)} className="mt-1 size-4" />
      <span>
        <span className="block text-sm font-semibold text-slate-900">{person.name}</span>
        <span className="text-xs text-slate-500">
          {kinds[person.kind]} • {person.phone}
        </span>
      </span>
    </label>
  )

  return (
    <div className="space-y-4 rounded-2xl border border-slate-200 bg-slate-50/80 p-4">
      {/* Not a form: it stands inside the form that sends the message. */}
      <div
        className="flex flex-wrap items-center gap-3"
        onKeyDown={(event) => {
          if (event.key !== 'Enter') return
          event.preventDefault()
          setSearch(typed.trim())
        }}
      >
        <SearchBox label="Search by name or phone" value={typed} onChange={setTyped} />
        <button type="button" onClick={() => setSearch(typed.trim())} className={smallButton}>
          Search
        </button>
        <span className="text-xs font-medium text-slate-500">Selected recipients: {chosen.length}</span>
      </div>
      <div className="max-h-72 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200 bg-white">
        {/* The chosen ones stay in sight after another search. */}
        {chosen.map(line)}
        <LoadState {...state}>
          {(people) => {
            const others = people.filter((person) => !isChosen(person))
            return others.length || chosen.length ? others.map(line) : <p className="p-6 text-sm text-slate-500">No recipients found.</p>
          }}
        </LoadState>
      </div>
      <p className="text-xs text-slate-500">Shows up to 50 of each kind. Search to find others.</p>
    </div>
  )
}
