import { useState } from 'react'
import { Check, X } from 'lucide-react'
import { z } from 'zod'
import { adminResourceSchema, type AdminResourceDto } from '@shared/contracts/fitness/resources'
import { ActionError, IconButton, PillTabs, Thumb, useAction, Window } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { api, AskWindow, List, rupees, StatusPill, Two } from './parts'

const fetchTrainers = () => api('/trainers', z.array(adminResourceSchema))
type Tab = AdminResourceDto['approvalStatus']

/** Checks the certificate of each trainer, and who may teach children. */
export function TrainersPage() {
  const state = useLoad(fetchTrainers)
  const [tab, setTab] = useState<Tab>('pending')
  const [open, setOpen] = useState<{ action: 'approve' | 'reject'; trainer: AdminResourceDto }>()
  const close = () => setOpen(undefined)
  return (
    <LoadState {...state}>
      {(trainers) => {
        const of = (status: Tab) => trainers.filter((one) => one.approvalStatus === status)
        return (
          <div className="space-y-6">
            <PillTabs
              value={tab}
              onChange={setTab}
              tabs={[
                { value: 'pending', label: 'Pending', count: of('pending').length },
                { value: 'approved', label: 'Approved', count: of('approved').length },
                { value: 'rejected', label: 'Rejected', count: of('rejected').length },
              ]}
            />
            <List
              key={tab}
              rows={of(tab)}
              columns={['Trainer', 'Gym Partner', 'Teaches', 'Certificate', 'Price', 'Children', 'Status', { label: 'Action', className: 'text-right' }]}
              label="Search by trainer, gym partner or phone"
              note="Check the certificate with whoever issued it. A trainer who changes their name, certificate or skills comes back here."
              empty="No trainers here"
              words={(one) => `${one.name} ${one.venue.name} ${one.venue.phone} ${one.certificate}`}
              cells={(one) => [
                <div key="who" className="flex items-center gap-3">
                  <Thumb src={one.image} name={one.name} />
                  <span className="font-semibold text-slate-900">{one.name}</span>
                </div>,
                <Two key="venue" top={one.venue.name} bottom={`${one.venue.ownerName}, ${one.venue.phone}`} />,
                one.skills.join(', '), one.certificate, rupees(one.pricePaise), one.childSafe ? 'Allowed' : 'No',
                <div key="status">
                  <StatusPill value={one.approvalStatus} />
                  {one.rejectionReason && <p className="mt-1 max-w-60 text-xs text-rose-600">{one.rejectionReason}</p>}
                </div>,
                <div key="act" className="flex justify-end gap-1">
                  <IconButton icon={Check} label={one.approvalStatus === 'approved' ? `Change the approval of ${one.name}` : `Approve ${one.name}`} onClick={() => setOpen({ action: 'approve', trainer: one })} />
                  {one.approvalStatus !== 'rejected' && <IconButton icon={X} tone="red" label={`Reject ${one.name}`} onClick={() => setOpen({ action: 'reject', trainer: one })} />}
                </div>,
              ]}
            />
            {open?.action === 'approve' && <ApproveWindow trainer={open.trainer} onClose={close} onDone={state.reload} />}
            {open?.action === 'reject' && (
              <AskWindow
                asks
                title={`Reject ${open.trainer.name}?`}
                note="Customers can no longer book this trainer. What is booked already stays. The partner reads the reason."
                submit="Reject"
                onClose={close}
                onSend={async (reason) => {
                  await api(`/trainers/${open.trainer.id}/reject`, adminResourceSchema, { method: 'POST', body: { reason } })
                  await state.reload()
                }}
              />
            )}
          </div>
        )
      }}
    </LoadState>
  )
}

function ApproveWindow({ trainer, onClose, onDone }: { trainer: AdminResourceDto; onClose: () => void; onDone: () => Promise<void> }) {
  const { run, busy, error } = useAction()
  const [childSafe, setChildSafe] = useState(trainer.childSafe)
  const save = async () => {
    const isSaved = await run(async () => {
      await api(`/trainers/${trainer.id}/approve`, adminResourceSchema, { method: 'POST', body: { childSafe } })
      await onDone()
    })
    if (isSaved) onClose()
  }
  return (
    <Window title={`Approve ${trainer.name}`} note={trainer.certificate} onClose={onClose} onSubmit={() => void save()} submit={busy ? 'Saving…' : 'Approve'} isBlocked={busy}>
      <p className="text-slate-600">Customers can book this trainer straight away.</p>
      <label className="flex items-start gap-3 text-sm font-medium text-slate-700">
        <input type="checkbox" checked={childSafe} onChange={(e) => setChildSafe(e.target.checked)} className="mt-0.5 size-4" />
        <span>
          May teach people under 18
          <span className="block text-xs font-normal text-slate-500">Tick this only after a background check. Without it, this trainer cannot have classes for children.</span>
        </span>
      </label>
      <ActionError error={error} />
    </Window>
  )
}
