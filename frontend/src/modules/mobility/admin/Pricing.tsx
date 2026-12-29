import type { ComponentType } from 'react'
import { useCallback, useRef, useState, type FormEvent } from 'react'
import { z } from 'zod'
import * as c from '@shared/contracts/mobility'
import { CancelCard } from '../../../admin/cancelCard'
import { Window } from '../../../admin/look'
import { Section } from '../../../admin/ui'
import { ActionError, button, DataTable, rupees, smallButton, Two, useAction, words } from '../../../admin/kit'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { api, mapLink, serviceNames } from './api'
import { Entries, Fields, readForm, type FieldSpec } from './form'

const cities = z.array(c.citySchema)
const zones = z.array(c.zoneSchema)
const vehicles = z.array(c.vehicleTypeSchema)
type Lists = { cities: c.CityDto[]; zones: c.ZoneDto[]; vehicles: c.VehicleTypeDto[] }
const fetchLists = async (): Promise<Lists> => {
  const [cityList, zoneList, vehicleList] = await Promise.all([api('/cities', cities), api('/zones', zones), api('/vehicle-types', vehicles)])
  return { cities: cityList, zones: zoneList, vehicles: vehicleList }
}
const options = (rows: { id: string; name: string }[]) => rows.map(({ id, name }) => ({ value: id, label: name }))
const nameIn = (rows: { id: string; name: string }[], id: string | null) => rows.find((row) => row.id === id)?.name ?? ''
const namesIn = (rows: { id: string; name: string }[], ids: string[]) => ids.map((id) => nameIn(rows, id)).join(', ') || 'All'

/** A page that needs the cities, zones and vehicles before it can be drawn. */
const withLists = (Page: ComponentType<Lists>) =>
  function ListsPage() {
    return <LoadState {...useLoad(fetchLists)}>{(lists) => <Page {...lists} />}</LoadState>
  }

const place: FieldSpec[] = [
  { name: 'latitude', label: 'Latitude', kind: 'number' },
  { name: 'longitude', label: 'Longitude', kind: 'number' },
]
const image: FieldSpec = { name: 'imageUrl', label: 'Picture', kind: 'image', note: 'JPG, PNG or WebP, up to 5 MB. Without one the app shows its own.' }

export const CitiesPage = () => (
  <Entries
    path="/cities"
    schema={c.citySchema}
    noun="city"
    note="A city needs at least one zone before rides can be booked in it"
    fields={[{ name: 'name', label: 'City', kind: 'text' }, ...place]}
    start={{}}
    columns={['City', 'Place']}
    cells={(city) => [city.name, <a href={mapLink(city)} target="_blank" rel="noreferrer" className="underline">Open on map</a>]}
    searchOf={(city) => city.name}
  />
)

const zoneFields = (list: Lists): FieldSpec[] => [
  { name: 'name', label: 'Name', kind: 'text' },
  { name: 'cityId', label: 'City', kind: 'select', options: options(list.cities) },
]
export const ZonesPage = withLists((lists) => (
  <Entries
    path="/zones"
    schema={c.zoneSchema}
    noun="zone"
    note="A ride can start only inside a zone. City rides stay in the zones of one city."
    fields={[
      ...zoneFields(lists),
      { name: 'maxOutstationKm', label: 'Longest outstation trip (km)', kind: 'number', isOptional: true },
      { name: 'isSurgeOn', label: 'Flat surge is on', kind: 'check' },
      { name: 'polygon', label: 'Edge', kind: 'corners' },
    ]}
    start={{ cityId: lists.cities[0]?.id, isAirport: false }}
    columns={['Zone', 'City', 'Corners', 'Flat surge']}
    cells={(zone) => [zone.name, nameIn(lists.cities, zone.cityId), zone.polygon.length, zone.isSurgeOn ? 'On' : 'Off']}
    searchOf={(zone) => zone.name}
    only={(zone) => !zone.isAirport}
  />
))
export const AirportsPage = withLists((lists) => (
  <Entries
    path="/zones"
    schema={c.zoneSchema}
    noun="airport or station"
    note="It must lie inside a normal zone. The fee is added to trips from and to it."
    fields={[
      ...zoneFields(lists),
      { name: 'airportFeePaise', label: 'Fee (₹)', kind: 'money' },
      { name: 'polygon', label: 'Edge', kind: 'corners' },
    ]}
    start={{ cityId: lists.cities[0]?.id, isAirport: true }}
    columns={['Name', 'City', 'Fee']}
    cells={(zone) => [zone.name, nameIn(lists.cities, zone.cityId), rupees(zone.airportFeePaise)]}
    searchOf={(zone) => zone.name}
    only={(zone) => zone.isAirport}
  />
))

const driverVehicles = ['bicycle', 'scooter', 'motorcycle', 'auto', 'car'].map((value) => ({ value, label: words(value) }))
const fareServices = c.fareServices.map((value) => ({ value, label: serviceNames[value] ?? value }))
export const VehicleTypesPage = () => (
  <Entries
    path="/vehicle-types"
    schema={c.vehicleTypeSchema}
    noun="vehicle type"
    note="Customers see it only where it has a fare"
    fields={[
      { name: 'name', label: 'Name', kind: 'text' },
      { name: 'seats', label: 'Seats', kind: 'number' },
      { name: 'sortOrder', label: 'Place in the list', kind: 'number' },
      image,
      { name: 'services', label: 'Used for', kind: 'checks', options: fareServices, note: 'Outstation uses the ride vehicles' },
      { name: 'driverVehicles', label: 'Driven by', kind: 'checks', options: driverVehicles },
      { name: 'bidStepPaise', label: 'Bid step (₹)', kind: 'money', note: 'Drivers may ask for this much more. 0 is no bidding.' },
      { name: 'bidMaxPaise', label: 'Highest bid above the fare (₹)', kind: 'money' },
    ]}
    start={{ seats: 1, sortOrder: 0, services: ['ride'], driverVehicles: [], imageUrl: '' }}
    columns={['Name', 'Used for', 'Driven by', 'Seats', 'Bidding']}
    cells={(row) => [
      row.name, row.services.map((service) => serviceNames[service]).join(', '), row.driverVehicles.map(words).join(', '), row.seats,
      row.bidStepPaise ? `${rupees(row.bidStepPaise)} to ${rupees(row.bidMaxPaise)}` : 'Off',
    ]}
    searchOf={(row) => row.name}
  />
)

export const GoodsTypesPage = () => (
  <Entries
    path="/goods-types"
    schema={c.goodsTypeSchema}
    noun="goods type"
    note="The price of the weight is added to the parcel fee. Without weights the customer is not asked."
    fields={[
      { name: 'name', label: 'Name', kind: 'text' },
      { name: 'weightSlots', label: 'Weights', kind: 'rows', cells: [{ name: 'label', label: 'Weight', kind: 'text' }, { name: 'pricePaise', label: 'Price (₹)', kind: 'money' }] },
    ]}
    start={{ weightSlots: [] }}
    columns={['Goods', 'Weights']}
    cells={(row) => [row.name, row.weightSlots.map((slot) => `${slot.label}: ${rupees(slot.pricePaise)}`).join(' · ') || 'Not asked']}
    searchOf={(row) => row.name}
  />
)

const fareFields: FieldSpec[] = [
  { name: 'rule.description', label: 'Text under the vehicle', kind: 'text', note: 'Such as: Quick rides for one' },
  { name: 'rule.basePaise', label: 'Base fare (₹)', kind: 'money' },
  { name: 'rule.includedKm', label: 'Kilometres in the base', kind: 'number' },
  { name: 'rule.perKmPaise', label: 'Per km after that (₹)', kind: 'money' },
  { name: 'rule.perMinutePaise', label: 'Per minute (₹)', kind: 'money' },
  { name: 'rule.taxBps', label: 'Tax (%)', kind: 'percent' },
  { name: 'rule.platformFee', label: 'Platform fee', kind: 'charge', note: 'Added to the bill of the customer' },
  { name: 'rule.flatSurgePaise', label: 'Flat surge (₹)', kind: 'money', note: 'Used while the flat surge of the zone is on' },
  { name: 'rule.freeWaitingMinutes', label: 'Free waiting (minutes)', kind: 'number' },
  { name: 'rule.waitingPerMinutePaise', label: 'Waiting per minute (₹)', kind: 'money' },
  { name: 'rule.paymentMethods', label: 'Payment', kind: 'checks', options: [{ value: 'cash', label: 'Cash' }, { value: 'online', label: 'Online' }] },
  { name: 'rule.cancellation.isEnabled', label: 'Cancelling costs a fee', kind: 'check' },
  { name: 'rule.cancellation.charge', label: 'Cancellation fee', kind: 'charge' },
  { name: 'rule.cancellation.freeMinutes', label: 'Free to cancel for (minutes)', kind: 'number', note: 'After a driver accepts' },
  { name: 'rule.cancellation.maxPaise', label: 'Largest cancellation fee (₹)', kind: 'money', note: '0 is no limit' },
  { name: 'rule.cancellation.afterAccept', label: 'Fee once a driver is on the way', kind: 'check' },
  { name: 'rule.cancellation.afterReached', label: 'Fee once the driver waits', kind: 'check' },
]
const outstationFields: FieldSpec[] = [
  { name: 'rule.outstation.basePaise', label: 'Outstation base (₹)', kind: 'money' },
  { name: 'rule.outstation.includedKm', label: 'Kilometres in the base', kind: 'number' },
  { name: 'rule.outstation.perKmPaise', label: 'Per km after that (₹)', kind: 'money' },
  { name: 'rule.outstation.minKmPerDay', label: 'Round trip: least km a day', kind: 'number' },
  { name: 'rule.outstation.driverPerDayPaise', label: 'Round trip: driver a day (₹)', kind: 'money' },
]
const startRule = {
  includedKm: 0, freeWaitingMinutes: 3, paymentMethods: ['cash'],
  cancellation: { isEnabled: false, freeMinutes: 2, afterAccept: true, afterReached: true, maxPaise: 0, charge: { type: 'flat', paise: 0 } },
}
/** No price means that the vehicle makes no outstation trips. */
const withoutEmptyOutstation = (body: Record<string, unknown>) => {
  const rule = body.rule as c.FareRule
  const isEmpty = !rule.outstation?.basePaise && !rule.outstation?.perKmPaise
  return isEmpty ? { ...body, rule: { ...rule, outstation: null } } : body
}
type FareKind = 'ride' | 'parcel' | 'outstation'
const fares = (kind: FareKind, note: string) =>
  withLists((lists) => (
    <Entries
      path="/fares"
      schema={c.fareSchema}
      noun={kind === 'parcel' ? 'delivery fee' : 'fare'}
      note={note}
      fields={[
        { name: 'cityId', label: 'City', kind: 'select', options: options(lists.cities) },
        { name: 'zoneId', label: 'Zone', kind: 'select', isOptional: true, options: options(lists.zones.filter((zone) => !zone.isAirport)) },
        {
          name: 'vehicleTypeId', label: 'Vehicle', kind: 'select',
          options: options(lists.vehicles.filter((vehicle) => vehicle.services.includes(kind === 'parcel' ? 'parcel' : 'ride'))),
        },
        ...fareFields,
        ...(kind === 'outstation' ? outstationFields : []),
      ]}
      start={{ service: kind === 'parcel' ? 'parcel' : 'ride', cityId: lists.cities[0]?.id, zoneId: null, rule: startRule }}
      columns={['Vehicle', 'Where', 'Base', 'Per km', kind === 'outstation' ? 'Outstation' : 'Per minute']}
      cells={({ vehicleTypeId, cityId, zoneId, rule }) => [
        nameIn(lists.vehicles, vehicleTypeId),
        <Two top={nameIn(lists.cities, cityId)} bottom={zoneId ? nameIn(lists.zones, zoneId) : 'Whole city'} />,
        <Two top={rupees(rule.basePaise)} bottom={`${rule.includedKm} km included`} />,
        rupees(rule.perKmPaise),
        kind !== 'outstation' ? rupees(rule.perMinutePaise)
          : rule.outstation ? `${rupees(rule.outstation.basePaise)} + ${rupees(rule.outstation.perKmPaise)}/km` : 'Not offered',
      ]}
      {...(kind === 'outstation' ? { finish: withoutEmptyOutstation } : {})}
      searchOf={(fare) => `${nameIn(lists.vehicles, fare.vehicleTypeId)} ${nameIn(lists.cities, fare.cityId)}`}
      only={(fare) => fare.service === (kind === 'parcel' ? 'parcel' : 'ride')}
    />
  ))
export const FaresPage = fares('ride', 'The fare of a zone is used before the fare of its city. A change affects new rides only.')
export const ParcelFeesPage = fares('parcel', 'What a customer pays to send a parcel. The price of the weight is added to it.')
export const OutstationFaresPage = fares('outstation', 'Outstation uses the ride fare of a vehicle with these extra rates. With both prices at 0 the vehicle makes no outstation trips.')

/* ---------- Riders: Commission. It opens in Global > Captain Commission > Ride Commission. ---------- */

const commissionKinds = ['ride', 'parcel', 'outstation'] as const
type CommissionKind = (typeof commissionKinds)[number]
const kindNames: Record<CommissionKind, string> = { ride: 'Ride', parcel: 'Parcel', outstation: 'Outstation' }
const commissionField = (name: string): FieldSpec => ({ name, label: 'Commission', kind: 'charge', note: 'Kept from the fare. The captain gets the rest.' })
const priceFields = fareFields.filter(({ name }) => ['rule.basePaise', 'rule.includedKm', 'rule.perKmPaise', 'rule.perMinutePaise'].includes(name))
const commissionOf = (charge: c.Charge) => (charge.type === 'percent' ? `${charge.bps / 100}%` : rupees(charge.paise))
const fetchFares = () => api('/fares', z.array(c.fareSchema))

/** The popup that changes one row: what the customer pays, then what is kept from it. */
function FareWindow({ kind, fare, title, note, onClose, onSaved }: {
  kind: CommissionKind
  fare: c.FareDto
  title: string
  note: string
  onClose: () => void
  onSaved: () => Promise<void>
}) {
  const { run, busy, error } = useAction()
  const content = useRef<HTMLDivElement>(null)
  const prices = kind === 'outstation' ? outstationFields : priceFields
  const share = commissionField(kind === 'outstation' ? 'rule.outstation.commission' : 'rule.commission')

  async function save() {
    const form = content.current?.closest('form')
    if (!form) return
    let body = readForm(form, [...prices, share], fare)
    if (kind === 'outstation') {
      const { outstation, commission } = body.rule as c.FareRule
      // The same as the ride is kept unset, so it goes on following the ride commission.
      if (outstation?.commission && commissionOf(outstation.commission) === commissionOf(commission)) delete outstation.commission
      body = withoutEmptyOutstation(body)
    }
    const isSaved = await run(async () => {
      await api(`/fares/${fare.id}`, z.unknown(), { method: 'PUT', body })
      await onSaved()
    })
    if (isSaved) onClose()
  }

  return (
    <Window title={title} note={note} wide onClose={onClose} onSubmit={() => void save()} submit={busy ? 'Saving…' : 'Save'} isBlocked={busy}>
      <div ref={content} className="space-y-5">
        <section className="space-y-3">
          <h3 className="text-sm font-medium text-slate-900">Customer pays</h3>
          <Fields fields={prices} start={fare} />
        </section>
        <section className="space-y-3 border-t border-slate-100 pt-4">
          <h3 className="text-sm font-medium text-slate-900">You keep</h3>
          <Fields fields={[share]} start={fare} />
        </section>
        <ActionError error={error} />
      </div>
    </Window>
  )
}

/** Ride, parcel and outstation: what the customer pays and what the platform keeps from it. */
function Commissions(lists: Lists) {
  // Loaded once for the three tables: a city ride and its outstation trip are one fare.
  const state = useLoad(fetchFares)
  const [open, setOpen] = useState<{ kind: CommissionKind; fare: c.FareDto }>()
  const where = (fare: c.FareDto) => (fare.zoneId ? nameIn(lists.zones, fare.zoneId) : 'Whole city')
  const which = (fare: c.FareDto) => `${nameIn(lists.vehicles, fare.vehicleTypeId)}, ${nameIn(lists.cities, fare.cityId)}, ${where(fare)}`

  const change = (kind: CommissionKind, fare: c.FareDto) => {
    const { outstation, commission } = fare.rule
    // An outstation trip without its own commission starts from the ride's.
    const rule =
      kind === 'outstation' && outstation ? { ...fare.rule, outstation: { ...outstation, commission: outstation.commission ?? commission } } : fare.rule
    setOpen({ kind, fare: { ...fare, rule } })
  }

  const rowsOf = (kind: CommissionKind, list: c.FareDto[]) =>
    list
      .filter((fare) => (kind === 'parcel' ? fare.service === 'parcel' : fare.service === 'ride' && (kind === 'ride' || fare.rule.outstation)))
      .map((fare) => {
        const { rule } = fare
        const outstation = kind === 'outstation' ? rule.outstation : null
        const price = outstation ?? rule
        const own = outstation ? outstation.commission : rule.commission
        return {
          key: fare.id,
          search: which(fare),
          cells: [
            nameIn(lists.vehicles, fare.vehicleTypeId),
            <Two top={nameIn(lists.cities, fare.cityId)} bottom={where(fare)} />,
            <Two top={rupees(price.basePaise)} bottom={`${price.includedKm} km included`} />,
            rupees(price.perKmPaise),
            rupees(outstation ? outstation.driverPerDayPaise : rule.perMinutePaise),
            <Two top={commissionOf(own ?? rule.commission)} bottom={own ? '' : 'Same as ride'} />,
            fare.isActive ? 'On' : 'Off',
            <button type="button" className={smallButton} onClick={() => change(kind, fare)}>Change</button>,
          ],
        }
      })

  return (
    <LoadState {...state}>
      {(list) => (
        <div className="space-y-8">
          <p className="text-sm text-neutral-500">
            What the customer pays and what you keep from it. The captain gets the rest. A new fare is added in Rides &gt; Rider Fee Management.
          </p>
          {commissionKinds.map((kind) => (
            <section key={kind} aria-label={kindNames[kind]}>
              <DataTable
                tools={<h2 className="self-center text-base font-medium">{kindNames[kind]}</h2>}
                columns={['Vehicle', 'Where', 'Base fare', 'Per km', kind === 'outstation' ? 'Driver a day' : 'Per minute', 'Commission', 'Status', 'Action']}
                rows={rowsOf(kind, list)}
              />
            </section>
          ))}
          {open && (
            <FareWindow
              key={`${open.kind}:${open.fare.id}`}
              kind={open.kind}
              fare={open.fare}
              title={`${kindNames[open.kind]}: ${nameIn(lists.vehicles, open.fare.vehicleTypeId)}`}
              note={`${nameIn(lists.cities, open.fare.cityId)} · ${where(open.fare)}. A change affects new rides only.`}
              onClose={() => setOpen(undefined)}
              onSaved={state.reload}
            />
          )}
        </div>
      )}
    </LoadState>
  )
}
export const RiderCommissionPage = withLists(Commissions)

/* ---------- Cancelling a ride or a parcel. It opens in Global > Settings > Cancellation Rules. ---------- */

const cancelFields = fareFields.filter(({ name }) => name.startsWith('rule.cancellation.'))
const chargedWhen = ({ afterAccept, afterReached }: c.FareRule['cancellation']) =>
  afterAccept ? 'Driver is on the way' : afterReached ? 'Driver is waiting' : 'Never'

function CancelWindow({ fare, title, note, onClose, onSaved }: {
  fare: c.FareDto
  title: string
  note: string
  onClose: () => void
  onSaved: () => Promise<void>
}) {
  const { run, busy, error } = useAction()
  const content = useRef<HTMLDivElement>(null)

  async function save() {
    const form = content.current?.closest('form')
    if (!form) return
    const body = readForm(form, cancelFields, fare)
    const isSaved = await run(async () => {
      await api(`/fares/${fare.id}`, z.unknown(), { method: 'PUT', body })
      await onSaved()
    })
    if (isSaved) onClose()
  }

  return (
    <Window title={title} note={note} wide onClose={onClose} onSubmit={() => void save()} submit={busy ? 'Saving…' : 'Save'} isBlocked={busy}>
      <div ref={content} className="space-y-4">
        <Fields fields={cancelFields} start={fare} />
        <ActionError error={error} />
      </div>
    </Window>
  )
}

/** The fee of each fare. An outstation trip takes the fee of the ride fare. */
function Cancellations(lists: Lists) {
  const state = useLoad(fetchFares)
  const [open, setOpen] = useState<c.FareDto>()
  const where = (fare: c.FareDto) => (fare.zoneId ? nameIn(lists.zones, fare.zoneId) : 'Whole city')
  const kind = (fare: c.FareDto) => (fare.service === 'parcel' ? 'Parcel' : 'Ride')

  return (
    <CancelCard title="Rides & Parcels" note="A fee for each fare. Self-drive rental has its own rule on each vehicle, in Rides > Self-drive Rental.">
      <div className="p-5">
        <LoadState {...state}>
          {(list) => (
            <>
              <DataTable
                columns={['Vehicle', 'Where', 'For', 'Fee', 'Free for', 'Charged when', 'Action']}
                rows={list.map((fare) => {
                  const policy = fare.rule.cancellation
                  return {
                    key: fare.id,
                    search: `${nameIn(lists.vehicles, fare.vehicleTypeId)} ${nameIn(lists.cities, fare.cityId)} ${kind(fare)}`,
                    cells: [
                      nameIn(lists.vehicles, fare.vehicleTypeId),
                      <Two top={nameIn(lists.cities, fare.cityId)} bottom={where(fare)} />,
                      kind(fare),
                      policy.isEnabled ? commissionOf(policy.charge) : 'No fee',
                      policy.isEnabled ? `${policy.freeMinutes} min` : '—',
                      policy.isEnabled ? chargedWhen(policy) : '—',
                      <button type="button" className={smallButton} onClick={() => setOpen(fare)}>Change</button>,
                    ],
                  }
                })}
              />
              {open && (
                <CancelWindow
                  key={open.id}
                  fare={open}
                  title={`${kind(open)}: ${nameIn(lists.vehicles, open.vehicleTypeId)}`}
                  note={`${nameIn(lists.cities, open.cityId)} · ${where(open)}. A change affects new rides only.`}
                  onClose={() => setOpen(undefined)}
                  onSaved={state.reload}
                />
              )}
            </>
          )}
        </LoadState>
      </div>
    </CancelCard>
  )
}
export const RideCancellation = withLists(Cancellations)

const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
export const SurgePage = withLists((lists) => (
  <Entries
    path="/surge-slots"
    schema={c.surgeSlotSchema}
    noun="surge time"
    note="Indian time. An end before the start runs past midnight. When two overlap, the higher one is used."
    fields={[
      { name: 'name', label: 'Name', kind: 'text' },
      { name: 'startTime', label: 'From', kind: 'time' },
      { name: 'endTime', label: 'To', kind: 'time' },
      { name: 'bps', label: 'Added to the fare (%)', kind: 'percent' },
      { name: 'days', label: 'Days', kind: 'checks', isNumber: true, options: days.map((label, value) => ({ value: String(value), label })) },
      { name: 'zoneIds', label: 'Zones', kind: 'checks', options: options(lists.zones.filter((zone) => !zone.isAirport)) },
      { name: 'vehicleTypeIds', label: 'Vehicles', kind: 'checks', options: options(lists.vehicles), note: 'None ticked is all' },
    ]}
    start={{ days: [], zoneIds: [], vehicleTypeIds: [] }}
    columns={['Name', 'Time', 'Days', 'Added', 'Zones', 'Vehicles']}
    cells={(slot) => [
      slot.name || 'Surge', `${slot.startTime} to ${slot.endTime}`, slot.days.map((day) => days[day]).join(', '), `${slot.bps / 100}%`,
      namesIn(lists.zones, slot.zoneIds), namesIn(lists.vehicles, slot.vehicleTypeIds),
    ]}
    searchOf={(slot) => slot.name}
  />
))

export const InsurancePage = () => (
  <Entries
    path="/insurance-plans"
    schema={c.insurancePlanSchema}
    noun="cover"
    note="The customer can add it while booking. The whole price goes to the platform."
    fields={[
      { name: 'name', label: 'Name', kind: 'text' },
      { name: 'pricePaise', label: 'Price of a ride (₹)', kind: 'money' },
      { name: 'description', label: 'What it covers', kind: 'long' },
    ]}
    start={{ description: '' }}
    columns={['Name', 'Price', 'Covers']}
    cells={(plan) => [plan.name, rupees(plan.pricePaise), plan.description]}
    searchOf={(plan) => plan.name}
  />
)

export const PromosPage = withLists((lists) => (
  <Entries
    path="/promos"
    schema={c.promoSchema}
    noun="promo code"
    note="The platform pays for the discount. The driver earns the same."
    fields={[
      { name: 'code', label: 'Code', kind: 'text' },
      { name: 'description', label: 'Text for the customer', kind: 'text' },
      { name: 'discount', label: 'Discount', kind: 'charge' },
      { name: 'maxDiscountPaise', label: 'Largest discount (₹)', kind: 'money', note: '0 is no limit' },
      { name: 'minFarePaise', label: 'From a fare of (₹)', kind: 'money' },
      { name: 'usageLimit', label: 'Total uses', kind: 'number', isOptional: true },
      { name: 'perUserLimit', label: 'Uses for each customer', kind: 'number', isOptional: true },
      { name: 'isFirstRideOnly', label: 'First ride only', kind: 'check' },
      { name: 'startsAt', label: 'Starts', kind: 'date', isOptional: true },
      { name: 'endsAt', label: 'Ends', kind: 'date', isOptional: true },
      { name: 'zoneIds', label: 'Zones', kind: 'checks', options: options(lists.zones.filter((zone) => !zone.isAirport)), note: 'None ticked is all' },
      { name: 'vehicleTypeIds', label: 'Vehicles', kind: 'checks', options: options(lists.vehicles), note: 'None ticked is all' },
    ]}
    start={{ zoneIds: [], vehicleTypeIds: [], discount: { type: 'percent', bps: 0 } }}
    columns={['Code', 'Discount', 'From a fare of', 'Used', 'Ends']}
    cells={(promo) => [
      <Two top={promo.code} bottom={promo.description} />,
      promo.discount.type === 'percent'
        ? `${promo.discount.bps / 100}%${promo.maxDiscountPaise ? ` up to ${rupees(promo.maxDiscountPaise)}` : ''}`
        : rupees(promo.discount.paise),
      rupees(promo.minFarePaise),
      `${promo.usedCount}${promo.usageLimit ? ` of ${promo.usageLimit}` : ''}`,
      promo.endsAt ? new Date(promo.endsAt).toLocaleDateString('en-IN') : 'Never',
    ]}
    searchOf={(promo) => promo.code}
  />
))

/* ---------- Rental ---------- */

const stores = z.array(c.rentalStoreSchema)
const fetchStores = () => api('/rental-stores', stores)
export const RentalStoresPage = () => (
  <Entries
    path="/rental-stores"
    schema={c.rentalStoreSchema}
    noun="store"
    note="Where customers collect and return a vehicle"
    fields={[
      { name: 'name', label: 'Name', kind: 'text' },
      { name: 'phone', label: 'Phone', kind: 'text' },
      ...place,
      { name: 'address', label: 'Address', kind: 'long' },
    ]}
    start={{}}
    columns={['Store', 'Phone', 'Address']}
    cells={(store) => [store.name, store.phone, store.address]}
    searchOf={(store) => `${store.name} ${store.address}`}
  />
)
export function RentalVehiclesPage() {
  return (
    <LoadState {...useLoad(fetchStores)}>
      {(list) => (
        <Entries
          path="/rental-vehicles"
          schema={c.rentalVehicleSchema}
          noun="rental vehicle"
          note="A package sets the price, the hours and the kilometres. A change affects new bookings only."
          fields={[
            { name: 'name', label: 'Name', kind: 'text' },
            { name: 'seats', label: 'Seats', kind: 'number' },
            { name: 'unitsPerStore', label: 'Vehicles in each store', kind: 'number' },
            image,
            { name: 'advanceBps', label: 'Advance (% of the price)', kind: 'percent', note: '0 is pay at the end' },
            { name: 'freeCancelHours', label: 'Free to cancel before pickup (hours)', kind: 'number' },
            { name: 'cancelFeeBps', label: 'Kept after that (% of the advance)', kind: 'percent' },
            { name: 'storeIds', label: 'Stores', kind: 'checks', options: options(list) },
            { name: 'description', label: 'Description', kind: 'long' },
            {
              name: 'packages', label: 'Packages', kind: 'rows',
              cells: [
                { name: 'label', label: 'Name', kind: 'text' },
                { name: 'hours', label: 'Hours', kind: 'number' },
                { name: 'pricePaise', label: 'Price (₹)', kind: 'money' },
                { name: 'includedKm', label: 'Km (0: no limit)', kind: 'number' },
                { name: 'extraHourPaise', label: 'Extra hour (₹)', kind: 'money' },
                { name: 'extraKmPaise', label: 'Extra km (₹)', kind: 'money' },
              ],
            },
          ]}
          start={{ seats: 4, unitsPerStore: 1, freeCancelHours: 24, cancelFeeBps: 2_000, storeIds: [], packages: [], imageUrl: '' }}
          columns={['Vehicle', 'Seats', 'Stores', 'Packages', 'Advance']}
          cells={(row) => [
            row.name, row.seats, namesIn(list, row.storeIds),
            row.packages.map((one) => `${one.label}: ${rupees(one.pricePaise)}`).join(' · '), `${row.advanceBps / 100}%`,
          ]}
          searchOf={(row) => row.name}
        />
      )}
    </LoadState>
  )
}

/* ---------- Settings ---------- */

const settingsSchema = c.taxiSettingsSchema
/** One form over a part of the taxi settings. The rest is sent back unchanged. */
const settingsPage = (title: string, note: string, fields: FieldSpec[]) =>
  function TaxiSettingsPage() {
    const fetchSettings = useCallback(() => api('/settings', settingsSchema), [])
    const state = useLoad(fetchSettings)
    const { run, busy, error } = useAction()
    const [isSaved, setIsSaved] = useState(false)
    async function submit(event: FormEvent<HTMLFormElement>, now: c.TaxiSettings) {
      event.preventDefault()
      const body = readForm(event.currentTarget, fields, now)
      setIsSaved(await run(async () => state.setData(await api('/settings', settingsSchema, { method: 'PUT', body }))))
    }
    return (
      <LoadState {...state}>
        {(value) => (
          <Section title={title} note={note}>
            <form className="space-y-4" onSubmit={(e) => void submit(e, value)} onChange={() => setIsSaved(false)}>
              <Fields fields={fields} start={value} />
              <ActionError error={error} />
              <div className="flex items-center gap-3">
                <button type="submit" disabled={busy} className={button}>Save</button>
                {isSaved && <span role="status" className="text-sm text-emerald-700">Saved.</span>}
              </div>
            </form>
          </Section>
        )}
      </LoadState>
    )
  }

export const RideRulesPage = settingsPage('Finding a driver', 'The search starts near the pickup and grows. Each round asks the nearest drivers.', [
  { name: 'searchRadiusKm', label: 'First radius (km)', kind: 'number' },
  { name: 'maxRadiusKm', label: 'Largest radius (km)', kind: 'number' },
  { name: 'expandSeconds', label: 'Grows over (seconds)', kind: 'number' },
  { name: 'driversPerRound', label: 'Drivers asked at once', kind: 'number' },
  { name: 'answerSeconds', label: 'Time to answer (seconds)', kind: 'number' },
  { name: 'maxSearchSeconds', label: 'Give up after (seconds)', kind: 'number' },
  { name: 'maxBoostBps', label: 'Most a customer can add (% of the fare)', kind: 'percent' },
])
export const OwnPricePage = settingsPage('Set your own price', 'Customers can move the fare up or down before they book. Drivers see the changed price.', [
  { name: 'ownPrice.isEnabled', label: 'Customers can change the price', kind: 'check' },
  { name: 'ownPrice.lowerBps', label: 'At most this much lower (%)', kind: 'percent' },
  { name: 'ownPrice.higherBps', label: 'At most this much higher (%)', kind: 'percent' },
  { name: 'ownPrice.stepPaise', label: 'Step (₹)', kind: 'money' },
])
export const AppServicesPage = settingsPage('Services in the app', 'What the ride page of the Customer app shows. Normal rides are always there.', [
  { name: 'services.bike', label: 'Bike taxi', kind: 'check' },
  { name: 'services.parcel', label: 'Parcel', kind: 'check' },
  { name: 'services.outstation', label: 'Outstation', kind: 'check' },
  { name: 'services.rental', label: 'Self-drive rental', kind: 'check' },
])
const opens = c.taxiShortcuts.map((value) => ({ value, label: value === 'bike' ? 'Bike taxi' : value === 'rental' ? 'Rental' : (serviceNames[value] ?? value) }))
export const BannersPage = settingsPage('Banners', 'Slides on the ride page of the Customer app. A picture fills the whole slide, without the words. Without banners the app shows its own.', [
  {
    name: 'banners', label: 'Slides', kind: 'rows',
    cells: [
      { name: 'title', label: 'Title', kind: 'text', isOptional: true },
      { name: 'highlight', label: 'Second line, in colour', kind: 'text', isOptional: true },
      { name: 'text', label: 'Small text', kind: 'text', isOptional: true },
      { name: 'opens', label: 'Opens', kind: 'select', options: opens },
      { name: 'imageUrl', label: 'Picture', kind: 'image' },
    ],
  },
])
export const QuickMessagesPage = settingsPage('Quick messages', 'Ready answers in the chat of a ride. One on each line, up to 10.', [
  { name: 'customerQuickMessages', label: 'For customers', kind: 'lines' },
  { name: 'driverQuickMessages', label: 'For drivers', kind: 'lines' },
])
export const CancelReasonsPage = settingsPage('Reasons to cancel', 'One on each line. The fee for cancelling is part of the fare.', [
  { name: 'customerCancelReasons', label: 'For customers', kind: 'lines' },
  { name: 'driverCancelReasons', label: 'For drivers', kind: 'lines' },
])
export const TicketCategoriesPage = settingsPage('Topics of support tickets', 'One on each line', [
  { name: 'ticketCategories', label: 'Topics', kind: 'lines' },
])
export const SafetySettingsPage = settingsPage('Safety', 'The emergency button in both apps calls this number and alerts our team', [
  { name: 'emergencyNumber', label: 'Emergency number', kind: 'text' },
])
export const CashSettingsPage = settingsPage('Cash and balance', 'A driver who collects cash owes the commission. Above the limit they get no new rides until they pay.', [
  { name: 'maxDriverDebtPaise', label: 'A driver may owe (₹)', kind: 'money', note: '0 is no limit' },
])
export const ReferralSettingsPage = settingsPage('Invite a friend', 'For customers and drivers. Both people are paid once, into their balance.', [
  { name: 'referral.isEnabled', label: 'Invitations are on', kind: 'check' },
  { name: 'referral.rides', label: 'Paid after this many finished rides', kind: 'number' },
  { name: 'referral.referrerPaise', label: 'For the person who invites (₹)', kind: 'money' },
  { name: 'referral.invitedPaise', label: 'For the invited person (₹)', kind: 'money' },
  { name: 'referral.maxRewards', label: 'Most rewards for one person', kind: 'number', note: '0 is no limit' },
])
