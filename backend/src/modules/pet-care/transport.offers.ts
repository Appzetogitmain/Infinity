import type { Address } from '@contracts/addresses'
import { workOf, type Size } from '@contracts/pet-care'
import {
  crateFor, isCrateBigEnough, type QuoteTrip, type RequestTrip, type TripDto, type TripOffer, type TripOptions, type TripQuote, type TripSuggestion,
} from '@contracts/pet-care/transport'
import { db } from '@/config/database'
import { boxAround, metersBetween, type Point } from '@/core/location/geo'
import { createOrder } from '@/core/orders/orders.service'
import type { Account, PetVehicle, Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { addDays, dateOf, dayOf, momentOf, plusMinutes, today } from './days'
import { walkFlow as flow } from './pet-care.flow'
import * as pets from './pets.service'
import { visible } from './providers.service'
import { getSettings } from './settings.service'
import { closeTrip, tellTrip } from './transport.push'
import { carries, driveMinutes, endOf, fareOf, isOffered, overlaps, roadMeters, searchEnd } from './transport.rules'
import { tagged } from './transport.vehicles'
import { activeTrip, passengerCard, tripParts, tripStatus, type TripRow } from './transport.view'
import { conflict, find, getTrip, module, newCode, quietly, type Tx } from './transport.store'

/** Asking for a trip, and who gets it offered. */

/** A driver needs at least this long to come to a planned trip. "As soon as possible" has no such limit. */
const LEAD_MINUTES = 30
const MAX_ASKED = 25
/** Partners further away than this are not even looked at. */
const FAR_KM = 100
const SUGGEST_DAYS = 7

/* ---------- Asking for a trip ---------- */

async function offered() {
  const settings = await getSettings()
  if (!isOffered(settings.transport)) throw ApiError.conflict('Pet transport is not open here yet.', 'NO_PRICES')
  return settings
}

/** Visits and stays that are confirmed, so the owner need not type where they are going. */
async function suggestionsFor(customerId: string): Promise<TripSuggestion[]> {
  const now = new Date()
  const until = plusMinutes(now, SUGGEST_DAYS * 1440)
  const mine = { order: { customerId, status: 'confirmed' } }
  const [visits, stays] = await Promise.all([
    db.petBooking.findMany({ where: { ...mine, place: 'center', startsAt: { gt: now, lt: until } }, include: { provider: true, service: true }, orderBy: { startsAt: 'asc' }, take: 10 }),
    db.petStay.findMany({ where: { ...mine, firstDay: { gte: dateOf(today())!, lte: dateOf(addDays(today(), SUGGEST_DAYS))! } }, include: { provider: true, space: true }, orderBy: { firstDay: 'asc' }, take: 10 }),
  ])
  const all = [
    ...visits.map(({ orderId, petId, provider, service, startsAt }) => ({ id: orderId, petId, provider, at: startsAt, work: workOf[service.serviceType as keyof typeof workOf] })),
    ...stays.map(({ orderId, petId, provider, space, firstDay, kind }) => ({ id: orderId, petId, provider, at: momentOf(dayOf(firstDay)!, space.opensAt), work: kind as TripSuggestion['work'] })),
  ]
  return all.filter(({ at }) => at > now).sort((a, b) => a.at.getTime() - b.at.getTime()).map(({ id, petId, provider, at, work }) => {
    // An hour before, on a half hour, as the app offers them.
    const leave = new Date(Math.floor(plusMinutes(at, -60).getTime() / 1_800_000) * 1_800_000)
    return {
      id, petId, work, name: provider.name, at: at.toISOString(),
      drop: {
        label: provider.name.slice(0, 40), line: provider.addressLine, landmark: provider.area.slice(0, 100), city: provider.city, pincode: provider.pincode,
        location: { latitude: provider.latitude, longitude: provider.longitude },
      },
      receiver: { name: provider.name.slice(0, 80), phone: provider.phone }, startsAt: leave >= plusMinutes(now, LEAD_MINUTES) ? leave.toISOString() : null,
    }
  })
}
export async function options(customerId: string): Promise<TripOptions> {
  const { bookAheadDays, transport: { cratePaise, maxKm } } = await offered()
  return { bookAheadDays, cratePaise, maxKm, suggestions: await suggestionsFor(customerId) }
}

async function priceOf({ pickup, drop, isOwnCarrier }: QuoteTrip) {
  const settings = await offered()
  const { transport } = settings
  const meters = roadMeters(pickup, drop)
  if (meters < 100) throw ApiError.validation({ drop: 'This is the same place as the pickup.' })
  if (meters > transport.maxKm * 1000) throw ApiError.validation({ drop: `This is too far. A trip has at most ${transport.maxKm} km.` })
  const fare = fareOf(transport, meters, isOwnCarrier)
  return { settings, meters, minutes: driveMinutes(meters), fare, totalPaise: fare.basePaise + fare.kmPaise + fare.cratePaise }
}
export async function quote(input: QuoteTrip): Promise<TripQuote> {
  const { settings: { transport, freeCancelHours }, meters, minutes, fare, totalPaise } = await priceOf(input)
  const lines = [
    { name: 'Start of the trip', amountPaise: fare.basePaise }, { name: `${(meters / 1000).toFixed(1)} km`, amountPaise: fare.kmPaise }, { name: 'Crate', amountPaise: fare.cratePaise },
  ].filter(({ amountPaise }) => amountPaise > 0)
  const { waitPaise, freeWaitMinutes, cancelFeePaise } = transport
  return { lines, totalPaise, meters, minutes, backPaise: fare.backFeePaise, waitPaise, freeWaitMinutes, cancelFeePaise, freeCancelHours }
}

export async function request(customer: Account, input: RequestTrip, idempotencyKey: string): Promise<TripDto> {
  const customerId = customer.id
  const earlier = await db.order.findUnique({ where: { customerId_idempotencyKey: { customerId, idempotencyKey } } })
  if (earlier) return getTrip(customerId, earlier.id)
  const { pickup, drop, receiver, ifAbsent } = input
  const pet = await pets.get(customerId, input.petId)
  const needed = crateFor(pet)
  if (!isCrateBigEnough(input.crateSize, needed)) throw ApiError.validation({ crateSize: `This is too small for ${pet.name}. It needs at least a ${needed} one.` })
  const { settings, meters, minutes, fare, totalPaise } = await priceOf({ pickup: pickup.location, drop: drop.location, isOwnCarrier: input.isOwnCarrier })
  if (totalPaise !== input.expectedTotalPaise) throw conflict('The price has changed. Please check it again.', 'PRICE_CHANGED')
  const now = new Date()
  const startsAt = input.startsAt ? new Date(input.startsAt) : now
  if (input.startsAt && startsAt < plusMinutes(now, LEAD_MINUTES)) throw ApiError.validation({ startsAt: `Choose a time at least ${LEAD_MINUTES} minutes from now, or "now".` })
  if (today(startsAt) > addDays(today(), settings.bookAheadDays)) throw ApiError.validation({ startsAt: `You can ask up to ${settings.bookAheadDays} days ahead.` })

  const { waitPaise, freeWaitMinutes, cancelFeePaise, searchMinutes } = settings.transport
  const order = await createOrder({
    module, flow, customerId, totalPaise, idempotencyKey,
    alsoSave: async (tx, { id }) => {
      await tx.petTrip.create({
        data: {
          orderId: id, petId: pet.id, customerName: customer.name, customerPhone: customer.phone,
          pickup, pickupLatitude: pickup.location.latitude, pickupLongitude: pickup.location.longitude,
          drop, dropLatitude: drop.location.latitude, dropLongitude: drop.location.longitude,
          startsAt, endsAt: endOf(startsAt, minutes), isPlanned: input.startsAt !== null, meters, minutes, travelsAlong: input.travelsAlong, isOwnCarrier: input.isOwnCarrier,
          crateSize: input.crateSize, handlingNote: pets.sealed(input.handlingNote), hasPapers: input.hasPapers, receiverName: receiver.name, receiverPhone: receiver.phone,
          absentPlan: ifAbsent.plan, waitMinutes: ifAbsent.waitMinutes,
          ...(ifAbsent.plan === 'contact' && ifAbsent.contact ? { contactName: ifAbsent.contact.name, contactPhone: ifAbsent.contact.phone } : {}),
          searchUntil: searchEnd(startsAt, searchMinutes, now), startCode: newCode(), returnCode: newCode(),
          ...fare, waitRatePaise: waitPaise, freeWaitMinutes, cancelFeePaise,
        },
      })
    },
  })
  quietly(askDrivers(order.id))
  return getTrip(customerId, order.id)
}

/* ---------- Tagged partners ---------- */

export const pickupOf = ({ pickupLatitude, pickupLongitude }: Pick<TripRow, 'pickupLatitude' | 'pickupLongitude'>) => ({ latitude: pickupLatitude, longitude: pickupLongitude })
const vehicleFits = (vehicle: PetVehicle, row: Pick<TripRow, 'crateSize' | 'isOwnCarrier'>) => carries(vehicle, row.crateSize as Size, row.isOwnCarrier)

type Taken = Pick<TripRow, 'orderId' | 'vehicleId' | 'nextVehicleId' | 'startsAt' | 'endsAt'> & { order: { status: string } }
/** The trips these vehicles have, or were asked to take over. */
export const takenBy = (client: Tx, vehicleIds: string[]): Promise<Taken[]> =>
  vehicleIds.length
    ? client.petTrip.findMany({
        where: { OR: [{ vehicleId: { in: vehicleIds } }, { nextVehicleId: { in: vehicleIds } }], order: { status: { in: [...activeTrip] } } }, include: { order: true }, take: 500,
      })
    : Promise.resolve([])
/** When the vehicle would be on this trip. One that is asked for "now" starts when it is taken. */
export const windowOf = (row: Pick<TripRow, 'startsAt' | 'minutes'>, now: Date) => {
  const startsAt = row.startsAt > now ? row.startsAt : now
  return { startsAt, endsAt: endOf(startsAt, row.minutes) }
}
export const isVehicleFree = (vehicleId: string, id: string, window: { startsAt: Date; endsAt: Date }, taken: readonly Taken[], now: Date) =>
  !taken.some((trip) => trip.orderId !== id && [trip.vehicleId, trip.nextVehicleId].includes(vehicleId) && overlaps(window, { ...trip, status: tripStatus(trip) }, now))

/** Tagged vehicles around a place, the nearest first. */
export async function vehiclesNear(row: TripRow, from: Point) {
  const { provider, ...rest } = tagged()
  const rows = await db.petVehicle.findMany({ where: { ...rest, provider: { AND: [provider!, { species: { has: row.pet.species } }, boxAround(from, FAR_KM)] as Prisma.PetProviderWhereInput[] } }, include: { provider: true }, take: 500 })
  return rows.filter((vehicle) => vehicleFits(vehicle, row)).map((vehicle) => ({ ...vehicle, km: metersBetween(vehicle.provider, from) / 1000 })).sort((a, b) => a.km - b.km)
}
/** Those who take new work and come this far. */
async function driversNear(row: TripRow) {
  const near = (await vehiclesNear(row, pickupOf(row))).filter(({ provider, km }) => provider.isAccepting && km <= provider.homeRadiusKm)
  return near.map(({ provider }) => provider).filter(({ id }, i, all) => all.findIndex((other) => other.id === id) === i).slice(0, MAX_ASKED)
}
export async function askDrivers(id: string) {
  const row = await find(id, null)
  await Promise.all((await driversNear(row)).filter((driver) => !row.passedBy.includes(driver.id)).map((driver) => tellTrip(id, driver)))
}
export async function closeForAll(id: string, except?: string) {
  await closeTrip(id, (await driversNear(await find(id, null))).map(({ ownerId }) => ownerId).filter((ownerId) => ownerId !== except))
}

/** Trips nobody took yet, that a tagged and free vehicle of this partner fits. The addresses and phone numbers come after accepting. */
export async function offersFor(providerId: string): Promise<TripOffer[]> {
  const driver = await db.petProvider.findFirst({
    where: { AND: [{ id: providerId }, visible(), { isAccepting: true, works: { has: 'transport' } }] }, include: { vehicles: { where: { approvalStatus: 'approved', isActive: true } } },
  })
  if (!driver?.vehicles.length) return []
  const now = new Date()
  const box = boxAround(driver, driver.homeRadiusKm)
  const [rows, taken] = await Promise.all([
    db.petTrip.findMany({
      where: { searchUntil: { gt: now }, order: { status: 'requested' }, pickupLatitude: box.latitude, pickupLongitude: box.longitude }, include: tripParts, orderBy: { startsAt: 'asc' }, take: 200,
    }),
    takenBy(db, driver.vehicles.map(({ id }) => id)),
  ])
  return rows.flatMap((row) => {
    const km = metersBetween(driver, pickupOf(row)) / 1000
    if (km > driver.homeRadiusKm || row.passedBy.includes(providerId) || !driver.species.includes(row.pet.species)) return []
    const vehicles = driver.vehicles.filter((vehicle) => vehicleFits(vehicle, row) && isVehicleFree(vehicle.id, row.orderId, windowOf(row, now), taken, now))
    if (!vehicles.length) return []
    const [from, to] = [row.pickup, row.drop].map((value) => `${(value as Address).city} ${(value as Address).pincode}`)
    const totalPaise = Number(row.order.totalPaise)
    return [{
      id: row.orderId, pet: passengerCard(row.pet), startsAt: row.startsAt.toISOString(), isPlanned: row.isPlanned, from: from!, to: to!, distanceKm: Math.round(km * 10) / 10,
      meters: row.meters, minutes: row.minutes, crateSize: row.crateSize as Size, isOwnCarrier: row.isOwnCarrier, travelsAlong: row.travelsAlong, handlingNote: pets.readSealed(row.handlingNote),
      earnPaise: totalPaise - Math.round((totalPaise * driver.commissionBps) / 10_000), searchUntil: row.searchUntil.toISOString(),
      vehicles: vehicles.map(({ id, name, plate }) => ({ id, name, plate })),
    }]
  })
}
