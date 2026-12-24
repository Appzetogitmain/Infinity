import { useState } from 'react'
import { z } from 'zod'
import type { Decision } from '@shared/contracts/accounts'
import { sessionSchema } from '@shared/contracts/admin'
import { documentSchema, ownDocumentSchema, type DocumentFileKind, type DocumentStatus, type OwnDocumentDto } from '@shared/contracts/food/documents'
import { ApiRequestError, errorSchema } from '@shared/contracts/http'
import { ActionError, box, Field, Pill, rowButton, smallButton, useAction, Window, type Tone } from '../../../admin/look'
import { adminSession } from '../../../shell/session'
import { api } from './parts'

/** What the document pages and the details of a restaurant share: opening, sending and answering papers. */

export const kinds: Record<DocumentFileKind, string> = { image: 'Photo', pdf: 'PDF' }
export const accept: Record<DocumentFileKind, string> = { image: 'image/jpeg,image/png', pdf: 'application/pdf' }
export const statusNames: Record<DocumentStatus, string> = { pending: 'Waiting', approved: 'Approved', rejected: 'Rejected' }
const statusTones: Record<DocumentStatus, Tone> = { pending: 'amber', approved: 'green', rejected: 'red' }
export const StatusPill = ({ status }: { status: DocumentStatus }) => <Pill tone={statusTones[status]}>{statusNames[status]}</Pill>

const day = (date: string) => new Date(`${date}T00:00:00`).toLocaleDateString('en-IN', { dateStyle: 'medium' })
/** A paper is valid up to the end of its last day. */
const isOver = (date: string) => new Date(`${date}T23:59:59`) < new Date()

/** The number and the last day of a paper, or a dash. */
export const PaperDetails = ({ paper: { number, expiresOn } }: { paper: Pick<OwnDocumentDto, 'number' | 'expiresOn'> }) => (
  <div>
    <p className="font-medium text-slate-900">{number || (expiresOn ? '' : '—')}</p>
    {expiresOn && (
      <p className={`text-xs ${isOver(expiresOn) ? 'font-semibold text-rose-600' : 'text-slate-500'}`}>
        {isOver(expiresOn) ? 'Expired on' : 'Valid until'} {day(expiresOn)}
      </p>
    )}
  </div>
)

/* ---------- Files ---------- */

/*
 * A paper is private, so its file has no address a tab could open by itself: it is fetched with the admin's sign-in
 * and shown from memory. The API client only sends and reads JSON and `adminSession` keeps its token to itself, so
 * files are fetched and sent here. Both belong in shell/session, beside `upload`.
 */
const API_BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:5000/api/v1'
const shown = ['image/jpeg', 'image/png', 'application/pdf']

async function call(path: string, body?: FormData) {
  const stored = sessionSchema.safeParse(JSON.parse(localStorage.getItem(`infinity.${adminSession.panel}.session`) ?? 'null'))
  const response = await fetch(`${API_BASE}/food/admin${path}`, {
    method: body ? 'POST' : 'GET',
    headers: stored.success ? { Authorization: `Bearer ${stored.data.token}` } : {},
    body,
  })
  if (response.ok) return response
  const failure = errorSchema.safeParse(await response.json().catch(() => undefined))
  if (!failure.success) throw new Error('The file could not be opened or sent.')
  throw new ApiRequestError(response.status, failure.data.message, failure.data.code, failure.data.fieldErrors)
}

async function fetchFile(id: string) {
  const file = await (await call(`/documents/${id}/file`)).blob()
  // Only what the server says it keeps is shown, so a tab never runs a file as a page.
  if (!shown.includes(file.type)) throw new Error('The file could not be opened.')
  return file
}

/** Sends a paper for a restaurant. It waits for review like one the owner sent. */
export async function sendPaper(restaurantId: string, fields: { typeId: string; number: string; expiresOn: string }, file: File) {
  const form = new FormData()
  Object.entries(fields).forEach(([name, value]) => form.append(name, value))
  form.append('file', file)
  const response = await call(`/restaurants/${restaurantId}/documents`, form)
  return z.object({ data: ownDocumentSchema }).parse(await response.json()).data
}

export function ViewFile({ paper: { id, fileName } }: { paper: Pick<OwnDocumentDto, 'id' | 'fileName'> }) {
  const { run, busy, error } = useAction()
  const open = () => {
    // The tab is opened at the click: a browser blocks a tab that opens later, after the file has arrived.
    const tab = window.open('', '_blank')
    void run(async () => {
      try {
        const url = URL.createObjectURL(await fetchFile(id))
        // The file stays in memory while the admin looks at it, not for as long as the panel is open.
        window.setTimeout(() => URL.revokeObjectURL(url), 10 * 60_000)
        if (tab) {
          tab.location.replace(url)
        } else {
          // No tab was allowed: the file is saved instead.
          Object.assign(document.createElement('a'), { href: url, download: fileName }).click()
        }
      } catch (reason) {
        tab?.close()
        throw reason
      }
    })
  }
  return (
    <div>
      <button type="button" disabled={busy} title={fileName} className={smallButton} onClick={open}>
        {busy ? 'Opening…' : 'View file'}
      </button>
      <ActionError error={error} />
    </div>
  )
}

/* ---------- Answers ---------- */

/** `uploadedAt` says which upload was looked at: the answer is refused if the owner has sent a new file since. */
export const answerPaper = ({ id, uploadedAt }: Pick<OwnDocumentDto, 'id' | 'uploadedAt'>, answer: Decision) =>
  api(`/documents/${id}/decision`, documentSchema, { method: 'POST', body: { ...answer, uploadedAt } })

/** Approve, or reject with a reason that is typed in place. It has no <form>, so it can stand inside a window. */
export function PaperAnswer({ status, busy, onAnswer }: { status: DocumentStatus; busy: boolean; onAnswer: (answer: Decision) => void }) {
  const [reason, setReason] = useState<string>()
  if (reason === undefined) {
    return (
      <div className="flex flex-wrap gap-2">
        {status !== 'approved' && (
          <button type="button" disabled={busy} className={`${rowButton} bg-emerald-600`} onClick={() => onAnswer({ decision: 'approve' })}>
            Approve
          </button>
        )}
        {status !== 'rejected' && (
          <button type="button" disabled={busy} className={`${rowButton} bg-rose-600`} onClick={() => setReason('')}>
            Reject
          </button>
        )}
      </div>
    )
  }
  return (
    <div className="flex min-w-56 flex-col gap-2">
      <input
        autoFocus
        aria-label="Reason"
        maxLength={300}
        placeholder="What is wrong? The owner will read it"
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        className={`${box} py-2 text-xs`}
      />
      <div className="flex gap-2">
        <button
          type="button"
          disabled={busy || reason.trim().length < 3}
          className={`${rowButton} bg-rose-600`}
          onClick={() => {
            onAnswer({ decision: 'reject', reason: reason.trim() })
            setReason(undefined)
          }}
        >
          Reject
        </button>
        <button type="button" className={smallButton} onClick={() => setReason(undefined)}>
          Cancel
        </button>
      </div>
    </div>
  )
}

/** Asks for the reason of a refusal. It stays open while there is an error to read. */
export function ReasonWindow({ title, note, placeholder, submit, busy, error, onClose, onSubmit }: {
  title: string
  note: string
  placeholder: string
  submit: string
  busy: boolean
  error?: string
  onClose: () => void
  onSubmit: (reason: string) => void
}) {
  const [reason, setReason] = useState('')
  return (
    <Window title={title} submit={submit} isBlocked={busy || reason.trim().length < 3} onClose={onClose} onSubmit={() => onSubmit(reason.trim())}>
      <p className="text-sm text-slate-600">{note}</p>
      <Field label="Reason">
        <textarea autoFocus required rows={4} maxLength={300} placeholder={placeholder} value={reason} onChange={(e) => setReason(e.target.value)} className={box} />
      </Field>
      <ActionError error={error} />
    </Window>
  )
}

/** Asks "are you sure?" before a change. */
export function ConfirmWindow({ title, note, submit, busy, error, onClose, onSubmit }: {
  title: string
  note: string
  submit: string
  busy: boolean
  error?: string
  onClose: () => void
  onSubmit: () => void
}) {
  return (
    <Window title={title} submit={submit} isBlocked={busy} onClose={onClose} onSubmit={onSubmit}>
      <p className="text-sm text-slate-600">{note}</p>
      <ActionError error={error} />
    </Window>
  )
}

