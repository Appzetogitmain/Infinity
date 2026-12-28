import { useState, type ReactNode } from 'react'
import { Percent } from 'lucide-react'
import { z } from 'zod'
import { workNames } from '@shared/contracts/pet-care'
import { adminProviderSchema, type AdminProviderDto } from '@shared/contracts/pet-care/admin'
import { ActionError, box, Cell, Field, IconButton, Pill, PillTabs, SearchBox, smallButton, Switch, TableCard, Thumb, Toolbar, useAction, usePager, Window, type Head } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { api, dateTime, day, inForm, StatusPill, toBps, Two } from './parts'
import { ReviewWindow } from './Review'

const fetchPartners = () => api('/providers', z.array(adminProviderSchema))
const right = { label: 'Action', className: 'text-right' }
const works = (p: AdminProviderDto) => p.works.map((work) => workNames[work]).join(', ')

const partnerCell = (p: AdminProviderDto) => (
  <div key="partner" className="flex items-center gap-3">
    <Thumb src={p.image} name={p.name} />
    <Two top={p.name} bottom={works(p)} />
  </div>
)
const ownerCell = (p: AdminProviderDto) => <Two key="owner" top={p.ownerName} bottom={p.phone} />
const placeCell = (p: AdminProviderDto) => <Two key="place" top={p.area || p.city} bottom={`${p.city}, ${p.state} ${p.pincode}`} />
/** Until when a vet or an insurer is registered. A partner whose registration ended is hidden by itself. */
const registrationCell = (p: AdminProviderDto) =>
  p.registrationUntil ? (
    <div key="registration">
      <Two top={p.registrationNumber} bottom={`Until ${day(p.registrationUntil)}`} />
      {p.isExpired && <Pill tone="red">Ended, hidden</Pill>}
    </div>
  ) : (
    '—'
  )

function Partners({ rows, columns, cells, note, empty }: { rows: AdminProviderDto[]; columns: Head[]; cells: (row: AdminProviderDto) => ReactNode[]; note: string; empty: string }) {
  const [search, setSearch] = useState('')
  const found = rows.filter((p) => `${p.name} ${p.ownerName} ${p.phone} ${p.city} ${works(p)}`.toLowerCase().includes(search.trim().toLowerCase()))
  const { shown, pager } = usePager(found)
  return (
    <div className="space-y-6">
      <Toolbar note={note}>
        <SearchBox label="Search by name, owner, phone or city" value={search} onChange={setSearch} />
      </Toolbar>
      <TableCard columns={columns} isEmpty={!found.length} empty="No Data Found" emptyNote={rows.length ? 'Nothing matches your search' : empty} footer={pager}>
        {shown.map((row) => (
          <tr key={row.id} className="hover:bg-slate-50/80">
            {cells(row).map((cell, i) => (
              <Cell key={i}>{cell}</Cell>
            ))}
          </tr>
        ))}
      </TableCard>
    </div>
  )
}

/** The approved partners. */
export function PartnersPage() {
  const state = useLoad(fetchPartners)
  const { run, busy, error } = useAction()
  const [editing, setEditing] = useState<AdminProviderDto>()
  const [open, setOpen] = useState<string>()
  const [pausing, setPausing] = useState<AdminProviderDto>()
  const setActive = (partner: AdminProviderDto, isActive: boolean) =>
    void run(async () => {
      await api(`/providers/${partner.id}/active`, adminProviderSchema, { method: 'PUT', body: { isActive } })
      await state.reload()
    })
  return (
    <LoadState {...state}>
      {(partners) => {
        const opened = partners.find(({ id }) => id === open)
        return (
          <div className="space-y-6">
            <ActionError error={error} />
            <Partners
              rows={partners.filter((p) => p.approvalStatus === 'approved')}
              columns={['Partner', 'Owner', 'Area', 'Registration', 'Commission', 'Visible', right]}
              note="Switching a partner off hides it from customers. A vet or insurer is hidden by itself when the registration ends. Pause a partner while you look at a complaint."
              empty="No partner is approved yet"
              cells={(p) => [
                partnerCell(p), ownerCell(p), placeCell(p), registrationCell(p), `${inForm(p.commissionBps)}%`,
                <Switch key="on" on={p.isActive} label={`${p.name} is visible`} disabled={busy} onChange={(on) => setActive(p, on)} />,
                <div key="act" className="flex items-center justify-end gap-2">
                  <button type="button" className={smallButton} onClick={() => setPausing(p)}>{p.pauseReason ? 'Paused' : 'Pause'}</button>
                  <IconButton icon={Percent} label={`Edit the commission of ${p.name}`} onClick={() => setEditing(p)} />
                  <button type="button" className={smallButton} onClick={() => setOpen(p.id)}>Details</button>
                </div>,
              ]}
            />
            {editing && <CommissionWindow partner={editing} onClose={() => setEditing(undefined)} onSaved={state.reload} />}
            {pausing && <PauseWindow partner={pausing} onClose={() => setPausing(undefined)} onSaved={state.reload} />}
            {opened && <ReviewWindow partner={opened} onClose={() => setOpen(undefined)} onChanged={state.reload} />}
          </div>
        )
      }}
    </LoadState>
  )
}

function CommissionWindow({ partner, onClose, onSaved }: { partner: AdminProviderDto; onClose: () => void; onSaved: () => Promise<void> }) {
  const { run, busy, error } = useAction()
  const [percent, setPercent] = useState(inForm(partner.commissionBps))
  const save = async () => {
    const isSaved = await run(async () => {
      await api(`/providers/${partner.id}/commission`, adminProviderSchema, { method: 'PUT', body: { commissionBps: toBps(percent) } })
      await onSaved()
    })
    if (isSaved) onClose()
  }
  return (
    <Window title="Edit Commission" note={partner.name} onClose={onClose} onSubmit={() => void save()} submit={busy ? 'Saving…' : 'Update'} isBlocked={busy || percent === ''}>
      <Field label="Commission (%)" note="For new bookings. A booking keeps the rate it was made with.">
        <input autoFocus type="number" required min={0} max={100} step={0.01} value={percent} onChange={(e) => setPercent(e.target.value)} className={box} />
      </Field>
      <ActionError error={error} />
    </Window>
  )
}

/** Hides a partner while a complaint is looked at. An empty reason shows it again. */
function PauseWindow({ partner, onClose, onSaved }: { partner: AdminProviderDto; onClose: () => void; onSaved: () => Promise<void> }) {
  const { run, busy, error } = useAction()
  const [reason, setReason] = useState('')
  const isPaused = partner.pauseReason !== ''
  const save = async () => {
    const isSaved = await run(async () => {
      await api(`/providers/${partner.id}/pause`, adminProviderSchema, { method: 'PUT', body: { reason: isPaused ? '' : reason.trim() } })
      await onSaved()
    })
    if (isSaved) onClose()
  }
  return (
    <Window title={isPaused ? 'End the Pause' : 'Pause Partner'} note={partner.name} onClose={onClose} onSubmit={() => void save()} submit={busy ? 'Saving…' : isPaused ? 'Show Again' : 'Pause'} isBlocked={busy || (!isPaused && reason.trim().length < 3)}>
      {isPaused ? (
        <p className="text-slate-600">Paused because: {partner.pauseReason}</p>
      ) : (
        <Field label="Reason" note="The partner reads this. Customers do not see the partner until you end the pause. Work that was taken goes on.">
          <textarea autoFocus rows={3} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} className={box} />
        </Field>
      )}
      <ActionError error={error} />
    </Window>
  )
}

type Tab = 'pending' | 'rejected'

/** The registrations from the Vendor app. */
export function ApprovalsPage() {
  const state = useLoad(fetchPartners)
  const [tab, setTab] = useState<Tab>('pending')
  const [open, setOpen] = useState<string>()
  return (
    <LoadState {...state}>
      {(partners) => {
        const of = (status: Tab) => partners.filter((p) => p.approvalStatus === status)
        const opened = partners.find(({ id }) => id === open)
        return (
          <div className="space-y-6">
            <PillTabs
              value={tab}
              onChange={setTab}
              tabs={[
                { value: 'pending', label: 'Pending Requests', count: of('pending').length },
                { value: 'rejected', label: 'Rejected Requests', count: of('rejected').length },
              ]}
            />
            <Partners
              key={tab}
              rows={of(tab)}
              columns={['Partner', 'Owner', 'Area', 'Registration', 'Requested', 'Status', right]}
              note={tab === 'pending' ? 'Partners who registered in the Vendor app, or changed something we checked.' : 'The partner can change the details and send them again.'}
              empty={tab === 'pending' ? 'No partner is waiting for approval' : 'No partner is rejected'}
              cells={(p) => [
                partnerCell(p), ownerCell(p), placeCell(p), registrationCell(p), dateTime(p.requestedAt),
                <div key="status">
                  <StatusPill value={p.approvalStatus} />
                  {p.rejectionReason && <p className="mt-1 max-w-60 text-xs text-rose-600">{p.rejectionReason}</p>}
                </div>,
                <div key="act" className="flex justify-end">
                  <button type="button" className={smallButton} onClick={() => setOpen(p.id)}>Review</button>
                </div>,
              ]}
            />
            {opened && <ReviewWindow partner={opened} onClose={() => setOpen(undefined)} onChanged={state.reload} />}
          </div>
        )
      }}
    </LoadState>
  )
}
