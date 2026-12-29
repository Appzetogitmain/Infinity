import { useState } from 'react'
import { z } from 'zod'
import type { AdminVenueDto } from '@shared/contracts/fitness/admin'
import { adminServiceSchema, serviceNames, type ServiceId } from '@shared/contracts/fitness/services'
import { ActionError, box, button, Pill, smallButton, useAction, Window } from '../../../admin/look'
import { api, inForm, StatusPill, toBps } from './parts'

type Service = AdminVenueDto['services'][number]
/** What the owner has switched on and an admin has not answered yet. */
export const waitingServices = ({ services }: Pick<AdminVenueDto, 'services'>) =>
  services.filter(({ isOn, approvalStatus }) => isOn && approvalStatus === 'pending').map(({ service }) => service)

export const approveServices = (venue: AdminVenueDto) =>
  api(`/venues/${venue.id}/services/approve`, z.unknown(), { method: 'POST', body: { services: waitingServices(venue) } })

/** The services of one approved gym partner: all that wait with one button, or one by one, and the commission of each. */
export function ServicesWindow({ venue, onClose, onChanged }: { venue: AdminVenueDto; onClose: () => void; onChanged: () => Promise<void> }) {
  const { run, busy, error } = useAction()
  const [editing, setEditing] = useState<{ service: ServiceId; what: 'reject' | 'rate'; value: string }>()
  const waiting = waitingServices(venue)
  // Also after a refusal: the owner may have changed something, and that must be on the page.
  const act = (action: () => Promise<unknown>) =>
    void run(async () => {
      try {
        await action()
        setEditing(undefined)
      } finally {
        await onChanged()
      }
    })
  const answer = (service: ServiceId, isApproved: boolean, reason = '') =>
    act(() => api(`/venues/${venue.id}/services/${service}/answer`, adminServiceSchema, { method: 'POST', body: { isApproved, reason } }))
  const save = () => {
    if (!editing) return
    const { service, what, value } = editing
    if (what === 'reject') return answer(service, false, value.trim())
    act(() => api(`/venues/${venue.id}/services/${service}/commission`, adminServiceSchema, { method: 'PUT', body: { commissionBps: value === '' ? null : toBps(value) } }))
  }
  const line = ({ service, isOn, approvalStatus, rejectionReason, commissionBps }: Service) => {
    const name = serviceNames[service]
    const open = editing?.service === service ? editing : undefined
    return (
      <li key={service} aria-label={name} className="space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="flex flex-wrap items-center gap-2 font-semibold text-slate-900">
              {name}
              <StatusPill value={approvalStatus} />
              {!isOn && <Pill>Switched off by the owner</Pill>}
            </p>
            <p className="text-xs text-slate-500">Commission {inForm(commissionBps ?? venue.commissionBps)}%{commissionBps === null ? ', as the gym partner' : ''}</p>
            {rejectionReason && <p className="text-xs text-rose-600">{rejectionReason}</p>}
          </div>
          <div className="flex flex-wrap gap-2">
            {approvalStatus !== 'approved' && isOn && <button type="button" disabled={busy} className={smallButton} onClick={() => answer(service, true)}>Approve</button>}
            {approvalStatus !== 'rejected' && <button type="button" disabled={busy} className={smallButton} onClick={() => setEditing({ service, what: 'reject', value: '' })}>Reject</button>}
            <button type="button" disabled={busy} className={smallButton} onClick={() => setEditing({ service, what: 'rate', value: commissionBps === null ? '' : inForm(commissionBps) })}>Commission</button>
          </div>
        </div>
        {open && (
          <div className="flex flex-wrap items-end gap-2">
            <label className="min-w-60 flex-1 text-xs text-slate-500">
              {open.what === 'reject' ? 'Reason. The owner reads it. New sales stop, and what customers bought stays.' : 'Commission (%). Empty: the rate of the gym partner. Earlier sales keep theirs.'}
              <input
                autoFocus
                type={open.what === 'reject' ? 'text' : 'number'}
                min={0}
                max={100}
                step={0.01}
                maxLength={300}
                value={open.value}
                onChange={(e) => setEditing({ ...open, value: e.target.value })}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') e.preventDefault()
                }}
                className={`${box} mt-1`}
              />
            </label>
            <button type="button" className={smallButton} onClick={() => setEditing(undefined)}>Cancel</button>
            <button type="button" className={smallButton} disabled={busy || (open.what === 'reject' && open.value.trim().length < 3)} onClick={save}>{open.what === 'reject' ? 'Reject' : 'Save'}</button>
          </div>
        )}
      </li>
    )
  }
  return (
    <Window wide title="Services" note={venue.name} onClose={onClose}>
      {waiting.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4">
          <p className="font-medium text-amber-900">{waiting.length === 1 ? '1 service waits' : `${waiting.length} services wait`} for your approval</p>
          <button type="button" className={button} disabled={busy} onClick={() => act(() => approveServices(venue))}>Approve All</button>
        </div>
      )}
      <ActionError error={error} />
      {venue.services.length ? <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">{venue.services.map(line)}</ul> : <p className="text-slate-500">This gym partner has not chosen any services yet.</p>}
    </Window>
  )
}
