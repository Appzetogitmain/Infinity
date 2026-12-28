import { useState } from 'react'
import type { Decision } from '@shared/contracts/accounts'
import { concernNames, speciesNames, workNames } from '@shared/contracts/pet-care'
import { adminProviderSchema, type AdminProviderDto } from '@shared/contracts/pet-care/admin'
import { documentNames, possibleDocuments, requiredDocuments, type DocumentKind } from '@shared/contracts/pet-care/partner'
import { ActionError, box, button, Field, Pill, plainButton, smallButton, useAction, Window } from '../../../admin/look'
import { api, dateTime, day, rupees, sendPaper, StatusPill, ViewFile } from './parts'

/** Everything a partner sent, with the papers to compare it with and the answer. */
export function ReviewWindow({ partner: p, onClose, onChanged }: { partner: AdminProviderDto; onClose: () => void; onChanged: () => Promise<void> }) {
  const { run, busy, error } = useAction()
  const [reason, setReason] = useState<string>()
  const missing = requiredDocuments(p.works).filter((kind) => !p.documents.some((paper) => paper.kind === kind))
  const problem = missing.length
    ? `Before you can approve: ${missing.map((kind) => documentNames[kind].toLowerCase()).join(' and ')}.`
    : p.isExpired ? 'The registration has ended, so this cannot be approved.' : ''

  const answer = async (decision: Decision) => {
    const isDone = await run(async () => {
      try {
        // `requestedAt` says what this window shows: the answer is refused when the partner has sent something new.
        await api(`/providers/${p.id}/decision`, adminProviderSchema, { method: 'POST', body: { ...decision, requestedAt: p.requestedAt } })
      } finally {
        await onChanged()
      }
    })
    if (isDone) onClose()
  }

  const facts: [string, string][] = [
    ['Work', p.works.map((work) => workNames[work]).join(', ')],
    ['Owner', `${p.ownerName}, ${p.phone}`],
    ['Address', [p.addressLine, p.area, `${p.city}, ${p.state} ${p.pincode}`].filter(Boolean).join(', ')],
    ...(p.registrationUntil
      ? ([
          ...(p.vetName ? ([['Registered vet', p.vetName]] satisfies [string, string][]) : []),
          ['Registration', `${p.registrationNumber}, valid until ${day(p.registrationUntil)}`],
          ...(p.works.includes('veterinary') ? ([['Emergency phone', p.emergencyPhone || 'Takes no emergencies']] satisfies [string, string][]) : []),
        ] satisfies [string, string][])
      : []),
    ['Animals', p.species.map((kind) => speciesNames[kind]).join(', ')],
    ...(p.concerns.length ? ([['Helps with', p.concerns.map((concern) => concernNames[concern]).join(', ')]] satisfies [string, string][]) : []),
    ['Home visits', p.homeRadiusKm ? `Up to ${p.homeRadiusKm} km, ${p.homeFeePaise ? `${rupees(p.homeFeePaise)} extra` : 'no extra'}` : 'No'],
    ['Late cancel fee', p.visitFeePaise ? rupees(p.visitFeePaise) : 'None'],
    ...(p.works.includes('training') ? ([['Aggressive animals', p.takesAggressive ? 'Says to have experience' : 'No']] satisfies [string, string][]) : []),
    ...(p.about ? ([['About', p.about]] satisfies [string, string][]) : []),
  ]

  return (
    <Window wide title={p.name} note={`Sent ${dateTime(p.requestedAt)}`} onClose={onClose}>
      <div className="flex flex-wrap items-center gap-2">
        <StatusPill value={p.approvalStatus} />
        {p.isExpired && <Pill tone="red">Registration ended</Pill>}
        {p.rejectionReason && <span className="text-xs text-rose-600">{p.rejectionReason}</span>}
      </div>
      <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-[9rem_1fr]">
        {facts.map(([name, value]) => (
          <div key={name} className="contents">
            <dt className="text-slate-500">{name}</dt>
            <dd className="font-medium text-slate-900">{value}</dd>
          </div>
        ))}
      </dl>
      <a
        className="inline-block text-sm font-medium text-blue-600 hover:underline"
        href={`https://www.google.com/maps?q=${p.location.latitude},${p.location.longitude}`}
        rel="noreferrer"
        target="_blank"
      >
        See the place on the map
      </a>

      <h3 className="pt-2 text-base font-bold text-slate-900">Papers</h3>
      {p.approvalStatus === 'approved' && (
        <p className="text-slate-500">Replacing a needed paper hides this partner from customers until you approve it again.</p>
      )}
      <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200">
        {possibleDocuments(p.works).map((kind) => (
          <Paper key={kind} kind={kind} partner={p} isNeeded={missing.includes(kind)} onChanged={onChanged} />
        ))}
      </ul>

      {p.approvalStatus !== 'approved' && (
        <div className="space-y-3 border-t border-slate-200 pt-4">
          {problem && <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-amber-800">{problem}</p>}
          {reason !== undefined && (
            <Field label="Reason" note="The partner reads this in the Vendor app and can send it again.">
              <textarea autoFocus rows={3} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} className={box} />
            </Field>
          )}
          <ActionError error={error} />
          <div className="flex flex-wrap justify-end gap-3">
            {reason !== undefined ? (
              <>
                <button type="button" className={plainButton} onClick={() => setReason(undefined)}>Back</button>
                <button type="button" className={button} disabled={busy || reason.trim().length < 3} onClick={() => void answer({ decision: 'reject', reason: reason.trim() })}>
                  {busy ? 'Saving…' : 'Reject Request'}
                </button>
              </>
            ) : (
              <>
                {p.approvalStatus === 'pending' && (
                  <button type="button" className={plainButton} disabled={busy} onClick={() => setReason('')}>Reject</button>
                )}
                <button type="button" className={button} disabled={busy || problem !== ''} onClick={() => void answer({ decision: 'approve' })}>
                  {busy ? 'Saving…' : 'Approve Request'}
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </Window>
  )
}

/** One paper. An admin can add it for a partner whose phone cannot send files. */
function Paper({ partner, kind, isNeeded, onChanged }: { partner: AdminProviderDto; kind: DocumentKind; isNeeded: boolean; onChanged: () => Promise<void> }) {
  const { run, busy, error } = useAction()
  const paper = partner.documents.find((one) => one.kind === kind)
  const send = (file: File | undefined) =>
    file &&
    void run(async () => {
      await sendPaper(partner.id, kind, file)
      await onChanged()
    })
  return (
    <li className="space-y-2 px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="font-semibold text-slate-900">{documentNames[kind]}</p>
          <p className={`text-xs ${isNeeded ? 'font-semibold text-amber-700' : 'text-slate-500'}`}>
            {paper ? `${paper.fileName}, ${dateTime(paper.uploadedAt)}` : isNeeded ? 'Needed, not sent yet' : 'Not sent'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {paper && <ViewFile paper={paper} />}
          <label className={`${smallButton} cursor-pointer focus-within:border-slate-900 ${busy ? 'opacity-50' : ''}`}>
            {busy ? 'Sending…' : paper ? 'Replace' : 'Add'}
            <input
              type="file"
              accept="image/jpeg,image/png,application/pdf"
              aria-label={`${paper ? 'Replace' : 'Add'} ${documentNames[kind].toLowerCase()}`}
              disabled={busy}
              className="sr-only"
              onChange={(e) => {
                send(e.target.files?.[0])
                e.target.value = '' // so the same file can be chosen again
              }}
            />
          </label>
        </div>
      </div>
      <ActionError error={error} />
    </li>
  )
}
