import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { FILE_PREFIX } from '@shared/contracts/files'
import {
  supportPriorities,
  supportStatuses,
  supportTicketDetailSchema,
  type SupportMessageDto,
  type SupportTicketDetailDto,
  type UpdateTicketInput,
} from '@shared/contracts/support'
import { Text } from '@shared/web-ui'
import { LoadState } from '../../shell/Page'
import { adminSession, photoUrl } from '../../shell/session'
import { useLoad } from '../../shell/useLoad'
import { api, Badge, button, control, dateTime, smallButton, useAction, words } from './parts'

/** The side panel of one ticket: who asked, the conversation, a reply box and the controls of staff. */
export function TicketPanel({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: () => void }) {
  const fetchTicket = useCallback(() => api(`/tickets/${id}`, supportTicketDetailSchema), [id])
  const state = useLoad(fetchTicket)
  const { setData } = state
  // Every change answers with the whole ticket, so the panel needs no second request.
  const show = useCallback(
    (ticket: SupportTicketDetailDto) => {
      setData(ticket)
      onChanged()
    },
    [setData, onChanged]
  )

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div role="dialog" aria-modal="true" aria-label="Ticket" className="fixed inset-0 z-50 flex justify-end bg-black/40">
      <div className="flex h-full w-full max-w-xl flex-col gap-5 overflow-y-auto bg-white p-6 text-sm">
        <div className="flex justify-end">
          <button type="button" className={smallButton} onClick={onClose}>
            Close
          </button>
        </div>
        <LoadState {...state}>{(ticket) => <Ticket ticket={ticket} onSaved={show} />}</LoadState>
      </div>
    </div>
  )
}

function Ticket({ ticket, onSaved }: { ticket: SupportTicketDetailDto; onSaved: (ticket: SupportTicketDetailDto) => void }) {
  const me = adminSession.useUser()
  const { run, busy, error } = useAction()
  const change = (changes: UpdateTicketInput) =>
    run(async () => onSaved(await api(`/tickets/${ticket.id}`, supportTicketDetailSchema, { method: 'PUT', body: changes })))
  const { openedBy } = ticket
  const mine = ticket.assignee?.id === me?.id

  return (
    <>
      <div>
        <h2 className="text-lg font-semibold">
          {ticket.number} <Badge value={ticket.status} />
        </h2>
        <p className="mt-1 font-medium break-words">{ticket.subject}</p>
        <p className="text-xs text-neutral-500">
          {words(ticket.kind)}
          {ticket.topic && ` · ${ticket.topic}`} · opened {dateTime(ticket.createdAt)}
        </p>
      </div>

      <dl className="grid grid-cols-2 gap-4">
        <Fact label="Opened by">
          {openedBy.name || 'No name'}
          <span className="block text-xs text-neutral-500">
            {openedBy.phone}
            {openedBy.phone && ' · '}
            {openedBy.role ? words(openedBy.role) : 'Not signed in'}
          </span>
        </Fact>
        <Fact label="Module">{ticket.module || 'Whole app'}</Fact>
        {ticket.orderId && (
          <Fact label="Order">
            <span className="text-xs break-all">{ticket.orderId}</span>
          </Fact>
        )}
        {ticket.subjectType && (
          <Fact label="About">
            {words(ticket.subjectType)}
            <span className="block text-xs break-all text-neutral-500">{ticket.subjectId}</span>
          </Fact>
        )}
      </dl>

      <div className="grid grid-cols-2 gap-4 rounded-xl border border-neutral-200 p-4">
        <label className="flex flex-col gap-1 text-xs font-medium text-neutral-500">
          Status
          <select
            value={ticket.status}
            disabled={busy}
            className={control}
            onChange={(e) => void change({ status: e.target.value as SupportTicketDetailDto['status'] })}
          >
            {supportStatuses.map((status) => (
              <option key={status} value={status}>
                {words(status)}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-neutral-500">
          Priority
          <select
            value={ticket.priority}
            disabled={busy}
            className={control}
            onChange={(e) => void change({ priority: e.target.value as SupportTicketDetailDto['priority'] })}
          >
            {supportPriorities.map((priority) => (
              <option key={priority} value={priority}>
                {words(priority)}
              </option>
            ))}
          </select>
        </label>
        <div className="col-span-2 flex items-center justify-between gap-3">
          <p>
            <span className="text-neutral-500">Working on it: </span>
            {ticket.assignee ? (mine ? 'You' : ticket.assignee.name) : 'Nobody yet'}
          </p>
          <div className="flex gap-2">
            {!mine && me && (
              <button type="button" disabled={busy} className={smallButton} onClick={() => void change({ assigneeId: me.id })}>
                Take it
              </button>
            )}
            {ticket.assignee && (
              <button type="button" disabled={busy} className={smallButton} onClick={() => void change({ assigneeId: null })}>
                Give it up
              </button>
            )}
          </div>
        </div>
        {error && (
          <div className="col-span-2">
            <Text tone="danger">{error}</Text>
          </div>
        )}
      </div>

      <ol aria-label="Conversation" className="flex flex-col gap-3">
        {ticket.messages.map((message) => (
          <Message key={message.id} message={message} />
        ))}
      </ol>

      {ticket.status === 'closed' ? (
        <p className="rounded-lg bg-neutral-100 px-3 py-2 text-xs text-neutral-600">
          This ticket is closed. Change the status to write to the person again.
        </p>
      ) : (
        // Keyed by the number of messages, so the box is empty again after a reply is sent.
        <Reply key={ticket.messages.length} ticketId={ticket.id} onSent={onSaved} />
      )}
    </>
  )
}

const Fact = ({ label, children }: { label: string; children: ReactNode }) => (
  <div>
    <dt className="text-[10px] font-bold tracking-[0.18em] text-neutral-500 uppercase">{label}</dt>
    <dd className="font-medium">{children}</dd>
  </div>
)

function Message({ message }: { message: SupportMessageDto }) {
  const fromStaff = message.authorKind === 'staff'
  // Only a photo kept on our server is shown at once. Another link was chosen by the sender,
  // so staff open it themselves.
  const stored = message.photo.startsWith(FILE_PREFIX)
  return (
    <li className={`flex max-w-[85%] flex-col gap-1 ${fromStaff ? 'items-end self-end' : 'items-start self-start'}`}>
      <div className={`rounded-2xl px-3 py-2 ${fromStaff ? 'bg-neutral-900 text-white' : 'bg-neutral-100'}`}>
        <p className="break-words whitespace-pre-wrap">{message.body}</p>
        {message.photo && (
          <a href={photoUrl(message.photo)} target="_blank" rel="noopener noreferrer" className="mt-2 block text-xs underline">
            {stored ? (
              <img src={photoUrl(message.photo)} alt="Photo sent with the message" className="max-h-48 rounded-lg object-cover" />
            ) : (
              'Open the photo'
            )}
          </a>
        )}
      </div>
      <p className="text-[11px] text-neutral-500">
        {message.authorName || words(message.authorKind)}
        {fromStaff && ' (staff)'} · {dateTime(message.createdAt)}
      </p>
    </li>
  )
}

function Reply({ ticketId, onSent }: { ticketId: string; onSent: (ticket: SupportTicketDetailDto) => void }) {
  const { run, busy, error } = useAction()
  const [body, setBody] = useState('')
  const [photo, setPhoto] = useState('')

  const send = (event: FormEvent) => {
    event.preventDefault()
    void run(async () =>
      onSent(
        await api(`/tickets/${ticketId}/messages`, supportTicketDetailSchema, { method: 'POST', body: { body, photo } })
      )
    )
  }

  return (
    <form onSubmit={send} className="flex flex-col gap-3">
      <textarea
        aria-label="Your reply"
        placeholder="Write a reply…"
        required
        rows={4}
        maxLength={2000}
        value={body}
        onChange={(e) => setBody(e.target.value)}
        className={`${control} h-auto py-2`}
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="text-xs text-neutral-500">
          <span className="sr-only">Add a photo</span>
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            disabled={busy}
            className="text-xs file:mr-3 file:rounded file:border-0 file:bg-neutral-100 file:px-2 file:py-1"
            onChange={(e) => {
              const file = e.target.files?.[0]
              if (file) void run(async () => setPhoto(await adminSession.upload(file, 'support')))
              else setPhoto('')
            }}
          />
          {photo && ' Photo added'}
        </label>
        <button type="submit" disabled={busy || !body.trim()} className={button}>
          Send
        </button>
      </div>
      {error && <Text tone="danger">{error}</Text>}
    </form>
  )
}
