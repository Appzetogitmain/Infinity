import type { BookingState } from '@contracts/pet-care'
import type { BuyPack, PackChoice, PackDto, PackEntryKind, PackOffer, PackOfferInput, PackState } from '@contracts/pet-care/packs'
import { db } from '@/config/database'
import { logger } from '@/config/logger'
import { recordAudit } from '@/core/audit/audit'
import { changeOrderStatus, createOrder } from '@/core/orders/orders.service'
import { lockWallet, postEntry } from '@/core/payments/wallet'
import type { Account, Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { addDays, dateOf, dayOf, plusMinutes, today } from './days'
import { unitsValue } from './money'
import { stepNotice } from './notices'
import { nextPackStates, packFlow as flow, type Actor } from './pet-care.flow'
import * as pets from './pets.service'
import { visible } from './providers.service'

/** Days or lessons that are paid before. What is left is the sum of the entries. */

const module = 'pet-care'
const PAY_MINUTES = 60
const MAX_OFFERS = 30
/** A lesson on the last day is written down within this. */
const LESSON_GRACE_DAYS = 7
/** The partner did not take a day or lesson, or did not come. The owner has at least this long for another one, or to get the money back. */
const MAKE_UP_DAYS = 14
type Tx = Prisma.TransactionClient

/** A lesson that is asked for or goes on. */
const openLesson: readonly BookingState[] = ['requested', 'confirmed', 'checked_in', 'in_service']
export const packParts = {
  order: true, pet: true, provider: true, space: true, entries: { orderBy: { createdAt: 'asc' } },
  // Booked and not used yet.
  stays: { where: { checkedInAt: null, order: { status: { in: ['requested', 'accepted', 'confirmed'] } } } },
  bookings: { where: { order: { status: { in: [...openLesson] } } } },
} satisfies Prisma.PetPackInclude
export type PackRow = Prisma.PetPackGetPayload<{ include: typeof packParts }>

const statusOf = ({ order }: { order: { status: string } }) => order.status as PackState
const leftOf = ({ entries }: { entries: readonly { units: number }[] }) => entries.reduce((sum, { units }) => sum + units, 0)
export const bookedOf = ({ stays, bookings }: Pick<PackRow, 'stays' | 'bookings'>) => stays.length + bookings.length
const isPastEnd = ({ endsOn }: Pick<PackRow, 'endsOn'>) => endsOn !== null && dayOf(endsOn)! < today()
const refundOf = (row: PackRow) => unitsValue(row.pricePaise, leftOf(row), row.units)

/** Used units are earned at once. The rest is earned when the pack has ended and nothing more can go back. */
export function packEarned(row: Prisma.PetPackGetPayload<{ include: { order: true; entries: true } }>) {
  const { providerId, pricePaise, units, paidOnlinePaise, refundPaise, commissionBps } = row
  const isOpen = statusOf(row) === 'active' || statusOf(row) === 'awaiting_payment'
  const earned = isOpen ? unitsValue(pricePaise, units - leftOf(row), units) * (statusOf(row) === 'active' ? 1 : 0) : paidOnlinePaise - refundPaise
  return { providerId, paidOnlinePaise: earned, paidCashPaise: 0, refundPaise: 0, commissionBps }
}

export function packDto(row: PackRow, reader: 'customer' | 'partner' | 'admin'): PackDto {
  const status = statusOf(row)
  const { pet, provider, space } = row
  const canCancel = nextPackStates('customer', status).includes('cancelled') && !bookedOf(row) && !isPastEnd(row)
  const duePaise = status === 'awaiting_payment' ? row.pricePaise : 0
  return {
    id: row.orderId, kind: row.kind as PackDto['kind'], status, name: row.name,
    pet: { id: pet.id, name: pet.name, photo: pet.photo, species: pet.species as PackDto['pet']['species'] },
    provider: { id: provider.id, name: provider.name, phone: provider.phone },
    space: space ? { id: space.id, name: space.name } : null,
    units: row.units, left: leftOf(row), booked: bookedOf(row), validDays: row.validDays, endsOn: dayOf(row.endsOn),
    payBy: status === 'awaiting_payment' ? row.payBy.toISOString() : null,
    totalPaise: row.pricePaise, duePaise, canPayOnline: reader === 'customer' && duePaise > 0,
    canCancel, cancelRefundPaise: canCancel ? refundOf(row) : 0, refundPaise: row.refundPaise, cancelReason: row.cancelReason,
    entries: row.entries.map(({ kind, units, note, createdAt }) => ({ kind: kind as PackEntryKind, units, note, at: createdAt.toISOString() })),
    customer: { name: row.customerName, phone: row.customerPhone },
    createdAt: row.createdAt.toISOString(),
  }
}

/* ---------- What a daycare sells ---------- */

type OfferRow = Prisma.PetPackOfferGetPayload<{ include: { space: true } }>
const offerDto = ({ id, spaceId, space, name, units, validDays, pricePaise, isActive }: OfferRow): PackOffer =>
  ({ id, spaceId, spaceName: space.name, name, units, validDays, pricePaise, isActive })

export const listOffers = async (providerId: string) =>
  (await db.petPackOffer.findMany({ where: { providerId }, include: { space: true }, orderBy: { createdAt: 'asc' } })).map(offerDto)

/** Packs that were bought keep their price and their days. */
export async function saveOffer(providerId: string, id: string | null, input: PackOfferInput) {
  if (!(await db.petSpace.count({ where: { id: input.spaceId, providerId, kind: 'daycare' } }))) throw ApiError.validation({ spaceId: 'Choose one of your daycare spaces.' })
  if (id && !(await db.petPackOffer.count({ where: { id, providerId } }))) throw ApiError.notFound('Pack')
  if (!id && (await db.petPackOffer.count({ where: { providerId } })) >= MAX_OFFERS) throw ApiError.conflict('You have too many packs.', 'TOO_MANY_PACKS')
  const include = { space: true }
  return offerDto(id ? await db.petPackOffer.update({ where: { id }, data: input, include }) : await db.petPackOffer.create({ data: { ...input, providerId }, include }))
}

/** Where this pet has passed the trial, in spaces that fit it. */
export async function offersFor(customerId: string, petId: string): Promise<PackChoice[]> {
  const pet = await pets.get(customerId, petId)
  const passed = await db.petTrial.findMany({ where: { petId, result: 'passed' } })
  const rows = await db.petPackOffer.findMany({
    where: { providerId: { in: passed.map(({ providerId }) => providerId) }, isActive: true }, include: { space: true, provider: true }, orderBy: { pricePaise: 'asc' }, take: 100,
  })
  const shown = await db.petProvider.findMany({ where: { AND: [{ id: { in: rows.map(({ providerId }) => providerId) } }, visible()], isAccepting: true } })
  return rows
    .filter(({ providerId, space }) => shown.some(({ id }) => id === providerId) && space.isActive && space.species.includes(pet.species) && space.sizes.includes(pet.size))
    .map(({ provider, ...row }) => ({
      ...offerDto(row), provider: { id: provider.id, name: provider.name, area: provider.area }, dayPaise: unitsValue(row.pricePaise, 1, row.units),
    }))
}

/* ---------- Finding one ---------- */

type Whose = { customerId: string } | { providerId: string } | null
const mine = (whose: Whose): Prisma.PetPackWhereInput => (!whose ? {} : 'customerId' in whose ? { order: { customerId: whose.customerId } } : { providerId: whose.providerId })
const readerOf = (whose: Whose) => (!whose ? 'admin' : 'customerId' in whose ? 'customer' : 'partner')

async function read(id: string, whose: Whose) {
  const row = await db.petPack.findFirst({ where: { orderId: id, ...mine(whose) }, include: packParts })
  if (!row) throw ApiError.notFound('Pack')
  return packDto(row, readerOf(whose))
}
export const getPack = (customerId: string, id: string) => read(id, { customerId })

async function many(whose: Whose, status?: PackState) {
  const where = status ? { ...mine(whose), order: { status } } : mine(whose)
  return (await db.petPack.findMany({ where, include: packParts, orderBy: { createdAt: 'desc' }, take: 300 })).map((row) => packDto(row, readerOf(whose)))
}
export const listPacks = (customerId: string) => many({ customerId })
/** A partner has no use for packs nobody paid. */
export const listForPartner = async (providerId: string) => (await many({ providerId })).filter(({ endsOn }) => endsOn !== null)
export const listForAdmin = (status?: PackState) => many(null, status)

/* ---------- Buying ---------- */

type NewPack = Pick<Prisma.PetPackUncheckedCreateInput, 'kind' | 'petId' | 'providerId' | 'spaceId' | 'name' | 'units' | 'validDays' | 'pricePaise'>
/** Every kind of pack starts here and waits for its payment. `alsoSave` belongs to the same transaction and can refuse it. */
export async function createPack(customer: Account, pack: NewPack, idempotencyKey: string, alsoSave?: (tx: Tx, packId: string) => Promise<unknown>) {
  const { commissionBps } = await db.petProvider.findUniqueOrThrow({ where: { id: pack.providerId } })
  return createOrder({
    module, flow, customerId: customer.id, totalPaise: pack.pricePaise, idempotencyKey,
    alsoSave: async (tx, { id }) => {
      await tx.petPack.create({
        data: { ...pack, orderId: id, customerName: customer.name, customerPhone: customer.phone, commissionBps, payBy: plusMinutes(new Date(), PAY_MINUTES) },
      })
      await alsoSave?.(tx, id)
    },
  })
}

export async function buy(customer: Account, input: BuyPack, idempotencyKey: string): Promise<PackDto> {
  const customerId = customer.id
  const before = await db.order.findUnique({ where: { customerId_idempotencyKey: { customerId, idempotencyKey } } })
  if (before) return getPack(customerId, before.id)
  const offer = (await offersFor(customerId, input.petId)).find(({ id }) => id === input.offerId)
  if (!offer) throw ApiError.conflict('This pack cannot be bought for this pet. It needs a passed trial day there first.', 'NOT_OFFERED')
  if (offer.pricePaise !== input.expectedTotalPaise) throw ApiError.conflict('The price has changed. Please check it again.', 'PRICE_CHANGED')
  const { provider, name, units, validDays, pricePaise, spaceId } = offer
  const order = await createPack(customer, { kind: 'daycare', petId: input.petId, providerId: provider.id, spaceId, name, units, validDays, pricePaise }, idempotencyKey)
  return getPack(customerId, order.id)
}

/* ---------- Changing it ---------- */

/** A payment, a used day and a cancellation at the same moment wait for each other. */
async function lock(tx: Tx, id: string) {
  await tx.$queryRaw`SELECT order_id FROM pet_packs WHERE order_id = ${id}::uuid FOR UPDATE`
  return tx.petPack.findUniqueOrThrow({ where: { orderId: id }, include: packParts })
}

type Move = { id: string; to: PackState; actor: Actor; actorId?: string; reason?: string; save?: (tx: Tx, row: PackRow) => Promise<Prisma.PetPackUncheckedUpdateInput> }
async function move({ id, to, actor, actorId, reason, save }: Move) {
  const notice = stepNotice('pack', { id, to, actor })
  await changeOrderStatus({
    module, flow, id, to, ...(actorId ? { actorId } : {}), ...(reason ? { reason } : {}),
    alsoSave: async (tx, before) => {
      if (!nextPackStates(actor, before.status as PackState).includes(to)) throw ApiError.conflict('This cannot be done now.', 'INVALID_TRANSITION')
      // First the wallet, as a payment out of it does. Otherwise the two could wait for each other.
      await lockWallet(tx, before.customerId)
      const data = (await save?.(tx, await lock(tx, id))) ?? {}
      const refundPaise = (data.refundPaise as number | undefined) ?? 0
      if (refundPaise) await postEntry(tx, { accountId: before.customerId, amountPaise: refundPaise, kind: 'refund', reference: `pet-refund:${id}` })
      await tx.petPack.update({ where: { orderId: id }, data })
      notice.saved(before, { isRefunded: refundPaise > 0 })
    },
  })
  notice.send()
}
/** Someone else did it at this very moment. */
const ignoreConflict = (error: unknown) => {
  if (!(error instanceof ApiError)) throw error
}

/** The units that are left leave the pack, so its sum is 0 from then on. */
async function clear(tx: Tx, row: PackRow, kind: 'returned' | 'expired') {
  const left = leftOf(row)
  if (left) await tx.petPackEntry.create({ data: { packId: row.orderId, kind, units: -left, reference: `${kind}:${row.orderId}` } })
}

/** Unused units go back at the price that was paid for each. Booked days are cancelled one by one before. */
async function cancel(id: string, actor: 'customer' | 'partner' | 'admin', actorId: string, reason: string) {
  await move({
    id, to: 'cancelled', actor, actorId, reason,
    save: async (tx, row) => {
      if (bookedOf(row)) throw ApiError.conflict(`Cancel the ${row.kind === 'training' ? 'lessons' : 'days'} that are booked with this pack first.`, 'DAYS_BOOKED')
      if (actor === 'customer' && isPastEnd(row)) throw ApiError.conflict('The time of this pack is over.', 'PACK_ENDED')
      const refundPaise = refundOf(row)
      await clear(tx, row, 'returned')
      return { cancelReason: reason, refundPaise }
    },
  })
}
export async function cancelOwn(customerId: string, id: string, reason: string) {
  await read(id, { customerId })
  await cancel(id, 'customer', customerId, reason)
  return getPack(customerId, id)
}
export async function cancelForPartner(actorId: string, providerId: string, id: string, reason: string) {
  await read(id, { providerId })
  await cancel(id, 'partner', actorId, reason)
  return read(id, { providerId })
}
export async function cancelForAdmin(staffId: string, id: string, reason: string) {
  await read(id, null)
  await cancel(id, 'admin', staffId, reason)
  await recordAudit(staffId, 'pet-care.pack.cancel', 'order', id, { reason })
  return read(id, null)
}

/* ---------- Paying ---------- */

export const isPack = async (tx: Tx, id: string) => (await tx.petPack.count({ where: { orderId: id } })) > 0
const dueNow = (row: PackRow) => (statusOf(row) === 'awaiting_payment' && !row.paidOnlinePaise ? row.pricePaise : 0)

export async function packDue(tx: Tx, id: string) {
  const due = dueNow(await tx.petPack.findUniqueOrThrow({ where: { orderId: id }, include: packParts }))
  if (!due) throw ApiError.conflict('There is nothing to pay for this pack now.', 'NOTHING_TO_PAY')
  return due
}
/** False when it was cancelled meanwhile: the money then goes to the balance of the customer. */
export async function onPackPaid(tx: Tx, id: string, amountPaise: number) {
  const row = await lock(tx, id)
  if (dueNow(row) !== amountPaise) return false
  await tx.petPack.update({ where: { orderId: id }, data: { paidOnlinePaise: amountPaise, endsOn: dateOf(addDays(today(), row.validDays)) } })
  await tx.petPackEntry.create({ data: { packId: id, kind: 'bought', units: row.units, reference: `bought:${id}` } })
  // As for a stay: the job for time limits does this when the server stops before.
  setTimeout(() => void settlePack(id).catch((error: unknown) => logger.error({ error }, 'A paid pack waits for the worker')), 500)
  return true
}
export async function settlePack(id: string) {
  const row = await db.petPack.findUnique({ where: { orderId: id }, include: packParts })
  if (row && statusOf(row) === 'awaiting_payment' && row.paidOnlinePaise) await move({ id, to: 'active', actor: 'system' }).catch(ignoreConflict)
}

/* ---------- Using it ---------- */

/** A booked day waits in the pack. It is used only when the pet arrives. */
export async function reserveDay(tx: Tx, id: string, { customerId, petId, spaceId, day }: { customerId: string; petId: string; spaceId: string; day: string }) {
  if (!(await tx.petPack.count({ where: { orderId: id, petId, spaceId, order: { customerId } } }))) throw ApiError.validation({ packId: 'This pack is not for this pet and place.' })
  const row = await lock(tx, id)
  if (statusOf(row) !== 'active') throw ApiError.conflict('This pack is not active.', 'PACK_ENDED')
  if (day > dayOf(row.endsOn)!) throw ApiError.validation({ firstDay: 'The pack ends before this day.' })
  if (leftOf(row) <= row.stays.length) throw ApiError.conflict('All days of this pack are used or booked.', 'PACK_EMPTY')
}

export async function useUnit(tx: Tx, id: string, entry: { kind: 'used' | 'missed'; note: string; reference: string }) {
  const row = await lock(tx, id)
  if (statusOf(row) !== 'active') throw ApiError.conflict('The pack has ended.', 'PACK_ENDED')
  if (leftOf(row) < 1) throw ApiError.conflict('Nothing is left in the pack.', 'PACK_EMPTY')
  await tx.petPackEntry.create({ data: { ...entry, packId: id, units: -1 } })
}
type Lesson = { customerId: string; petId: string; providerId: string; serviceId: string; day: string }
/** A booked lesson waits in the pack. It is used when it is finished, so used lessons are always finished ones. */
export async function reserveLesson(tx: Tx, id: string, { customerId, petId, providerId, serviceId, day }: Lesson) {
  const isTheirs = await tx.petPack.count({ where: { orderId: id, kind: 'training', petId, providerId, order: { customerId } } })
  if (!isTheirs || !(await tx.petTrainingPlan.count({ where: { packId: id, lessonServiceId: serviceId } }))) {
    throw ApiError.validation({ packId: 'This plan is not for this pet, trainer and lesson.' })
  }
  const row = await lock(tx, id)
  if (statusOf(row) !== 'active') throw ApiError.conflict('This plan is not active.', 'PACK_ENDED')
  if (day > dayOf(row.endsOn)!) throw ApiError.validation({ startsAt: 'The time for the lessons of this plan ends before this day.' })
  if (leftOf(row) <= bookedOf(row)) throw ApiError.conflict('All lessons of this plan are used or booked.', 'PACK_EMPTY')
}

/** A plan whose time ended while the lesson went on has nothing left to use. */
export async function useLesson(tx: Tx, id: string, { bookingId, day }: { bookingId: string; day: string }) {
  if (statusOf(await lock(tx, id)) === 'active') await useUnit(tx, id, { kind: 'used', note: day, reference: `lesson:${bookingId}` })
}
/** The booking is a no-show already when this counts, so it is one of those that were missed. */
export async function missLesson(tx: Tx, id: string, { bookingId, day, freeMisses }: { bookingId: string; day: string; freeMisses: number }) {
  const row = await lock(tx, id)
  const missed = await tx.petBooking.count({ where: { packId: id, order: { status: 'no_show' } } })
  if (statusOf(row) === 'active' && missed > freeMisses) await useUnit(tx, id, { kind: 'missed', note: day, reference: `lesson:${bookingId}` })
}

/** A day or lesson that failed because of the partner does not cost the owner the time of the pack. */
export async function giveTime(tx: Tx, id: string) {
  const row = await lock(tx, id)
  const until = addDays(today(), MAKE_UP_DAYS)
  if (statusOf(row) === 'active' && dayOf(row.endsOn)! < until) await tx.petPack.update({ where: { orderId: id }, data: { endsOn: dateOf(until) } })
}

export async function finishUsed(id: string) {
  const row = await db.petPack.findUnique({ where: { orderId: id }, include: packParts })
  if (row && statusOf(row) === 'active' && leftOf(row) === 0) await move({ id, to: 'finished', actor: 'system' }).catch(ignoreConflict)
}

/** Runs in the worker: paid or used up while the server stopped, not paid in time, and past the last day. */
export async function keepPackLimits() {
  const some = (where: Prisma.PetPackWhereInput) => db.petPack.findMany({ where, include: packParts, take: 100 })
  for (const { orderId } of await some({ paidOnlinePaise: { gt: 0 }, order: { status: 'awaiting_payment' } })) await settlePack(orderId)
  const reason = 'It was not paid in time.'
  for (const { orderId } of await some({ payBy: { lte: new Date() }, paidOnlinePaise: 0, order: { status: 'awaiting_payment' } })) {
    await move({
      id: orderId, to: 'cancelled', actor: 'system', reason,
      save: async (_tx, { paidOnlinePaise }) => {
        if (paidOnlinePaise) throw ApiError.conflict('It was just paid.', 'JUST_PAID')
        return { cancelReason: reason }
      },
    }).catch(ignoreConflict)
  }
  for (const row of await some({ endsOn: { lt: dateOf(today())! }, order: { status: 'active' } })) {
    // The last lesson may still go on. It does not hold the pack for ever.
    if (row.bookings.length && dayOf(row.endsOn)! >= addDays(today(), -LESSON_GRACE_DAYS)) continue
    if (!leftOf(row)) await finishUsed(row.orderId)
    // Nobody could book while our team looked at a report about the trainer.
    else if (row.kind === 'training' && row.provider.pausedAt) await giveBackPaused(row.orderId)
    else await move({ id: row.orderId, to: 'expired', actor: 'system', save: async (tx, now) => (await clear(tx, now, 'expired'), {}) }).catch(ignoreConflict)
  }
}
const giveBackPaused = (id: string) => {
  const reason = 'The trainer could not be booked, so the lessons that were left were given back.'
  return move({
    id, to: 'cancelled', actor: 'system', reason,
    save: async (tx, row) => {
      const refundPaise = refundOf(row)
      await clear(tx, row, 'returned')
      return { cancelReason: reason, refundPaise }
    },
  }).catch(ignoreConflict)
}
