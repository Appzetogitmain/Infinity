import type { z } from 'zod'
import type { WalkState } from '@contracts/pet-care'
import type { cancelForSchema } from '@contracts/pet-care/admin'
import type { addTripEventSchema, giveOverSchema, LiveTrip, LoadPet, OtherVehicle, TripProblem } from '@contracts/pet-care/transport'
import type { WalkPoints } from '@contracts/pet-care/partner'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import { metersBetween, type Point } from '@/core/location/geo'
import { ApiError } from '@/utils/ApiError'
import { isTooEarly, plusMinutes } from './days'
import { emergency } from './discover.service'
import { report } from './incidents.service'
import { heldOf } from './money'
import { moment, tellCustomer } from './notices'
import { isLive } from './pet-care.flow'
import { getSettings } from './settings.service'
import { agreedWait, cancelRefundOf, drivenMeters, dropWait, isFreeToCancel, pickupWait, searchEnd } from './transport.rules'
import { activeTrip, onBoard, passengerCard, tripStatus, type TripRow } from './transport.view'
import { isLost } from './walks.rules'
import { closeNext, tellNext } from './transport.push'
import { change, conflict, find, getForAdmin, getForPartner, getTrip, ignoreConflict, lock, move, newCode, quietly, type Data, type Tx } from './transport.store'
import { askDrivers, closeForAll, isVehicleFree, offersFor, pickupOf, takenBy, vehiclesNear, windowOf } from './transport.offers'

/**
 * Pet transport (M08-F12). A trip is offered to tagged partners of Pet Care near the pickup. It does not go through the dispatch of
 * core or the drivers of Mobility: those do not know which vehicle is fit for a pet.
 */

const CODE_TRIES = 5
const MAX_ROUTE = 600
/** The driver is at the door when the phone is this near to the address. Without a good place the pet can still be taken and handed over with the code. */
const NEAR_METERS = 300

/* ---------- Cancelling ---------- */

async function cancel(id: string, by: 'customer' | 'admin', actorId: string, reason: string, keepFee = false) {
  const { freeCancelHours } = await getSettings()
  await move({
    id, to: 'cancelled', actor: by, actorId, reason,
    save: async (_tx, row, from) => {
      const isFree = by === 'customer' ? isFreeToCancel(row, from, freeCancelHours, new Date()) : !keepFee || !row.providerId
      return { cancelReason: reason, refundPaise: cancelRefundOf(heldOf(row), row.cancelFeePaise, isFree) }
    },
  })
  quietly(closeForAll(id))
}
export async function cancelOwn(customerId: string, id: string, reason: string) {
  await find(id, { customerId })
  await cancel(id, 'customer', customerId, reason)
  return getTrip(customerId, id)
}
export async function cancelForAdmin(staffId: string, id: string, { reason, keepFee }: z.infer<typeof cancelForSchema>) {
  await find(id, null)
  await cancel(id, 'admin', staffId, reason, keepFee)
  await recordAudit(staffId, 'pet-care.trip.cancel', 'order', id, { reason, keepFee })
  return getForAdmin(id)
}

/* ---------- Taking a trip ---------- */

/** Two trips for one vehicle at the same moment wait for each other here. */
async function mustBeFree(tx: Tx, row: TripRow, vehicle: { id: string; providerId: string }) {
  await tx.$queryRaw`SELECT id FROM pet_providers WHERE id = ${vehicle.providerId}::uuid FOR UPDATE`
  const now = new Date()
  const window = windowOf(row, now)
  if (!isVehicleFree(vehicle.id, row.orderId, window, await takenBy(tx, [vehicle.id]), now)) throw conflict('This vehicle has another trip at that time.', 'VEHICLE_BUSY')
  return { now, endsAt: window.endsAt }
}
/** The trip is theirs from now on. */
async function assignTo(tx: Tx, row: TripRow, vehicle: { id: string; providerId: string }): Promise<Data> {
  const { now, endsAt } = await mustBeFree(tx, row, vehicle)
  const { commissionBps } = await tx.petProvider.findUniqueOrThrow({ where: { id: vehicle.providerId } })
  return {
    providerId: vehicle.providerId, vehicleId: vehicle.id, commissionBps, assignedAt: now, endsAt, pickupArrivedAt: null,
    // The one before may have heard it already.
    startCode: newCode(), startCodeAttempts: 0,
  }
}

export async function accept(actorId: string, providerId: string, id: string, vehicleId?: string) {
  const offer = (await offersFor(providerId)).find((one) => one.id === id)
  const vehicle = vehicleId ? offer?.vehicles.find((one) => one.id === vehicleId) : offer?.vehicles[0]
  if (!vehicle) throw conflict(offer ? 'This vehicle does not fit, or it has another trip then.' : 'This trip is no longer free.', 'NOT_FREE')
  await move({ id, to: 'assigned', actor: 'partner', actorId, save: (tx, row) => assignTo(tx, row, { id: vehicle.id, providerId }) })
  quietly(closeForAll(id, actorId))
  return getForPartner(providerId, id)
}

/** The driver cannot come after all. Others are asked again. The owner pays nothing for it. */
export async function giveBack(actorId: string, providerId: string, id: string) {
  await find(id, { providerId })
  const { transport: { searchMinutes } } = await getSettings()
  await move({
    id, to: 'requested', actor: 'partner', actorId, holder: providerId,
    save: async (_tx, row) => ({
      providerId: null, vehicleId: null, commissionBps: 0, assignedAt: null, pickupArrivedAt: null, passedBy: [...row.passedBy, providerId],
      searchUntil: searchEnd(row.startsAt, searchMinutes, new Date()), startCode: newCode(), startCodeAttempts: 0,
    }),
  })
  quietly(askDrivers(id))
}

/* ---------- The codes ---------- */

const codes = { start: ['startCode', 'startCodeAttempts'], return: ['returnCode', 'returnCodeAttempts'], swap: ['swapCode', 'swapCodeAttempts'] } as const
/** A wrong code is counted, also when the rest is refused. After too many there is a new one, so nobody can try them all. */
async function checkCode(id: string, which: keyof typeof codes, given: string) {
  const [code, attempts] = codes[which]
  // Counted under the lock, so tries at the same moment count too.
  const wrong = await db.$transaction(async (tx) => {
    const row = await lock(tx, id)
    if (row[code] !== '' && row[code] === given) return ''
    const isNew = row[attempts] + 1 >= CODE_TRIES
    await tx.petTrip.update({ where: { orderId: id }, data: isNew ? { [code]: newCode(), [attempts]: 0 } : { [attempts]: { increment: 1 } } })
    return isNew ? `Too many wrong codes. ${which === 'swap' ? 'The other driver' : 'The owner'} now sees a new one.` : 'This code is wrong. Ask for it again.'
  })
  if (wrong) throw ApiError.validation({ code: wrong })
}
const mustBe = (row: TripRow, ...allowed: readonly WalkState[]) => {
  if (!allowed.includes(tripStatus(row))) throw conflict()
}

/* ---------- The driver ---------- */

/** The driver stands at the pickup, or at the drop. The waiting is counted from here, so the phone has to be there. */
export async function arrive(providerId: string, id: string, location: Point) {
  const { order } = await find(id, { providerId })
  let place = ''
  await change(id, async (_tx, row, status) => {
    if (row.providerId !== providerId) throw conflict('This trip went to another driver.', 'CHANGED')
    const isPickup = status === 'assigned'
    if (!isPickup && (!isLive(status) || row.backAt)) throw conflict()
    const spot = isPickup ? pickupOf(row) : { latitude: row.dropLatitude, longitude: row.dropLongitude }
    if (metersBetween(location, spot) > NEAR_METERS) throw conflict(`You are not at the ${isPickup ? 'pickup' : 'drop'} yet.`, 'NOT_THERE')
    const now = new Date()
    if (isPickup && isTooEarly(row.startsAt, now)) throw conflict('It is too early. Come at the time that was agreed.', 'TOO_EARLY')
    // Tapped again: it was told already.
    if (!(isPickup ? row.pickupArrivedAt : row.dropArrivedAt)) place = isPickup ? 'pickup' : 'drop'
    return isPickup ? { pickupArrivedAt: row.pickupArrivedAt ?? now } : { dropArrivedAt: row.dropArrivedAt ?? now }
  })
  if (place) tellCustomer(order.customerId, id, `Your driver is at the ${place}`, 'The code for the driver is in the app.')
  return getForPartner(providerId, id)
}

/** Only after the crate, the air flow and the water were checked: `loadPetSchema` takes nothing else. */
export async function receive(actorId: string, providerId: string, id: string, { code, photo }: LoadPet) {
  const row = await find(id, { providerId })
  mustBe(row, 'assigned')
  if (isTooEarly(row.startsAt)) throw conflict('It is too early. Come at the time that was agreed.', 'TOO_EARLY')
  await checkCode(id, 'start', code)
  await move({
    id, to: 'pet_received', actor: 'partner', actorId, holder: providerId,
    save: async (_tx, trip) => {
      const now = new Date()
      return { receivedAt: now, crateCheckedAt: now, startPhoto: photo, pickupWaitPaise: pickupWait(trip, now) }
    },
  })
  return getForPartner(providerId, id)
}

/** The tracking starts, and the owner sees the map. It also goes on here after a problem. */
export async function begin(actorId: string, providerId: string, id: string) {
  await find(id, { providerId })
  await move({
    id, to: 'in_progress', actor: 'partner', actorId, holder: providerId,
    save: async (_tx, row) => ({ needsVehicleAt: null, nextProviderId: null, nextVehicleId: null, ...(row.startedAt ? {} : { startedAt: new Date() }) }),
  })
  return getForPartner(providerId, id)
}

const mustBeLive = (row: TripRow) => {
  if (!isLive(tripStatus(row))) throw conflict('This trip is not going on.', 'NOT_LIVE')
}
export async function addPoints(providerId: string, id: string, { points }: WalkPoints) {
  const row = await find(id, { providerId })
  mustBeLive(row)
  const from = row.startedAt!.getTime() - 60_000
  const until = Date.now() + 60_000
  await db.petTripPoint.createMany({
    data: points
      .map(({ at, location }) => ({ orderId: id, at: new Date(at), latitude: location.latitude, longitude: location.longitude }))
      .filter(({ at }) => at.getTime() >= from && at.getTime() <= until),
    skipDuplicates: true,
  })
}
export async function addEvent(providerId: string, id: string, { id: eventId, kind, note, at }: z.infer<typeof addTripEventSchema>) {
  const row = await find(id, { providerId })
  mustBeLive(row)
  const moment = new Date(at)
  if (moment < plusMinutes(row.startedAt!, -1) || moment > plusMinutes(new Date(), 1)) throw ApiError.validation({ at: 'This was not during the trip. Check the clock of your phone.' })
  await db.petTripEvent.createMany({ data: [{ id: eventId, orderId: id, kind, note, at: moment }], skipDuplicates: true })
}

const pointsOf = (client: Tx, orderId: string) => client.petTripPoint.findMany({ where: { orderId }, orderBy: { at: 'asc' } })
const ended = async (tx: Tx, id: string) =>
  ({ returnedAt: new Date(), drivenMeters: drivenMeters(await pointsOf(tx, id)), needsVehicleAt: null, nextProviderId: null, nextVehicleId: null })

/** Nobody was at the drop for as long as the owner agreed to. The owner gets a new code: the one of the receiver no longer counts. */
export async function bringBack(actorId: string, providerId: string, id: string) {
  const { order } = await find(id, { providerId })
  await change(id, async (_tx, row, status) => {
    if (row.providerId !== providerId) throw conflict('This trip went to another driver.', 'CHANGED')
    if (!isLive(status) || row.backAt) throw conflict()
    const now = new Date()
    if (!row.dropArrivedAt || now < plusMinutes(row.dropArrivedAt, agreedWait(row))) throw conflict('Wait as long as the owner agreed to first.', 'STILL_WAITING')
    return { backAt: now, dropWaitPaise: dropWait(row, now), backPaise: row.backFeePaise, returnCode: newCode(), returnCodeAttempts: 0 }
  })
  await recordAudit(actorId, 'pet-care.trip.back', 'order', id, {})
  tellCustomer(order.customerId, id, 'Your pet is being brought back', 'Nobody was at the drop. There is a new code for you in the app.')
  return getForPartner(providerId, id)
}

/** The receiver has the pet, or its owner when it was brought back. */
export async function giveOver(actorId: string, providerId: string, id: string, { code, photo, note }: z.infer<typeof giveOverSchema>) {
  const row = await find(id, { providerId })
  mustBe(row, 'in_progress', 'incident')
  await checkCode(id, 'return', code)
  await move({
    id, to: 'returned', actor: 'partner', actorId, holder: providerId,
    save: async (tx, trip) => {
      // Brought back at this very moment: the code of the receiver no longer ends it.
      if (trip.returnCode !== code) throw conflict('The code has changed. Ask for it again.', 'CHANGED')
      return { ...(await ended(tx, id)), returnPhoto: photo, returnNote: note, ...(trip.backAt ? {} : { dropWaitPaise: dropWait(trip, new Date()) }) }
    },
  })
  return getForPartner(providerId, id)
}

/** Our team ends a trip when no code can be read. Waiting that was not agreed by a handover is not charged. */
export async function endForAdmin(staffId: string, id: string, note: string) {
  const row = await find(id, null)
  // The flow knows no way from "with the driver" to the end, so it passes "on the way".
  if (tripStatus(row) === 'pet_received') await move({ id, to: 'in_progress', actor: 'admin', actorId: staffId, reason: note })
  await move({ id, to: 'returned', actor: 'admin', actorId: staffId, reason: note, save: async (tx) => ({ ...(await ended(tx, id)), returnNote: note }) })
  await recordAudit(staffId, 'pet-care.trip.end', 'order', id, { note })
  return getForAdmin(id)
}

/* ---------- Problems on the way ---------- */

const incidentOf = { unwell: 'injury', vehicle: 'other', lost_pet: 'lost_pet', bite: 'bite', conflict: 'conflict', other: 'other' } as const
const firstWords: Partial<Record<TripProblem['kind'], string>> = { unwell: 'The pet is unwell.', vehicle: 'The vehicle or its AC failed. Another vehicle is needed.' }
/** Our team sees it at once. The trip stops until the driver goes on. */
export async function problem(actorId: string, providerId: string, id: string, { kind, note, location }: TripProblem) {
  const row = await find(id, { providerId })
  mustBe(row, ...activeTrip)
  // First the report: it must be there also when the trip ends at this moment.
  await report({ accountId: actorId, providerId }, { orderId: id, kind: incidentOf[kind], note: [firstWords[kind], note].filter(Boolean).join(' '), location })
  if (kind === 'vehicle' && onBoard.includes(tripStatus(row))) {
    await db.petTrip.updateMany({ where: { orderId: id, providerId, needsVehicleAt: null }, data: { needsVehicleAt: new Date() } })
  }
  if (tripStatus(row) === 'in_progress') await move({ id, to: 'incident', actor: 'partner', actorId, holder: providerId }).catch(ignoreConflict)
  else if (tripStatus(row) !== 'incident') tellCustomer(row.order.customerId, id, 'Please open the app now', 'There is news about your trip.')
  return getForPartner(providerId, id)
}

const lastPlace = (id: string) => db.petTripPoint.findFirst({ where: { orderId: id }, orderBy: { at: 'desc' } })
/** Open clinics around the vehicle, the nearest first. */
export async function clinicsNear(providerId: string, id: string, from?: Point) {
  const row = await find(id, { providerId })
  mustBe(row, ...onBoard)
  const { latitude, longitude } = from ?? (await lastPlace(id)) ?? pickupOf(row)
  return emergency({ latitude, longitude, species: passengerCard(row.pet).species })
}

/** Other tagged vehicles that fit and are free. A driver sees their own, and those who work now and come this far, without phone numbers. */
async function others(row: TripRow, isTeam: boolean): Promise<OtherVehicle[]> {
  const from = (onBoard.includes(tripStatus(row)) && (await lastPlace(row.orderId))) || pickupOf(row)
  const near = (await vehiclesNear(row, from)).filter(({ id, km, provider }) => id !== row.vehicleId && id !== row.nextVehicleId && (isTeam || provider.id === row.providerId || (provider.isAccepting && km <= provider.homeRadiusKm)))
  const now = new Date()
  const taken = await takenBy(db, near.map(({ id }) => id))
  return near.filter(({ id }) => isVehicleFree(id, row.orderId, windowOf(row, now), taken, now)).slice(0, 30).map(({ id, name, plate, provider, km }) => ({
    vehicleId: id, vehicle: name, plate, provider: { id: provider.id, name: provider.name, phone: isTeam ? provider.phone : '' }, distanceKm: Math.round(km * 10) / 10,
    isOwn: provider.id === row.providerId,
  }))
}
/** The driver looks for help only after telling us that the vehicle failed. */
async function broken(providerId: string, id: string) {
  const row = await find(id, { providerId })
  if (!onBoard.includes(tripStatus(row)) || !row.needsVehicleAt) throw conflict('Tell us first that your vehicle cannot go on.', 'NOT_NEEDED')
  return row
}
export const othersForDriver = async (providerId: string, id: string) => others(await broken(providerId, id), false)
export async function othersForAdmin(id: string) {
  const row = await find(id, null)
  mustBe(row, 'requested', ...activeTrip)
  return others(row, true)
}

/**
 * Asks another partner to take the pet over, instead of whoever was asked before. The trip is theirs only when they have checked
 * the crate and read the code. Another vehicle of the same partner needs neither a question nor a code: the trip goes on with it.
 */
async function askNext(id: string, vehicle: OtherVehicle, holder?: string) {
  let before: string | null = null
  await change(id, async (tx, row, status) => {
    if (!onBoard.includes(status) || (holder && row.providerId !== holder)) throw conflict()
    await mustBeFree(tx, row, { id: vehicle.vehicleId, providerId: vehicle.provider.id })
    before = row.nextProviderId
    if (row.providerId === vehicle.provider.id) return { vehicleId: vehicle.vehicleId, nextProviderId: null, nextVehicleId: null, swapCode: '', swapCodeAttempts: 0, needsVehicleAt: null }
    return { nextProviderId: vehicle.provider.id, nextVehicleId: vehicle.vehicleId, swapCode: newCode(), swapCodeAttempts: 0, needsVehicleAt: row.needsVehicleAt ?? new Date() }
  })
  const tell = async () => {
    if (before) await closeNext(id, before)
    await tellNext(id)
  }
  quietly(tell())
}
const pickOne = (list: OtherVehicle[], vehicleId: string) => {
  const vehicle = list.find((one) => one.vehicleId === vehicleId)
  if (!vehicle) throw conflict('This vehicle does not fit or is no longer free.', 'NOT_FREE')
  return vehicle
}
export async function giveToOther(actorId: string, providerId: string, id: string, vehicleId: string) {
  await askNext(id, pickOne(await othersForDriver(providerId, id), vehicleId), providerId)
  await recordAudit(actorId, 'pet-care.trip.ask-other', 'order', id, { vehicleId })
  return getForPartner(providerId, id)
}
/** Our team gives the trip to another tagged partner: at once before the pickup, and with a handover while the pet is on board. */
export async function assignForAdmin(staffId: string, id: string, vehicleId: string) {
  const row = await find(id, null)
  const vehicle = pickOne(await othersForAdmin(id), vehicleId)
  const target = { id: vehicleId, providerId: vehicle.provider.id }
  const status = tripStatus(row)
  if (status === 'requested') await move({ id, to: 'assigned', actor: 'partner', actorId: staffId, reason: 'Given by our team', save: (tx, trip) => assignTo(tx, trip, target) })
  else if (status === 'assigned') {
    await change(id, async (tx, trip, now) => {
      if (now !== 'assigned') throw conflict()
      return { ...(await assignTo(tx, trip, target)), ...(trip.providerId && trip.providerId !== target.providerId ? { passedBy: [...trip.passedBy, trip.providerId] } : {}) }
    })
    if (row.providerId !== target.providerId) tellCustomer(row.order.customerId, id, 'Your trip has a new driver', `${moment(row.startsAt)}.`)
  } else await askNext(id, vehicle)
  if (status === 'requested') quietly(closeForAll(id))
  await recordAudit(staffId, 'pet-care.trip.assign', 'order', id, { vehicleId, providerId: target.providerId })
  return getForAdmin(id)
}

export async function takeOver(actorId: string, providerId: string, id: string, { code, photo }: LoadPet) {
  const asked = await find(id, { nextProviderId: providerId })
  mustBe(asked, ...onBoard)
  await checkCode(id, 'swap', code)
  await change(id, async (tx, row, status) => {
    if (!onBoard.includes(status) || row.nextProviderId !== providerId || !row.nextVehicleId || row.swapCode !== code) throw conflict()
    const next = await tx.petProvider.findUniqueOrThrow({ where: { id: providerId } })
    const cashPaise = row.paidCashPaise - row.handovers.reduce((sum, one) => sum + one.cashPaise, 0)
    await tx.petTripHandover.create({ data: { orderId: id, fromProviderId: row.providerId!, toProviderId: providerId, fromName: row.provider!.name, toName: next.name, cashPaise, photo } })
    return {
      providerId, vehicleId: row.nextVehicleId, commissionBps: next.commissionBps, crateCheckedAt: new Date(), nextProviderId: null, nextVehicleId: null, needsVehicleAt: null,
      swapCode: '', swapCodeAttempts: 0, dropArrivedAt: row.backAt ? row.dropArrivedAt : null,
    }
  })
  await recordAudit(actorId, 'pet-care.trip.take-over', 'order', id, {})
  tellCustomer(asked.order.customerId, id, 'Another driver has taken over', 'Open the app to see who it is.')
  return getForPartner(providerId, id)
}
/** The one who was asked cannot come. Our team still sees that a vehicle is needed. */
export async function refuseTakeOver(providerId: string, id: string) {
  await find(id, { nextProviderId: providerId })
  await db.petTrip.updateMany({ where: { orderId: id, nextProviderId: providerId }, data: { nextProviderId: null, nextVehicleId: null, swapCode: '', swapCodeAttempts: 0 } })
}

/* ---------- The live map ---------- */

/** Only between the start and the end. At any other time it is an error, so an old place is never sent. */
export async function live(customerId: string, id: string): Promise<LiveTrip> {
  const row = await find(id, { customerId })
  if (!isLive(tripStatus(row))) throw conflict('The map is there only during the trip.', 'NOT_LIVE')
  const points = await pointsOf(db, id)
  const last = points.at(-1)
  // A long trip is thinned out for the phone. The newest place is always there.
  const every = Math.ceil(points.length / MAX_ROUTE)
  return {
    location: last ? { latitude: last.latitude, longitude: last.longitude } : null,
    locatedAt: last?.at.toISOString() ?? null,
    isLost: isLost(row.startedAt, last?.at ?? null, new Date()),
    route: points.filter((point, i) => i % every === 0 || point === last).map(({ latitude, longitude }) => ({ latitude, longitude })),
  }
}
