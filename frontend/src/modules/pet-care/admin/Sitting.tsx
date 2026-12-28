import { useCallback, useState } from 'react'
import { z } from 'zod'
import { accessNames, endSittingSchema, settleClaimSchema, sittingSchema, sittingStates, type SittingClaim, type SittingDto, type SittingState, type SittingVisit } from '@shared/contracts/pet-care/sitting'
import { ActionError, box, button, Cell, Field, Pill, plainButton, SearchBox, smallButton, TableCard, Toolbar, useAction, usePager, Window, type Tone } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { photoUrl } from '../../../shell/session'
import { useLoad } from '../../../shell/useLoad'
import { CancelBox, Facts, has, moneyCell, right, StateFilter } from './Orders'
import { api, dateTime, rupees, toPaise, Two } from './parts'

const words: Record<SittingState, [string, Tone]> = {
  requested: ['Waiting for the sitter', 'amber'], accepted: ['Waiting for the payment', 'amber'], confirmed: ['Confirmed', 'blue'], checked_in: ['Sitter is there', 'blue'],
  in_care: ['In care', 'blue'], emergency: ['Emergency', 'red'], ready_for_pickup: ['Owner checks the home', 'blue'], completed: ['Finished', 'green'],
  declined: ['Declined', 'red'], cancelled: ['Cancelled', 'grey'],
}
const visitWords: Record<SittingVisit['state'], [string, Tone]> = {
  planned: ['Planned', 'blue'], going_on: ['Going on', 'blue'], done: ['Done', 'green'], missed: ['Did not happen', 'red'], kept: ['Cancelled late, kept', 'grey'], off: ['Cancelled', 'grey'],
}
const claimWords: Record<SittingClaim['status'], string> = {
  open: 'Not answered yet', agreed: 'The other side agrees', refused: 'The other side does not agree', paid: 'Paid by the owner', settled: 'Settled', closed: 'Closed without money',
}
const units = { visit: 'visit', day: 'day', overnight: 'night' }
const count = ({ visits, kind }: SittingDto) => `${visits.length} ${units[kind]}${visits.length === 1 ? '' : 's'}`
const petsOf = ({ pets }: SittingDto) => pets.map(({ name }) => name).join(', ')
/** Damage waits for us whatever the two say. A vet bill waits only for the owner, but we can close one that is wrong. */
const isToSettle = ({ kind, status }: SittingClaim) => (kind === 'damage' ? ['open', 'agreed', 'refused'] : ['open']).includes(status)
const canSettle = ({ status }: SittingClaim) => ['open', 'agreed', 'refused'].includes(status)
const sittingsSchema = z.array(sittingSchema)

/** What our team has to call about. */
const Calls = ({ sitting: s }: { sitting: SittingDto }) => (
  <div className="flex flex-wrap gap-1">
    <Pill tone={words[s.status][1]}>{words[s.status][0]}</Pill>
    {s.visits.some(({ isLate }) => isLate) && <Pill tone="red">Visit late</Pill>}
    {s.visits.some(({ noEntry, state }) => noEntry && state === 'planned') && <Pill tone="red">Cannot get in</Pill>}
    {s.stopped && !['completed', 'cancelled'].includes(s.status) && <Pill tone="red">Sitter cannot go on</Pill>}
    {s.claims.some(isToSettle) && <Pill tone="amber">Claim</Pill>}
    {s.isKeyOut && ['ready_for_pickup', 'cancelled'].includes(s.status) && <Pill tone="red">Key is out</Pill>}
  </div>
)

export function SittingPage() {
  const [status, setStatus] = useState<SittingState | ''>('')
  const [search, setSearch] = useState('')
  const [open, setOpen] = useState<string>()
  const load = useCallback(() => api(`/sittings${status ? `?status=${status}` : ''}`, sittingsSchema), [status])
  const state = useLoad(load)
  const found = (state.data ?? []).filter((s) => has(search, petsOf(s), s.sitter.name, s.sitter.phone, s.customer.name, s.customer.phone, s.id))
  const { shown, pager } = usePager(found)
  const opened = state.data?.find(({ id }) => id === open)
  return (
    <LoadState {...state}>
      {() => (
        <div className="space-y-6">
          <Toolbar note="The 200 newest sittings at the homes of owners. One that is not answered or not paid in time ends by itself.">
            <StateFilter value={status} onChange={setStatus} states={sittingStates.map((one) => [one, words[one][0]])} />
            <SearchBox label="Search by pet, sitter, customer or phone" value={search} onChange={setSearch} />
          </Toolbar>
          <TableCard columns={['Sitting', 'Pets', 'Customer', 'Sitter', 'Bill', 'Status', right]} isEmpty={!found.length} empty="No Data Found" emptyNote={search || status ? 'Nothing matches your search' : 'No sitting was asked for yet'} footer={pager}>
            {shown.map((s) => (
              <tr key={s.id} className="hover:bg-slate-50/80">
                <Cell><Two top={dateTime(s.startsAt)} bottom={count(s)} /></Cell>
                <Cell>{petsOf(s)}</Cell>
                <Cell><Two top={s.customer.name || 'Customer'} bottom={s.customer.phone} /></Cell>
                <Cell><Two top={s.sitter.name} bottom={s.sitter.phone} /></Cell>
                <Cell>{moneyCell(s)}</Cell>
                <Cell><Calls sitting={s} /></Cell>
                <Cell className="text-right"><button type="button" className={smallButton} onClick={() => setOpen(s.id)}>Details</button></Cell>
              </tr>
            ))}
          </TableCard>
          {opened && <SittingWindow key={opened.id} sitting={opened} onClose={() => setOpen(undefined)} onChanged={state.reload} />}
        </div>
      )}
    </LoadState>
  )
}

const Head = ({ children }: { children: string }) => <h3 className="border-t border-slate-200 pt-4 font-semibold text-slate-900">{children}</h3>
const PhotoLinks = ({ photos }: { photos: string[] }) =>
  photos.length === 0 ? null : (
    <div className="flex flex-wrap gap-2">
      {photos.map((photo, i) => <a key={photo} href={photoUrl(photo)} target="_blank" rel="noreferrer"><img src={photoUrl(photo)} alt={`Photo ${i + 1}`} className="size-16 rounded-lg object-cover" /></a>)}
    </div>
  )

function SittingWindow({ sitting: s, onClose, onChanged }: { sitting: SittingDto; onClose: () => void; onChanged: () => Promise<void> }) {
  const { run, busy, error } = useAction()
  const emergencyOver = () => run(async () => {
    await api(`/sittings/${s.id}/emergency-over`, sittingSchema, { method: 'POST', body: {} })
    await onChanged()
  })
  return (
    <Window wide title={`Sitting for ${petsOf(s)}`} note={`Asked for ${dateTime(s.createdAt)}, number ${s.id}`} onClose={onClose}>
      <Calls sitting={s} />
      <Facts
        facts={[
          ['When', `${count(s)}, ${dateTime(s.startsAt)} to ${dateTime(s.endsAt)}`], ['Service', s.service.name],
          ['Customer', `${s.customer.name}, ${s.customer.phone}`], ['Sitter now', `${s.sitter.name}, ${s.sitter.phone}`],
          ['Backup contact', s.backup ? `${s.backup.name}, ${s.backup.phone}` : ''], ['Address', s.address ? `${s.address.line}, ${s.address.city} ${s.address.pincode}` : ''],
          ['Emergency vet', s.emergency ? `${s.emergency.vetName}, ${s.emergency.vetPhone}, up to ${rupees(s.emergency.limitPaise)}` : ''],
          ['Rooms', s.rooms], ['Sitter cannot go on', s.stopped ? `${dateTime(s.stopped.at)}: ${s.stopped.reason}` : ''],
          ['Other sitter', s.replacement ? `${s.replacement.sitter.name}: ${{ asked: 'was asked', agreed: 'agreed, the owner has to answer', approved: 'came', declined: 'said no', refused: 'the owner said no', closed: 'closed' }[s.replacement.status]}` : ''],
          ['Total', rupees(s.totalPaise)], ['Paid', s.paidOnlinePaise ? `${rupees(s.paidOnlinePaise)} online` : 'Nothing yet'], ['To pay now', s.duePaise ? rupees(s.duePaise) : ''],
          ['Given back', s.refundPaise ? rupees(s.refundPaise) : ''], ['Report', s.report], ['Reason', s.cancelReason],
        ]}
      />
      <Head>Visits</Head>
      <ul className="space-y-3">
        {s.visits.map((visit) => (
          <li key={visit.id} className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium text-slate-900">{dateTime(visit.from)} to {dateTime(visit.to)}</span>
              <Pill tone={visit.isLate ? 'red' : visitWords[visit.state][1]}>{visit.isLate ? 'Late' : visitWords[visit.state][0]}</Pill>
              <span className="text-slate-500">{visit.sitter.name}</span>
            </div>
            {visit.checkedInAt && (
              <p className="text-slate-500">
                Came {dateTime(visit.checkedInAt)}, {visit.checkInMeters === null ? 'confirmed by the owner' : `${visit.checkInMeters} m from the address`}{visit.finishedAt ? `, finished ${dateTime(visit.finishedAt)}` : ''}
              </p>
            )}
            {visit.noEntry && <p className="text-red-600">Could not get in, {dateTime(visit.noEntry.at)}: {visit.noEntry.note}</p>}
            {visit.tasks.some(({ reason }) => reason) && <p className="text-slate-500">{visit.tasks.filter(({ reason }) => reason).map(({ name, reason }) => `Not done: ${name} (${reason})`).join('. ')}</p>}
            {visit.note && <p>{visit.note}</p>}
            <PhotoLinks photos={visit.photos} />
          </li>
        ))}
      </ul>
      <Head>Way in and key</Head>
      <Facts
        facts={[
          ['Way in', `${accessNames[s.access.method]}. The code itself is never shown here.`],
          ['Opened by', s.accessLog.map((look) => `${look.sitter}, ${dateTime(look.at)}, for the visit of ${dateTime(look.visitFrom)}`).join('\n') || 'Nobody yet'],
          ['Key', s.keys.map((key) => [
            `${key.sitter.name} got it ${dateTime(key.receivedAt)} (${key.receivedConfirmedAt ? 'owner confirmed' : 'owner did not confirm yet'})`,
            key.returnedAt ? `given back ${dateTime(key.returnedAt)} (${key.returnConfirmedAt ? 'owner confirmed' : 'owner did not confirm yet'})` : 'not given back yet',
          ].join(', ')).join('\n')],
        ]}
      />
      {s.claims.length > 0 && <Head>Claims</Head>}
      {s.claims.map((claim) => <Claim key={claim.id} path={`/sittings/${s.id}/claims/${claim.id}/settle`} claim={claim} onDone={onChanged} />)}
      {s.status === 'emergency' && (
        <div className="space-y-3 border-t border-slate-200 pt-4">
          <p>End the emergency once you know from the sitter or the vet that the pet is well. The visits then go on.</p>
          <ActionError error={error} />
          <button type="button" disabled={busy} className={plainButton} onClick={() => void emergencyOver()}>{busy ? 'Saving…' : 'The emergency is over'}</button>
        </div>
      )}
      {['requested', 'accepted', 'confirmed'].includes(s.status) && (
        <CancelBox path={`/sittings/${s.id}/cancel`} schema={sittingSchema} money={{ paidOnlinePaise: s.paidOnlinePaise, visitFeePaise: s.visitPaise }} feeName={`one ${units[s.kind]}`} onDone={onChanged} />
      )}
      {['checked_in', 'in_care', 'emergency', 'ready_for_pickup'].includes(s.status) && <End sitting={s} onDone={onChanged} />}
    </Window>
  )
}

/** Gives money back out of the part of the sitter, or closes the claim without money. */
function Claim({ claim, path, onDone }: { claim: SittingClaim; path: string; onDone: () => Promise<void> }) {
  const { run, busy, error } = useAction()
  const [amount, setAmount] = useState('')
  const [note, setNote] = useState('')
  const isVet = claim.kind === 'vet'
  const amountPaise = isVet || !amount.trim() ? 0 : toPaise(amount)
  const settle = () => run(async () => {
    await api(path, sittingSchema, { method: 'POST', body: settleClaimSchema.parse({ amountPaise, note }) })
    await onDone()
  })
  return (
    <div className="space-y-3">
      <Facts
        facts={[
          [isVet ? 'Vet bill' : 'Damage', `${rupees(claim.amountPaise)}, from the ${claim.by === 'customer' ? 'owner' : 'sitter'}, ${dateTime(claim.createdAt)}`], ['Sitter', claim.sitter.name], ['What happened', claim.note],
          ['State', claimWords[claim.status]], ['Answer', claim.answer], ['Given back', claim.settledPaise ? rupees(claim.settledPaise) : ''], ['Our note', claim.settledNote],
        ]}
      />
      <PhotoLinks photos={claim.photos} />
      {canSettle(claim) && (
        <>
          {!isVet && (
            <Field label="Give back to the owner (₹)" note="It comes out of the pay of this sitter, so at most what their visits so far were worth. Leave it empty to close the claim without money.">
              <input value={amount} inputMode="decimal" onChange={(e) => setAmount(e.target.value)} className={box} />
            </Field>
          )}
          <Field label={isVet ? 'Close this bill without payment' : 'Why'} note="Both sides read it.">
            <input value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} className={box} />
          </Field>
          <ActionError error={error} />
          <button type="button" disabled={busy || note.trim().length < 3 || amountPaise === undefined} className={button} onClick={() => void settle()}>{busy ? 'Saving…' : amountPaise ? `Give back ${rupees(amountPaise)}` : 'Close without money'}</button>
        </>
      )}
    </div>
  )
}

/** For a sitting that the two cannot end themselves. */
function End({ sitting: { id, isKeyOut }, onDone }: { sitting: SittingDto; onDone: () => Promise<void> }) {
  const { run, busy, error } = useAction()
  const [note, setNote] = useState('')
  const [isKeyBack, setKeyBack] = useState(false)
  const end = () => run(async () => {
    await api(`/sittings/${id}/end`, sittingSchema, { method: 'POST', body: endSittingSchema.parse({ isKeyBack, note }) })
    await onDone()
  })
  return (
    <div className="space-y-3 border-t border-slate-200 pt-4">
      <Field label="End this sitting" note="Only when you spoke to both sides. A visit that was begun counts as done, and those still to come are given back.">
        <input value={note} maxLength={500} placeholder="What happened" onChange={(e) => setNote(e.target.value)} className={box} />
      </Field>
      {isKeyOut && (
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={isKeyBack} onChange={(e) => setKeyBack(e.target.checked)} className="size-4" />
          The owner told me that the key is back
        </label>
      )}
      <ActionError error={error} />
      <button type="button" disabled={busy || note.trim().length < 3 || (isKeyOut && !isKeyBack)} className={plainButton} onClick={() => void end()}>{busy ? 'Saving…' : 'End the sitting'}</button>
    </div>
  )
}
