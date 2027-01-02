import type { z } from 'zod'
import { workOf, type BookingDto, type BookingState, type BookService, type ServiceType } from '@contracts/pet-care'
import type { cancelForSchema } from '@contracts/pet-care/admin'
import type { addExtraSchema, CheckIn, FinishBooking, refuseSchema } from '@contracts/pet-care/partner'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import { metersBetween } from '@/core/location/geo'
import { changeOrderStatus, createOrder } from '@/core/orders/orders.service'
import { lockWallet, postEntry } from '@/core/payments/wallet'
import type { Account, Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { billOf, bookingDtos, bookingParts, isLessonRunning, partnerBookingDtos, statusOf, type BookingRow } from './bookings.view'
import { allow, mayRead } from './consents.service'
import { dateOf, EARLY_MINUTES, isTooEarly, momentOf, plusMinutes, today } from './days'
import { choose, slotsOn } from './discover.service'
import { cancelRefund, heldOf, refundWithoutService, settle } from './money'
import { bookingFlow as flow, nextBookingStates, payableBooking, type Actor } from './pet-care.flow'
import { healthOf, sealed } from './pets.service'
import { visible } from './providers.service'
import { finishUsed, giveTime, missLesson, reserveLesson, useLesson } from './packs.service'
import { stepNotice, tellCustomer } from './notices'
import { closeRequest, tellBooking } from './push'
import { getSettings } from './settings.service'

const module = 'pet-care'
/** A clinic that was allowed to read the records keeps that for follow-up questions. */
const SHARE_DAYS = 30
/** The trainer has this long to write a lesson down. */
const LESSON_CLOSE_HOURS = 24
type Tx = Prisma.TransactionClient

/* ---------- Finding one ---------- */

type Whose = { customerId: string } | { providerId: string } | null
const mine = (whose: Whose): Prisma.PetBookingWhereInput =>
  !whose ? {} : 'customerId' in whose ? { order: { customerId: whose.customerId } } : { providerId: whose.providerId }

/** Someone else's booking is "not found". */
async function find(id: string, whose: Whose) {
  const row = await db.petBooking.findFirst({ where: { orderId: id, ...mine(whose) }, include: bookingParts })
  if (!row) throw ApiError.notFound('Booking')
  return row
}
export const getBooking = async (customerId: string, id: string) => (await bookingDtos([await find(id, { customerId })]))[0]!
export const getForPartner = async (providerId: string, id: string) => (await partnerBookingDtos([await find(id, { providerId })]))[0]!
const getForAdmin = async (id: string) => (await bookingDtos([await find(id, null)]))[0]!

export const listBookings = async (customerId: string) =>
  bookingDtos(await db.petBooking.findMany({ where: { order: { customerId } }, include: bookingParts, orderBy: { startsAt: 'desc' }, take: 200 }))

export const listForPartner = async (providerId: string, { from, to }: { from: string; to: string }) =>
  partnerBookingDtos(
    await db.petBooking.findMany({
      where: { providerId, startsAt: { gte: momentOf(from, '00:00'), lt: momentOf(to, '24:00') } }, include: bookingParts, orderBy: { startsAt: 'asc' }, take: 500,
    })
  )

export const listForAdmin = async (status?: BookingState) =>
  bookingDtos(await db.petBooking.findMany({ where: status ? { order: { status } } : {}, include: bookingParts, orderBy: { createdAt: 'desc' }, take: 500 }))

/* ---------- Booking ---------- */

export async function book(customer: Account, providerId: string, input: BookService, idempotencyKey: string): Promise<BookingDto> {
  const customerId = customer.id
  const earlier = await db.order.findUnique({ where: { customerId_idempotencyKey: { customerId, idempotencyKey } } })
  if (earlier) return getBooking(customerId, earlier.id)

  const { packId } = input
  const { provider, service, addOns, pet, quote: price } = await choose(customerId, providerId, input, packId !== null)
  if (service.serviceType === 'lesson' && !packId) throw ApiError.conflict('Lessons need a plan. Book an assessment first.', 'NO_PLAN')
  if (packId && service.serviceType !== 'lesson') throw ApiError.validation({ packId: 'A plan only pays for lessons.' })
  if (packId && addOns.length) throw ApiError.validation({ addOnIds: 'Book an extra by itself. It is not part of the plan.' })
  // The lessons were paid with the plan, wherever they are.
  const quote = packId ? { ...price, totalPaise: 0, visitFeePaise: 0, lines: [{ kind: 'service' as const, name: `${service.name}, 1 lesson of the plan`, amountPaise: 0 }] } : price
  if (quote.totalPaise !== input.expectedTotalPaise) throw ApiError.conflict('The price has changed. Please check it again.', 'PRICE_CHANGED')
  if (input.address) {
    const km = metersBetween(provider, input.address.location) / 1000
    if (km > provider.homeRadiusKm) throw ApiError.validation({ address: `This partner comes up to ${provider.homeRadiusKm} km.` })
  }
  const startsAt = new Date(input.startsAt)
  const day = today(startsAt)
  const isVaccinationNeeded = [service, ...addOns].some(({ needsVaccination }) => needsVaccination)
  if (isVaccinationNeeded && !(pet.nextVaccination && pet.nextVaccination.validUntil >= day)) {
    throw ApiError.validation({ petId: `This partner needs a valid vaccination. Add it to ${pet.name} first.` })
  }
  const { replyMinutes } = await getSettings()
  const answer = plusMinutes(new Date(), replyMinutes)

  const order = await createOrder({
    module, flow, customerId, totalPaise: quote.totalPaise, idempotencyKey,
    alsoSave: async (tx, { id }) => {
      // One booking of a provider at a time, so the last place is sold once.
      await tx.$queryRaw`SELECT id FROM pet_providers WHERE id = ${provider.id}::uuid FOR UPDATE`
      const free = await slotsOn(tx, provider.id, { day, place: input.place, minutes: quote.minutes })
      if (!free.some((at) => at.getTime() === startsAt.getTime())) throw ApiError.conflict('This time is no longer free. Please choose another one.', 'NOT_FREE')
      await mustBeFree(tx, pet, startsAt, plusMinutes(startsAt, quote.minutes))
      if (packId) await reserveLesson(tx, packId, { customerId, petId: pet.id, providerId: provider.id, serviceId: service.id, day })
      await tx.petBooking.create({
        data: {
          orderId: id, petId: pet.id, providerId: provider.id, serviceId: service.id, packId, customerName: customer.name, customerPhone: customer.phone,
          place: input.place, ...(input.address ? { address: input.address } : {}), startsAt, endsAt: plusMinutes(startsAt, quote.minutes),
          reason: sealed(input.reason), photos: input.photos, replyBy: answer < startsAt ? answer : startsAt,
          commissionBps: provider.commissionBps, visitFeePaise: quote.visitFeePaise, paymentStatus: packId ? 'not_needed' : 'due',
        },
      })
      const now = Date.now()
      // A little apart, so the bill keeps its order.
      await tx.petBillLine.createMany({ data: quote.lines.map((line, i) => ({ ...line, orderId: id, createdAt: new Date(now + i) })) })
      if (input.shareHealth) await allow(tx, pet.id, provider.id, plusMinutes(startsAt, SHARE_DAYS * 24 * 60))
    },
  })
  void tellBooking(order.id)
  return getBooking(customerId, order.id)
}

/** A pet is in one place at a time, so a second tap or a second clinic for the same time is refused. */
async function mustBeFree(tx: Tx, pet: { id: string; name: string }, from: Date, until: Date) {
  await tx.$queryRaw`SELECT id FROM pet_profiles WHERE id = ${pet.id}::uuid FOR UPDATE`
  const other = await tx.petBooking.findFirst({
    where: { petId: pet.id, startsAt: { lt: until }, endsAt: { gt: from }, order: { status: { in: ['requested', 'confirmed', 'checked_in', 'in_service'] } } },
    select: { orderId: true },
  })
  if (other) throw ApiError.conflict(`${pet.name} already has a booking at this time. Cancel that one first, or choose another time.`, 'PET_BUSY')
}

/* ---------- Changing the status ---------- */

/** A payment, an approved extra and a cancellation at the same moment wait for each other. */
async function lock(tx: Tx, id: string) {
  await tx.$queryRaw`SELECT order_id FROM pet_bookings WHERE order_id = ${id}::uuid FOR UPDATE`
  return tx.petBooking.findUniqueOrThrow({ where: { orderId: id }, include: bookingParts })
}

type Move = { id: string; to: BookingState; actor: Actor; actorId?: string; reason?: string; save?: (tx: Tx, row: BookingRow) => Promise<Prisma.PetBookingUncheckedUpdateInput> }

/** Changes the status when this person may do so, together with what belongs to it. */
async function move({ id, to, actor, actorId, reason, save }: Move) {
  const notice = stepNotice('booking', { id, to, actor })
  await changeOrderStatus({
    module, flow, id, to, ...(actorId ? { actorId } : {}), ...(reason ? { reason } : {}),
    alsoSave: async (tx, before) => {
      if (!nextBookingStates(actor, before.status as BookingState).includes(to)) throw ApiError.conflict('This cannot be done now.', 'INVALID_TRANSITION')
      // First the wallet, as a payment out of it does. Otherwise the two could wait for each other.
      await lockWallet(tx, before.customerId)
      const row = await lock(tx, id)
      const data = (await save?.(tx, row)) ?? {}
      const refundPaise = (data.refundPaise as number | undefined) ?? 0
      if (refundPaise) await postEntry(tx, { accountId: before.customerId, amountPaise: refundPaise, kind: 'refund', reference: `pet-refund:${id}` })
      await tx.petBooking.update({ where: { orderId: id }, data })
      const isMissed = !row.checkedInAt && row.startsAt <= new Date()
      if (row.packId && (to === 'declined' || (to === 'cancelled' && (actor === 'partner' || actor === 'system' || isMissed)))) await giveTime(tx, row.packId)
      const after = await tx.petBooking.findUniqueOrThrow({ where: { orderId: id }, include: bookingParts })
      await tx.petBooking.update({ where: { orderId: id }, data: { paymentStatus: billOf(after).paymentStatus } })
      notice.saved(before, { at: row.startsAt, isDue: billOf(after).duePaise > 0, isRefunded: refundPaise > 0 })
    },
  })
  notice.send()
  if (to !== 'checked_in' && to !== 'in_service' && to !== 'completed') void closeRequest(id)
}

/** Ends it without the service. The amount that goes back depends on who ends it, and when. */
async function cancel(id: string, by: 'customer' | 'partner' | 'admin', actorId: string, reason: string, keepFee = false) {
  const { freeCancelHours } = await getSettings()
  await move({
    id, to: 'cancelled', actor: by, actorId, reason,
    save: async (_tx, row) => {
      const now = new Date()
      // Otherwise a missed lesson would never count.
      if (by === 'customer' && isLessonRunning(row, now)) throw ApiError.conflict('This lesson has already started. Please call the trainer.', 'STARTED')
      return {
        cancelReason: reason,
        refundPaise: cancelRefund({ by, paidPaise: heldOf(row), visitFeePaise: row.visitFeePaise, startsAt: row.startsAt, now, freeCancelHours, keepFee }),
      }
    },
  })
}

export async function cancelOwn(customerId: string, id: string, reason: string) {
  await find(id, { customerId })
  await cancel(id, 'customer', customerId, reason)
  return getBooking(customerId, id)
}

export async function cancelForAdmin(staffId: string, id: string, { reason, keepFee }: z.infer<typeof cancelForSchema>) {
  await find(id, null)
  await cancel(id, 'admin', staffId, reason, keepFee)
  await recordAudit(staffId, 'pet-care.booking.cancel', 'order', id, { reason, keepFee })
  return getForAdmin(id)
}

/** The partner began and never finished, so the money stays with nobody. It counts as done; what the owner did not agree to is not charged. */
export async function endForAdmin(staffId: string, id: string, note: string) {
  const { endsAt, packId, startsAt } = await find(id, null)
  if (endsAt > new Date()) throw ApiError.conflict('The time of this booking is not over yet.', 'TOO_EARLY')
  await move({
    id, to: 'completed', actor: 'admin', actorId: staffId, reason: note,
    save: async (tx, row) => {
      if (packId) await useLesson(tx, packId, { bookingId: id, day: today(startsAt) })
      await tx.petBillLine.updateMany({ where: { orderId: id, status: 'proposed' }, data: { status: 'rejected' } })
      return { completedAt: new Date(), refundPaise: settle(billOf(row).totalPaise, heldOf(row)).refundPaise }
    },
  })
  if (packId) await finishUsed(packId)
  await recordAudit(staffId, 'pet-care.booking.end', 'order', id, { note })
  return getForAdmin(id)
}

/* ---------- The bill ---------- */

/** The owner answers an extra charge while the pet is there. Until then it does not count. */
export async function answerExtra(customerId: string, id: string, lineId: string, approve: boolean) {
  await find(id, { customerId })
  await db.$transaction(async (tx) => {
    const row = await lock(tx, id)
    if (!isThere(row)) throw ApiError.conflict('The service has ended. This can no longer be answered.', 'TOO_LATE')
    const { count } = await tx.petBillLine.updateMany({
      where: { id: lineId, orderId: id, status: 'proposed' }, data: { status: approve ? 'approved' : 'rejected', answeredAt: new Date() },
    })
    if (!count) throw ApiError.conflict('This was already answered.', 'ALREADY_ANSWERED')
    await savePaymentStatus(tx, id)
  })
  return getBooking(customerId, id)
}
const isThere = (row: BookingRow) => ['checked_in', 'in_service'].includes(statusOf(row))

async function savePaymentStatus(tx: Tx, id: string) {
  const row = await tx.petBooking.findUniqueOrThrow({ where: { orderId: id }, include: bookingParts })
  await tx.petBooking.update({ where: { orderId: id }, data: { paymentStatus: billOf(row).paymentStatus } })
}

export const isBooking = async (tx: Tx, id: string) => (await tx.petBooking.count({ where: { orderId: id } })) > 0
const dueNow = (row: BookingRow) => (payableBooking.includes(statusOf(row)) ? billOf(row).duePaise : 0)

export async function bookingDue(tx: Tx, id: string) {
  const due = dueNow(await tx.petBooking.findUniqueOrThrow({ where: { orderId: id }, include: bookingParts }))
  if (!due) throw ApiError.conflict('There is nothing to pay for this booking now.', 'NOTHING_TO_PAY')
  return due
}
/** False when the bill changed meanwhile: the money then goes to the balance of the customer. */
export async function onBookingPaid(tx: Tx, id: string, amountPaise: number) {
  if (dueNow(await lock(tx, id)) !== amountPaise) return false
  await tx.petBooking.update({ where: { orderId: id }, data: { paidOnlinePaise: { increment: amountPaise } } })
  await savePaymentStatus(tx, id)
  return true
}

/* ---------- The partner ---------- */

export async function confirm(actorId: string, providerId: string, id: string) {
  const { replyBy } = await find(id, { providerId })
  if (replyBy < new Date()) throw ApiError.conflict('The time to answer is over.', 'TOO_LATE')
  if (!(await db.petProvider.count({ where: { AND: [{ id: providerId }, visible()] } }))) {
    throw ApiError.conflict('You can take bookings again once our team has approved you.', 'NOT_APPROVED')
  }
  await move({ id, to: 'confirmed', actor: 'partner', actorId })
  void closeRequest(id)
  return getForPartner(providerId, id)
}

export async function decline(actorId: string, providerId: string, id: string, reason: string) {
  await find(id, { providerId })
  await move({ id, to: 'declined', actor: 'partner', actorId, reason, save: async () => ({ cancelReason: reason }) })
  return getForPartner(providerId, id)
}

export async function cancelForPartner(actorId: string, providerId: string, id: string, reason: string) {
  await find(id, { providerId })
  await cancel(id, 'partner', actorId, reason)
  return getForPartner(providerId, id)
}

export async function checkIn(actorId: string, providerId: string, id: string, input: CheckIn) {
  const { service } = await find(id, { providerId })
  if (service.needsVaccination && !input.isVaccinationChecked) {
    throw ApiError.validation({ isVaccinationChecked: 'Check the vaccination first. Without a valid one you can refuse the pet.' })
  }
  if (workOf[service.serviceType as ServiceType] === 'grooming' && !input.skinCheck) {
    throw ApiError.validation({ skinCheck: 'Write down how the skin looks before you start.' })
  }
  await move({
    id, to: 'checked_in', actor: 'partner', actorId,
    save: async (tx, { petId, startsAt }) => {
      if (isTooEarly(startsAt)) throw ApiError.conflict(`You can start from ${EARLY_MINUTES} minutes before the agreed time.`, 'TOO_EARLY')
      if (input.weightGrams) await tx.petProfile.update({ where: { id: petId }, data: { weightGrams: input.weightGrams } })
      return {
        checkedInAt: new Date(), isVaccinationChecked: input.isVaccinationChecked, skinCheck: input.skinCheck, beforePhotos: input.beforePhotos,
      }
    },
  })
  return getForPartner(providerId, id)
}

export async function begin(actorId: string, providerId: string, id: string) {
  await find(id, { providerId })
  await move({ id, to: 'in_service', actor: 'partner', actorId })
  return getForPartner(providerId, id)
}

const keepVisitFee = async (_tx: Tx, row: BookingRow) => ({ refundPaise: refundWithoutService(heldOf(row), row.visitFeePaise) })

/** The pet is here, but it is not safe to go on. */
export async function refuse(actorId: string, providerId: string, id: string, { reason, note }: z.infer<typeof refuseSchema>) {
  await find(id, { providerId })
  await move({
    id, to: 'refused', actor: 'partner', actorId, reason,
    save: async (tx, row) => ({ ...(await keepVisitFee(tx, row)), refusalReason: reason, cancelReason: note }),
  })
  return getForPartner(providerId, id)
}

export async function noShow(actorId: string, providerId: string, id: string) {
  const { startsAt, packId } = await find(id, { providerId })
  if (startsAt > new Date()) throw ApiError.conflict('The time of this booking has not come yet.', 'TOO_EARLY')
  const { training: { freeMisses } } = await getSettings()
  await move({
    id, to: 'no_show', actor: 'partner', actorId,
    save: async (tx, row) => {
      if (packId) await missLesson(tx, packId, { bookingId: id, day: today(startsAt), freeMisses })
      return keepVisitFee(tx, row)
    },
  })
  if (packId) await finishUsed(packId)
  return getForPartner(providerId, id)
}

export async function addExtra(providerId: string, id: string, { name, amountPaise }: z.infer<typeof addExtraSchema>) {
  const { order } = await find(id, { providerId })
  await db.$transaction(async (tx) => {
    const row = await lock(tx, id)
    if (!isThere(row)) throw ApiError.conflict('Add an extra while the pet is with you.', 'NOT_CHECKED_IN')
    if (row.lines.length >= 40) throw ApiError.conflict('This bill has too many lines.', 'TOO_MANY_LINES')
    await tx.petBillLine.create({ data: { orderId: id, kind: 'extra', name, amountPaise, status: 'proposed' } })
  })
  tellCustomer(order.customerId, id, 'Please answer about an extra', 'It is done only if you agree in the app.')
  return getForPartner(providerId, id)
}

export async function finish(actorId: string, providerId: string, id: string, input: FinishBooking) {
  const { service, packId, startsAt } = await find(id, { providerId })
  const { vaccine, prescription, visitNote, nextVisitOn, afterPhotos, discountPaise } = input
  if (workOf[service.serviceType as ServiceType] !== 'veterinary' && (vaccine || prescription)) {
    throw ApiError.validation({ [vaccine ? 'vaccine' : 'prescription']: 'Only a vet writes this.' })
  }
  if (vaccine && vaccine.validUntil < today()) throw ApiError.validation({ vaccine: 'This vaccination has already ended.' })
  if (nextVisitOn && nextVisitOn < today()) throw ApiError.validation({ nextVisitOn: 'This day is over.' })
  await move({
    id, to: 'completed', actor: 'partner', actorId,
    save: async (tx, row) => {
      // The only moment a lesson of a plan is used.
      if (packId) await useLesson(tx, packId, { bookingId: id, day: today(startsAt) })
      const before = billOf(row).totalPaise
      if (discountPaise > before) throw ApiError.validation({ discountPaise: 'This is more than the bill.' })
      if (discountPaise) await tx.petBillLine.create({ data: { orderId: id, kind: 'discount', name: 'Discount', amountPaise: -discountPaise } })
      // What the owner did not approve is not charged.
      await tx.petBillLine.updateMany({ where: { orderId: id, status: 'proposed' }, data: { status: 'rejected' } })
      if (vaccine) {
        await tx.petHealthRecord.create({
          data: {
            petId: row.petId, kind: 'vaccination', title: vaccine.name, vaccine: vaccine.vaccine, batch: vaccine.batch, happenedOn: dateOf(today()), validUntil: dateOf(vaccine.validUntil),
            providerId, orderId: id,
          },
        })
      }
      return {
        completedAt: new Date(), visitNote: sealed(visitNote), prescription: sealed(prescription), afterPhotos, nextVisitOn: dateOf(nextVisitOn),
        refundPaise: settle(before - discountPaise, heldOf(row)).refundPaise,
      }
    },
  })
  if (packId) await finishUsed(packId)
  return getForPartner(providerId, id)
}

/** The partner took the rest in cash. A different amount means that the bill changed, or a mistake. */
export async function takeCash(actorId: string, providerId: string, id: string, amountPaise: number) {
  await find(id, { providerId })
  await db.$transaction(async (tx) => {
    const row = await lock(tx, id)
    const due = statusOf(row) === 'confirmed' ? 0 : dueNow(row)
    if (!due) throw ApiError.conflict('There is nothing to pay for this booking now.', 'NOTHING_TO_PAY')
    if (due !== amountPaise) throw ApiError.validation({ amountPaise: `Exactly ₹${(due / 100).toFixed(2)} is still to pay.` })
    await tx.petBooking.update({ where: { orderId: id }, data: { paidCashPaise: { increment: amountPaise } } })
    await savePaymentStatus(tx, id)
  })
  await recordAudit(actorId, 'pet-care.booking.cash', 'order', id, { amountPaise })
  return getForPartner(providerId, id)
}

/** The records of the pet, only with the owner's consent and only while there is work on it. Each look is written down. */
export async function healthForPartner(actorId: string, providerId: string, id: string) {
  const row = await find(id, { providerId })
  const isOpen = nextBookingStates('partner', statusOf(row)).length > 0
  if (!isOpen || !(await mayRead(row.petId, providerId))) {
    throw new ApiError(403, 'The owner has not shared the health records with you.', 'NO_CONSENT')
  }
  await recordAudit(actorId, 'pet-care.health.read', 'pet_profile', row.petId, { orderId: id, providerId })
  return healthOf(row.petId)
}

/* ---------- Time limits ---------- */

/** Runs in the worker. A request without an answer is declined, and its time is free again. */
export async function declineUnanswered() {
  const late = await db.petBooking.findMany({ where: { replyBy: { lte: new Date() }, order: { status: 'requested' } }, select: { orderId: true }, take: 100 })
  const reason = 'The partner did not answer in time.'
  for (const { orderId } of late) {
    await move({ id: orderId, to: 'declined', actor: 'system', reason, save: async () => ({ cancelReason: reason }) }).catch((error: unknown) => {
      // Answered at this very moment.
      if (!(error instanceof ApiError)) throw error
    })
  }
}

/** Runs in the worker. A lesson of a plan holds the plan until it is written down, so a day later it ends by itself: one that was started was held. */
export async function closeLessons() {
  const late = await db.petBooking.findMany({
    where: { packId: { not: null }, endsAt: { lte: plusMinutes(new Date(), -LESSON_CLOSE_HOURS * 60) }, order: { status: { in: ['confirmed', 'checked_in', 'in_service'] } } },
    include: { order: true }, take: 100,
  })
  const notHeld = 'The trainer did not write down that this lesson took place.'
  for (const { orderId: id, packId, startsAt, order } of late) {
    const isHeld = order.status === 'in_service'
    await move({
      id, to: isHeld ? 'completed' : 'cancelled', actor: 'system', reason: isHeld ? 'The trainer did not finish it.' : notHeld,
      save: async (tx, row) => {
        if (!isHeld) return { cancelReason: notHeld, refundPaise: heldOf(row) }
        await useLesson(tx, packId!, { bookingId: id, day: today(startsAt) })
        await tx.petBillLine.updateMany({ where: { orderId: id, status: 'proposed' }, data: { status: 'rejected' } })
        return { completedAt: new Date() }
      },
    }).catch((error: unknown) => {
      if (!(error instanceof ApiError)) throw error
    })
    if (isHeld) await finishUsed(packId!)
  }
}
