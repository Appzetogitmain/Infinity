import { z } from 'zod'
import * as c from '@contracts/pet-care'
import { cancelForSchema, endWalkSchema } from '@contracts/pet-care/admin'
import type { Alert, Going, PartnerItem } from '@contracts/pet-care/features'
import { cashSchema, walkPointsSchema } from '@contracts/pet-care/partner'
import * as t from '@contracts/pet-care/transport'
import { db } from '@/config/database'
import { accountOf } from '@/core/auth/accounts'
import { parse } from '@/utils/parse'
import { plusMinutes, today } from './days'
import type { PetFeature } from './features'
import { payableWalk } from './pet-care.flow'
import { reviewOf } from './reviews.service'
import { featureRouter, keyOf, me, param, provider, send, staff } from './send'
import * as money from './transport.money'
import * as offers from './transport.offers'
import * as trips from './transport.service'
import * as store from './transport.store'
import { isTripLate } from './transport.rules'
import * as vehicles from './transport.vehicles'
import { activeTrip, onBoard, tripBill, tripStatus } from './transport.view'

const id = (req: Parameters<typeof param>[0]) => param(req, 'id')

const customer = featureRouter()
  .get('/trips/options', send((_req, res) => offers.options(me(res))))
  .post('/trips/quote', send((req) => offers.quote(parse(t.quoteTripSchema, req.body))))
  .get('/trips', send((_req, res) => store.listTrips(me(res))))
  .post('/trips', send((req, res) => offers.request(accountOf(res), parse(t.requestTripSchema, req.body), keyOf(req)), 201))
  .get('/trips/:id', send((req, res) => store.getTrip(me(res), id(req))))
  .get('/trips/:id/live', send((req, res) => trips.live(me(res), id(req))))
  .post('/trips/:id/cancel', send((req, res) => trips.cancelOwn(me(res), id(req), parse(c.cancelSchema, req.body).reason)))
  .post('/trips/:id/review', send((req, res) => reviewOf(me(res), id(req), parse(c.reviewInputSchema, req.body)), 201))

const placeQuery = z.object({ latitude: z.coerce.number().min(-90).max(90), longitude: z.coerce.number().min(-180).max(180) }).partial()
const partner = featureRouter()
  .get('/vehicles', send((req) => vehicles.listVehicles(provider(req))))
  .post('/vehicles', send((req) => vehicles.saveVehicle(provider(req), null, parse(t.vehicleInputSchema, req.body)), 201))
  .put('/vehicles/:id', send((req) => vehicles.saveVehicle(provider(req), id(req), parse(t.vehicleInputSchema, req.body))))
  .put('/vehicles/:id/active', send((req) => vehicles.setVehicleActive(provider(req), id(req), parse(t.vehicleActiveSchema, req.body).isActive)))

  .get('/trip-offers', send((req) => offers.offersFor(provider(req))))
  .get('/trips', send((req) => store.listForPartner(provider(req))))
  .get('/trips/:id', send((req) => store.getForPartner(provider(req), id(req))))
  /** The button of the push card for a pet to take over. It only opens the trip. */
  .post('/trips/:id/seen', send((req) => store.getForPartner(provider(req), id(req))))
  .post('/trips/:id/accept', send((req, res) => trips.accept(me(res), provider(req), id(req), parse(t.acceptTripSchema, req.body ?? {}).vehicleId)))
  .post('/trips/:id/give-back', send((req, res) => trips.giveBack(me(res), provider(req), id(req))))
  .post('/trips/:id/arrive', send((req) => trips.arrive(provider(req), id(req), parse(t.arriveSchema, req.body).location)))
  .post('/trips/:id/receive', send((req, res) => trips.receive(me(res), provider(req), id(req), parse(t.loadPetSchema, req.body))))
  /** Also goes on after a problem. The rule about the parked vehicle is confirmed each time. */
  .post('/trips/:id/start', send((req, res) => {
    parse(t.startTripSchema, req.body)
    return trips.begin(me(res), provider(req), id(req))
  }))
  .post('/trips/:id/points', send((req) => trips.addPoints(provider(req), id(req), parse(walkPointsSchema, req.body))))
  .post('/trips/:id/events', send((req) => trips.addEvent(provider(req), id(req), parse(t.addTripEventSchema, req.body))))
  .post('/trips/:id/back', send((req, res) => trips.bringBack(me(res), provider(req), id(req))))
  .post('/trips/:id/return', send((req, res) => trips.giveOver(me(res), provider(req), id(req), parse(t.giveOverSchema, req.body))))
  .post('/trips/:id/cash', send((req, res) => money.takeCash(me(res), provider(req), id(req), parse(cashSchema, req.body).amountPaise)))
  .post('/trips/:id/problem', send((req, res) => trips.problem(me(res), provider(req), id(req), parse(t.tripProblemSchema, req.body))))
  .get('/trips/:id/clinics', send((req) => {
    const { latitude, longitude } = parse(placeQuery, req.query)
    return trips.clinicsNear(provider(req), id(req), latitude !== undefined && longitude !== undefined ? { latitude, longitude } : undefined)
  }))
  .get('/trips/:id/others', send((req) => trips.othersForDriver(provider(req), id(req))))
  .post('/trips/:id/give-to', send((req, res) => trips.giveToOther(me(res), provider(req), id(req), parse(t.giveToSchema, req.body).vehicleId)))
  .post('/trips/:id/take-over', send((req, res) => trips.takeOver(me(res), provider(req), id(req), parse(t.loadPetSchema, req.body))))
  .post('/trips/:id/refuse-over', send((req) => trips.refuseTakeOver(provider(req), id(req))))

const admin = featureRouter()
  .get('/trips', send((req) => store.listForAdmin(parse(t.listTripsSchema, req.query).status)))
  .get('/trips/:id/others', send((req) => trips.othersForAdmin(id(req))))
  .post('/trips/:id/assign', send((req, res) => trips.assignForAdmin(staff(res), id(req), parse(t.giveToSchema, req.body).vehicleId)))
  .post('/trips/:id/cancel', send((req, res) => trips.cancelForAdmin(staff(res), id(req), parse(cancelForSchema, req.body))))
  .post('/trips/:id/end', send((req, res) => trips.endForAdmin(staff(res), id(req), parse(endWalkSchema, req.body).note)))
  .get('/vehicles', send((req) => vehicles.listForAdmin(parse(t.listVehiclesSchema, req.query).status)))
  .post('/vehicles/:id/decision', send((req, res) => vehicles.decide(staff(res), id(req), parse(t.decideVehicleSchema, req.body))))

/* ---------- What the first pages show ---------- */

const rupees = (paise: number) => `₹${(paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`
const time = (at: Date) => at.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' })
const cities = ({ pickup, drop }: { pickup: unknown; drop: unknown }) => {
  const [from, to] = [pickup, drop].map((place) => (place as { city: string }).city)
  return from === to ? from! : `${from} to ${to}`
}

const goingWords: Record<c.WalkState, [string, Going['tone']]> = {
  requested: ['Looking for a driver', 'live'], assigned: ['Driver found', 'live'], pet_received: ['With the driver', 'live'], in_progress: ['On the way', 'live'],
  incident: ['Problem reported', 'off'], returned: ['Finished', 'done'], unfilled: ['No driver was free', 'off'], cancelled: ['Cancelled', 'off'],
}
async function going(customerId: string): Promise<Going[]> {
  const rows = await db.petTrip.findMany({ where: { order: { customerId } }, include: { order: true, pet: true }, orderBy: { createdAt: 'desc' }, take: 100 })
  return rows.map((row) => {
    const status = tripStatus(row)
    const { duePaise } = tripBill(row, status)
    const isDue = duePaise > 0 && payableWalk.includes(status)
    const [label, tone] = goingWords[status]
    return {
      feature: 'transport', id: row.orderId, title: `Trip for ${row.pet.name}`, line: `${cities(row)} · ${time(row.startsAt)}`, label, tone, at: row.startsAt.toISOString(),
      isCurrent: status === 'requested' || activeTrip.includes(status) || (status === 'returned' && isDue),
      ask: status === 'incident' ? 'Please call the driver' : isDue ? `${rupees(duePaise)} to pay` : '',
    }
  })
}

const workWords: Record<c.WalkState, [string, PartnerItem['tone']]> = {
  requested: ['New', 'warning'], assigned: ['You take it', 'info'], pet_received: ['Pet is with you', 'info'], in_progress: ['On the way', 'info'],
  incident: ['Problem reported', 'danger'], returned: ['Finished', 'success'], unfilled: ['Nobody took it', 'neutral'], cancelled: ['Cancelled', 'neutral'],
}
async function work(providerId: string): Promise<PartnerItem[]> {
  const now = new Date()
  const midnight = new Date(`${today(now)}T00:00:00+05:30`)
  const [free, own] = await Promise.all([
    offers.offersFor(providerId),
    db.petTrip.findMany({
      where: { AND: [{ OR: [{ providerId }, { nextProviderId: providerId }] }, { OR: [{ order: { status: { in: [...activeTrip] } } }, { returnedAt: { gte: midnight } }] }] },
      include: { order: true, pet: true }, orderBy: { startsAt: 'asc' }, take: 100,
    }),
  ])
  return [
    ...free.map((offer): PartnerItem => ({
      feature: 'transport', id: offer.id, title: `Trip for ${offer.pet.name}`, line: `${offer.isPlanned ? time(new Date(offer.startsAt)) : 'Now'} · ${offer.distanceKm} km from you · ${rupees(offer.earnPaise)}`,
      label: 'New', tone: 'warning', at: offer.startsAt, needsAnswer: true, isToday: true,
    })),
    ...own.map((row): PartnerItem => {
      const status = tripStatus(row)
      const isNext = row.nextProviderId === providerId && row.providerId !== providerId && onBoard.includes(status)
      const [label, tone] = isNext ? (['Take the pet over', 'danger'] as const)
        : isTripLate(row, status, now) ? (['Late', 'danger'] as const)
        : status === 'assigned' && row.startsAt <= plusMinutes(now, 60) ? (['Go now', 'warning'] as const)
        : workWords[status]
      return {
        feature: 'transport', id: row.orderId, title: `Trip for ${row.pet.name}`, line: `${time(row.startsAt)} · ${cities(row)}`, label, tone, at: row.startsAt.toISOString(),
        needsAnswer: isNext, isToday: status !== 'assigned' || today(row.startsAt) <= today(now),
      }
    }),
  ]
}

async function alerts(): Promise<Alert[]> {
  const now = new Date()
  const [waiting, active] = await Promise.all([
    db.petVehicle.count({ where: { approvalStatus: 'pending' } }),
    db.petTrip.findMany({ where: { order: { status: { in: [...activeTrip] } } }, include: { order: true }, orderBy: { startsAt: 'asc' }, take: 1000 }),
  ])
  const count = (test: (row: (typeof active)[number]) => boolean) => active.filter(test).length
  const alert = (title: string, helper: string, value: number, isUrgent = true): Alert => ({ feature: 'transport', title, helper, value, page: 'transport', isUrgent })
  return [
    alert('Vehicles to check', 'Without an answer they get no trips', waiting, false),
    alert('Pet trips that are late', 'Not started or not ended in time', count((row) => isTripLate(row, tripStatus(row), now))),
    alert('Another vehicle needed', 'A pet waits in a vehicle that failed', count((row) => row.needsVehicleAt !== null && onBoard.includes(tripStatus(row)))),
    alert('Pet trips with a problem', 'Call the driver and the owner', count((row) => tripStatus(row) === 'incident')),
  ]
}

export const transport: PetFeature = {
  id: 'transport', customer, partner, admin, going, work, alerts, keepLimits: money.keepTripLimits,
  order: {
    subject: 'trip', is: money.isTrip, due: money.tripDue, paid: money.onTripPaid, canRate: ['returned'], earned: money.earned,
    about: async (orderId) => {
      const row = await db.petTrip.findUnique({ where: { orderId }, include: { order: true } })
      return row && { providerId: row.providerId, customerId: row.order.customerId, customerName: row.customerName, status: row.order.status }
    },
  },
  busy: (client, providerId, from, to) =>
    client.petTrip.findMany({ where: { providerId, startsAt: { lt: to }, endsAt: { gt: from }, order: { status: { in: [...activeTrip] } } }, select: { startsAt: true, endsAt: true } }),
}
