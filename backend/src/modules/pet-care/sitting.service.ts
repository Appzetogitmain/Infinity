import { randomInt } from 'node:crypto'
import type { cancelForSchema } from '@contracts/pet-care/admin'
import type { AccessInput, EndSitting, RequestSitting, SittingDto, SittingState } from '@contracts/pet-care/sitting'
import type { z } from 'zod'
import { db } from '@/config/database'
import { logger } from '@/config/logger'
import { recordAudit } from '@/core/audit/audit'
import { metersBetween } from '@/core/location/geo'
import { changeOrderStatus, createOrder } from '@/core/orders/orders.service'
import { lockWallet, postEntry } from '@/core/payments/wallet'
import type { Account, Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { addDays, plusMinutes, today } from './days'
import { stepNotice } from './notices'
import { stayFlow as flow, type Actor } from './pet-care.flow'
import { sealed } from './pets.service'
import { visible } from './providers.service'
import { getSettings } from './settings.service'
import { ensureFree, timesFor } from './sitting.offers'
import { closeSitting, tellSitting } from './sitting.push'
import { comingVisits, lostVisits, nextSittingStates, paidForVisits, sittingDue, visitPrice } from './sitting.rules'
import { isOver, sittingDtos, sittingParts, sittingStatus, type Reader, type SittingRow } from './sitting.view'

/** A sitting from the request to the key being back: asking, paying, cancelling and ending. The visits are in sitting.visits.ts. */

const module = 'pet-care'
const HOUR = 60
/** A sitter needs time to answer and to come. */
const LEAD_MINUTES = 120
const AHEAD_DAYS = 365
/** Nobody closed the sitting after the last visit, and nobody confirmed the end. */
const CLOSE_HOURS = 24
const CONFIRM_HOURS = 48
export type Tx = Prisma.TransactionClient
export const newCode = () => String(randomInt(10_000)).padStart(4, '0')
const earlier = (a: Date, b: Date) => (a < b ? a : b)

/* ---------- Finding one ---------- */

export type Whose = { customerId: string } | { providerId: string } | null
/** A sitter who was replaced still finds it, for the key and the earnings. */
const mine = (whose: Whose): Prisma.PetSittingWhereInput =>
  !whose ? {} : 'customerId' in whose ? { order: { customerId: whose.customerId } } : { sitterIds: { has: whose.providerId } }
const readerOf = (whose: Whose): Reader => (!whose ? 'admin' : 'customerId' in whose ? 'customer' : { providerId: whose.providerId })

/** Someone else's sitting is "not found". */
export async function find(id: string, whose: Whose) {
  const row = await db.petSitting.findFirst({ where: { orderId: id, ...mine(whose) }, include: sittingParts })
  if (!row) throw ApiError.notFound('Sitting')
  return row
}
/** Asked again under the lock: the owner may have said yes to another sitter at this moment. */
export const stillMine = (row: SittingRow, providerId: string) => {
  if (row.providerId !== providerId) throw ApiError.conflict('Another sitter has taken over this sitting.', 'REPLACED')
}
/** Only the sitter who comes now. One who was replaced can change nothing any more. */
export async function findOwn(id: string, providerId: string) {
  const row = await find(id, { providerId })
  stillMine(row, providerId)
  return row
}
export const read = async (id: string, whose: Whose) => (await sittingDtos([await find(id, whose)], readerOf(whose)))[0]!
export const getSitting = (customerId: string, id: string) => read(id, { customerId })
export const getForPartner = (providerId: string, id: string) => read(id, { providerId })

async function many(whose: Whose, status?: SittingState) {
  const base = mine(whose)
  const where = status ? { ...base, order: { ...(base.order as object), status } } : base
  return sittingDtos(await db.petSitting.findMany({ where, include: sittingParts, orderBy: { createdAt: 'desc' }, take: 200 }), readerOf(whose))
}
export const listSittings = (customerId: string) => many({ customerId })
export const listForPartner = (providerId: string, status?: SittingState) => many({ providerId }, status)
export const listForAdmin = (status?: SittingState) => many(null, status)

/* ---------- Asking ---------- */

export async function request(customer: Account, input: RequestSitting, idempotencyKey: string): Promise<SittingDto> {
  const customerId = customer.id
  const before = await db.order.findUnique({ where: { customerId_idempotencyKey: { customerId, idempotencyKey } } })
  if (before) return getSitting(customerId, before.id)

  const service = await db.petSittingService.findFirst({ where: { id: input.serviceId, isActive: true } })
  const [sitter, pets, { sitting: settings }] = await Promise.all([
    db.petProvider.findFirst({ where: { AND: [{ id: service?.providerId ?? input.serviceId, works: { has: 'sitting' } }, visible()] } }),
    db.petProfile.findMany({ where: { id: { in: input.petIds }, ownerId: customerId, isArchived: false } }), getSettings(),
  ])
  if (!service || !sitter) throw ApiError.notFound('Sitter')
  if (pets.length !== input.petIds.length) throw ApiError.notFound('Pet')
  if (!sitter.isAccepting) throw ApiError.conflict('This sitter takes no new sittings right now.', 'NOT_ACCEPTING')
  const other = pets.find(({ species }) => !service.species.includes(species) || !sitter.species.includes(species))
  if (other) throw ApiError.validation({ petIds: `This sitter does not take care of an animal like ${other.name}.` })
  if (pets.length > service.maxPets) throw ApiError.validation({ petIds: `This sitter takes care of at most ${service.maxPets}.` })
  const { address, access, emergency, backup } = input
  if (metersBetween(sitter, address.location) > sitter.homeRadiusKm * 1000) throw ApiError.validation({ address: 'This sitter does not come as far as this address.' })
  const times = timesFor(service, input)
  const [startsAt, endsAt] = [times[0]!.startsAt, times.at(-1)!.endsAt]
  if (startsAt < plusMinutes(new Date(), LEAD_MINUTES)) throw ApiError.validation({ days: 'The first visit is at least 2 hours from now.' })
  if (today(endsAt) > addDays(today(), AHEAD_DAYS)) throw ApiError.validation({ days: `Choose days in the next ${AHEAD_DAYS} days.` })
  const visitPaise = visitPrice(service, pets.length)
  const totalPaise = visitPaise * times.length
  if (totalPaise !== input.expectedTotalPaise) throw ApiError.conflict('The price has changed. Please check it again.', 'PRICE_CHANGED')

  const order = await createOrder({
    module, flow, customerId, totalPaise, idempotencyKey,
    alsoSave: async (tx, { id }) => {
      await ensureFree(tx, sitter.id, times)
      await tx.petSitting.create({
        data: {
          orderId: id, providerId: sitter.id, sitterIds: [sitter.id], serviceId: service.id, kind: service.kind, serviceName: service.name, minutes: service.kind === 'visit' ? service.minutes : null,
          customerName: customer.name, customerPhone: customer.phone, address, ...address.location, startsAt, endsAt,
          routine: input.routine, food: input.food, medicine: sealed(input.medicine), houseRules: input.houseRules, rooms: input.rooms, tasks: input.tasks,
          backupName: backup.name, backupPhone: backup.phone, vetName: emergency.vetName, vetPhone: emergency.vetPhone, vetLimitPaise: emergency.limitPaise,
          accessMethod: access.method, accessSecret: sealed(access.secret), startCode: newCode(),
          replyBy: earlier(plusMinutes(new Date(), settings.replyHours * HOUR), startsAt), visitPaise, visitCount: times.length,
        },
      })
      await tx.petSittingPet.createMany({ data: pets.map(({ id: petId }) => ({ orderId: id, petId })) })
      await tx.petSittingVisit.createMany({ data: times.map((time) => ({ ...time, orderId: id, providerId: sitter.id, commissionBps: sitter.commissionBps, photos: [] })) })
    },
  })
  void tellSitting(order.id)
  return getSitting(customerId, order.id)
}

/** A new code counts at once, also for a visit that is near. */
export async function saveAccess(customerId: string, id: string, { method, secret }: AccessInput) {
  await find(id, { customerId })
  await db.$transaction(async (tx) => {
    const status = sittingStatus(await lock(tx, id))
    if (isOver(status) || status === 'ready_for_pickup') throw ApiError.conflict('This sitting is over.', 'TOO_LATE')
    await tx.petSitting.update({ where: { orderId: id }, data: { accessMethod: method, accessSecret: sealed(secret) } })
  })
  await recordAudit(customerId, 'pet-care.sitting.access-change', 'pet_sitting', id, { method })
  return getSitting(customerId, id)
}

/* ---------- Changing the status ---------- */

/** A payment, a visit and a cancellation at the same moment wait for each other. */
export async function lock(tx: Tx, id: string) {
  await tx.$queryRaw`SELECT order_id FROM pet_sittings WHERE order_id = ${id}::uuid FOR UPDATE`
  return tx.petSitting.findUniqueOrThrow({ where: { orderId: id }, include: sittingParts })
}

type Move = { id: string; to: SittingState; actor: Actor; actorId?: string; reason?: string; save?: (tx: Tx, row: SittingRow) => Promise<Prisma.PetSittingUncheckedUpdateInput> }
/** Changes the status when this person may do so, together with what belongs to it. In `save` the status is already the new one. */
export async function move({ id, to, actor, actorId, reason, save }: Move) {
  const notice = stepNotice('sitting', { id, to, actor })
  await changeOrderStatus({
    module, flow, id, to, ...(actorId ? { actorId } : {}), ...(reason ? { reason } : {}),
    alsoSave: async (tx, before) => {
      if (!nextSittingStates(actor, before.status as SittingState).includes(to)) throw ApiError.conflict('This cannot be done now.', 'INVALID_TRANSITION')
      // First the wallet, as a payment out of it does. Otherwise the two could wait for each other.
      await lockWallet(tx, before.customerId)
      const data = (await save?.(tx, await lock(tx, id))) ?? {}
      const refundPaise = (data.refundPaise as number | undefined) ?? 0
      if (refundPaise) await postEntry(tx, { accountId: before.customerId, amountPaise: refundPaise, kind: 'refund', reference: `pet-refund:${id}` })
      const after = await tx.petSitting.update({ where: { orderId: id }, data, include: { claims: true, visits: true } })
      notice.saved(before, { payBy: after.payBy, isDue: sittingDue(after, to) > 0, isRefunded: refundPaise > 0 })
    },
  })
  notice.send()
}
/** Someone else did it at this very moment. */
export const ignoreConflict = (error: unknown) => {
  if (!(error instanceof ApiError)) throw error
}
export const mustBe = (row: SittingRow, ...allowed: SittingState[]) => {
  if (!allowed.includes(sittingStatus(row))) throw ApiError.conflict('This cannot be done now.', 'INVALID_TRANSITION')
}
/** After the first visit the care goes on until the last one. */
export async function startCare(actorId: string | undefined, row: SittingRow) {
  if (sittingStatus(row) === 'checked_in') await move({ id: row.orderId, to: 'in_care', actor: 'partner', ...(actorId ? { actorId } : {}) }).catch(ignoreConflict)
}

/**
 * No visit comes after this. Every visit that did not take place goes back, except those the owner loses by cancelling late.
 * It is written once: a sitting is either cancelled or ended.
 */
async function wrapUp(tx: Tx, row: SittingRow, { lost = 0, countsOpen = false }: { lost?: number; countsOpen?: boolean } = {}) {
  const now = new Date()
  const goingOn = row.visits.filter(({ state }) => state === 'going_on')
  if (goingOn.length && !countsOpen) throw ApiError.conflict('A visit is going on. It has to be finished first.', 'VISIT_GOING_ON')
  const paidPaise = paidForVisits(row)
  const coming = comingVisits(row.visits, now)
  const kept = paidPaise ? coming.slice(0, lost) : []
  const mark = (visits: readonly { id: string }[], state: string) =>
    visits.length ? tx.petSittingVisit.updateMany({ where: { id: { in: visits.map(({ id }) => id) } }, data: { state } }) : undefined
  await mark(row.visits.filter((visit) => visit.state === 'planned' && !coming.includes(visit)), 'missed')
  await mark(kept, 'kept')
  await mark(coming.filter((visit) => !kept.includes(visit)), 'off')
  await mark(goingOn, 'done')
  await tx.petSittingReplacement.updateMany({ where: { orderId: row.orderId, status: { in: ['asked', 'agreed'] } }, data: { status: 'closed' } })
  const earned = row.visits.filter(({ state }) => state === 'done').length + goingOn.length + kept.length
  return { endedAt: now, refundPaise: Math.max(0, paidPaise - earned * row.visitPaise) }
}

type Cancel = { by: 'customer' | 'partner' | 'admin'; actorId: string; providerId?: string; reason: string; keepFee?: boolean }
const lostBy = async (row: SittingRow) => {
  const { freeCancelDays: freeDays, lateMinutes } = (await getSettings()).sitting
  return lostVisits({ visits: row.visits, isStopped: row.stoppedAt !== null, freeDays, lateMinutes })
}
async function cancel(id: string, { by, actorId, providerId, reason, keepFee = false }: Cancel) {
  await move({
    id, to: 'cancelled', actor: by, actorId, reason,
    save: async (tx, row) => {
      if (providerId) stillMine(row, providerId)
      // Counts on the record of a sitter who had said yes. `payBy` was set by accepting.
      if (by === 'partner' && row.payBy) await tx.petProvider.update({ where: { id: row.providerId }, data: { stayCancels: { increment: 1 } } })
      return { ...(await wrapUp(tx, row, { lost: by === 'customer' ? await lostBy(row) : by === 'admin' && keepFee ? 1 : 0 })), cancelReason: reason }
    },
  })
  void closeSitting(id)
}
export async function cancelOwn(customerId: string, id: string, reason: string) {
  await find(id, { customerId })
  await cancel(id, { by: 'customer', actorId: customerId, reason })
  return getSitting(customerId, id)
}
export async function cancelForPartner(actorId: string, providerId: string, id: string, reason: string) {
  await findOwn(id, providerId)
  await cancel(id, { by: 'partner', actorId, providerId, reason })
  return getForPartner(providerId, id)
}
export async function cancelForAdmin(staffId: string, id: string, { reason, keepFee }: z.infer<typeof cancelForSchema>) {
  await find(id, null)
  await cancel(id, { by: 'admin', actorId: staffId, reason, keepFee })
  await recordAudit(staffId, 'pet-care.sitting.cancel', 'order', id, { reason, keepFee })
  return read(id, null)
}

export async function accept(actorId: string, providerId: string, id: string) {
  const { replyBy, startsAt } = await findOwn(id, providerId)
  if (replyBy < new Date()) throw ApiError.conflict('The time to answer is over.', 'TOO_LATE')
  if (!(await db.petProvider.count({ where: { AND: [{ id: providerId }, visible()] } }))) {
    throw ApiError.conflict('You can take sittings again once our team has approved you.', 'NOT_APPROVED')
  }
  const { payHours } = (await getSettings()).sitting
  await move({ id, to: 'accepted', actor: 'partner', actorId, save: async () => ({ payBy: earlier(plusMinutes(new Date(), payHours * HOUR), startsAt) }) })
  void closeSitting(id)
  return getForPartner(providerId, id)
}
export async function decline(actorId: string, providerId: string, id: string, reason: string) {
  await findOwn(id, providerId)
  await move({ id, to: 'declined', actor: 'partner', actorId, reason, save: async (tx, row) => ({ ...(await wrapUp(tx, row)), cancelReason: reason }) })
  void closeSitting(id)
  return getForPartner(providerId, id)
}

/* ---------- Paying ---------- */

export const isSitting = async (tx: Tx, id: string) => (await tx.petSitting.count({ where: { orderId: id } })) > 0

export async function due(tx: Tx, id: string) {
  const row = await tx.petSitting.findUniqueOrThrow({ where: { orderId: id }, include: sittingParts })
  const duePaise = sittingDue(row, sittingStatus(row))
  if (!duePaise) throw ApiError.conflict('There is nothing to pay for this sitting now.', 'NOTHING_TO_PAY')
  return duePaise
}
/** False when the bill changed meanwhile: the money then goes to the balance of the customer. */
export async function onPaid(tx: Tx, id: string, amountPaise: number) {
  const row = await lock(tx, id)
  const status = sittingStatus(row)
  if (!amountPaise || sittingDue(row, status) !== amountPaise) return false
  await tx.petSitting.update({ where: { orderId: id }, data: { paidOnlinePaise: { increment: amountPaise } } })
  if (status !== 'accepted') await tx.petSittingClaim.updateMany({ where: { orderId: id, kind: 'vet', status: 'agreed' }, data: { status: 'paid' } })
  // As for a stay: the job for time limits does this when the server stops before.
  else setTimeout(() => void settlePaid(id).catch((error: unknown) => logger.error({ error }, 'A paid sitting waits for the worker')), 500)
  return true
}
/** The first payment confirms the sitting. */
export async function settlePaid(id: string) {
  const row = await db.petSitting.findUnique({ where: { orderId: id }, include: { order: true } })
  if (row && sittingStatus(row) === 'accepted' && row.paidOnlinePaise) await move({ id, to: 'confirmed', actor: 'system' }).catch(ignoreConflict)
}

/* ---------- The end ---------- */

/** The sitter had the last visit. */
export async function ready(actorId: string, providerId: string, id: string, report: string) {
  const row = await findOwn(id, providerId)
  mustBe(row, 'checked_in', 'in_care', 'emergency')
  await startCare(actorId, row)
  await move({
    id, to: 'ready_for_pickup', actor: 'partner', actorId,
    save: async (tx, now) => {
      stillMine(now, providerId)
      if (comingVisits(now.visits).length) throw ApiError.conflict('There are still visits to come. If you cannot do them, find another sitter.', 'VISITS_LEFT')
      return { ...(await wrapUp(tx, now)), report }
    },
  })
  return getForPartner(providerId, id)
}

/** The owner needs no more visits, or no other sitter was found. The rest is as for a cancellation. */
export async function endOwn(customerId: string, id: string, reason: string) {
  await find(id, { customerId })
  await move({
    id, to: 'ready_for_pickup', actor: 'customer', actorId: customerId, reason,
    save: async (tx, row) => {
      if (!comingVisits(row.visits).length) throw ApiError.conflict('No visit is left. The sitter closes the sitting.', 'NO_VISITS')
      return { ...(await wrapUp(tx, row, { lost: await lostBy(row) })), cancelReason: reason }
    },
  })
  return getSitting(customerId, id)
}

/** With a key out nothing is completed: either it is back now, or our team looks for it. */
async function keyIsBack(tx: Tx, row: SittingRow, isKeyBack: boolean) {
  if (!row.isKeyOut) return {}
  if (!isKeyBack) throw ApiError.conflict('The key of the home is not back yet.', 'KEY_OUT')
  const now = new Date()
  for (const { id, returnedAt } of row.keys.filter(({ returnConfirmedAt }) => !returnConfirmedAt)) {
    await tx.petSittingKey.update({ where: { id }, data: { returnedAt: returnedAt ?? now, returnConfirmedAt: now } })
  }
  return { isKeyOut: false }
}

/** Everything at home is fine. */
export async function confirmEnd(customerId: string, id: string, isKeyBack: boolean) {
  await find(id, { customerId })
  await move({ id, to: 'completed', actor: 'customer', actorId: customerId, save: (tx, row) => keyIsBack(tx, row, isKeyBack) })
  return getSitting(customerId, id)
}

/** Our team ends a sitting that the two cannot end themselves. A visit that was begun counts as done. */
export async function endForAdmin(staffId: string, id: string, { note, isKeyBack }: EndSitting) {
  const row = await find(id, null)
  mustBe(row, 'checked_in', 'in_care', 'emergency', 'ready_for_pickup')
  if (row.isKeyOut && !isKeyBack) throw ApiError.conflict('The key of the home is not back yet.', 'KEY_OUT')
  const by = { id, actor: 'admin', actorId: staffId, reason: note } as const
  if (sittingStatus(row) === 'checked_in') await move({ ...by, to: 'in_care' })
  if (sittingStatus(row) !== 'ready_for_pickup') await move({ ...by, to: 'ready_for_pickup', save: (tx, now) => wrapUp(tx, now, { countsOpen: true }) })
  await move({ ...by, to: 'completed', save: (tx, now) => keyIsBack(tx, now, isKeyBack) })
  await recordAudit(staffId, 'pet-care.sitting.end', 'order', id, { note, isKeyBack })
  return read(id, null)
}

/* ---------- Emergency ---------- */

/** Our team sees it at once, as an incident. */
export async function emergency(actorId: string, providerId: string, id: string, note: string) {
  const row = await findOwn(id, providerId)
  mustBe(row, 'checked_in', 'in_care')
  await startCare(actorId, row)
  await move({
    id, to: 'emergency', actor: 'partner', actorId, reason: note,
    save: async (tx, now) => {
      stillMine(now, providerId)
      await tx.petIncident.create({ data: { orderId: id, providerId, accountId: actorId, kind: 'injury', note } })
      return {}
    },
  })
  return getForPartner(providerId, id)
}
export async function emergencyOver(actorId: string, providerId: string, id: string) {
  mustBe(await findOwn(id, providerId), 'emergency')
  await move({ id, to: 'in_care', actor: 'partner', actorId })
  return getForPartner(providerId, id)
}
export async function emergencyOverForAdmin(staffId: string, id: string) {
  mustBe(await find(id, null), 'emergency')
  await move({ id, to: 'in_care', actor: 'admin', actorId: staffId })
  await recordAudit(staffId, 'pet-care.sitting.emergency-over', 'order', id)
  return read(id, null)
}

/* ---------- Time limits ---------- */

/** Runs in the worker. A key that is out or a visit without a report is not ended here: our team is told instead. */
export async function keepSittingLimits() {
  const now = new Date()
  const some = (where: Prisma.PetSittingWhereInput) => db.petSitting.findMany({ where, include: sittingParts, orderBy: { endsAt: 'asc' }, take: 100 })
  const system = { actor: 'system' } as const

  const unanswered = 'The sitter did not answer in time.'
  for (const { orderId: id } of await some({ replyBy: { lte: now }, order: { status: 'requested' } })) {
    await move({ ...system, id, to: 'declined', reason: unanswered, save: async (tx, row) => ({ ...(await wrapUp(tx, row)), cancelReason: unanswered }) }).catch(ignoreConflict)
    void closeSitting(id)
  }

  // Paid, but the server stopped before it was confirmed.
  for (const { orderId } of await some({ paidOnlinePaise: { gt: 0 }, order: { status: 'accepted' } })) await settlePaid(orderId)
  const unpaid = 'It was not paid in time.'
  for (const { orderId: id } of await some({ payBy: { lte: now }, paidOnlinePaise: 0, order: { status: 'accepted' } })) {
    await move({
      ...system, id, to: 'cancelled', reason: unpaid,
      save: async (tx, row) => {
        if (row.paidOnlinePaise) throw ApiError.conflict('It was just paid.', 'JUST_PAID')
        return { ...(await wrapUp(tx, row)), cancelReason: unpaid }
      },
    }).catch(ignoreConflict)
  }

  await db.petSittingVisit.updateMany({ where: { state: 'planned', endsAt: { lte: now }, sitting: { endedAt: null, paidOnlinePaise: { gt: 0 } } }, data: { state: 'missed' } })
  const nobodyCame = 'No visit took place.'
  for (const { orderId: id } of await some({ endsAt: { lte: now }, order: { status: 'confirmed' } })) {
    await move({
      ...system, id, to: 'cancelled', reason: nobodyCame,
      save: async (tx, row) => {
        if (!row.visits.some(({ noEntryAt }) => noEntryAt)) await tx.petProvider.update({ where: { id: row.providerId }, data: { stayCancels: { increment: 1 } } })
        return { ...(await wrapUp(tx, row)), cancelReason: nobodyCame }
      },
    }).catch(ignoreConflict)
  }

  for (const row of await some({ endsAt: { lte: plusMinutes(now, -CLOSE_HOURS * HOUR) }, order: { status: { in: ['checked_in', 'in_care'] } } })) {
    if (row.visits.some(({ state }) => state === 'going_on')) continue
    await startCare(undefined, row)
    await move({ ...system, id: row.orderId, to: 'ready_for_pickup', reason: 'The sitter did not close it.', save: (tx, fresh) => wrapUp(tx, fresh) }).catch(ignoreConflict)
  }
  for (const { orderId: id } of await some({ endedAt: { lte: plusMinutes(now, -CONFIRM_HOURS * HOUR) }, isKeyOut: false, order: { status: 'ready_for_pickup' } })) {
    await move({ ...system, id, to: 'completed', reason: 'The owner did not answer for 2 days.', save: (tx, row) => keyIsBack(tx, row, false) }).catch(ignoreConflict)
  }
  await db.petSittingReplacement.updateMany({ where: { status: { in: ['asked', 'agreed'] }, endsAt: { lte: now } }, data: { status: 'closed' } })
}

