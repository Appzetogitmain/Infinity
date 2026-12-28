import { useCallback, useState } from 'react'
import { z } from 'zod'
import { sizeNames, sizes, walkStates, type WalkState } from '@shared/contracts/pet-care'
import {
  adminVehicleSchema, decideVehicleSchema, otherVehicleSchema, tripSchema, vehicleStatuses, type AdminVehicleDto, type TripDto, type VehicleStatus,
} from '@shared/contracts/pet-care/transport'
import { ActionError, box, button, Cell, Field, Pill, PillTabs, plainButton, SearchBox, smallButton, TableCard, Thumb, Toolbar, useAction, usePager, Window, type Tone } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { photoUrl } from '../../../shell/session'
import { useLoad } from '../../../shell/useLoad'
import { CancelBox, EndBox, Facts, has, moneyCell, right, StateFilter } from './Orders'
import { api, dateTime, rupees, Two } from './parts'

const tripWords: Record<WalkState, [string, Tone]> = {
  requested: ['Looking for a driver', 'amber'], assigned: ['Driver found', 'blue'], pet_received: ['With the driver', 'blue'], in_progress: ['On the way', 'blue'],
  incident: ['Problem reported', 'red'], returned: ['Finished', 'green'], unfilled: ['No driver found', 'red'], cancelled: ['Cancelled', 'grey'],
}
const vehicleWords: Record<VehicleStatus, [string, Tone]> = { pending: ['Pending', 'amber'], approved: ['Approved', 'green'], refused: ['Refused', 'red'] }
const tripsSchema = z.array(tripSchema)
const vehiclesSchema = z.array(adminVehicleSchema)
const othersSchema = z.array(otherVehicleSchema)
const isOnBoard = ({ status }: TripDto) => ['pet_received', 'in_progress', 'incident'].includes(status)

export function TransportPage() {
  const [tab, setTab] = useState<'trips' | 'vehicles'>('trips')
  return (
    <div className="space-y-6">
      <PillTabs value={tab} onChange={setTab} tabs={[{ value: 'trips', label: 'Trips' }, { value: 'vehicles', label: 'Vehicles' }]} />
      {tab === 'trips' ? <Trips /> : <VehicleTable />}
    </div>
  )
}

/** What our team has to call about. */
const Calls = ({ trip }: { trip: TripDto }) => (
  <div className="flex flex-wrap gap-1">
    <Pill tone={tripWords[trip.status][1]}>{tripWords[trip.status][0]}</Pill>
    {trip.needsVehicle && <Pill tone="red">Needs another vehicle</Pill>}
    {trip.isLate && <Pill tone="red">Late</Pill>}
    {trip.isBack && trip.status !== 'returned' && <Pill tone="amber">On the way back</Pill>}
  </div>
)

function Trips() {
  const [status, setStatus] = useState<WalkState | ''>('')
  const [search, setSearch] = useState('')
  const [open, setOpen] = useState<string>()
  const load = useCallback(() => api(`/trips${status ? `?status=${status}` : ''}`, tripsSchema), [status])
  const state = useLoad(load)
  const found = (state.data ?? []).filter((t) => has(search, t.pet.name, t.driver?.name, t.driver?.phone, t.vehicle?.plate, t.customer.name, t.customer.phone, t.id))
  const { shown, pager } = usePager(found)
  const opened = state.data?.find(({ id }) => id === open)
  return (
    <LoadState {...state}>
      {() => (
        <div className="space-y-6">
          <Toolbar note="The 300 newest trips. One that no driver takes ends by itself and costs nothing.">
            <StateFilter value={status} onChange={setStatus} states={walkStates.map((one) => [one, tripWords[one][0]])} />
            <SearchBox label="Search by pet, driver, plate, customer or phone" value={search} onChange={setSearch} />
          </Toolbar>
          <TableCard columns={['Trip', 'Pet', 'Customer', 'Driver', 'Fare', 'Status', right]} isEmpty={!found.length} empty="No Data Found" emptyNote={search || status ? 'Nothing matches your search' : 'No trip was asked for yet'} footer={pager}>
            {shown.map((t) => (
              <tr key={t.id} className="hover:bg-slate-50/80">
                <Cell><Two top={dateTime(t.startsAt)} bottom={`${t.pickup.city} to ${t.drop.city}, ${(t.meters / 1000).toFixed(1)} km`} /></Cell>
                <Cell>{t.pet.name}</Cell>
                <Cell><Two top={t.customer.name || 'Customer'} bottom={t.customer.phone} /></Cell>
                <Cell>{t.driver ? <Two top={t.driver.name} bottom={t.driver.phone} /> : '—'}</Cell>
                <Cell>{moneyCell(t)}</Cell>
                <Cell><Calls trip={t} /></Cell>
                <Cell className="text-right"><button type="button" className={smallButton} onClick={() => setOpen(t.id)}>Details</button></Cell>
              </tr>
            ))}
          </TableCard>
          {opened && <TripWindow trip={opened} onClose={() => setOpen(undefined)} onChanged={state.reload} />}
        </div>
      )}
    </LoadState>
  )
}

const at = (value: string | null) => (value ? dateTime(value) : '')
function TripWindow({ trip: t, onClose, onChanged }: { trip: TripDto; onClose: () => void; onChanged: () => Promise<void> }) {
  const place = ({ line, landmark, city, pincode }: TripDto['pickup']) => [line, landmark, `${city} ${pincode}`].filter(Boolean).join(', ')
  const photos = [t.startPhoto, ...t.handovers.map(({ photo }) => photo), t.returnPhoto].filter(Boolean)
  return (
    <Window wide title={`Trip for ${t.pet.name}`} note={`Asked for ${dateTime(t.createdAt)}, number ${t.id}`} onClose={onClose}>
      <Calls trip={t} />
      <Facts
        facts={[
          ['When', t.isPlanned ? dateTime(t.startsAt) : `As soon as possible, asked ${dateTime(t.startsAt)}`],
          ['Pickup', place(t.pickup)], ['Drop', place(t.drop)], ['Way', `About ${(t.meters / 1000).toFixed(1)} km, ${t.minutes} min`],
          ['Customer', `${t.customer.name}, ${t.customer.phone}${t.travelsAlong ? ' (travels along)' : ''}`], ['Receiver', `${t.receiver.name}, ${t.receiver.phone}`],
          ['Nobody there', `Wait ${t.ifAbsent.waitMinutes} minutes${t.ifAbsent.contact ? `, call ${t.ifAbsent.contact.name}, ${t.ifAbsent.contact.phone}` : ''}, then bring back`],
          ['Driver', t.driver ? `${t.driver.name}, ${t.driver.phone}` : ''], ['Vehicle', t.vehicle ? `${t.vehicle.name}, ${t.vehicle.plate}${t.vehicle.hasAc ? ', AC' : ''}` : ''],
          ['Asked to take over', t.next ? `${t.next.name}, ${t.next.phone}, ${t.next.plate}` : ''],
          ['Crate', `${sizeNames[t.crateSize]}${t.isOwnCarrier ? ', own carrier of the owner' : ''}`], ['Owner wrote', t.handlingNote],
          ['Health papers', t.isIntercity ? 'The owner said that they are there' : ''],
          ['Crate checked, pet taken', at(t.receivedAt)], ['Started', at(t.startedAt)],
          ['On the way', t.events.map((e) => `${dateTime(e.at)}: ${e.kind === 'water' ? 'Water break' : 'Stop'}${e.note && `, ${e.note}`}`).join('\n')],
          ['Changed vehicle', t.handovers.map((one) => `${dateTime(one.at)}: ${one.from} to ${one.to}`).join('\n')],
          ['Handed over', at(t.returnedAt)], ['Driven', t.drivenMeters ? `${(t.drivenMeters / 1000).toFixed(1)} km` : ''], ['Note', t.returnNote],
          ['Fare', t.lines.map((l) => `${l.name}: ${rupees(l.amountPaise)}`).join('\n')], ['Total', rupees(t.totalPaise)],
          ['Paid', [t.paidOnlinePaise > 0 && `${rupees(t.paidOnlinePaise)} online`, t.paidCashPaise > 0 && `${rupees(t.paidCashPaise)} in cash`].filter(Boolean).join(', ') || 'Nothing yet'],
          ['Still to pay', t.duePaise ? rupees(t.duePaise) : ''], ['Given back', t.refundPaise ? rupees(t.refundPaise) : ''], ['Reason', t.cancelReason],
        ]}
      />
      {photos.length > 0 && (
        <div className="flex flex-wrap gap-3">
          {photos.map((photo) => <a key={photo} href={photoUrl(photo)} target="_blank" rel="noreferrer"><Thumb src={photoUrl(photo)} name={t.pet.name} className="size-24" /></a>)}
        </div>
      )}
      {(['requested', 'assigned'].includes(t.status) || isOnBoard(t)) && <AssignBox key={`${t.driver?.id}-${t.next?.plate}`} trip={t} onDone={onChanged} />}
      {['requested', 'assigned'].includes(t.status) && (
        <CancelBox path={`/trips/${t.id}/cancel`} schema={tripSchema} money={{ paidOnlinePaise: t.paidOnlinePaise, visitFeePaise: t.driver ? t.cancelFeePaise : 0 }} feeName="the cancellation fee" onDone={onChanged} />
      )}
      {isOnBoard(t) && (
        <EndBox
          path={`/trips/${t.id}/end`} schema={tripSchema} title="End this trip without the code" button="End the trip" onDone={onChanged}
          note="Only when you are sure who has the pet. The map stops, and the trip counts as finished."
        />
      )}
    </Window>
  )
}

/** Gives the trip to another checked vehicle. With the pet on board the other driver takes it over with a code. */
function AssignBox({ trip, onDone }: { trip: TripDto; onDone: () => Promise<void> }) {
  const [isOpen, setOpen] = useState(false)
  return (
    <div className="space-y-3 border-t border-slate-200 pt-4">
      <p className="text-slate-500">{isOnBoard(trip) ? 'The other driver comes to the pet and takes it over with a photo and a code. Another vehicle of the same partner is used at once. Call them first.' : 'The driver gets the trip at once. Call them first.'}</p>
      {isOpen ? <Others trip={trip} onDone={onDone} /> : <button type="button" className={plainButton} onClick={() => setOpen(true)}>Give to another partner</button>}
    </div>
  )
}
function Others({ trip: { id }, onDone }: { trip: TripDto; onDone: () => Promise<void> }) {
  const load = useCallback(() => api(`/trips/${id}/others`, othersSchema), [id])
  const state = useLoad(load)
  const { run, busy, error } = useAction()
  const give = (vehicleId: string) =>
    run(async () => {
      await api(`/trips/${id}/assign`, tripSchema, { method: 'POST', body: { vehicleId } })
      await onDone()
    })
  return (
    <LoadState {...state}>
      {(others) => (
        <div className="space-y-2">
          {others.length === 0 && <p>No other checked vehicle that fits is free within 100 km.</p>}
          {others.map((one) => (
            <div key={one.vehicleId} className="flex items-center justify-between gap-3">
              <Two top={`${one.provider.name}, ${one.provider.phone}`} bottom={`${one.vehicle}, ${one.plate}, ${one.isOwn ? 'of the same partner' : `${one.distanceKm} km away`}`} />
              <button type="button" disabled={busy} className={smallButton} onClick={() => void give(one.vehicleId)}>Give the trip</button>
            </div>
          ))}
          <ActionError error={error} />
        </div>
      )}
    </LoadState>
  )
}

/* ---------- Vehicles ---------- */

const cratesOf = ({ crates }: AdminVehicleDto) => sizes.filter((size) => crates[size] > 0).map((size) => `${crates[size]} ${sizeNames[size].toLowerCase()}`).join(', ')

function VehicleTable() {
  const [status, setStatus] = useState<VehicleStatus | ''>('pending')
  const [search, setSearch] = useState('')
  const [open, setOpen] = useState<string>()
  const load = useCallback(() => api(`/vehicles${status ? `?status=${status}` : ''}`, vehiclesSchema), [status])
  const state = useLoad(load)
  const found = (state.data ?? []).filter((v) => has(search, v.name, v.plate, v.provider.name, v.provider.phone, v.provider.city))
  const { shown, pager } = usePager(found)
  const opened = state.data?.find(({ id }) => id === open)
  return (
    <LoadState {...state}>
      {() => (
        <div className="space-y-6">
          <Toolbar note="Only approved vehicles get trips with pets. After a change by the partner a vehicle has to be checked again.">
            <StateFilter value={status} onChange={setStatus} states={vehicleStatuses.map((one) => [one, vehicleWords[one][0]])} />
            <SearchBox label="Search by plate, partner, phone or city" value={search} onChange={setSearch} />
          </Toolbar>
          <TableCard columns={['Vehicle', 'Partner', 'Crates', 'Sent', 'Status', right]} isEmpty={!found.length} empty="No Data Found" emptyNote={search ? 'Nothing matches your search' : 'No vehicle has this status'} footer={pager}>
            {shown.map((v) => (
              <tr key={v.id} className="hover:bg-slate-50/80">
                <Cell><Two top={v.name} bottom={v.plate} /></Cell>
                <Cell><Two top={v.provider.name} bottom={`${v.provider.phone}, ${v.provider.city}`} /></Cell>
                <Cell>{cratesOf(v)}</Cell>
                <Cell>{dateTime(v.requestedAt)}</Cell>
                <Cell><Pill tone={vehicleWords[v.approvalStatus][1]}>{vehicleWords[v.approvalStatus][0]}</Pill></Cell>
                <Cell className="text-right"><button type="button" className={smallButton} onClick={() => setOpen(v.id)}>Details</button></Cell>
              </tr>
            ))}
          </TableCard>
          {opened && <VehicleWindow key={opened.requestedAt} vehicle={opened} onClose={() => setOpen(undefined)} onChanged={state.reload} />}
        </div>
      )}
    </LoadState>
  )
}

const yes = (value: boolean) => (value ? 'Yes' : 'No')
function VehicleWindow({ vehicle: v, onClose, onChanged }: { vehicle: AdminVehicleDto; onClose: () => void; onChanged: () => Promise<void> }) {
  const { run, busy, error } = useAction()
  const [reason, setReason] = useState('')
  const decide = (isApproved: boolean) =>
    run(async () => {
      await api(`/vehicles/${v.id}/decision`, adminVehicleSchema, { method: 'POST', body: decideVehicleSchema.parse({ isApproved, reason: isApproved ? '' : reason, requestedAt: v.requestedAt }) })
      await onChanged()
      onClose()
    })
  return (
    <Window wide title={`${v.name}, ${v.plate}`} note={`Sent ${dateTime(v.requestedAt)}`} onClose={onClose}>
      <Pill tone={vehicleWords[v.approvalStatus][1]}>{vehicleWords[v.approvalStatus][0]}</Pill>
      <Facts
        facts={[
          ['Partner', `${v.provider.name}, ${v.provider.phone}, ${v.provider.city}`], ['Closed cabin', yes(v.isClosedCabin)], ['AC', yes(v.hasAc)], ['Fresh air in the back', yes(v.hasAirFlow)],
          ['Crates', cratesOf(v)], ['In use', yes(v.isActive)], ['Refused because', v.refusalReason],
        ]}
      />
      {v.photo && <a href={photoUrl(v.photo)} target="_blank" rel="noreferrer"><Thumb src={photoUrl(v.photo)} name={v.name} className="size-40" /></a>}
      <div className="space-y-3 border-t border-slate-200 pt-4">
        {!v.hasAirFlow && <p className="text-slate-500">No fresh air reaches the back, so this vehicle cannot be approved.</p>}
        {v.approvalStatus !== 'refused' && (
          <Field label="Reason, if you refuse it" note="The partner reads this.">
            <input value={reason} maxLength={300} placeholder="What has to change" onChange={(e) => setReason(e.target.value)} className={box} />
          </Field>
        )}
        <ActionError error={error} />
        <div className="flex flex-wrap gap-3">
          {v.approvalStatus !== 'approved' && <button type="button" disabled={busy || !v.hasAirFlow} className={button} onClick={() => void decide(true)}>{busy ? 'Saving…' : 'Approve'}</button>}
          {v.approvalStatus !== 'refused' && <button type="button" disabled={busy || reason.trim().length < 3} className={plainButton} onClick={() => void decide(false)}>{busy ? 'Saving…' : 'Refuse'}</button>}
        </div>
      </div>
    </Window>
  )
}
