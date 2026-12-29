import { randomInt } from 'node:crypto'
import type { z } from 'zod'
import type { BookingState } from '@contracts/pet-care'
import type { cancelForSchema } from '@contracts/pet-care/admin'
import {
  advanceOf, KEEP_ENDED_DAYS, MAX_DATE_CHANGES, repeatMinutesOf, SHOOT_OFFER_HOURS, SHOOT_PAY_HOURS,
  type AnswerOffer, type AskShoot, type MoveShoot, type OfferShoot, type ShootDto, type StartShoot,
} from '@contracts/pet-care/photography'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import { metersBetween } from '@/core/location/geo'
import { changeOrderStatus, createOrder } from '@/core/orders/orders.service'
import { lockWallet, postEntry } from '@/core/payments/wallet'
import type { Account, Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { addDays, dateOf, EARLY_MINUTES, isTooEarly, plusMinutes, today } from './days'
import { moment, stepNotice, tellCustomer } from './notices'
import { bookingFlow as flow, type Actor } from './pet-care.flow'
import { agreed, freeStarts, openPackage, type NewTime } from './photography.catalog'
import { closeShoot, tellShoot } from './photography.push'
import { isWaiting, lessAdvance, mayMove, noPhotosBack, ruleAfterMove, shootBill, shootRefund } from './photography.rules'
import { cardParts, goingOf, shootCard, shootDto, shootParts, stageFor, statusOf, termsOf, workOf, type Reader, type ShootRow } from './photography.view'
import * as pets from './pets.service'
import { visible } from './providers.service'
import { getSettings } from './settings.service'

/** A photo session from the request to the pictures being taken. What happens with the photos is in photography.photos.ts. */

const module = 'pet-care'
const HOUR = 60
/** After so many wrong codes the owner gets a new one, so nobody can try them all. */
const CODE_TRIES = 5
export type Tx = Prisma.TransactionClient
const newCode = () => String(randomInt(10_000)).padStart(4, '0')
const earlier = (a: Date, b: Date) => (a < b ? a : b)
const notNow = () => ApiError.conflict('This cannot be done now.', 'INVALID_TRANSITION')

/* ---------- Finding one ---------- */

export type Whose = { customerId: string } | { providerId: string } | null
const mine = (whose: Whose): Prisma.PetShootWhereInput => (!whose ? {} : 'customerId' in whose ? { order: { customerId: whose.customerId } } : { providerId: whose.providerId })
const readerOf = (whose: Whose): Reader => (!whose ? 'admin' : 'customerId' in whose ? 'customer' : 'partner')

/** Someone else's session is "not found". */
export async function find(id: string, whose: Whose) {
  const row = await db.petShoot.findFirst({ where: { orderId: id, ...mine(whose) }, include: shootParts })
  if (!row) throw ApiError.notFound('Photo session')
  return row
}
export const read = async (id: string, whose: Whose) => shootDto(await find(id, whose), readerOf(whose))

export async function list(whose: Whose, status?: BookingState) {
  const base = mine(whose)
  const where = status ? { ...base, order: { ...(base.order as object), status } } : base
  return (await db.petShoot.findMany({ where, include: cardParts, orderBy: { createdAt: 'desc' }, take: 300 })).map((row) => shootCard(row, readerOf(whose)))
}
export const goingFor = async (customerId: string) =>
  (await db.petShoot.findMany({ where: { order: { customerId } }, include: cardParts, orderBy: { startsAt: 'desc' }, take: 100 })).map(goingOf)

/** What is open, and what was delivered today. */
export const workFor = async (providerId: string) =>
  (await db.petShoot.findMany({
    where: { providerId, OR: [{ order: { status: { in: ['requested', 'confirmed', 'checked_in', 'in_service'] } } }, { deliveredAt: { gte: new Date(`${today()}T00:00:00+05:30`) } }] },
    include: cardParts, orderBy: { startsAt: 'asc' }, take: 100,
  })).map(workOf)

/* ---------- Asking ---------- */

/** One new time of a photographer at a time, so an hour is sold once. */
async function mustBeFree(tx: Tx, providerId: string, place: string, startsAt: Date, minutes: number, more?: NewTime) {
  await tx.$queryRaw`SELECT id FROM pet_providers WHERE id = ${providerId}::uuid FOR UPDATE`
  const free = await freeStarts(tx, providerId, place, today(startsAt), minutes, more)
  if (!free.some((at) => at.getTime() === startsAt.getTime())) throw ApiError.conflict('This time is no longer free. Please choose another one.', 'NOT_FREE')
}

export async function ask(customer: Account, input: AskShoot, idempotencyKey: string): Promise<ShootDto> {
  const customerId = customer.id
  const before = await db.order.findUnique({ where: { customerId_idempotencyKey: { customerId, idempotencyKey } } })
  if (before) return read(before.id, { customerId })

  const [{ row: offer, provider }, pet, settings] = await Promise.all([openPackage(input.packageId), pets.get(customerId, input.petId), getSettings()])
  if (!provider.isAccepting) throw ApiError.conflict('This photographer takes no new sessions right now.', 'NOT_ACCEPTING')
  if (!provider.species.includes(pet.species)) throw ApiError.validation({ petId: 'This photographer does not work with such an animal.' })
  if (input.animals > offer.maxAnimals) throw ApiError.validation({ animals: `At most ${offer.maxAnimals} in this package.` })
  if (input.people > offer.maxPeople) throw ApiError.validation({ people: offer.maxPeople ? `At most ${offer.maxPeople} in this package.` : 'In this package only the animals are in the photos.' })
  if ((offer.place === 'home') !== (input.address !== null)) throw ApiError.validation({ address: 'Choose the address for a session at home, and none for the others.' })
  if (input.address && metersBetween(provider, input.address.location) > provider.homeRadiusKm * 1000) throw ApiError.validation({ address: `This photographer comes up to ${provider.homeRadiusKm} km.` })
  if (offer.pricePaise !== input.expectedTotalPaise) throw ApiError.conflict('The price has changed. Please check it again.', 'PRICE_CHANGED')

  const startsAt = new Date(input.startsAt)
  const terms = agreed(offer)
  const { advanceBps, lateBps, maxLateBps } = settings.photography
  const order = await createOrder({
    module, flow, customerId, totalPaise: offer.pricePaise, idempotencyKey,
    alsoSave: async (tx, { id }) => {
      await mustBeFree(tx, provider.id, offer.place, startsAt, offer.minutes)
      await tx.petShoot.create({
        data: {
          orderId: id, providerId: provider.id, petId: pet.id, packageId: offer.id, customerName: customer.name, customerPhone: customer.phone, terms,
          startsAt, endsAt: plusMinutes(startsAt, offer.minutes), animals: input.animals, people: input.people, ...(input.address ? { address: input.address } : {}),
          scares: pets.sealed(input.scares), treatsAllowed: input.treatsAllowed, noFlash: input.isLightSensitive || pet.temperament === 'nervous', allowsMarketing: input.allowsMarketing,
          replyBy: earlier(plusMinutes(new Date(), settings.replyMinutes), startsAt), pricePaise: offer.pricePaise, advancePaise: advanceOf(offer.pricePaise, advanceBps),
          lateBps, maxLateBps, commissionBps: provider.commissionBps, startCode: newCode(),
        },
      })
    },
  })
  void tellShoot(order.id)
  return read(order.id, { customerId })
}

/* ---------- Changing it ---------- */

/** A payment, a new date and a cancellation at the same moment wait for each other. */
export async function lock(tx: Tx, id: string): Promise<ShootRow> {
  await tx.$queryRaw`SELECT order_id FROM pet_shoots WHERE order_id = ${id}::uuid FOR UPDATE`
  return tx.petShoot.findUniqueOrThrow({ where: { orderId: id }, include: shootParts })
}
type Data = Prisma.PetShootUncheckedUpdateInput

/** Changes a session whose status stays as it is. Work that also changes the order has to lock it `first`, as `move` does. */
export const change = (id: string, work: (tx: Tx, row: ShootRow) => Promise<Data>, first?: (tx: Tx) => Promise<unknown>) =>
  db.$transaction(async (tx) => {
    await first?.(tx)
    await tx.petShoot.update({ where: { orderId: id }, data: await work(tx, await lock(tx, id)) })
  })
export const lockOrder = (tx: Tx, id: string) => tx.$queryRaw`SELECT id FROM orders WHERE id = ${id}::uuid FOR UPDATE`

type Move = { id: string; to: BookingState; actor: Actor; actorId?: string | undefined; reason?: string; save?: (tx: Tx, row: ShootRow) => Promise<Data> }
/** Changes the status when this person may do so, together with what belongs to it. */
export async function move({ id, to, actor, actorId, reason, save }: Move) {
  const notice = stepNotice('shoot', { id, to, actor })
  await changeOrderStatus({
    module, flow, id, to, ...(actorId ? { actorId } : {}), ...(reason ? { reason } : {}),
    alsoSave: async (tx, before) => {
      const from = before.status as BookingState
      if (!mayMove(actor, from, to)) throw notNow()
      // First the wallet, as a payment out of it does. Otherwise the two could wait for each other.
      await lockWallet(tx, before.customerId)
      const row = await lock(tx, id)
      // The order has its new status already. The rules are about the one before.
      const data = (await save?.(tx, { ...row, order: before })) ?? {}
      const refundPaise = (data.refundPaise as number | undefined) ?? 0
      if (refundPaise) await postEntry(tx, { accountId: before.customerId, amountPaise: refundPaise, kind: 'refund', reference: `pet-refund:${id}` })
      const after = await tx.petShoot.update({ where: { orderId: id }, data })
      notice.saved(before, { at: after.startsAt, payBy: after.payBy, isDue: shootBill(to, after).duePaise > 0, isRefunded: refundPaise > 0 })
    },
  })
  notice.send()
}
/** Someone else did it at this very moment. */
export const ignoreConflict = (error: unknown) => {
  if (!(error instanceof ApiError)) throw error
}
/** Previews of a session that ended are kept for some days, for questions about it. */
const ending = (reason: string) => ({ cancelReason: reason, offer: '', keepUntil: dateOf(addDays(today(), KEEP_ENDED_DAYS)) })

type Cancel = { by: 'customer' | 'partner' | 'admin'; actorId: string; reason: string; keepFee?: boolean }
async function cancel(id: string, { by, actorId, reason, keepFee = false }: Cancel) {
  const { freeCancelHours } = await getSettings()
  await move({
    id, to: 'cancelled', actor: by, actorId, reason,
    save: async (_tx, row) => {
      if (by === 'customer' && statusOf(row) !== 'requested' && !isWaiting(statusOf(row), row)) throw ApiError.conflict('The session has started. Please report a problem instead.', 'TOO_LATE')
      return { ...ending(reason), refundPaise: shootRefund(row, { by, now: new Date(), day: today(), freeCancelHours, keepFee }) }
    },
  })
  void closeShoot(id)
}
export async function cancelOwn(customerId: string, id: string, reason: string) {
  await find(id, { customerId })
  await cancel(id, { by: 'customer', actorId: customerId, reason })
  return read(id, { customerId })
}
export async function cancelForPartner(actorId: string, providerId: string, id: string, reason: string) {
  await find(id, { providerId })
  await cancel(id, { by: 'partner', actorId, reason })
  return read(id, { providerId })
}
export async function cancelForAdmin(staffId: string, id: string, { reason, keepFee }: z.infer<typeof cancelForSchema>) {
  await find(id, null)
  await cancel(id, { by: 'admin', actorId: staffId, reason, keepFee })
  await recordAudit(staffId, 'pet-care.shoot.cancel', 'order', id, { reason, keepFee })
  return read(id, null)
}

export async function confirm(actorId: string, providerId: string, id: string) {
  const { replyBy } = await find(id, { providerId })
  if (replyBy < new Date()) throw ApiError.conflict('The time to answer is over.', 'TOO_LATE')
  if (!(await db.petProvider.count({ where: { AND: [{ id: providerId }, visible()] } }))) throw ApiError.conflict('You can take sessions again once our team has approved you.', 'NOT_APPROVED')
  await move({
    id, to: 'confirmed', actor: 'partner', actorId,
    save: async (_tx, { startsAt }) => ({ acceptedAt: new Date(), payBy: earlier(plusMinutes(new Date(), SHOOT_PAY_HOURS * HOUR), startsAt) }),
  })
  void closeShoot(id)
  return read(id, { providerId })
}
export async function decline(actorId: string, providerId: string, id: string, reason: string) {
  await find(id, { providerId })
  await move({ id, to: 'declined', actor: 'partner', actorId, reason, save: async () => ({ cancelReason: reason }) })
  void closeShoot(id)
  return read(id, { providerId })
}

/* ---------- Paying ---------- */

export const isShoot = async (tx: Tx, id: string) => (await tx.petShoot.count({ where: { orderId: id } })) > 0
const dueNow = (row: Prisma.PetShootGetPayload<{ include: typeof cardParts }>) => shootBill(statusOf(row), row).duePaise

export async function shootDue(tx: Tx, id: string) {
  const due = dueNow(await tx.petShoot.findUniqueOrThrow({ where: { orderId: id }, include: cardParts }))
  if (!due) throw ApiError.conflict('There is nothing to pay for this session now.', 'NOTHING_TO_PAY')
  return due
}
/** False when the bill changed meanwhile: the money then goes to the balance of the customer. */
export async function onShootPaid(tx: Tx, id: string, amountPaise: number) {
  if (dueNow(await lock(tx, id)) !== amountPaise) return false
  await tx.petShoot.update({ where: { orderId: id }, data: { paidOnlinePaise: { increment: amountPaise } } })
  return true
}

/* ---------- Another date ---------- */

/** Free times for a new date, or for a second try when the pet is there now. */
export async function slotsFor(id: string, whose: Whose, day: string) {
  const row = await find(id, whose)
  const { place, minutes } = termsOf(row)
  const isShort = row.isRepeat || row.arrivedAt !== null
  return (await freeStarts(db, row.providerId, place, day, isShort ? repeatMinutesOf(minutes) : minutes, { except: id })).map((at) => at.toISOString())
}

/** Bad weather outdoors. Free for both, and the other one sees it at once in the app. */
export async function changeDate(id: string, whose: { customerId: string } | { providerId: string }, { startsAt: wanted, weather }: MoveShoot) {
  const by = 'customerId' in whose ? 'customer' : 'partner'
  const { providerId, order } = await find(id, whose)
  const { freeCancelHours } = await getSettings()
  const startsAt = new Date(wanted)
  await db.$transaction(async (tx) => {
    // The photographer first, as in every other place that sells a time.
    await tx.$queryRaw`SELECT id FROM pet_providers WHERE id = ${providerId}::uuid FOR UPDATE`
    const row = await lock(tx, id)
    const now = new Date()
    const { place, minutes } = termsOf(row)
    if (place !== 'outdoor') throw ApiError.conflict('Only a session outdoors can be moved for the weather.', 'NOT_OUTDOORS')
    if (!isWaiting(statusOf(row), row) || row.startsAt <= now) throw ApiError.conflict('The date can be changed until the session starts.', 'TOO_LATE')
    if (row.changes.length >= MAX_DATE_CHANGES) throw ApiError.conflict(`The date was changed ${MAX_DATE_CHANGES} times already.`, 'TOO_MANY_CHANGES')
    const length = row.isRepeat ? repeatMinutesOf(minutes) : minutes
    await mustBeFree(tx, providerId, place, startsAt, length, { except: id })
    await tx.petShootChange.create({ data: { orderId: id, by, weather, fromAt: row.startsAt, toAt: startsAt } })
    await tx.petShoot.update({
      where: { orderId: id },
      data: { startsAt, endsAt: plusMinutes(startsAt, length), cancelRule: ruleAfterMove(row, by, now, freeCancelHours), ...(row.payBy ? { payBy: earlier(row.payBy, startsAt) } : {}) },
    })
  })
  if (by === 'partner') tellCustomer(order.customerId, id, 'Your photo session has a new date', `${moment(startsAt)}.`)
  return read(id, whose)
}

/* ---------- The session ---------- */

/** Counted under the lock, so many tries at once are not one. Saved in a transaction of its own, so that refusing the start does not undo it. */
async function checkCode(id: string, given: string) {
  let isWrong = false
  let isNew = false
  await change(id, async (_tx, row) => {
    if (!isWaiting(statusOf(row), row)) throw notNow()
    isWrong = row.startCode !== given
    isNew = isWrong && row.startCodeAttempts + 1 >= CODE_TRIES
    return !isWrong ? {} : isNew ? { startCode: newCode(), startCodeAttempts: 0 } : { startCodeAttempts: { increment: 1 } }
  })
  if (isWrong) throw ApiError.validation({ code: isNew ? 'Too many wrong codes. The owner now sees a new one.' : 'This code is wrong. Ask the owner to read it again.' })
}

/** The pet is there. From now on the photographer owes photos by a certain day. */
export async function start(actorId: string, providerId: string, id: string, { code }: StartShoot) {
  const found = await find(id, { providerId })
  if (!isWaiting(statusOf(found), found)) throw notNow()
  if (dueNow(found)) throw ApiError.conflict('The owner has not paid the advance yet.', 'NOT_PAID')
  if (isTooEarly(found.startsAt)) throw ApiError.conflict(`You can start from ${EARLY_MINUTES} minutes before the agreed time.`, 'TOO_EARLY')
  await checkCode(id, code)
  const arrive = async (row: ShootRow): Promise<Data> => {
    // The owner may have moved the date or cancelled while the code was typed.
    if (!isWaiting(statusOf(row), row) || dueNow(row) || isTooEarly(row.startsAt)) throw notNow()
    return { arrivedAt: new Date(), deliverBy: dateOf(addDays(today(), termsOf(row).deliveryDays)) }
  }
  if (found.isRepeat) {
    await change(id, (_tx, row) => arrive(row))
    tellCustomer(found.order.customerId, id, 'Your photo session has started', 'We tell you when there are photos to choose from.')
  } else await move({ id, to: 'checked_in', actor: 'partner', actorId, save: (_tx, row) => arrive(row) })
  return read(id, { providerId })
}

export async function noShow(actorId: string, providerId: string, id: string) {
  const { startsAt, isRepeat } = await find(id, { providerId })
  if (startsAt > new Date()) throw ApiError.conflict('The time of this session has not come yet.', 'TOO_EARLY')
  const reason = 'The owner did not come.'
  await move({
    id, to: isRepeat ? 'refused' : 'no_show', actor: 'partner', actorId, reason,
    save: async (_tx, row) => {
      if (!isWaiting(statusOf(row), row) || row.startsAt > new Date()) throw notNow()
      return { ...ending(reason), refundPaise: lessAdvance(row) }
    },
  })
  return read(id, { providerId })
}

const mustShoot = (row: ShootRow) => {
  if (stageFor(row) !== 'shooting') throw notNow()
}
const endBreaks = (tx: Tx, orderId: string) => tx.petShootBreak.updateMany({ where: { orderId, endedAt: null }, data: { endedAt: new Date() } })

export async function rest(providerId: string, id: string, isResting: boolean) {
  await find(id, { providerId })
  await change(id, async (tx, row) => {
    mustShoot(row)
    if (row.breaks.length >= 50) throw ApiError.conflict('There are too many breaks.', 'TOO_MANY_BREAKS')
    const { count } = isResting && row.breaks.some(({ endedAt }) => !endedAt) ? { count: 0 } : await endBreaks(tx, id)
    if (isResting && !row.breaks.some(({ endedAt }) => !endedAt)) await tx.petShootBreak.create({ data: { orderId: id } })
    else if (!count) throw notNow()
    return {}
  })
  return read(id, { providerId })
}

export async function finish(providerId: string, id: string) {
  await find(id, { providerId })
  await change(id, async (tx, row) => {
    mustShoot(row)
    await endBreaks(tx, id)
    return { shotAt: new Date(), offer: '', offerStartsAt: null }
  })
  return read(id, { providerId })
}

/* ---------- The pet does not take part ---------- */

/** One short second try, or a part of the money back. Nothing happens before the owner says yes. */
export async function offer(providerId: string, id: string, input: OfferShoot) {
  const { order } = await find(id, { providerId })
  const startsAt = input.way === 'repeat' ? new Date(input.startsAt) : null
  await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM pet_providers WHERE id = ${providerId}::uuid FOR UPDATE`
    const row = await lock(tx, id)
    mustShoot(row)
    if (startsAt) {
      if (row.isRepeat) throw ApiError.conflict('There is only one second try.', 'ALREADY_REPEATED')
      await mustBeFree(tx, providerId, termsOf(row).place, startsAt, repeatMinutesOf(termsOf(row).minutes), { except: id })
    }
    const until = plusMinutes(new Date(), SHOOT_OFFER_HOURS * HOUR)
    await tx.petShoot.update({ where: { orderId: id }, data: { offer: input.way, offerStartsAt: startsAt, offerUntil: startsAt ? earlier(until, startsAt) : until } })
  })
  tellCustomer(order.customerId, id, 'Please answer your photographer', 'There is an offer for your session in the app.')
  return read(id, { providerId })
}

export async function answerOffer(customerId: string, id: string, { agree, way }: AnswerOffer) {
  const { providerId } = await find(id, { customerId })
  /** The photographer may have offered something else meanwhile, or finished. */
  const mustBeOpen = (row: ShootRow) => {
    if (stageFor(row) !== 'shooting' || row.offer !== way || !row.offerUntil || row.offerUntil < new Date()) throw ApiError.conflict('This offer is no longer open.', 'OFFER_GONE')
  }
  const none = { offer: '', offerStartsAt: null, offerUntil: null }
  if (!agree) {
    await change(id, async (_tx, row) => {
      mustBeOpen(row)
      return none
    })
  } else if (way === 'refund') {
    const reason = 'The pet did not take part.'
    await move({
      id, to: 'refused', actor: 'customer', actorId: customerId, reason,
      save: async (tx, row) => {
        mustBeOpen(row)
        await endBreaks(tx, id)
        return { ...ending(reason), ...none, refundPaise: noPhotosBack(row) }
      },
    })
  } else {
    await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM pet_providers WHERE id = ${providerId}::uuid FOR UPDATE`
      const row = await lock(tx, id)
      mustBeOpen(row)
      const { place, minutes } = termsOf(row)
      const startsAt = row.offerStartsAt!
      // It was offered in time, so the owner needs no notice of their own.
      await mustBeFree(tx, providerId, place, startsAt, repeatMinutesOf(minutes), { except: id, earliest: new Date() })
      await endBreaks(tx, id)
      await tx.petShoot.update({
        where: { orderId: id },
        data: { ...none, isRepeat: true, arrivedAt: null, deliverBy: null, startsAt, endsAt: plusMinutes(startsAt, repeatMinutesOf(minutes)), startCode: newCode(), startCodeAttempts: 0, cancelRule: 'normal' },
      })
    })
  }
  return read(id, { customerId })
}
