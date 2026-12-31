import { randomInt } from 'node:crypto'
import type { DayExceptions, WeekHours } from '@contracts/booking'
import { isOnline, onlineModes, type AppointmentDto, type AppointmentMode, type Book, type HealthcareState, type PartnerStep, type ReviewInput, type SlotListDto } from '@contracts/healthcare'
import { db } from '@/config/database'
import { logger } from '@/config/logger'
import { recordAudit } from '@/core/audit/audit'
import { freeTime, lockCalendar, takenBetween, takeTime } from '@/core/booking/calendar'
import { addDays, afterOpenMinutes, dateOf, openOn } from '@/core/booking/hours'
import { metersBetween } from '@/core/location/geo'
import { changeOrderStatus, createOrder } from '@/core/orders/orders.service'
import { postEntry } from '@/core/payments/wallet'
import { assertPaymentChoice } from '@/core/settings/payment-modes'
import type { HealthPlace, Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { anyAppointment, find, get, getForPlace, getOwn, ofCustomer, ofPlace, parts, type AppointmentRow } from './appointments.view'
import { couponFor, holdCoupon } from './coupons.service'
import { onlineModesNow } from './features'
import { flowFrom, healthcareFlow as flow } from './healthcare.flow'
import { loadOffer } from './offers.service'
import { publicDoctor, publicPlace } from './places.service'
import { callWindow, doctorOpen, dueOf, freeStarts, freeUnitStarts, lateFee, settle, shareOf } from './rules'
import { getSettings } from './settings.service'
import { closeClinicCard, tellClinic, tellCustomer } from './tell'

const module = 'healthcare'
type Tx = Prisma.TransactionClient
const MINUTE = 60_000
/** Times that one customer can hold without paying, and appointments still to come. */
const MAX_UNPAID = 2
const MAX_OPEN = 10

const refuse = (message: string, code = 'NOT_ALLOWED') => ApiError.conflict(message, code)
const taken = () => refuse('This time was just taken. Please choose another one.', 'SLOT_TAKEN')

/** Easy to read out: no 0, O, 1 or I. */
const letters = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'
const newNumber = () => 'H' + Array.from({ length: 7 }, () => letters[randomInt(letters.length)]).join('')

/* ---------- Free times ---------- */

async function loadDoctor(id: string) {
  const row = await db.healthDoctor.findFirst({ where: { id, ...publicDoctor, place: publicPlace }, include: { place: true } })
  if (!row) throw ApiError.notFound('Doctor')
  return row
}

type Free = { slots: { start: number; end: number; busyUntil: number; resourceId: string }[]; emptyReason: string }
const none = (emptyReason: string): Free => ({ slots: [], emptyReason })
const NO_TIME = 'No free time on this day. Please try another day.'

/** Why nothing at all can be booked on this day, or ''. */
async function closedReason(place: HealthPlace, date: string) {
  const { maxDaysAhead } = await getSettings()
  if (!place.isTakingBookings) return 'This clinic takes no bookings at the moment.'
  const today = dateOf(new Date())
  if (date < today) return 'This day is over.'
  return date > addDays(today, maxDaysAhead) ? `You can book up to ${maxDaysAhead} days ahead.` : ''
}

async function doctorTimes(doctor: Awaited<ReturnType<typeof loadDoctor>>, date: string): Promise<Free> {
  const closed = await closedReason(doctor.place, date)
  if (closed) return none(closed)
  const open = doctorOpen(date, doctor.place, doctor)
  if (!open.length) return none('The doctor is not available on this day.')
  const busy = (await takenBetween([doctor.id], { start: open[0]!.start, end: open.at(-1)!.end })).get(doctor.id) ?? []
  const found = freeStarts(open, busy, doctor.minutes, Date.now())
  return found.length ? { emptyReason: '', slots: found.map(({ start, end }) => ({ start, end, busyUntil: end, resourceId: doctor.id })) } : none(NO_TIME)
}

async function offerTimes(offer: Awaited<ReturnType<typeof loadOffer>>, date: string): Promise<Free> {
  const { place, units, minutes, travelMinutes } = offer
  const closed = await closedReason(place, date)
  if (closed) return none(closed)
  const open = openOn(date, place.hours as WeekHours, place.exceptions as DayExceptions)
  if (!open.length) return none('The clinic is closed on this day.')
  const last = open.at(-1)!.end + (minutes + travelMinutes) * MINUTE
  const busy = await takenBetween(units, { start: open[0]!.start, end: last })
  const work = { atHome: offer.kind !== 'checkup', minutes, travelMinutes }
  const found = freeUnitStarts(open, units.map((id) => ({ id, busy: busy.get(id) ?? [] })), work, Date.now())
  return found.length ? { emptyReason: '', slots: found.map(({ unitId, ...slot }) => ({ ...slot, resourceId: unitId })) } : none(NO_TIME)
}

const toSlots = ({ slots: found, emptyReason }: Free): SlotListDto => ({
  emptyReason, slots: found.map(({ start, end }) => ({ startAt: new Date(start).toISOString(), endAt: new Date(end).toISOString() })),
})
export const slots = async (doctorId: string, date: string) => toSlots(await doctorTimes(await loadDoctor(doctorId), date))
export const offerSlots = async (offerId: string, date: string) => toSlots(await offerTimes(await loadOffer(offerId), date))

/* ---------- Booking ---------- */

/** Until when the clinic must answer: some working minutes, and never after the appointment starts. */
async function answerTime(place: HealthPlace, startAt: Date) {
  const { answerWithinMinutes } = await getSettings()
  const by = afterOpenMinutes(Date.now(), answerWithinMinutes, place.hours as WeekHours, place.exceptions as DayExceptions)
  return new Date(Math.min(by ?? Infinity, startAt.getTime()))
}

async function checkLimits(tx: Tx, customerId: string) {
  // The new order is already saved here, so it counts too.
  await tx.$queryRaw`SELECT id FROM accounts WHERE id = ${customerId}::uuid FOR UPDATE`
  const open = await tx.order.groupBy({ by: ['status'], where: { module, customerId, status: { in: ['awaiting_payment', 'requested', 'confirmed'] } }, _count: true })
  if ((open.find(({ status }) => status === 'awaiting_payment')?._count ?? 0) > MAX_UNPAID) {
    throw refuse('Please pay for or cancel your other booking first.', 'TOO_MANY_UNPAID')
  }
  if (open.reduce((sum, { _count }) => sum + _count, 0) > MAX_OPEN) throw refuse('You have many appointments ahead. Please finish some of them first.', 'TOO_MANY_APPOINTMENTS')
}

/** What is booked, what it costs and who does it, for each kind of appointment. */
async function whatIsBooked(input: Book) {
  if (input.mode === 'home' || input.mode === 'checkup') {
    const offer = await loadOffer(input.offerId)
    if ((offer.kind === 'checkup') !== (input.mode === 'checkup')) throw ApiError.notFound('Service')
    if (input.mode === 'home' && metersBetween(offer.place, input.address.location) > offer.radiusKm * 1000) {
      throw refuse(`This service comes up to ${offer.radiusKm} km. Please choose another one or another address.`, 'TOO_FAR')
    }
    return { place: offer.place, pricePaise: offer.pricePaise, ids: { offerId: offer.id }, times: (date: string) => offerTimes(offer, date) }
  }
  const doctor = await loadDoctor(input.doctorId)
  if (isOnline(input.mode)) {
    if (!doctor.onlineModes.includes(input.mode)) throw refuse('This doctor does not offer this kind of consultation.')
    if (!(await onlineModesNow()).includes(input.mode)) throw refuse('This kind of consultation is not available now.', 'CALLS_UNAVAILABLE')
  }
  const online = isOnline(input.mode)
  const pricePaise = online ? doctor.onlineFeePaise : doctor.feePaise
  // Nobody can collect money in a call.
  if (online && pricePaise > 0 && input.payBy !== 'online') throw ApiError.validation({ payBy: 'Please pay online for this consultation.' })
  return { place: doctor.place, pricePaise, ids: { doctorId: doctor.id }, times: (date: string) => doctorTimes(doctor, date) }
}

export async function book(customerId: string, input: Book, idempotencyKey: string): Promise<AppointmentDto> {
  // A repeated request gets the appointment it made the first time, also when that has changed since.
  const earlier = await db.order.findUnique({ where: { customerId_idempotencyKey: { customerId, idempotencyKey } } })
  if (earlier) return getOwn(customerId, earlier.id)

  const [{ place, pricePaise, ids, times }, settings] = await Promise.all([whatIsBooked(input), getSettings()])
  const isCare = input.mode === 'home' || input.mode === 'checkup'
  const asked = { code: input.couponCode, placeId: place.id, usedFor: isCare ? ('care' as const) : ('doctor' as const), amountPaise: pricePaise }
  const coupon = await couponFor(customerId, asked)
  const feePaise = pricePaise - (coupon?.couponPaise ?? 0)
  if (input.expectedFeePaise !== feePaise) throw refuse('The fee has changed. Please check it again.', 'PRICE_CHANGED')
  const startAt = new Date(input.startAt)
  const { slots: free, emptyReason } = await times(dateOf(startAt))
  const slot = free.find(({ start }) => start === startAt.getTime())
  if (!slot) throw emptyReason ? refuse(emptyReason, 'SLOT_TAKEN') : taken()
  if (feePaise > 0) await assertPaymentChoice(input.payBy === 'clinic' ? 'cash' : 'online')

  const paysNow = input.payBy === 'online' && feePaise > 0
  const initial = paysNow ? 'awaiting_payment' : place.autoConfirm ? 'confirmed' : 'requested'
  const answerBy = paysNow ? new Date(Date.now() + settings.payWithinMinutes * MINUTE) : initial === 'requested' ? await answerTime(place, startAt) : null
  const endAt = new Date(slot.end)

  const order = await createOrder({
    module, flow: flowFrom(initial), customerId, totalPaise: feePaise, idempotencyKey,
    alsoSave: async (tx, { id }) => {
      await checkLimits(tx, customerId)
      // Two people who want the same time wait for each other here, and the second one is told that it is gone.
      await lockCalendar(tx, [slot.resourceId])
      await holdCoupon(tx, coupon, customerId, asked)
      await tx.healthAppointment.create({
        data: {
          orderId: id, number: newNumber(), placeId: place.id, ...ids, mode: input.mode, startAt, endAt, payBy: input.payBy, answerBy, ...coupon,
          ...(input.mode === 'home' ? { address: input.address } : {}),
          ...(input.mode === 'chat' ? { chatConsentAt: new Date() } : {}),
          patientName: input.patient.name, patientAge: input.patient.age, patientPhone: input.patient.phone,
          patientGender: input.patient.gender ?? '', bookedFor: input.patient.bookedFor ?? '', isFollowUp: input.isFollowUp,
          // An online consultation starts when both sides have joined.
          arrivalCode: isOnline(input.mode) ? '' : String(randomInt(10_000)).padStart(4, '0'),
          commissionBps: settings.commissionBps, freeCancelHours: settings.freeCancelHours, lateFeeBps: settings.lateFeeBps,
        },
      })
      await takeTime(tx, module, id, [{ resourceId: slot.resourceId, start: slot.start, end: slot.busyUntil }])
    },
  })
  if (initial !== 'awaiting_payment') void tellClinic(order.id)
  return getOwn(customerId, order.id)
}

/* ---------- Ending early ---------- */

/** A payment, a cancellation and a bill at the same moment wait for each other here. */
async function lock(tx: Tx, orderId: string): Promise<AppointmentRow> {
  await tx.$queryRaw`SELECT order_id FROM health_appointments WHERE order_id = ${orderId}::uuid FOR UPDATE`
  return tx.healthAppointment.findUniqueOrThrow({ where: { orderId }, include: parts })
}

type Ending = { to: 'cancelled' | 'declined' | 'expired' | 'no_show'; actorId?: string; reason: string; byCustomer?: boolean }

/** Everything goes back to the wallet of the customer, except a late fee when it was the customer who did not come. */
async function end(orderId: string, { to, actorId, reason, byCustomer = false }: Ending) {
  await changeOrderStatus({
    module, flow, id: orderId, to, reason, ...(actorId ? { actorId } : {}),
    alsoSave: async (tx, before) => {
      const row = await lock(tx, orderId)
      // Paid in the last second: `settlePaid` goes on with it instead.
      if (to === 'expired' && row.paidPaise > 0) throw refuse('This appointment was just paid.', 'ORDER_CHANGED')
      const keptPaise = to === 'no_show' || byCustomer ? lateFee(row, before.status as HealthcareState) : 0
      const commissionPaise = shareOf(keptPaise, row.commissionBps)
      const refundPaise = row.paidPaise - keptPaise
      await tx.healthAppointment.update({ where: { orderId }, data: { refundPaise, commissionPaise, reason, answerBy: null } })
      await freeTime(tx, orderId)
      await postEntry(tx, { accountId: before.customerId, amountPaise: refundPaise, kind: 'refund', reference: `healthcare-refund:${orderId}` })
      await postEntry(tx, {
        accountId: row.place.ownerId, amountPaise: keptPaise - commissionPaise, kind: 'healthcare.late-fee', reference: `healthcare-fee:${orderId}`,
      })
    },
  })
  void closeClinicCard(orderId)
  if (!byCustomer) void tellCustomer(orderId)
}

export async function cancelAsCustomer(customerId: string, orderId: string, reason: string) {
  const { order } = await find(ofCustomer(customerId), orderId)
  if (order.status === 'arrived') throw refuse('This appointment has already started. Please talk to the clinic.')
  await end(orderId, { to: 'cancelled', actorId: customerId, reason, byCustomer: true })
  return getOwn(customerId, orderId)
}
export async function cancelAsAdmin(staffId: string, orderId: string, reason: string) {
  await find(anyAppointment, orderId)
  await end(orderId, { to: 'cancelled', actorId: staffId, reason })
  await recordAudit(staffId, 'healthcare.appointment.cancel', 'order', orderId, { reason })
  return get(anyAppointment, orderId)
}

/* ---------- Paying online ---------- */

/** What core/payments asks before it starts a payment. */
export async function amountDue(tx: Tx, orderId: string) {
  const row = await tx.healthAppointment.findUniqueOrThrow({ where: { orderId }, include: { order: true } })
  const due = dueOf(row.order.status, Number(row.order.totalPaise), row.paidPaise)
  if (!due) throw refuse('There is nothing to pay for this appointment.', 'NOTHING_TO_PAY')
  return due
}

/** False when it was paid already or ended in the meantime: the money then goes to the wallet of the customer. */
export async function onPaid(tx: Tx, orderId: string, amountPaise: number) {
  const row = await lock(tx, orderId)
  if (dueOf(row.order.status, Number(row.order.totalPaise), row.paidPaise) !== amountPaise) return false
  await tx.healthAppointment.update({ where: { orderId }, data: { paidPaise: { increment: amountPaise } } })
  // The payment is saved a moment later. If the server stops before that, the sweep and the next look do this.
  if (row.order.status === 'awaiting_payment') setTimeout(() => void settlePaid(orderId), 500)
  return true
}

/** Two of these can run at once. The second one finds the work done. */
const ignoreConflict = (error: unknown) => {
  if (!(error instanceof ApiError)) throw error
}

/** A paid appointment goes on: confirmed at once, or to the clinic to answer. */
export async function settlePaid(orderId: string) {
  try {
    const row = await find(anyAppointment, orderId)
    if (row.order.status !== 'awaiting_payment' || row.paidPaise < Number(row.order.totalPaise)) return
    const { autoConfirm } = row.place
    const answerBy = autoConfirm ? null : await answerTime(row.place, row.startAt)
    const isMine = await changeOrderStatus({
      module, flow, id: orderId, to: autoConfirm ? 'confirmed' : 'requested',
      alsoSave: async (tx) => void (await tx.healthAppointment.update({ where: { orderId }, data: { answerBy } })),
    }).then(() => true, ignoreConflict)
    if (isMine) void tellClinic(orderId)
  } catch (error) {
    logger.error({ error, orderId }, 'A paid appointment did not go on yet')
  }
}

export async function customerAppointment(customerId: string, orderId: string) {
  const row = await find(ofCustomer(customerId), orderId)
  if (row.order.status === 'awaiting_payment' && row.paidPaise > 0) await settlePaid(orderId)
  return getOwn(customerId, orderId)
}

/* ---------- The clinic ---------- */

async function complete(ownerId: string, orderId: string, paidBy: string | null) {
  await changeOrderStatus({
    module, flow, id: orderId, to: 'completed', actorId: ownerId,
    alsoSave: async (tx, { customerId }) => {
      const row = await lock(tx, orderId)
      const bill = settle(Number(row.order.totalPaise), row.paidPaise, row.commissionBps, row.couponPaise)
      if (bill.collectPaise && !paidBy) throw ApiError.validation({ paidBy: 'Choose how the patient paid.' })
      await tx.healthAppointment.update({
        where: { orderId },
        data: { collectedPaise: bill.collectPaise, collectedBy: bill.collectPaise ? paidBy! : '', refundPaise: bill.refundPaise, commissionPaise: bill.commissionPaise, completedAt: new Date() },
      })
      await freeTime(tx, orderId, new Date())
      await postEntry(tx, { accountId: customerId, amountPaise: bill.refundPaise, kind: 'refund', reference: `healthcare-refund:${orderId}` })
      await postEntry(tx, { accountId: row.place.ownerId, amountPaise: bill.clinicPaise, kind: 'healthcare.appointment', reference: `healthcare:${orderId}` })
    },
  })
}

export async function partnerStep(ownerId: string, placeId: string, orderId: string, step: PartnerStep) {
  const scope = ofPlace(placeId)
  const row = await find(scope, orderId)
  const online = isOnline(row.mode as AppointmentMode)
  if (step.to === 'confirmed') {
    // The flow allows this step after a payment, but only `settlePaid` may take it.
    if (row.order.status === 'awaiting_payment') throw refuse('The customer has not paid yet.')
    await changeOrderStatus({
      module, flow, id: orderId, to: 'confirmed', actorId: ownerId,
      alsoSave: async (tx) => void (await tx.healthAppointment.update({ where: { orderId }, data: { answerBy: null } })),
    })
    void closeClinicCard(orderId)
    void tellCustomer(orderId)
  } else if (step.to === 'arrived') {
    if (online) throw refuse('An online consultation starts when both sides have joined.')
    if (dateOf(row.startAt) !== dateOf(new Date())) throw refuse('A patient can arrive on the day of the appointment.')
    if (step.code !== undefined && step.code !== row.arrivalCode) throw ApiError.validation({ code: 'This code is not right. Ask the patient to open the appointment in the app.' })
    await changeOrderStatus({
      module, flow, id: orderId, to: 'arrived', actorId: ownerId,
      alsoSave: async (tx) => void (await tx.healthAppointment.update({ where: { orderId }, data: { isArrivalChecked: step.code !== undefined } })),
    })
  } else if (step.to === 'completed') {
    await complete(ownerId, orderId, step.paidBy)
  } else if (step.to === 'no_show') {
    if (row.startAt > new Date()) throw refuse('The appointment has not started yet.')
    // Otherwise a clinic that never joined could keep the late fee.
    if (online && !row.clinicJoinedAt) throw refuse('Please join first and wait for the patient.')
    if (online && row.customerJoinedAt) throw refuse('The patient was there. Please cancel it instead, or join again.')
    await end(orderId, { to: 'no_show', actorId: ownerId, reason: 'The patient did not come.' })
  } else {
    await end(orderId, { to: step.to, actorId: ownerId, reason: step.reason })
  }
  return getForPlace(placeId, orderId)
}

/* ---------- Feedback ---------- */

export async function review(customerId: string, orderId: string, input: ReviewInput) {
  const row = await find(ofCustomer(customerId), orderId)
  if (row.order.status !== 'completed') throw refuse('You can rate an appointment after it is finished.', 'NOT_COMPLETED')
  await db.$transaction(async (tx) => {
    const { count } = await tx.healthReview.createMany({ data: [{ appointmentId: orderId, doctorId: row.doctorId, offerId: row.offerId, customerId, ...input }], skipDuplicates: true })
    if (!count) throw refuse('You have already rated this appointment.', 'ALREADY_REVIEWED')
    const data = { ratingSum: { increment: input.rating }, ratingCount: { increment: 1 } }
    if (row.doctorId) await tx.healthDoctor.update({ where: { id: row.doctorId }, data })
    if (row.offerId) await tx.healthOffer.update({ where: { id: row.offerId }, data })
  })
}

/* ---------- Time limits ---------- */

/** Runs in the worker every minute. */
export async function sweepAppointments() {
  const rows = await db.healthAppointment.findMany({
    where: { answerBy: { lte: new Date() }, order: { status: { in: ['awaiting_payment', 'requested'] } } },
    include: { order: true }, orderBy: { answerBy: 'asc' }, take: 200,
  })
  for (const { orderId, order, paidPaise } of rows) {
    if (order.status === 'requested') await end(orderId, { to: 'declined', reason: 'The clinic did not answer in time.' }).catch(ignoreConflict)
    else if (paidPaise > 0) await settlePaid(orderId)
    else await end(orderId, { to: 'expired', reason: 'The appointment was not paid in time.' }).catch(ignoreConflict)
  }
  // The clinic never came to the call or chat: the customer gets everything back without asking for it.
  const missed = await db.healthAppointment.findMany({
    where: { mode: { in: [...onlineModes] }, clinicJoinedAt: null, endAt: { lte: new Date() }, order: { status: 'confirmed' } }, orderBy: { endAt: 'asc' }, take: 200,
  })
  for (const { orderId, startAt, endAt } of missed) {
    if (callWindow({ startAt, endAt }).until <= new Date()) await end(orderId, { to: 'cancelled', reason: 'The doctor did not join the consultation.' }).catch(ignoreConflict)
  }
}
