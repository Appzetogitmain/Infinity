import type { z } from 'zod'
import type { Address } from '@contracts/addresses'
import type { cancelForSchema } from '@contracts/pet-care/admin'
import {
  dayPartHours, farmAnimalNames, farmServiceNames, LATE_NOTE_DAYS, type AdminFarmVisitDto, type arriveFarmSchema, type FarmOffer, type farmOffersQuerySchema, type FarmServiceDto,
  type FarmServiceInput, type FarmVisitDto, type FinishFarm, type Herd, type refuseFarmSchema, type RequestFarmVisit, type TreatmentDto, type TreatmentInput,
} from '@contracts/pet-care/livestock'
import type { BookingState } from '@contracts/pet-care'
import type { Alert, Going, PartnerItem } from '@contracts/pet-care/features'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import { boxAround, metersBetween, type Point } from '@/core/location/geo'
import { pushClosed, pushRequest } from '@/core/notifications/push'
import { changeOrderStatus, createOrder } from '@/core/orders/orders.service'
import { lockWallet, postEntry } from '@/core/payments/wallet'
import type { Account, PetFarmService, PetProvider, Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { addDays, dateOf, dayOf, EARLY_MINUTES, isTooEarly, momentOf, plusMinutes, today } from './days'
import { LEAD_MINUTES, ratingOf } from './discover.service'
import { features } from './features'
import { between, farmCancelRefund, farmPrice, madeTheWayRefund, MAX_TOTAL, suggestedStart, travelMinutes, waitingUntil } from './livestock.rules'
import { adminDtos, customerDtos, dueOf, noteDto, partnerDtos, statusOf, totalOf, visitParts, wishOf, wordsOf, type VisitRow } from './livestock.view'
import { heldOf } from './money'
import { stepNotice } from './notices'
import { bookingFlow as flow, holdsSlot, nextBookingStates, type Actor } from './pet-care.flow'
import { sealed } from './pets.service'
import { visible } from './providers.service'
import { getSettings } from './settings.service'
import { mostAtOnce } from './slots'

/** Visits of registered vets to farm animals. A visit has a herd, not a pet profile. */

const module = 'pet-care'
const MAX_KM = 100
const MAX_SERVICES = 20
const MAX_NOTES = 300
const DAY = 24 * 60
type Tx = Prisma.TransactionClient

/* ---------- What a vet offers ---------- */

const serviceDto = ({ id, kind, about, animals, visitFeePaise, perAnimalPaise, travelPerKmPaise, freeKm, minutes, isActive }: PetFarmService) =>
  ({ id, kind, about, animals, visitFeePaise, perAnimalPaise, travelPerKmPaise, freeKm, minutes, isActive }) as FarmServiceDto

export const listServices = async (providerId: string) =>
  (await db.petFarmService.findMany({ where: { providerId }, orderBy: { createdAt: 'asc' } })).map(serviceDto)

/** Visits that were asked for keep their price. */
export async function saveService(providerId: string, id: string | null, input: FarmServiceInput) {
  if (!(await db.petProvider.count({ where: { id: providerId, works: { has: 'livestock' } } }))) throw ApiError.conflict('Add "Livestock vet" to your work first.', 'NOT_YOUR_WORK')
  if (id && !(await db.petFarmService.count({ where: { id, providerId } }))) throw ApiError.notFound('Service')
  if (!id && (await db.petFarmService.count({ where: { providerId } })) >= MAX_SERVICES) throw ApiError.conflict('You have too many services.', 'TOO_MANY_SERVICES')
  return serviceDto(id ? await db.petFarmService.update({ where: { id }, data: input }) : await db.petFarmService.create({ data: { ...input, providerId } }))
}

/* ---------- Finding a vet ---------- */

type Provider = PetProvider & { farmServices: PetFarmService[] }
type Rules = { freeCancelHours: number; replyMinutes: number; urgentReplyMinutes: number }
/** What this vet asks for these animals at this place. Null when the vet does not go there or does not treat them. */
function offerOf(provider: Provider, service: PetFarmService, { animal, count }: Pick<Herd, 'animal' | 'count'>, at: Point, rules: Rules): FarmOffer | null {
  const meters = Math.round(metersBetween(provider, at))
  const price = farmPrice(service, { count }, meters)
  if (!service.isActive || !service.animals.includes(animal) || meters > provider.homeRadiusKm * 1000 || price.totalPaise > MAX_TOTAL) return null
  const { kind, about: serviceAbout, animals, visitFeePaise, perAnimalPaise, travelPerKmPaise, freeKm, minutes } = serviceDto(service)
  const { id, name, about, image, area, city, languages, vetName, registrationNumber, ratingCount } = provider
  return {
    provider: { id, name, about, image, area, city, languages, vetName, registrationNumber, rating: ratingOf(provider), ratingCount },
    service: { id: service.id, kind, about: serviceAbout, animals, visitFeePaise, perAnimalPaise, travelPerKmPaise, freeKm, minutes }, distanceKm: Math.round(meters / 100) / 10, travelMinutes: travelMinutes(meters), ...price, ...rules,
  }
}
async function rulesNow(): Promise<Rules> {
  const { freeCancelHours, livestock } = await getSettings()
  return { freeCancelHours, replyMinutes: livestock.replyMinutes, urgentReplyMinutes: livestock.urgentReplyMinutes }
}

/** Registered vets who come there, the nearest first, each with the whole price before anything is asked. */
export async function offers({ latitude, longitude, animal, count, kind, providerId }: z.infer<typeof farmOffersQuerySchema>): Promise<FarmOffer[]> {
  const at = { latitude, longitude }
  const rules = await rulesNow()
  const rows = await db.petProvider.findMany({
    where: { AND: [visible(), { works: { has: 'livestock' }, isAccepting: true }, ...(providerId ? [{ id: providerId }] : []), boxAround(at, MAX_KM)] },
    include: { farmServices: { where: { isActive: true, kind } } }, take: 500,
  })
  return rows
    .flatMap((row) => row.farmServices.flatMap((service) => offerOf(row, service, { animal, count }, at, rules) ?? []))
    .sort((a, b) => a.distanceKm - b.distanceKm || a.totalPaise - b.totalPaise)
    .slice(0, 50)
}

/* ---------- Finding one visit ---------- */

type Whose = { customerId: string } | { providerId: string } | null
const mine = (whose: Whose): Prisma.PetFarmVisitWhereInput => (!whose ? {} : 'customerId' in whose ? { order: { customerId: whose.customerId } } : { providerId: whose.providerId })
/** Someone else's visit is "not found". */
async function find(id: string, whose: Whose): Promise<VisitRow> {
  const row = await db.petFarmVisit.findFirst({ where: { orderId: id, ...mine(whose) }, include: visitParts })
  if (!row) throw ApiError.notFound('Visit')
  return row
}
export const getVisit = async (customerId: string, id: string): Promise<FarmVisitDto> => (await customerDtos([await find(id, { customerId })]))[0]!
export const getForPartner = async (providerId: string, id: string): Promise<FarmVisitDto> => (await partnerDtos([await find(id, { providerId })]))[0]!
const getForAdmin = async (id: string): Promise<AdminFarmVisitDto> => (await adminDtos([await find(id, null)]))[0]!

export const listVisits = async (customerId: string) =>
  customerDtos(await db.petFarmVisit.findMany({ where: { order: { customerId } }, include: visitParts, orderBy: { createdAt: 'desc' }, take: 100 }))

/** Everything open, and the newest that ended. */
export async function listForPartner(providerId: string) {
  const some = (where: Prisma.PetFarmVisitWhereInput, take: number) => db.petFarmVisit.findMany({ where: { providerId, ...where }, include: visitParts, orderBy: { createdAt: 'desc' }, take })
  const [open, ended] = await Promise.all([some({ order: { status: { in: [...holdsSlot] } } }, 200), some({ order: { status: { notIn: [...holdsSlot] } } }, 100)])
  return partnerDtos([...open, ...ended])
}

const waits = ({ status, isUrgent }: AdminFarmVisitDto) => (status === 'requested' && isUrgent ? 0 : 1)
/** Urgent requests that wait come first. The rest is the newest first. */
export const listForAdmin = async (status?: BookingState) =>
  (await adminDtos(await db.petFarmVisit.findMany({ where: status ? { order: { status } } : {}, include: visitParts, orderBy: { createdAt: 'desc' }, take: 500 }))).sort((a, b) => waits(a) - waits(b))

/** The medical words, for a complaint. Each look is written down with its reason. */
export async function wordsForAdmin(staffId: string, id: string, reason: string) {
  const row = await find(id, null)
  await recordAudit(staffId, 'pet-care.farm-visit.read', 'order', id, { reason })
  return wordsOf(row)
}
export async function handleOutbreak(staffId: string, id: string, note: string) {
  await find(id, null)
  const { count } = await db.petFarmVisit.updateMany({ where: { orderId: id, isOutbreak: true, outbreakHandledAt: null }, data: { outbreakHandledAt: new Date(), outbreakNote: note } })
  if (!count) throw ApiError.conflict('This was already handled.', 'ALREADY_HANDLED')
  await recordAudit(staffId, 'pet-care.farm-visit.outbreak', 'order', id, { note })
  return getForAdmin(id)
}

/* ---------- Asking ---------- */

/** The end of the wished time, after which an answer makes no sense. */
function endOfWish(wish: RequestFarmVisit['wish'], bookAheadDays: number) {
  if (!wish) return null
  const end = momentOf(wish.day, dayPartHours[wish.part][1])
  if (end < plusMinutes(new Date(), LEAD_MINUTES)) throw ApiError.validation({ wish: 'This time is over. Choose a later one.' })
  if (wish.day > addDays(today(), bookAheadDays)) throw ApiError.validation({ wish: `Choose a day within ${bookAheadDays} days.` })
  return end
}

export async function request(customer: Account, input: RequestFarmVisit, idempotencyKey: string): Promise<FarmVisitDto> {
  const customerId = customer.id
  const before = await db.order.findUnique({ where: { customerId_idempotencyKey: { customerId, idempotencyKey } } })
  if (before) return getVisit(customerId, before.id)

  const [rules, { bookAheadDays }] = await Promise.all([rulesNow(), getSettings()])
  const wishEnds = endOfWish(input.wish, bookAheadDays)
  const service = await db.petFarmService.findUnique({ where: { id: input.serviceId } })
  const provider = service && (await db.petProvider.findFirst({
    where: { AND: [{ id: service.providerId, works: { has: 'livestock' }, isAccepting: true }, visible()] }, include: { farmServices: true },
  }))
  const offer = provider && offerOf(provider, service, input.herd, input.address.location, rules)
  if (!offer) throw ApiError.conflict('This vet cannot come for these animals now. Please choose another one.', 'NOT_OFFERED')
  if (offer.totalPaise !== input.expectedTotalPaise) throw ApiError.conflict('The price has changed. Please check it again.', 'PRICE_CHANGED')

  const { herd, wish, isUrgent, isOutbreak, address, photos } = input
  const answer = plusMinutes(new Date(), isUrgent ? rules.urgentReplyMinutes : rules.replyMinutes)
  const order = await createOrder({
    module, flow, customerId, totalPaise: offer.totalPaise, idempotencyKey,
    alsoSave: async (tx, { id }) => {
      await tx.petFarmVisit.create({
        data: {
          orderId: id, providerId: provider.id, serviceId: service.id, customerName: customer.name, customerPhone: customer.phone, kind: service.kind, minutes: service.minutes,
          animal: herd.animal, animalCount: herd.count, farmName: herd.farmName, tags: herd.tags, address, distanceMeters: Math.round(metersBetween(provider, address.location)),
          problem: sealed(input.problem), photos, isUrgent, isOutbreak, wishDay: dateOf(wish?.day ?? null), wishPart: wish?.part ?? '',
          replyBy: wishEnds && wishEnds < answer ? wishEnds : answer,
          visitFeePaise: offer.visitFeePaise, animalsPaise: offer.animalsPaise, travelPaise: offer.travelPaise, commissionBps: provider.commissionBps,
        },
      })
    },
  })
  void tell(order.id)
  return getVisit(customerId, order.id)
}

const herdWords = ({ animal, animalCount }: Pick<VisitRow, 'animal' | 'animalCount'>) => `${animalCount} ${farmAnimalNames[animal as Herd['animal']].toLowerCase()}`
const clock = (at: Date) => at.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' })

/** The card on the phone of the vet. Its button accepts with the time that the card shows. */
const tell = (orderId: string) =>
  pushRequest(async () => {
    const row = await db.petFarmVisit.findUniqueOrThrow({ where: { orderId }, include: visitParts })
    if (statusOf(row) !== 'requested') return null
    const startsAt = suggestedStart(wishOf(row), travelMinutes(row.distanceMeters), new Date())
    return {
      to: [row.provider.ownerId],
      request: {
        key: orderId,
        title: `${row.isUrgent ? 'Urgent farm visit' : 'Farm visit'}: ${herdWords(row)}`,
        amountPaise: totalOf(row),
        line1: `Accept for ${clock(startsAt)}`,
        line2: `${(row.address as Address).city}, ${(row.distanceMeters / 1000).toFixed(1)} km`,
        accept: { path: `/pet-care/partner/providers/${row.providerId}/farm-visits/${orderId}/confirm`, body: { startsAt: startsAt.toISOString() } },
      },
    }
  })
const closeCard = (orderId: string) =>
  pushClosed(orderId, async () => {
    const row = await db.petFarmVisit.findUnique({ where: { orderId }, include: { provider: true } })
    return row ? [row.provider.ownerId] : []
  })

/* ---------- Changing the status ---------- */

/** A payment, a note and a cancellation at the same moment wait for each other. */
async function lock(tx: Tx, id: string): Promise<VisitRow> {
  await tx.$queryRaw`SELECT order_id FROM pet_farm_visits WHERE order_id = ${id}::uuid FOR UPDATE`
  return tx.petFarmVisit.findUniqueOrThrow({ where: { orderId: id }, include: visitParts })
}

type Move = { id: string; to: BookingState; actor: Actor; actorId?: string; reason?: string; save?: (tx: Tx, row: VisitRow) => Promise<Prisma.PetFarmVisitUncheckedUpdateInput> }
async function move({ id, to, actor, actorId, reason, save }: Move) {
  const notice = stepNotice('farm', { id, to, actor })
  await changeOrderStatus({
    module, flow, id, to, ...(actorId ? { actorId } : {}), ...(reason ? { reason } : {}),
    alsoSave: async (tx, before) => {
      if (!nextBookingStates(actor, before.status as BookingState).includes(to)) throw ApiError.conflict('This cannot be done now.', 'INVALID_TRANSITION')
      // First the wallet, as a payment out of it does. Otherwise the two could wait for each other.
      await lockWallet(tx, before.customerId)
      const data = (await save?.(tx, await lock(tx, id))) ?? {}
      const refundPaise = (data.refundPaise as number | undefined) ?? 0
      if (refundPaise) await postEntry(tx, { accountId: before.customerId, amountPaise: refundPaise, kind: 'refund', reference: `pet-refund:${id}` })
      const after = await tx.petFarmVisit.update({ where: { orderId: id }, data, include: { order: true } })
      notice.saved(before, { at: after.startsAt, isDue: dueOf(after) > 0, isRefunded: refundPaise > 0 })
    },
  })
  notice.send()
  if (['confirmed', 'declined', 'cancelled'].includes(to)) void closeCard(id)
}
/** Someone else did it at this very moment. */
const ignoreConflict = (error: unknown) => {
  if (!(error instanceof ApiError)) throw error
}
/** A step that the phone sends again after a bad network is no mistake when it was done already. */
async function once(step: () => Promise<unknown>, isDone: () => Promise<boolean>) {
  try {
    await step()
  } catch (error) {
    if (!(error instanceof ApiError) || !(await isDone())) throw error
  }
}

async function cancel(id: string, by: 'customer' | 'partner' | 'admin', actorId: string, reason: string, keepFee = false) {
  const { freeCancelHours } = await getSettings()
  await move({
    id, to: 'cancelled', actor: by, actorId, reason,
    save: async (_tx, row) => ({ cancelReason: reason, refundPaise: farmCancelRefund({ ...row, heldPaise: heldOf(row) }, by, new Date(), freeCancelHours, keepFee) }),
  })
}
export async function cancelOwn(customerId: string, id: string, reason: string) {
  await find(id, { customerId })
  await cancel(id, 'customer', customerId, reason)
  return getVisit(customerId, id)
}
export async function cancelForPartner(actorId: string, providerId: string, id: string, reason: string) {
  await find(id, { providerId })
  await cancel(id, 'partner', actorId, reason)
  return getForPartner(providerId, id)
}
export async function cancelForAdmin(staffId: string, id: string, { reason, keepFee }: z.infer<typeof cancelForSchema>) {
  await find(id, null)
  await cancel(id, 'admin', staffId, reason, keepFee)
  await recordAudit(staffId, 'pet-care.farm-visit.cancel', 'order', id, { reason, keepFee })
  return getForAdmin(id)
}

/** The vet began and never ended it, so the money stays with nobody. The visit counts as done, and nothing goes back by itself. */
export async function endForAdmin(staffId: string, id: string, note: string) {
  const { endsAt } = await find(id, null)
  if (!endsAt || endsAt > new Date()) throw ApiError.conflict('The time of this visit is not over yet.', 'TOO_EARLY')
  // Notes from before now can still come from the phone of the vet, so it ends now and not earlier.
  await move({ id, to: 'completed', actor: 'admin', actorId: staffId, reason: note, save: async () => ({ completedAt: new Date() }) })
  await recordAudit(staffId, 'pet-care.farm-visit.end', 'order', id, { note })
  return getForAdmin(id)
}

/* ---------- Paying ---------- */

export const isVisit = async (tx: Tx, id: string) => (await tx.petFarmVisit.count({ where: { orderId: id } })) > 0

export async function visitDue(tx: Tx, id: string) {
  const due = dueOf(await tx.petFarmVisit.findUniqueOrThrow({ where: { orderId: id }, include: visitParts }))
  if (!due) throw ApiError.conflict('There is nothing to pay for this visit now.', 'NOTHING_TO_PAY')
  return due
}
/** False when it was cancelled or paid in cash meanwhile: the money then goes to the balance of the customer. */
export async function onVisitPaid(tx: Tx, id: string, amountPaise: number) {
  if (dueOf(await lock(tx, id)) !== amountPaise) return false
  await tx.petFarmVisit.update({ where: { orderId: id }, data: { paidOnlinePaise: { increment: amountPaise } } })
  return true
}
/** The vet took the whole price in cash. */
export async function takeCash(actorId: string, providerId: string, id: string, amountPaise: number) {
  await find(id, { providerId })
  await db.$transaction(async (tx) => {
    const row = await lock(tx, id)
    const due = statusOf(row) === 'confirmed' ? 0 : dueOf(row)
    if (!due) throw ApiError.conflict('There is nothing to pay for this visit now.', 'NOTHING_TO_PAY')
    if (due !== amountPaise) throw ApiError.validation({ amountPaise: `Exactly ₹${(due / 100).toFixed(2)} is still to pay.` })
    await tx.petFarmVisit.update({ where: { orderId: id }, data: { paidCashPaise: { increment: amountPaise } } })
  })
  await recordAudit(actorId, 'pet-care.farm-visit.cash', 'order', id, { amountPaise })
  return getForPartner(providerId, id)
}

/* ---------- The vet ---------- */

/**
 * The registration has to be valid on the day of the treatment, which can be sent days later. A new paper that our team still looks at
 * does not stop a visit: only an approved vet could accept it.
 */
async function mustBeRegistered(client: Tx, providerId: string, treatedAt: Date) {
  const provider = await client.petProvider.findFirst({
    where: {
      id: providerId, works: { has: 'livestock' }, registrationUntil: { gte: dateOf(today(treatedAt))! },
      OR: [{ approvalStatus: 'approved' }, { approvalStatus: 'pending', pausedAt: null }],
    },
  })
  if (!provider) throw new ApiError(403, 'Only a vet with a valid, checked registration can save a treatment. Send your new registration paper first.', 'NOT_REGISTERED')
  return provider
}

/** Confirmed visits, for the calendar of all work of this partner. */
export const busy = async (client: Tx, providerId: string, from: Date, to: Date) =>
  (await client.petFarmVisit.findMany({ where: { providerId, startsAt: { lt: to }, endsAt: { gt: from }, order: { status: { in: ['confirmed', 'checked_in', 'in_service'] } } } }))
    .map(({ startsAt, endsAt }) => ({ startsAt: startsAt!, endsAt: endsAt! }))

/** Accepts with an exact time. It has to fit the wish: the owner agreed to that day, not to another one. */
export async function confirm(actorId: string, providerId: string, id: string, at: string) {
  const { replyBy, wishDay } = await find(id, { providerId })
  const now = new Date()
  const startsAt = new Date(at)
  if (replyBy < now) throw ApiError.conflict('The time to answer is over.', 'TOO_LATE')
  if (startsAt <= now) throw ApiError.validation({ startsAt: 'This time is over.' })
  if (wishDay && today(startsAt) !== dayOf(wishDay)) throw ApiError.validation({ startsAt: 'Choose a time on the day the owner asked for. If you cannot come then, decline.' })
  if (!wishDay && startsAt > plusMinutes(now, DAY)) throw ApiError.validation({ startsAt: 'The owner asked for a visit as soon as possible. Choose a time within 24 hours.' })
  if (!(await db.petProvider.count({ where: { AND: [{ id: providerId, works: { has: 'livestock' } }, visible()] } }))) {
    throw ApiError.conflict('You can take visits again once our team has approved you.', 'NOT_APPROVED')
  }
  await move({
    id, to: 'confirmed', actor: 'partner', actorId,
    save: async (tx, { minutes }) => {
      const endsAt = plusMinutes(startsAt, minutes)
      // As for a clinic visit, so that both are never at the same time.
      await tx.$queryRaw`SELECT id FROM pet_providers WHERE id = ${providerId}::uuid FOR UPDATE`
      const { capacity } = await tx.petProvider.findUniqueOrThrow({ where: { id: providerId } })
      const bookings = await tx.petBooking.findMany({
        where: { providerId, startsAt: { lt: endsAt }, endsAt: { gt: startsAt }, order: { status: { in: [...holdsSlot] } } }, select: { startsAt: true, endsAt: true },
      })
      const others = (await Promise.all(features.map((feature) => feature.busy?.(tx, providerId, startsAt, endsAt) ?? []))).flat()
      if (mostAtOnce([...bookings, ...others], startsAt, endsAt) >= capacity) throw ApiError.conflict('You have other work at this time. Choose another time.', 'NOT_FREE')
      return { startsAt, endsAt, confirmedAt: new Date() }
    },
  })
  return getForPartner(providerId, id)
}

export async function decline(actorId: string, providerId: string, id: string, reason: string) {
  await find(id, { providerId })
  await move({ id, to: 'declined', actor: 'partner', actorId, reason, save: async () => ({ cancelReason: reason }) })
  return getForPartner(providerId, id)
}

/** The vet is at the farm. Works without a place, and can be sent hours later. */
export async function arrive(actorId: string, providerId: string, id: string, { at, location }: z.infer<typeof arriveFarmSchema>) {
  const isHere = async () => (await find(id, { providerId })).checkedInAt !== null
  if (!(await isHere())) {
    await once(() => move({
      id, to: 'checked_in', actor: 'partner', actorId,
      save: async (_tx, { confirmedAt, startsAt }) => {
        const checkedInAt = between(at, confirmedAt!, new Date())
        if (isTooEarly(startsAt!, checkedInAt)) throw ApiError.conflict(`You can start from ${EARLY_MINUTES} minutes before the agreed time.`, 'TOO_EARLY')
        return { checkedInAt, ...(location ? { checkInLatitude: location.latitude, checkInLongitude: location.longitude } : {}) }
      },
    }), isHere)
  }
  return getForPartner(providerId, id)
}

export async function refuse(actorId: string, providerId: string, id: string, { reason, note }: z.infer<typeof refuseFarmSchema>) {
  await find(id, { providerId })
  await move({
    id, to: 'refused', actor: 'partner', actorId, reason,
    save: async (_tx, row) => ({
      refusalReason: reason, cancelReason: note, refundPaise: reason === 'not_safe' ? madeTheWayRefund({ ...row, heldPaise: heldOf(row) }) : heldOf(row),
    }),
  })
  return getForPartner(providerId, id)
}

/** The vet came, and nobody was there. */
export async function noShow(actorId: string, providerId: string, id: string) {
  const { startsAt } = await find(id, { providerId })
  if (startsAt && startsAt > new Date()) throw ApiError.conflict('The time of this visit has not come yet.', 'TOO_EARLY')
  await move({ id, to: 'no_show', actor: 'partner', actorId, save: async (_tx, row) => ({ refundPaise: madeTheWayRefund({ ...row, heldPaise: heldOf(row) }) }) })
  return getForPartner(providerId, id)
}

/** The first treatment, or the end, starts the care. The vet needs no button for it. */
const beginCare = (actorId: string, id: string) => move({ id, to: 'in_service', actor: 'partner', actorId }).catch(ignoreConflict)

/** Saves one treatment. The phone may send the same note again: it answers with the first one and never makes a second. */
export async function addNote(actorId: string, providerId: string, id: string, input: TreatmentInput): Promise<TreatmentDto> {
  const { clientId, animal, medicine } = input
  const visit = await find(id, { providerId })
  const sent = visit.notes.find((note) => note.clientId === clientId)
  if (sent) return noteDto(sent)
  await mustBeRegistered(db, providerId, between(input.madeAt, visit.checkedInAt ?? new Date(), new Date()))
  if (statusOf(visit) === 'checked_in') await beginCare(actorId, id)
  const key = { visitId_clientId: { visitId: id, clientId } }
  await db.$transaction(async (tx) => {
    const row = await lock(tx, id)
    if (row.notes.some((note) => note.clientId === clientId)) return
    const { checkedInAt, completedAt } = row
    if (!holdsSlot.includes(statusOf(row)) && !completedAt) throw ApiError.conflict('This visit has ended without a treatment.', 'VISIT_ENDED')
    if (!checkedInAt || !['in_service', 'completed'].includes(statusOf(row))) throw ApiError.conflict('Check in at the farm first.', 'NOT_CHECKED_IN')
    const now = new Date()
    const madeAt = between(input.madeAt, checkedInAt, now)
    if (completedAt && (madeAt > completedAt || now > plusMinutes(completedAt, LATE_NOTE_DAYS * DAY))) {
      throw ApiError.conflict('This visit has ended. Notes from before its end can be sent for 7 days.', 'TOO_LATE')
    }
    if (row.notes.length >= MAX_NOTES) throw ApiError.conflict('This visit has too many notes.', 'TOO_MANY_NOTES')
    const { vetName, registrationNumber } = await mustBeRegistered(tx, providerId, madeAt)
    const { milkUntil, meatUntil } = waitingUntil(medicine, madeAt)
    await tx.petFarmNote.createMany({
      data: [{
        visitId: id, clientId, animal, finding: sealed(input.finding), treatment: sealed(input.treatment), medicine: sealed(medicine?.name ?? ''), dose: sealed(medicine?.dose ?? ''),
        courseDays: medicine?.courseDays ?? 1, milkDays: medicine ? (medicine.waiting?.milkDays ?? 0) : null, meatDays: medicine ? (medicine.waiting?.meatDays ?? 0) : null,
        milkUntil: dateOf(milkUntil), meatUntil: dateOf(meatUntil), vetName, registrationNumber, madeAt,
      }],
      skipDuplicates: true,
    })
  })
  return noteDto(await db.petFarmNote.findUniqueOrThrow({ where: key }))
}

/** Ends the visit. Like a treatment, the advice needs a valid registration. */
export async function finish(actorId: string, providerId: string, id: string, { at, advice, followUpOn }: FinishFarm) {
  const isDone = async () => statusOf(await find(id, { providerId })) === 'completed'
  if (await isDone()) return getForPartner(providerId, id)
  const visit = await find(id, { providerId })
  if (advice.trim()) await mustBeRegistered(db, providerId, between(at, visit.checkedInAt ?? new Date(), new Date()))
  if (statusOf(visit) === 'checked_in') await beginCare(actorId, id)
  await once(() => move({
    id, to: 'completed', actor: 'partner', actorId,
    save: async (tx, { checkedInAt }) => {
      const completedAt = between(at, checkedInAt!, new Date())
      if (advice.trim()) await mustBeRegistered(tx, providerId, completedAt)
      if (followUpOn && followUpOn < today(completedAt)) throw ApiError.validation({ followUpOn: 'This day is over.' })
      return { completedAt, advice: sealed(advice), followUpOn: dateOf(followUpOn) }
    },
  }), isDone)
  return getForPartner(providerId, id)
}

/* ---------- For the first pages ---------- */

const words: Record<BookingState, { customer: string; partner: string; tone: Going['tone'] }> = {
  requested: { customer: 'Waiting for an answer', partner: 'New', tone: 'live' },
  confirmed: { customer: 'Confirmed', partner: 'Confirmed', tone: 'live' },
  checked_in: { customer: 'The vet is there', partner: 'At the farm', tone: 'live' },
  in_service: { customer: 'Being treated', partner: 'At the farm', tone: 'live' },
  completed: { customer: 'Finished', partner: 'Finished', tone: 'done' },
  declined: { customer: 'Not possible', partner: 'Declined', tone: 'off' },
  refused: { customer: 'Not treated', partner: 'Not treated', tone: 'off' },
  no_show: { customer: 'Nobody was there', partner: 'Nobody was there', tone: 'off' },
  cancelled: { customer: 'Cancelled', partner: 'Cancelled', tone: 'off' },
}
const rupees = (paise: number) => `₹${(paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2, minimumFractionDigits: paise % 100 ? 2 : 0 })}`
const dayWords = (at: Date) => at.toLocaleDateString('en-IN', { dateStyle: 'medium', timeZone: 'UTC' })
const whenOf = ({ startsAt, wishDay, wishPart }: Pick<VisitRow, 'startsAt' | 'wishDay' | 'wishPart'>) => (startsAt ? clock(startsAt) : wishDay ? `${dayWords(wishDay)}, ${wishPart}` : 'as soon as possible')

export async function going(customerId: string): Promise<Going[]> {
  const rows = await db.petFarmVisit.findMany({ where: { order: { customerId } }, include: { order: true, provider: true }, orderBy: { createdAt: 'desc' }, take: 100 })
  const yesterday = plusMinutes(new Date(), -DAY)
  return rows.map((row, index) => {
    const status = statusOf(row)
    const duePaise = dueOf(row)
    // Nobody tells the owner on the phone, so the first page says it until a newer request is there.
    const needsOther = status === 'declined' && index === 0 && row.updatedAt > yesterday
    return {
      feature: 'livestock', id: row.orderId, title: `${farmServiceNames[row.kind as FarmServiceDto['kind']]} for ${herdWords(row)}`, line: `${row.provider.name} · ${whenOf(row)}`,
      label: words[status].customer, tone: words[status].tone, at: (row.startsAt ?? row.createdAt).toISOString(),
      isCurrent: holdsSlot.includes(status) || duePaise > 0 || needsOther, ask: needsOther ? 'Ask another vet' : duePaise > 0 ? `${rupees(duePaise)} to pay` : '',
    }
  })
}

export async function work(providerId: string): Promise<PartnerItem[]> {
  const rows = await db.petFarmVisit.findMany({ where: { providerId, order: { status: { in: [...holdsSlot] } } }, include: { order: true }, orderBy: { createdAt: 'asc' }, take: 100 })
  const day = today()
  return rows.map((row) => {
    const status = statusOf(row)
    const isNew = status === 'requested'
    return {
      feature: 'livestock', id: row.orderId, title: `${isNew && row.isUrgent ? 'Urgent: ' : ''}${herdWords(row)}`, line: `${isNew ? (row.address as Address).city : row.farmName} · ${whenOf(row)}`,
      label: words[status].partner, tone: isNew ? (row.isUrgent ? 'danger' : 'warning') : 'info', at: (row.startsAt ?? row.createdAt).toISOString(),
      needsAnswer: isNew, isToday: !isNew && today(row.startsAt!) <= day,
    }
  })
}

export async function alerts(): Promise<Alert[]> {
  const now = new Date()
  const alert = (title: string, helper: string, value: number): Alert => ({ feature: 'livestock', title, helper, value, page: 'livestock', isUrgent: value > 0 })
  const [urgent, outbreaks, missed, open] = await Promise.all([
    db.petFarmVisit.count({ where: { isUrgent: true, createdAt: { gte: plusMinutes(now, -2 * DAY) }, OR: [{ order: { status: 'requested' } }, { isUnanswered: true }] } }),
    db.petFarmVisit.count({ where: { isOutbreak: true, outbreakHandledAt: null } }),
    db.petFarmVisit.count({ where: { endsAt: { lt: plusMinutes(now, -DAY / 8) }, order: { status: 'confirmed' } } }),
    db.petFarmVisit.count({ where: { endsAt: { lt: plusMinutes(now, -DAY) }, order: { status: { in: ['checked_in', 'in_service'] } } } }),
  ])
  return [
    alert('Urgent farm visits without an answer', 'Waiting now, or nobody answered in the last 2 days', urgent),
    alert('Outbreak reports', 'Several animals died or fell ill. Call the owner', outbreaks),
    alert('Farm visits that did not start', 'The time is over and the vet did not check in', missed),
    alert('Farm visits that never ended', 'Over for more than a day. Call the vet, then end or cancel the visit', open),
  ]
}

export async function about(orderId: string) {
  const row = await db.petFarmVisit.findUnique({ where: { orderId }, include: { order: true } })
  return row && { providerId: row.providerId, customerId: row.order.customerId, customerName: row.customerName, status: row.order.status }
}

export const earned = (client: Tx, providerId?: string) =>
  client.petFarmVisit.findMany({
    where: { order: { status: { in: ['completed', 'refused', 'no_show', 'cancelled'] } }, ...(providerId ? { providerId } : {}) },
    select: { providerId: true, paidOnlinePaise: true, paidCashPaise: true, refundPaise: true, commissionBps: true },
  })

/** Runs in the worker. A request without an answer is declined, and the owner can ask another vet. */
export async function keepLimits() {
  const late = await db.petFarmVisit.findMany({ where: { replyBy: { lte: new Date() }, order: { status: 'requested' } }, select: { orderId: true }, take: 100 })
  const reason = 'The vet did not answer in time.'
  for (const { orderId } of late) await move({ id: orderId, to: 'declined', actor: 'system', reason, save: async () => ({ cancelReason: reason, isUnanswered: true }) }).catch(ignoreConflict)
}
