import { useCallback, useState } from 'react'
import {
  adminApplicationSchema,
  partnerDocumentSchema,
  serviceNames,
  type AdminApplicationDto,
  type ApplicationStatus,
  type PaperStatus,
} from '@shared/contracts/partners'
import type { Decision } from '@shared/contracts/accounts'
import { LoadState } from '../../shell/Page'
import { useLoad } from '../../shell/useLoad'
import { ActionError, box, Pill, rowButton, smallButton, Window, type Tone } from '../look'
import { api, dateTime, fetchFile } from './api'
import { useSingleAction } from './useSingleAction'

export const applicationStatusNames: Record<ApplicationStatus, string> = {
  draft: 'Not sent',
  pending: 'Waiting',
  approved: 'Approved',
  rejected: 'Sent back',
}
const tones: Record<ApplicationStatus, Tone> = { draft: 'grey', pending: 'amber', approved: 'green', rejected: 'red' }
export const ApplicationStatusPill = ({ status }: { status: ApplicationStatus }) => (
  <Pill tone={tones[status]}>{applicationStatusNames[status]}</Pill>
)

const paperNames: Record<PaperStatus, string> = { pending: 'Waiting', approved: 'Approved', rejected: 'Rejected' }

const day = (date: string) => new Date(`${date}T00:00:00`).toLocaleDateString('en-IN', { dateStyle: 'medium' })
/** A paper is valid up to the end of its last day. */
const isOver = (date: string) => new Date(`${date}T23:59:59`) < new Date()

type Line = AdminApplicationDto['documents'][number]
type AnswerPaper = (documentId: string, uploadedAt: string, answer: Decision) => void

/** Sends the answer on one paper. `run` keeps two answers from being sent at once. */
const paperAnswer = (run: ReturnType<typeof useSingleAction>['run'], reload: () => Promise<void>, onChanged: () => unknown): AnswerPaper => (documentId, uploadedAt, answer) =>
  void run(async () => {
    try {
      await api(`/documents/${documentId}/decision`, partnerDocumentSchema, { method: 'POST', body: { ...answer, uploadedAt } })
    } finally {
      // Also after a refusal: the partner may have sent the paper again, and the new one must be on the page.
      await reload()
      void onChanged()
    }
  })

const PaperLines = ({ documents, busy, onAnswer }: { documents: Line[]; busy: boolean; onAnswer: AnswerPaper }) => (
  <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
    {documents.map((line) => (
      <Paper key={`${line.rule.key}-${line.document?.uploadedAt ?? ''}`} line={line} busy={busy} onAnswer={onAnswer} />
    ))}
  </ul>
)

/** The papers with an answer for each, for a module that shows them in its own window. */
export function PaperList({ documents, reload, onChanged }: { documents: Line[]; reload: () => Promise<void>; onChanged: () => unknown }) {
  const { run, busy, error } = useSingleAction()
  return (
    <div className="space-y-3">
      <PaperLines documents={documents} busy={busy} onAnswer={paperAnswer(run, reload, onChanged)} />
      <ActionError error={error} />
    </div>
  )
}

/** One application: who sent it, every paper asked for, and the answer. */
export function ReviewWindow({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: () => unknown }) {
  const fetchOne = useCallback(() => api(`/applications/${id}`, adminApplicationSchema), [id])
  const state = useLoad(fetchOne)

  return (
    <Window wide title={state.data?.businessName ?? 'Application'} note={state.data && serviceNames[state.data.service]} onClose={onClose}>
      <LoadState {...state}>
        {(application) => <Review application={application} setApplication={state.setData} reload={state.reload} onChanged={onChanged} />}
      </LoadState>
    </Window>
  )
}

function Review({
  application,
  setApplication,
  reload,
  onChanged,
}: {
  application: AdminApplicationDto
  setApplication: (value: AdminApplicationDto) => void
  reload: () => Promise<void>
  onChanged: () => unknown
}) {
  // One for the whole window: while an answer is on its way, no other can be sent.
  const { run, busy, error } = useSingleAction()
  const { id, status, profile, offers, about, documents } = application

  const answerPaper = paperAnswer(run, reload, onChanged)

  const answer = (decision: Decision) =>
    void run(async () => {
      setApplication(await api(`/applications/${id}/decision`, adminApplicationSchema, { method: 'POST', body: decision }))
      void onChanged()
    })

  const details: [string, string][] = [
    ['Owner', profile.ownerName],
    ['Phone', application.phone],
    ['Email', profile.email || '—'],
    ['Address', `${profile.addressLine}, ${profile.city}, ${profile.state} ${profile.pincode}`],
    ['Sent', application.submittedAt ? dateTime(application.submittedAt) : '—'],
  ]

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <ApplicationStatusPill status={status} />
        {status === 'rejected' && application.rejectionReason && <span className="text-sm text-rose-700">{application.rejectionReason}</span>}
      </div>

      <dl className="grid gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-2">
        {details.map(([label, value]) => (
          <div key={label}>
            <dt className="text-xs font-medium text-slate-500">{label}</dt>
            <dd className="font-medium break-words text-slate-900">{value}</dd>
          </div>
        ))}
      </dl>

      {offers.length > 0 && (
        <div>
          <h3 className="mb-2 text-xs font-bold tracking-wider text-slate-500 uppercase">What they offer</h3>
          <div className="flex flex-wrap gap-2">
            {offers.map((offer) => (
              <Pill key={offer}>{offer}</Pill>
            ))}
          </div>
        </div>
      )}
      {about && (
        <div>
          <h3 className="mb-1 text-xs font-bold tracking-wider text-slate-500 uppercase">About</h3>
          <p className="whitespace-pre-wrap text-slate-700">{about}</p>
        </div>
      )}

      <div>
        <h3 className="mb-2 text-xs font-bold tracking-wider text-slate-500 uppercase">Documents</h3>
        <PaperLines documents={documents} busy={busy} onAnswer={answerPaper} />
      </div>

      <ActionError error={error} />
      <Answer status={status} busy={busy} unchecked={documents.filter(({ document }) => document?.status === 'pending').length} onAnswer={answer} />
    </div>
  )
}

function Paper({
  line: { rule, document },
  busy,
  onAnswer,
}: {
  line: Line
  busy: boolean
  onAnswer: (id: string, uploadedAt: string, answer: Decision) => void
}) {
  const [reason, setReason] = useState<string>()

  return (
    <li className="space-y-2 p-4" aria-label={rule.label}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2 font-semibold text-slate-900">
            {rule.label}
            <span className="text-xs font-normal text-slate-500">{rule.isRequired ? 'Required' : 'Optional'}</span>
            {document ? (
              <Pill tone={document.status === 'approved' ? 'green' : document.status === 'rejected' ? 'red' : 'amber'}>
                {paperNames[document.status]}
              </Pill>
            ) : (
              <Pill tone={rule.isRequired ? 'red' : 'grey'}>Not sent</Pill>
            )}
          </p>
          {document && (
            <>
              {document.number && (
                <p className="text-slate-700">
                  {rule.numberLabel || 'Number'}: <span className="font-medium">{document.number}</span>
                </p>
              )}
              {document.expiresOn && (
                <p className={isOver(document.expiresOn) ? 'text-xs font-semibold text-rose-600' : 'text-xs text-slate-500'}>
                  {isOver(document.expiresOn) ? 'Expired on' : 'Valid until'} {day(document.expiresOn)}
                </p>
              )}
              {document.status === 'rejected' && document.rejectionReason && (
                <p className="text-xs text-rose-700">{document.rejectionReason}</p>
              )}
              <p className="truncate text-xs text-slate-500">
                {document.fileName} · {dateTime(document.uploadedAt)}
              </p>
            </>
          )}
        </div>
        {document && (
          <div className="flex flex-wrap items-start gap-2">
            <ViewFile id={document.id} fileName={document.fileName} />
            {document.status !== 'approved' && (
              <button
                type="button"
                disabled={busy}
                className={`${rowButton} bg-emerald-600`}
                onClick={() => onAnswer(document.id, document.uploadedAt, { decision: 'approve' })}
              >
                Approve
              </button>
            )}
            {document.status !== 'rejected' && reason === undefined && (
              <button type="button" disabled={busy} className={`${rowButton} bg-rose-600`} onClick={() => setReason('')}>
                Reject
              </button>
            )}
          </div>
        )}
      </div>
      {document && reason !== undefined && (
        <ReasonBox
          value={reason}
          onChange={setReason}
          submit="Reject document"
          placeholder="What is wrong? The partner will read it"
          busy={busy}
          onCancel={() => setReason(undefined)}
          onSubmit={(text) => {
            setReason(undefined)
            onAnswer(document.id, document.uploadedAt, { decision: 'reject', reason: text })
          }}
        />
      )}
    </li>
  )
}

/** The answer on the whole application. */
function Answer({
  status,
  busy,
  unchecked,
  onAnswer,
}: {
  status: ApplicationStatus
  busy: boolean
  /** Papers that nobody has answered yet. The partner is approved after them. */
  unchecked: number
  onAnswer: (answer: Decision) => void
}) {
  const [reason, setReason] = useState<string>()

  if (status !== 'pending' && status !== 'approved') {
    return <p className="border-t border-slate-200 pt-4 text-slate-500">Sent back. It comes here again when the partner sends it.</p>
  }
  return (
    <div className="space-y-3 border-t border-slate-200 pt-4">
      {status === 'pending' && unchecked > 0 && (
        <p className="text-sm text-slate-500">
          Look at each document and approve it first. {unchecked} {unchecked === 1 ? 'is' : 'are'} still waiting.
        </p>
      )}
      {reason === undefined ? (
        <div className="flex flex-wrap gap-3">
          {status === 'pending' && (
            <button type="button" disabled={busy || unchecked > 0} className={`${rowButton} bg-emerald-600`} onClick={() => onAnswer({ decision: 'approve' })}>
              Approve partner
            </button>
          )}
          <button type="button" disabled={busy} className={smallButton} onClick={() => setReason('')}>
            Send back
          </button>
        </div>
      ) : (
        <ReasonBox
          value={reason}
          onChange={setReason}
          submit="Send back"
          placeholder="What should the partner correct? They will read it"
          busy={busy}
          onCancel={() => setReason(undefined)}
          onSubmit={(text) => {
            setReason(undefined)
            onAnswer({ decision: 'reject', reason: text })
          }}
        />
      )}
    </div>
  )
}

function ReasonBox({
  value,
  onChange,
  submit,
  placeholder,
  busy,
  onCancel,
  onSubmit,
}: {
  value: string
  onChange: (value: string) => void
  submit: string
  placeholder: string
  busy: boolean
  onCancel: () => void
  onSubmit: (reason: string) => void
}) {
  return (
    <div className="flex flex-col gap-2">
      <input
        autoFocus
        aria-label="Reason"
        maxLength={300}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`${box} py-2`}
      />
      <div className="flex gap-2">
        <button type="button" disabled={busy || value.trim().length < 3} className={`${rowButton} bg-rose-600`} onClick={() => onSubmit(value.trim())}>
          {submit}
        </button>
        <button type="button" className={smallButton} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  )
}

function ViewFile({ id, fileName }: { id: string; fileName: string }) {
  const { run, busy, error } = useSingleAction()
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
