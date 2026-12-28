import { useCallback, useState } from 'react'
import { z } from 'zod'
import { bookingStates, type BookingState } from '@shared/contracts/pet-care'
import {
  shootCardSchema, shootPlaceNames, shootSchema, shootStyleNames, weatherNames, type ShootCard, type ShootDto, type ShootStage,
} from '@shared/contracts/pet-care/photography'
import { Cell, Pill, SearchBox, smallButton, TableCard, Toolbar, usePager, Window, type Tone } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { CancelBox, Facts, has, moneyCell, right, StateFilter } from './Orders'
import { api, dateTime, day, rupees, Two } from './parts'

const stateWords: Record<BookingState, string> = {
  requested: 'Waiting for the photographer', confirmed: 'Accepted', checked_in: 'Session or editing', in_service: 'Being delivered', completed: 'Delivered',
  declined: 'Declined', refused: 'Ended without photos', no_show: 'Did not come', cancelled: 'Cancelled',
}
const stageWords: Record<Exclude<ShootStage, 'over'>, [string, Tone]> = {
  asked: ['Waiting for the photographer', 'amber'], to_pay: ['Waiting for the advance', 'amber'], booked: ['Confirmed', 'blue'], shooting: ['Session is going on', 'blue'], previews: ['Previews to send', 'blue'],
  choosing: ['Customer chooses', 'violet'], editing: ['Photos to deliver', 'blue'], delivered: ['Delivered', 'green'],
}
const today = () => new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10)
const isLate = ({ stage, deliverBy, deliveredAt }: ShootCard) => stage !== 'over' && !deliveredAt && deliverBy !== null && deliverBy < today()
const days = (count: number) => (count === 1 ? '1 day' : `${count} days`)

const State = ({ shoot }: { shoot: ShootCard }) => {
  const [label, tone] = shoot.stage === 'over' ? [stateWords[shoot.status], shoot.status === 'cancelled' ? 'grey' : 'red'] as const : stageWords[shoot.stage]
  return (
    <div className="flex flex-wrap gap-1">
      <Pill tone={tone}>{label}</Pill>
      {isLate(shoot) && <Pill tone="red">{`${days(shoot.lateDays)} late`}</Pill>}
    </div>
  )
}

/** Late photos first: there our team has to call. */
export function PhotographyPage() {
  const [status, setStatus] = useState<BookingState | ''>('')
  const [search, setSearch] = useState('')
  const [open, setOpen] = useState<string>()
  const load = useCallback(() => api(`/photography/shoots${status ? `?status=${status}` : ''}`, z.array(shootCardSchema)), [status])
  const state = useLoad(load)
  const found = (state.data ?? [])
    .filter((s) => has(search, s.pet.name, s.provider.name, s.provider.phone, s.customer.name, s.customer.phone, s.package.name, s.id))
    .sort((a, b) => Number(isLate(b)) - Number(isLate(a)))
  const { shown, pager } = usePager(found)
  return (
    <LoadState {...state}>
      {() => (
        <div className="space-y-6">
          <Toolbar note="The 300 newest photo sessions, late ones first. Call the photographer when photos are late. If they never come, cancel here and the customer gets everything back.">
            <StateFilter value={status} onChange={setStatus} states={bookingStates.filter((one) => one !== 'in_service').map((one) => [one, stateWords[one]])} />
            <SearchBox label="Search by pet, photographer, customer or phone" value={search} onChange={setSearch} />
          </Toolbar>
          <TableCard columns={['Session', 'Pet', 'Customer', 'Photographer', 'Photos due', 'Bill', 'Status', right]} isEmpty={!found.length} empty="No Data Found" emptyNote={search || status ? 'Nothing matches your search' : 'No photo session was asked for yet'} footer={pager}>
            {shown.map((s) => (
              <tr key={s.id} className="hover:bg-slate-50/80">
                <Cell><Two top={dateTime(s.startsAt)} bottom={`${s.package.name}, ${shootPlaceNames[s.package.place].toLowerCase()}`} /></Cell>
                <Cell>{s.pet.name}</Cell>
                <Cell><Two top={s.customer.name || 'Customer'} bottom={s.customer.phone} /></Cell>
                <Cell><Two top={s.provider.name} bottom={s.provider.phone} /></Cell>
                <Cell>{s.deliveredAt ? 'Delivered' : s.deliverBy ? day(s.deliverBy) : '—'}</Cell>
                <Cell>{moneyCell(s)}</Cell>
                <Cell><State shoot={s} /></Cell>
                <Cell className="text-right"><button type="button" className={smallButton} onClick={() => setOpen(s.id)}>Details</button></Cell>
              </tr>
            ))}
          </TableCard>
          {open && <ShootWindow id={open} onClose={() => setOpen(undefined)} onChanged={state.reload} />}
        </div>
      )}
    </LoadState>
  )
}

function ShootWindow({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: () => Promise<void> }) {
  const load = useCallback(() => api(`/photography/shoots/${id}`, shootSchema), [id])
  const state = useLoad(load)
  return (
    <Window wide title={state.data ? `Photo session for ${state.data.pet.name}` : 'Photo session'} note={state.data ? `Asked for ${dateTime(state.data.createdAt)}, number ${id}` : `Number ${id}`} onClose={onClose}>
      <LoadState {...state}>{(shoot) => <Details shoot={shoot} onChanged={async () => {
        await Promise.all([state.reload(), onChanged()])
      }} />}</LoadState>
    </Window>
  )
}

function Details({ shoot: s, onChanged }: { shoot: ShootDto; onChanged: () => Promise<void> }) {
  const item = s.package
  const [chosen, ready] = [s.photos.filter(({ isChosen }) => isChosen).length, s.photos.filter(({ hasFinal }) => hasFinal).length]
  return (
    <>
      <State shoot={s} />
      <Facts
        facts={[
          ['When', `${dateTime(s.startsAt)}${s.isRepeat ? ', the free second try' : ''}`],
          ['Package', `${item.name}: ${shootStyleNames[item.style].toLowerCase()}, ${shootPlaceNames[item.place].toLowerCase()}, ${item.minutes} minutes, ${item.photos} edited photos, ready in ${days(item.deliveryDays)}`],
          ['Where', s.address ? `${s.address.line}, ${s.address.city}` : item.meetingPoint],
          ['Customer', `${s.customer.name}, ${s.customer.phone}`], ['Photographer', `${s.provider.name}, ${s.provider.phone}`],
          ['The pet', [s.noFlash ? 'No flash' : 'Flash allowed', s.treatsAllowed ? 'treats allowed' : 'no treats', s.scares && `frightened by: ${s.scares}`].filter(Boolean).join(', ')],
          ['Show as past work', s.allowsMarketing ? 'Allowed by the customer' : 'Not allowed'],
          ['New dates', s.changes.map((one) => `${one.by === 'customer' ? 'Customer' : 'Photographer'}, ${weatherNames[one.weather].toLowerCase()}: ${dateTime(one.from)} to ${dateTime(one.to)}`).join('\n')],
          ['Photos', s.previewsAt || s.photos.length ? `${s.photos.length} previews, ${chosen} chosen, ${ready} edited` : ''],
          ['Pictures taken', s.shotAt ? dateTime(s.shotAt) : ''], ['Previews sent', s.previewsAt ? dateTime(s.previewsAt) : ''], ['Photos chosen', s.chosenAt ? dateTime(s.chosenAt) : ''],
          ['Photos due', s.deliverBy ? day(s.deliverBy) : ''], ['Late', s.lateDays ? `${days(s.lateDays)}, ${rupees(s.latePaise)} for each day, at most ${rupees(s.maxLatePaise)}` : ''],
          ['Delivered', s.deliveredAt ? dateTime(s.deliveredAt) : ''], ['Files', s.areFilesDeleted ? 'Deleted' : s.keepUntil ? `Kept until ${day(s.keepUntil)}` : ''],
          ['Bill', [`Package: ${rupees(item.pricePaise)}`, s.extraPhotos && `${s.extraPhotos} extra photos: ${rupees(s.extraPaise)}`, s.lateOffPaise && `Late: -${rupees(s.lateOffPaise)}`, `Total: ${rupees(s.totalPaise)}`].filter(Boolean).join('\n')],
          ['Paid', s.paidPaise ? `${rupees(s.paidPaise)} online` : 'Nothing yet'], ['To pay now', s.duePaise ? rupees(s.duePaise) : ''],
          ['Given back', s.refundPaise ? rupees(s.refundPaise) : ''], ['Reason', s.cancelReason],
          ['Review', s.review ? `${s.review.rating} of 5. ${s.review.comment}` : ''],
        ]}
      />
      {['requested', 'confirmed', 'checked_in'].includes(s.status) && (
        <CancelBox path={`/photography/shoots/${s.id}/cancel`} schema={shootSchema} money={{ paidOnlinePaise: s.paidPaise, visitFeePaise: s.advancePaise }} feeName="the advance" onDone={onChanged} />
      )}
    </>
  )
}
