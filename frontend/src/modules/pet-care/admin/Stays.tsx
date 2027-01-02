import { useCallback, useState, type ReactNode } from 'react'
import { z } from 'zod'
import { workNames } from '@shared/contracts/pet-care'
import { staySchema, stayStates, type StayDto, type StayState } from '@shared/contracts/pet-care/stays'
import { Cell, Pill, SearchBox, smallButton, TableCard, Toolbar, usePager, Window, type Tone } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { CancelBox, EndBox, Facts, has, moneyCell, right, StateFilter } from './Orders'
import { api, dateTime, day, rupees, Two } from './parts'

const stayWords: Record<StayState, [string, Tone]> = {
  requested: ['Waiting for the partner', 'amber'], accepted: ['Waiting for the payment', 'amber'], confirmed: ['Confirmed', 'blue'], checked_in: ['Arrived', 'blue'],
  in_care: ['In care', 'blue'], emergency: ['Emergency', 'red'], ready_for_pickup: ['Ready for pickup', 'blue'], completed: ['Finished', 'green'],
  declined: ['Declined', 'red'], cancelled: ['Cancelled', 'grey'],
}
const staysSchema = z.array(staySchema)
const length = ({ kind, nights, isTrial }: StayDto) => (kind === 'daycare' ? (isTrial ? 'Daycare, trial day' : 'Daycare') : `Boarding, ${nights === 1 ? '1 night' : `${nights} nights`}`)
const days = ({ firstDay, lastDay }: StayDto) => (firstDay === lastDay ? day(firstDay) : `${day(firstDay)} to ${day(lastDay)}`)

/** What our team has to call about. */
const Calls = ({ stay }: { stay: StayDto }) => (
  <div className="flex flex-wrap gap-1">
    <Pill tone={stayWords[stay.status][1]}>{stayWords[stay.status][0]}</Pill>
    {stay.isUpdateMissing && <Pill tone="red">No update today</Pill>}
    {stay.isPaymentLate && <Pill tone="red">Payment late</Pill>}
  </div>
)

export function StaysPage() {
  const [status, setStatus] = useState<StayState | ''>('')
  const load = useCallback(() => api(`/stays${status ? `?status=${status}` : ''}`, staysSchema), [status])
  return <StayTable load={load} note="The 300 newest stays. One that is not answered or not paid in time ends by itself." empty={status ? 'No stay has this status' : 'No stay was asked for yet'} filter={
    <StateFilter value={status} onChange={setStatus} states={stayStates.map((one) => [one, stayWords[one][0]])} />
  } />
}

const loadMissing = () => api('/missing-updates', staysSchema)
/** The partner was told first. Now our team calls. */
export const MissingUpdatesPage = () => (
  <StayTable load={loadMissing} note="Pets in boarding whose partner sent no update today. Call the partner first." empty="Every owner got an update today, or it is not due yet" />
)

function StayTable({ load, note, empty, filter }: { load: () => Promise<StayDto[]>; note: string; empty: string; filter?: ReactNode }) {
  const [search, setSearch] = useState('')
  const [open, setOpen] = useState<string>()
  const state = useLoad(load)
  const found = (state.data ?? []).filter((s) => has(search, s.pet.name, s.provider.name, s.provider.phone, s.customer.name, s.customer.phone, s.id))
  const { shown, pager } = usePager(found)
  const opened = state.data?.find(({ id }) => id === open)
  return (
    <LoadState {...state}>
      {() => (
        <div className="space-y-6">
          <Toolbar note={note}>
            {filter}
            <SearchBox label="Search by pet, partner, customer or phone" value={search} onChange={setSearch} />
          </Toolbar>
          <TableCard columns={['Stay', 'Pet', 'Customer', 'Partner', 'Bill', 'Status', right]} isEmpty={!found.length} empty="No Data Found" emptyNote={search ? 'Nothing matches your search' : empty} footer={pager}>
            {shown.map((s) => (
              <tr key={s.id} className="hover:bg-slate-50/80">
                <Cell><Two top={days(s)} bottom={length(s)} /></Cell>
                <Cell>{s.pet.name}</Cell>
                <Cell><Two top={s.customer.name || 'Customer'} bottom={s.customer.phone} /></Cell>
                <Cell><Two top={s.provider.name} bottom={s.provider.phone} /></Cell>
                <Cell>{moneyCell(s)}</Cell>
                <Cell><Calls stay={s} /></Cell>
                <Cell className="text-right"><button type="button" className={smallButton} onClick={() => setOpen(s.id)}>Details</button></Cell>
              </tr>
            ))}
          </TableCard>
          {opened && <StayWindow stay={opened} onClose={() => setOpen(undefined)} onChanged={state.reload} />}
        </div>
      )}
    </LoadState>
  )
}

function StayWindow({ stay: s, onClose, onChanged }: { stay: StayDto; onClose: () => void; onChanged: () => Promise<void> }) {
  const last = s.updates[0]
  return (
    <Window wide title={`${workNames[s.kind]} for ${s.pet.name}`} note={`Asked for ${dateTime(s.createdAt)}, number ${s.id}`} onClose={onClose}>
      <Calls stay={s} />
      <Facts
        facts={[
          ['Days', `${days(s)}. ${length(s)}`], ['Space', s.space.name],
          ['Customer', `${s.customer.name}, ${s.customer.phone}`], ['Partner', `${s.provider.name}, ${s.provider.phone}`],
          ['Others to call', s.contacts.map((one) => `${one.name}, ${one.phone}${one.mayCollect ? ' (may collect)' : ''}`).join('\n')],
          ['Emergency vet', `${s.emergency.vetName}, ${s.emergency.vetPhone}, up to ${rupees(s.emergency.limitPaise)}`],
          ['Trial', s.trial ? `${s.trial.result === 'passed' ? 'Passed' : 'Not passed'}: ${s.trial.note}` : ''],
          ['Last update', last ? `${dateTime(last.createdAt)}: ${last.note}` : ''],
          ['Handed over', s.returnedAt ? `${dateTime(s.returnedAt)}, to ${s.returnedTo}` : ''],
          ['Bill', s.lines.filter(({ status }) => status !== 'rejected').map((l) => `${l.name}: ${rupees(l.amountPaise)}${l.status === 'proposed' ? ' (not agreed yet)' : ''}`).join('\n')],
          ['Paid', s.paidPaise ? `${rupees(s.paidPaise)} online` : 'Nothing yet'], ['To pay now', s.duePaise ? rupees(s.duePaise) : ''],
          ['Given back', s.refundPaise ? rupees(s.refundPaise) : ''], ['Reason', s.cancelReason],
        ]}
      />
      {['requested', 'accepted', 'confirmed'].includes(s.status) && (
        <CancelBox path={`/stays/${s.id}/cancel`} schema={staySchema} money={{ paidOnlinePaise: s.paidPaise, visitFeePaise: Math.round(s.totalPaise / s.nights) }} feeName={s.kind === 'daycare' ? 'the day' : 'one night'} onDone={onChanged} />
      )}
      {['checked_in', 'in_care', 'emergency', 'ready_for_pickup'].includes(s.status) && (
        <EndBox
          path={`/stays/${s.id}/end`} schema={staySchema} title="End this stay without the code" button="End the stay" onDone={onChanged}
          note="Only when you are sure that the pet is with its owner. The stay counts as finished."
        />
      )}
    </Window>
  )
}
