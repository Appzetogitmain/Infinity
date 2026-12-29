import { randomInt } from 'node:crypto'
import type { DayExceptions, WeekHours } from '@contracts/booking'
import type { AppointmentDto, Book, HealthcareState, PartnerStep, ReviewInput, SlotListDto } from '@contracts/healthcare'
import { db } from '@/config/database'
import { logger } from '@/config/logger'
import { recordAudit } from '@/core/audit/audit'
import { freeTime, lockCalendar, takenBetween, takeTime } from '@/core/booking/calendar'
import { addDays, afterOpenMinutes, dateOf } from '@/core/booking/hours'
import { changeOrderStatus, createOrder } from '@/core/orders/orders.service'
import { postEntry } from '@/core/payments/wallet'
import { assertPaymentChoice } from '@/core/settings/payment-modes'
import type { HealthPlace, Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { anyAppointment, find, get, ofCustomer, ofPlace, parts, type AppointmentRow } from './appointments.view'
import { flowFrom, healthcareFlow as flow } from './healthcare.flow'
import { publicDoctor, publicPlace } from './places.service'
import { doctorOpen, dueOf, freeStarts, lateFee, settle, shareOf } from './rules'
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

export async function slots(doctorId: string, date: string): Promise<SlotListDto> {
  const [doctor, settings] = await Promise.all([loadDoctor(doctorId), getSettings()])
  const none = (emptyReason: string) => ({ slots: [], emptyReason })
  if (!doctor.place.isTakingBookings) return none('This clinic takes no bookings at the moment.')
  const today = dateOf(new Date())
  if (date < today) return none('This day is over.')
  if (date > addDays(today, settings.maxDaysAhead)) return none(`You can book up to ${settings.maxDaysAhead} days ahead.`)
  const open = doctorOpen(date, doctor.place, doctor)
  if (!open.length) return none('The doctor is not available on this day.')
  const busy = (await takenBetween([doctorId], { start: open[0]!.start, end: open.at(-1)!.end })).get(doctorId) ?? []
  const found = freeStarts(open, busy, doctor.minutes, Date.now())
  return found.length
    ? { emptyReason: '', slots: found.map(({ start, end }) => ({ startAt: new Date(start).toISOString(), endAt: new Date(end).toISOString() })) }
    : none('No free time on this day. Please try another day.')
}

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

export async function book(customerId: string, input: Book, idempotencyKey: string): Promise<AppointmentDto> {
  // A repeated request gets the appointment it made the first time, also when that has changed since.
  const earlier = await db.order.findUnique({ where: { customerId_idempotencyKey: { customerId, idempotencyKey } } })
  if (earlier) return get(ofCustomer(customerId), earlier.id)

  const [doctor, settings] = await Promise.all([loadDoctor(input.doctorId), getSettings()])
  const { place, feePaise } = doctor
  if (input.expectedFeePaise !== feePaise) throw refuse('The fee has changed. Please check it again.', 'PRICE_CHANGED')
  const startAt = new Date(input.startAt)
  const { slots: free, emptyReason } = await slots(doctor.id, dateOf(startAt))
  const slot = free.find((one) => one.startAt === startAt.toISOString())
  if (!slot) throw emptyReason ? refuse(emptyReason, 'SLOT_TAKEN') : taken()
  if (feePaise > 0) await assertPaymentChoice(input.payBy === 'clinic' ? 'cash' : 'online')

  const paysNow = input.payBy === 'online' && feePaise > 0
  const initial = paysNow ? 'awaiting_payment' : place.autoConfirm ? 'confirmed' : 'requested'
  const answerBy = paysNow ? new Date(Date.now() + settings.payWithinMinutes * MINUTE) : initial === 'requested' ? await answerTime(place, startAt) : null
  const endAt = new Date(slot.endAt)

  const order = await createOrder({
    module, flow: flowFrom(initial), customerId, totalPaise: feePaise, idempotencyKey,
    alsoSave: async (tx, { id }) => {
      await checkLimits(tx, customerId)
      // Two people who want the same time wait for each other here, and the second one is told that it is gone.
      await lockCalendar(tx, [doctor.id])
      await tx.healthAppointment.create({
        data: {
          orderId: id, number: newNumber(), placeId: place.id, doctorId: doctor.id, startAt, endAt, payBy: input.payBy, answerBy,
          patientName: input.patient.name, patientAge: input.patient.age, patientPhone: input.patient.phone,
          commissionBps: settings.commissionBps, freeCancelHours: settings.freeCancelHours, lateFeeBps: settings.lateFeeBps,
        },
      })
      await takeTime(tx, module, id, [{ resourceId: doctor.id, start: startAt.getTime(), end: endAt.getTime() }])
    },
  })
  if (initial !== 'awaiting_payment') void tellClinic(order.id)
  return get(ofCustomer(customerId), order.id)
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
  if (order.status === 'arrived') throw refuse('You are already at the clinic. Please ask at the desk.')
  await end(orderId, { to: 'cancelled', actorId: customerId, reason, byCustomer: true })
  return get(ofCustomer(customerId), orderId)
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
  return get(ofCustomer(customerId), orderId)
}

/* ---------- The clinic ---------- */

async function complete(ownerId: string, orderId: string, paidBy: string | null) {
  await changeOrderStatus({
    module, flow, id: orderId, to: 'completed', actorId: ownerId,
    alsoSave: async (tx, { customerId }) => {
      const row = await lock(tx, orderId)
      const bill = settle(Number(row.order.totalPaise), row.paidPaise, row.commissionBps)
      if (bill.collectPaise && !paidBy) throw ApiError.validation({ paidBy: 'Choose how the patient paid.' })
      await tx.healthAppointment.update({
        where: { orderId },
        data: { collectedPaise: bill.collectPaise, collectedBy: bill.collectPaise ? paidBy! : '', refundPaise: bill.refundPaise, commissionPaise: bill.commissionPaise },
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
    if (dateOf(row.startAt) !== dateOf(new Date())) throw refuse('A patient can arrive on the day of the appointment.')
    await changeOrderStatus({ module, flow, id: orderId, to: 'arrived', actorId: ownerId })
  } else if (step.to === 'completed') {
    await complete(ownerId, orderId, step.paidBy)
  } else if (step.to === 'no_show') {
    if (row.startAt > new Date()) throw refuse('The appointment has not started yet.')
    await end(orderId, { to: 'no_show', actorId: ownerId, reason: 'The patient did not come.' })
  } else {
    await end(orderId, { to: step.to, actorId: ownerId, reason: step.reason })
  }
  return get(scope, orderId)
}

/* ---------- Feedback ---------- */

export async function review(customerId: string, orderId: string, input: ReviewInput) {
  const row = await find(ofCustomer(customerId), orderId)
  if (row.order.status !== 'completed') throw refuse('You can rate an appointment after it is finished.', 'NOT_COMPLETED')
  await db.$transaction(async (tx) => {
    const { count } = await tx.healthReview.createMany({ data: [{ appointmentId: orderId, doctorId: row.doctorId, customerId, ...input }], skipDuplicates: true })
    if (!count) throw refuse('You have already rated this appointment.', 'ALREADY_REVIEWED')
    await tx.healthDoctor.update({ where: { id: row.doctorId }, data: { ratingSum: { increment: input.rating }, ratingCount: { increment: 1 } } })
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
}
