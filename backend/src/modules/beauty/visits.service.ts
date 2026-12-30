import type { z } from 'zod'
import type { DayExceptions } from '@contracts/booking'
import type {
  BeautyState, clientNoteInputSchema, closeBillSchema, closeDaySchema, FinishItem, MoveVisit, patchTestSchema, proposeItemSchema,
  SalonDayDto, SalonStep, ServiceCategory, startItemSchema,
} from '@contracts/beauty'
import { db } from '@/config/database'
import { logger } from '@/config/logger'
import { recordAudit } from '@/core/audit/audit'
import { freeTime, lockCalendar, takeTime } from '@/core/booking/calendar'
import { spansOf, type Placed, type Work } from '@/core/booking/slots'
import { changeOrderStatus } from '@/core/orders/orders.service'
import { balanceOf, postEntry } from '@/core/payments/wallet'
import type { Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { beautyFlow as flow } from './beauty.flow'
import { answerTime, awayOf, daysAhead, linesOf, toItem } from './booking.service'
import { clinicReason, dayOf, HOME, loadSalon, planVisit, pricesOf, resourcesOf, sum, takenBy, toLines, toSteps, wholeDay } from './planner.service'
import { closeSalonCard, tellSalon } from './push'
import { lateFee, settle, shareOf } from './rules'
import { freeSessions, planEnd, shopTotals, useSessions } from './sales.service'
import { getSettings } from './settings.service'
import {
  adminScope, customerScope, dueOf, feeNow, findVisit, getVisit, isLive, listVisits, ownerScope, payFirst, visitParts, type VisitRow,
} from './visits.view'

const module = 'beauty'
type Tx = Prisma.TransactionClient
const DAY = 86_400_000

/** A payment, a cancellation and a bill at the same moment wait for each other here. */
async function lock(tx: Tx, orderId: string): Promise<VisitRow> {
  await tx.$queryRaw`SELECT order_id FROM beauty_appointments WHERE order_id = ${orderId}::uuid FOR UPDATE`
  return tx.beautyAppointment.findUniqueOrThrow({ where: { orderId }, include: visitParts })
}
const refuse = (message: string, code = 'NOT_ALLOWED') => ApiError.conflict(message, code)

async function commissionFor(row: VisitRow, tx: Tx) {
  // The salon brought this customer itself.
  if (row.isWalkIn) return 0
  if (row.salon.commissionBps !== null) return row.salon.commissionBps
  const settings = await getSettings()
  const earlier = await tx.beautyAppointment.count({
    where: { salonId: row.salonId, isWalkIn: false, order: { customerId: row.order.customerId, status: 'completed', id: { not: row.orderId } } },
  })
  return earlier ? settings.repeatCustomerBps : settings.newCustomerBps
}

/* ---------- Ending a visit early ---------- */

type Ending = { to: 'cancelled' | 'declined' | 'expired' | 'no_show'; actorId?: string; reason: string; byCustomer?: boolean }

async function end(orderId: string, { to, actorId, reason, byCustomer = false }: Ending) {
  await changeOrderStatus({
    module, flow, id: orderId, to, reason, ...(actorId ? { actorId } : {}),
    alsoSave: async (tx, before) => {
      const row = await lock(tx, orderId)
      // Paid in the last second: `settlePaid` confirms it instead.
      if (to === 'expired' && row.paidPaise > 0) throw refuse('This visit was just paid.', 'ORDER_CHANGED')
      const isCharged = to === 'no_show' || byCustomer
      const keptPaise = isCharged ? feeNow(row, before.status as BeautyState) : 0
      const refundPaise = row.paidPaise - keptPaise
      await tx.beautyAppointment.update({ where: { orderId }, data: { refundPaise, reason, answerBy: null } })
      await freeTime(tx, orderId)
      await postEntry(tx, { accountId: before.customerId, amountPaise: refundPaise, kind: 'refund', reference: `beauty-refund:${orderId}` })
      // A visit of a package is lost in the same cases in which money would be kept.
      const items = row.items.filter(isLive)
      const isLate = isCharged && before.status === 'confirmed' && lateFee({ ...row, totalPaise: 10_000, paidPaise: 10_000 }, new Date()) > 0
      if (!isLate) await freeSessions(tx, items)
      else {
        const { paise, commissionPaise } = await useSessions(tx, items, 'lost', row.salon.ownerId, await commissionFor(row, tx))
        await tx.beautyAppointment.update({ where: { orderId }, data: { planPaise: paise, commissionPaise } })
      }
      if (keptPaise) {
        const commissionPaise = shareOf(keptPaise, await commissionFor(row, tx))
        await tx.beautyAppointment.update({ where: { orderId }, data: { commissionPaise: { increment: commissionPaise } } })
        await postEntry(tx, {
          accountId: row.salon.ownerId, amountPaise: keptPaise - commissionPaise, kind: 'beauty.late-fee', reference: `beauty-fee:${orderId}`,
        })
      }
    },
  })
  void closeSalonCard(orderId)
}

export async function cancelAsCustomer(customerId: string, orderId: string, reason: string) {
  await findVisit(customerScope(customerId), orderId)
  await end(orderId, { to: 'cancelled', actorId: customerId, reason, byCustomer: true })
  return getVisit(customerScope(customerId), orderId)
}
export async function cancelAsAdmin(staffId: string, orderId: string, reason: string) {
  await findVisit(adminScope, orderId)
  await end(orderId, { to: 'cancelled', actorId: staffId, reason })
  await recordAudit(staffId, 'beauty.visit.cancel', 'order', orderId, { reason })
  return getVisit(adminScope, orderId)
}

/* ---------- Paying online ---------- */

/** What core/payments asks before it starts a payment. */
export async function amountDue(tx: Tx, orderId: string) {
  const row = await tx.beautyAppointment.findUniqueOrThrow({ where: { orderId }, include: { order: true } })
  const due = dueOf(row, Number(row.order.totalPaise), row.order.status)
  if (!due) throw refuse('There is nothing to pay for this visit.', 'NOTHING_TO_PAY')
  return due
}

/** False when it was paid already or ended in the meantime: the money then goes to the balance of the customer. */
export async function onPaid(tx: Tx, orderId: string, amountPaise: number) {
  const row = await lock(tx, orderId)
  if (dueOf(row, Number(row.order.totalPaise), row.order.status) !== amountPaise) return false
  await tx.beautyAppointment.update({ where: { orderId }, data: { paidPaise: { increment: amountPaise } } })
  // The payment is saved a moment later. If the server stops before that, the sweep and the next look at the visit do this.
  if (row.order.status === 'awaiting_payment') setTimeout(() => void settlePaid(orderId), 500)
  return true
}

/** Two of these can run at once. The second one finds the work done. */
const ignoreConflict = (error: unknown) => {
  if (!(error instanceof ApiError)) throw error
}

/** A paid visit goes on: confirmed at once, or to the salon to answer. */
export async function settlePaid(orderId: string) {
  try {
    const row = await db.beautyAppointment.findUniqueOrThrow({ where: { orderId }, include: { order: true } })
    if (row.order.status !== 'awaiting_payment' || row.paidPaise < payFirst(row, Number(row.order.totalPaise))) return
    const salon = await loadSalon(row.salonId)
    const answerBy = salon.autoConfirm ? null : await answerTime(salon, row.startAt)
    const isMine = await changeOrderStatus({
      module, flow, id: orderId, to: salon.autoConfirm ? 'confirmed' : 'requested',
      alsoSave: async (tx) => void (await tx.beautyAppointment.update({ where: { orderId }, data: { answerBy } })),
    }).then(() => true, ignoreConflict)
    if (isMine) void tellSalon(orderId)
  } catch (error) {
    logger.error({ error, orderId }, 'A paid visit was not confirmed yet')
  }
}

export async function customerVisit(customerId: string, orderId: string) {
  const row = await findVisit(customerScope(customerId), orderId)
  if (row.order.status === 'awaiting_payment' && row.paidPaise > 0) await settlePaid(orderId)
  return getVisit(customerScope(customerId), orderId)
}

/* ---------- Another time or person ---------- */

type Mover = { by: 'customer' | 'salon'; actorId: string }

/** Takes the new time and gives the old one back in one step. The other side then answers. */
async function move(row: VisitRow, { by, actorId }: Mover, { startAt: at, staffId, reason }: MoveVisit) {
  const { orderId } = row
  if (row.order.status !== 'confirmed') throw refuse('Only a confirmed visit can be moved.')
  const startAt = new Date(at)
  if (startAt.getTime() < Date.now()) throw ApiError.validation({ startAt: 'This time is over.' })
  const settings = await getSettings()
  const items = row.items.filter((item) => item.state === 'planned')
  const ahead = daysAhead(items.map(({ service }) => service.category), settings)
  if (startAt.getTime() > Date.now() + (ahead + 1) * DAY) throw ApiError.validation({ startAt: `You can book up to ${ahead} days ahead.` })
  const until = await planEnd(items)
  if (until && startAt >= until) throw ApiError.validation({ startAt: 'The package that pays for this visit ends before.' })
  if (
    items.some((item) => item.needsPatchTest && !item.patchResult) &&
    startAt.getTime() < Date.now() + settings.patchTestHours * 3_600_000
  ) {
    throw ApiError.validation({ startAt: `This service needs a patch test ${settings.patchTestHours} hours before.` })
  }
  const salon = await loadSalon(row.salonId)
  const noClinic = items.some(({ service }) => service.category === 'laser') && clinicReason(salon, dayOf(startAt))
  if (noClinic) throw ApiError.validation({ startAt: noClinic })
  const lines = linesOf(salon, items, staffId)
  const travelMinutes = awayOf(row)?.travelMinutes
  // A customer who moves to a salon that confirms by itself needs no answer.
  const answerBy =
    by === 'customer' ? await answerTime(salon, startAt) : new Date(Math.min(Date.now() + settings.moveAnswerMinutes * 60_000, startAt.getTime()))

  await changeOrderStatus({
    module, flow, id: orderId, to: 'rescheduled', actorId, ...(reason ? { reason } : {}),
    alsoSave: async (tx) => {
      await lock(tx, orderId)
      await lockCalendar(tx, resourcesOf(salon))
      const placed = planVisit(await toSteps(salon, lines, dayOf(startAt), tx, orderId, travelMinutes), startAt.getTime(), row.place === 'home')
      if (!placed) throw refuse('This time is not free. Please choose another one.', 'SLOT_TAKEN')
      await freeTime(tx, orderId)
      await takeTime(tx, module, orderId, takenBy(placed, travelMinutes))
      for (const [i, item] of items.entries()) await saveTime(tx, item.id, placed[i]!)
      await tx.beautyAppointment.update({
        where: { orderId },
        data: { startAt, endAt: new Date(placed.at(-1)!.end), movedBy: by, answerBy, reason },
      })
    },
  })
  if (by === 'customer' && salon.autoConfirm) await confirmMove(orderId)
  else if (by === 'customer') void tellSalon(orderId)
}

const saveTime = (tx: Tx, id: string, placed: Placed) =>
  tx.beautyAppointmentItem.update({
    where: { id },
    data: { staffId: placed.personId, chairId: placed.placeId === HOME ? null : placed.placeId, startAt: new Date(placed.start), endAt: new Date(placed.end) },
  })

const confirmMove = (orderId: string, actorId?: string) =>
  changeOrderStatus({
    module, flow, id: orderId, to: 'confirmed', ...(actorId ? { actorId } : {}),
    alsoSave: async (tx) => void (await tx.beautyAppointment.update({ where: { orderId }, data: { movedBy: '', answerBy: null } })),
  })

export async function moveAsCustomer(customerId: string, orderId: string, input: MoveVisit) {
  const row = await findVisit(customerScope(customerId), orderId)
  // Otherwise a late customer could move the visit and then cancel it for free.
  if (row.order.status === 'confirmed' && row.startAt.getTime() - Date.now() < row.freeCancelHours * 3_600_000) {
    throw refuse(`A visit can be moved until ${row.freeCancelHours} hours before it starts. Please call the salon.`, 'TOO_LATE')
  }
  await move(row, { by: 'customer', actorId: customerId }, { ...input, staffId: null })
  return getVisit(customerScope(customerId), orderId)
}
/** The professional is ill, or the salon runs late. The customer accepts the new time, or gets everything back. */
export async function moveAsSalon(ownerId: string, salonId: string, orderId: string, input: MoveVisit) {
  const row = await findVisit(ownerScope(salonId), orderId)
  await move(row, { by: 'salon', actorId: ownerId }, input)
  // Somebody at the desk has already agreed.
  if (row.isWalkIn) await confirmMove(orderId, ownerId)
  return getVisit(ownerScope(salonId), orderId)
}
export async function answerMove(customerId: string, orderId: string, isAccepted: boolean) {
  const row = await findVisit(customerScope(customerId), orderId)
  if (row.order.status !== 'rescheduled' || row.movedBy !== 'salon') throw refuse('There is no new time to answer.')
  if (isAccepted) await confirmMove(orderId, customerId)
  else await end(orderId, { to: 'cancelled', actorId: customerId, reason: 'The new time does not suit the customer.' })
  return getVisit(customerScope(customerId), orderId)
}

/* ---------- Salon ---------- */

export async function salonStep(ownerId: string, salonId: string, orderId: string, step: SalonStep) {
  const scope = ownerScope(salonId)
  const row = await findVisit(scope, orderId)
  const { status } = row.order
  if (step.to === 'confirmed') {
    if (status === 'rescheduled' && row.movedBy !== 'customer') throw refuse('The customer has to accept the new time.')
    if (status === 'awaiting_payment') throw refuse('The customer has not paid yet.')
    await confirmMove(orderId, ownerId)
    void closeSalonCard(orderId)
  } else if (step.to === 'on_the_way') {
    if (row.place !== 'home') throw refuse('This visit is at the salon.')
    if (dayOf(row.startAt) !== dayOf(new Date())) throw refuse('Leave on the day of the visit.')
    await changeOrderStatus({ module, flow, id: orderId, to: 'on_the_way', actorId: ownerId })
  } else if (step.to === 'checked_in') {
    if (dayOf(row.startAt) !== dayOf(new Date())) throw refuse('A customer can check in on the day of the visit.')
    await changeOrderStatus({ module, flow, id: orderId, to: 'checked_in', actorId: ownerId })
  } else if (step.to === 'no_show') {
    if (row.startAt > new Date()) throw refuse('The visit has not started yet.')
    await end(orderId, { to: 'no_show', actorId: ownerId, reason: 'The customer did not come.' })
  } else {
    await end(orderId, { to: step.to, actorId: ownerId, reason: step.reason })
  }
  return getVisit(scope, orderId)
}

const inSalon = (status: string) => status === 'checked_in' || status === 'in_service'
const itemOf = (row: VisitRow, itemId: string) => {
  const item = row.items.find(({ id }) => id === itemId)
  if (!item) throw ApiError.notFound('Service')
  return item
}

/** Counts the bill again from its services, and the time from the services that are left. */
async function recount(tx: Tx, orderId: string) {
  const visit = await tx.beautyAppointment.findUniqueOrThrow({ where: { orderId } })
  const items = (await tx.beautyAppointmentItem.findMany({ where: { appointmentId: orderId } })).filter(isLive)
  const servicesPaise = sum(items.map((item) => item.pricePaise))
  // A coupon never takes off more than the services that are left.
  const couponPaise = Math.min(visit.couponPaise, servicesPaise)
  if (couponPaise !== visit.couponPaise) await tx.beautyAppointment.update({ where: { orderId }, data: { couponPaise } })
  await tx.order.update({ where: { id: orderId }, data: { totalPaise: servicesPaise - couponPaise + visit.travelPaise } })
  await freeTime(tx, orderId)
  const placed = items
    .filter((item) => item.state !== 'done')
    .map((item) => {
      const { personBusy, placeBusy } = spansOf(item.work as Work, item.startAt.getTime())
      return { personId: item.staffId, placeId: item.chairId ?? HOME, start: 0, end: 0, personBusy, placeBusy }
    })
  await takeTime(tx, module, orderId, takenBy(placed, awayOf(visit)?.travelMinutes))
  if (items.length) {
    await tx.beautyAppointment.update({
      where: { orderId },
      data: { endAt: new Date(Math.max(...items.map((item) => item.endAt.getTime()))) },
    })
  }
}

/** Takes a service off the visit: the skin reacted, or the hair is too damaged. The last one cancels the visit. */
export async function dropItem(ownerId: string, salonId: string, orderId: string, itemId: string, reason: string) {
  const scope = ownerScope(salonId)
  const row = await findVisit(scope, orderId)
  const item = itemOf(row, itemId)
  if (!['confirmed', 'checked_in', 'in_service'].includes(row.order.status) || item.state !== 'planned') {
    throw refuse('This service can no longer be taken off.')
  }
  if (row.items.filter(isLive).length === 1) {
    await end(orderId, { to: 'cancelled', actorId: ownerId, reason })
    return getVisit(scope, orderId)
  }
  await db.$transaction(async (tx) => {
    await lock(tx, orderId)
    await lockCalendar(tx, [item.staffId, ...(item.chairId ? [item.chairId] : [])])
    await changeItem(tx, itemId, 'planned', { state: 'refused', record: reason })
    await freeSessions(tx, [item])
    // An answer to a proposal that replaces it makes no sense any more.
    await tx.beautyAppointmentItem.updateMany({ where: { replacesId: itemId, state: 'proposed' }, data: { state: 'refused' } })
    await recount(tx, orderId)
  })
  return getVisit(scope, orderId)
}

async function changeItem(tx: Tx, id: string, from: string, data: Prisma.BeautyAppointmentItemUpdateManyMutationInput) {
  const { count } = await tx.beautyAppointmentItem.updateMany({ where: { id, state: from }, data })
  if (!count) throw refuse('This service was just updated. Please refresh.', 'ORDER_CHANGED')
}

export async function savePatchTest(ownerId: string, salonId: string, orderId: string, itemId: string, input: z.infer<typeof patchTestSchema>) {
  const row = await findVisit(ownerScope(salonId), orderId)
  const item = itemOf(row, itemId)
  if (!item.needsPatchTest) throw refuse('This service needs no patch test.')
  if (!['confirmed', 'checked_in', 'in_service'].includes(row.order.status)) throw refuse('This visit is not confirmed.')
  await db.$transaction((tx) => changeItem(tx, itemId, 'planned', { patchResult: input.result, patchNote: input.note }))
  await recordAudit(ownerId, 'beauty.patch-test', 'beauty_appointment_item', itemId, { result: input.result })
  if (input.result === 'reacted') return dropItem(ownerId, salonId, orderId, itemId, 'The patch test reacted.')
  return getVisit(ownerScope(salonId), orderId)
}

export async function startItem(ownerId: string, salonId: string, orderId: string, itemId: string, input: z.infer<typeof startItemSchema>) {
  const row = await findVisit(ownerScope(salonId), orderId)
  const item = itemOf(row, itemId)
  if (!inSalon(row.order.status)) throw refuse('Check the customer in first.')
  if (item.needsPatchTest && !['passed', 'exception'].includes(item.patchResult)) {
    throw refuse('Record the patch test first, or why it is not needed.', 'PATCH_TEST_NEEDED')
  }
  if (item.safetyCheck === 'tools' && !input.toolsCleaned) {
    throw ApiError.validation({ toolsCleaned: 'Confirm that the tools are clean.' })
  }
  if (row.items.some((other) => other.replacesId === itemId && other.state === 'proposed')) {
    throw refuse('Wait for the customer to answer the new price.', 'WAITING_FOR_CUSTOMER')
  }
  const start = (tx: Tx) =>
    changeItem(tx, itemId, 'planned', { state: 'started', ...(item.safetyCheck === 'tools' ? { checkedAt: new Date() } : {}) })
  if (row.order.status === 'checked_in') {
    await changeOrderStatus({ module, flow, id: orderId, to: 'in_service', actorId: ownerId, alsoSave: start })
  } else {
    await db.$transaction(start)
  }
  return getVisit(ownerScope(salonId), orderId)
}

export async function finishItem(salonId: string, orderId: string, itemId: string, input: FinishItem) {
  const row = await findVisit(ownerScope(salonId), orderId)
  const item = itemOf(row, itemId)
  if (item.safetyCheck === 'blade' && !input.newBlade) {
    throw ApiError.validation({ newBlade: 'Confirm that a new blade was used.' })
  }
  if ((item.service.category as ServiceCategory) === 'skin' && !input.products.length) {
    throw ApiError.validation({ products: 'Enter the products that were used.' })
  }
  // A free repair does not start another one.
  const days = row.repairOfItemId ? 0 : item.service.repairDays
  await db.$transaction((tx) =>
    changeItem(tx, itemId, 'started', {
      state: 'done',
      usedProducts: input.products,
      record: input.record,
      aftercare: input.aftercare,
      repairUntil: days ? new Date(Date.now() + days * DAY) : null,
      ...(item.safetyCheck === 'blade' ? { checkedAt: new Date() } : {}),
    })
  )
  return getVisit(ownerScope(salonId), orderId)
}

/* ---------- Extra services and other prices ---------- */

/** Starts after the services that stay, or in place of the one it replaces. */
async function planExtra(tx: Tx, row: VisitRow, input: z.infer<typeof proposeItemSchema>) {
  const salon = await loadSalon(row.salonId, tx)
  await lockCalendar(tx, resourcesOf(salon))
  const replaced = input.replacesId ? itemOf(row, input.replacesId) : null
  const live = row.items.filter((item) => isLive(item) && item.id !== replaced?.id)
  const isHome = row.place === 'home'
  // Nobody else travels to a home for one more service.
  const staffId = input.staffId ?? replaced?.staffId ?? (isHome ? row.items[0]!.staffId : null)
  // Only the last service can get longer without moving the others.
  const last = Math.max(0, ...live.map((item) => spansOf(item.work as Work, item.startAt.getTime()).clean))
  if (replaced && live.some((item) => item.startAt > replaced.startAt && item.state !== 'done')) {
    const line = toLines(salon, [{ ...input, staffId }], isHome)[0]!
    const next = Math.min(...live.filter((item) => item.startAt > replaced.startAt).map((item) => item.startAt.getTime()))
    if (spansOf(line.work, replaced.startAt.getTime()).clean > next) {
      throw refuse('This takes longer than there is time before the next service. Move the next service first.', 'NO_TIME')
    }
  }
  const start = replaced ? replaced.startAt.getTime() : Math.max(last, Math.ceil(Date.now() / 60_000) * 60_000, row.startAt.getTime())
  const lines = toLines(salon, [{ ...input, staffId }], isHome)
  const steps = await toSteps(salon, lines, dayOf(new Date(start)), tx, row.orderId, awayOf(row)?.travelMinutes)
  // The other services of this visit still take their time.
  for (const { people, places } of steps) {
    for (const item of live.filter((one) => one.state !== 'done')) {
      const { personBusy, placeBusy } = spansOf(item.work as Work, item.startAt.getTime())
      const person = people.find(({ id }) => id === item.staffId)
      const place = places.find(({ id }) => id === item.chairId)
      if (person) person.busy = [...person.busy, ...personBusy]
      if (place) place.busy = [...place.busy, ...placeBusy]
    }
  }
  const placed = planVisit(steps, start, isHome)
  if (!placed) throw refuse('There is no free time for this. Choose another person or a shorter service.', 'NO_TIME')
  return { line: lines[0]!, placed: placed[0]!, pricePaise: pricesOf(lines, placed)[0]! }
}

/** The customer sees the new price first and says yes or no. */
export async function proposeItem(salonId: string, orderId: string, input: z.infer<typeof proposeItemSchema>) {
  const scope = ownerScope(salonId)
  const seen = await findVisit(scope, orderId)
  if (!inSalon(seen.order.status) && seen.order.status !== 'confirmed') throw refuse('This visit cannot get another service now.')
  const id = await db.$transaction(async (tx) => {
    const row = await lock(tx, orderId)
    if (input.replacesId && itemOf(row, input.replacesId).state !== 'planned') throw refuse('This service has already started.')
    if (row.items.some((item) => item.state === 'proposed')) throw refuse('The customer has not answered the last change yet.')
    if (row.items.length >= 20) throw refuse('This visit has too many changes.')
    const { line, placed, pricePaise } = await planExtra(tx, row, input)
    const created = await tx.beautyAppointmentItem.create({
      data: { ...toItem(line, placed, pricePaise, row.items.length), appointmentId: orderId, state: 'proposed', replacesId: input.replacesId },
    })
    return created.id
  })
  if (seen.isWalkIn) await acceptItem(orderId, id)
  return getVisit(scope, orderId)
}

async function acceptItem(orderId: string, itemId: string) {
  await db.$transaction(async (tx) => {
    const row = await lock(tx, orderId)
    if (!inSalon(row.order.status) && row.order.status !== 'confirmed') throw refuse('This visit has ended.')
    const item = itemOf(row, itemId)
    if (item.state !== 'proposed') throw refuse('This was already answered.', 'ORDER_CHANGED')
    const plan = { serviceId: item.serviceId, optionId: item.optionId, addonIds: item.addonIds, staffId: item.staffId, replacesId: item.replacesId }
    const { placed } = await planExtra(tx, row, plan)
    if (item.replacesId) {
      await changeItem(tx, item.replacesId, 'planned', { state: 'refused', record: 'Replaced by another choice.' })
      await freeSessions(tx, [itemOf(row, item.replacesId)])
    }
    // The price stays the one the customer said yes to.
    await changeItem(tx, itemId, 'proposed', { state: 'planned' })
    await saveTime(tx, itemId, placed)
    await recount(tx, orderId)
  })
}

export async function answerItem(customerId: string, orderId: string, itemId: string, isAccepted: boolean) {
  itemOf(await findVisit(customerScope(customerId), orderId), itemId)
  if (isAccepted) await acceptItem(orderId, itemId)
  else await db.$transaction((tx) => changeItem(tx, itemId, 'proposed', { state: 'refused' }))
  return getVisit(customerScope(customerId), orderId)
}

/* ---------- The bill ---------- */

export async function closeBill(ownerId: string, salonId: string, orderId: string, input: z.infer<typeof closeBillSchema>) {
  await findVisit(ownerScope(salonId), orderId)
  await changeOrderStatus({
    module, flow, id: orderId, to: 'completed', actorId: ownerId,
    alsoSave: async (tx, { customerId }) => {
      const row = await lock(tx, orderId)
      if (row.items.some((item) => item.state === 'proposed')) throw refuse('The customer has not answered the last change yet.')
      if (row.items.filter(isLive).some((item) => item.state !== 'done')) {
        throw refuse('Finish every service first, or take it off the visit.', 'NOT_FINISHED')
      }
      const totalPaise = Number(row.order.totalPaise)
      const bps = await commissionFor(row, tx)
      const bill = settle(totalPaise, row.paidPaise, bps, row.travelPaise, row.couponPaise)
      if (bill.collectPaise && !input.paidBy) throw ApiError.validation({ paidBy: 'Choose how the customer paid the rest.' })
      const plan = await useSessions(tx, row.items.filter(isLive), 'used', row.salon.ownerId, bps)
      await tx.beautyAppointment.update({
        where: { orderId },
        data: {
          planPaise: plan.paise,
          collectedPaise: bill.collectPaise,
          collectedBy: bill.collectPaise ? input.paidBy! : '',
          refundPaise: bill.refundPaise,
          commissionPaise: bill.commissionPaise + plan.commissionPaise,
          completedAt: new Date(),
          suggestedNextDate: input.suggestedNextDate ? new Date(input.suggestedNextDate) : null,
        },
      })
      await freeTime(tx, orderId, new Date())
      await postEntry(tx, { accountId: customerId, amountPaise: bill.refundPaise, kind: 'refund', reference: `beauty-refund:${orderId}` })
      await postEntry(tx, { accountId: row.salon.ownerId, amountPaise: bill.salonPaise, kind: 'beauty.visit', reference: `beauty:${orderId}` })
    },
  })
  await recordAudit(ownerId, 'beauty.bill.close', 'order', orderId, { paidBy: input.paidBy })
  return getVisit(ownerScope(salonId), orderId)
}

/* ---------- A day off, notes and figures ---------- */

const waiting = ['awaiting_payment', 'requested', 'confirmed', 'rescheduled']

/** Closes one date and lists every visit that this touches. */
export async function closeDay(ownerId: string, salonId: string, { date, reason, cancelVisits }: z.infer<typeof closeDaySchema>) {
  if (date < dayOf(new Date())) throw ApiError.validation({ date: 'This day is over.' })
  await db.$transaction(async (tx) => {
    const salon = await loadSalon(salonId, tx)
    // A booking that is being made now is finished first, so it is in the list below.
    await lockCalendar(tx, resourcesOf(salon))
    const others = (salon.exceptions as DayExceptions).filter((day) => day.date !== date)
    await tx.beautySalon.update({ where: { id: salonId }, data: { exceptions: [...others, { date, slots: [], reason }] } })
  })
  const scope = ownerScope(salonId)
  const affected = (await listVisits(scope, { date, limit: 200 })).filter((visit) => waiting.includes(visit.status))
  if (cancelVisits) {
    for (const { id } of affected) await end(id, { to: 'cancelled', actorId: ownerId, reason }).catch(ignoreConflict)
  }
  const ids = new Set(affected.map(({ id }) => id))
  return { visits: (await listVisits(scope, { date, limit: 200 })).filter(({ id }) => ids.has(id)) }
}

/** Notes about a customer, only when they allowed it at a visit of this salon. */
async function noteKey(salonId: string, orderId: string) {
  const row = await findVisit(ownerScope(salonId), orderId)
  if (row.isWalkIn || !row.mayKeepNotes) throw refuse('This customer does not allow notes.', 'NO_CONSENT')
  return { salonId, customerId: row.order.customerId }
}
export async function readNote(ownerId: string, salonId: string, orderId: string) {
  const key = await noteKey(salonId, orderId)
  await recordAudit(ownerId, 'beauty.note.read', 'account', key.customerId)
  const note = await db.beautyClientNote.findUnique({ where: { salonId_customerId: key } })
  return note && { allergies: note.allergies, formula: note.formula, style: note.style, updatedAt: note.updatedAt.toISOString() }
}
export async function saveNote(ownerId: string, salonId: string, orderId: string, input: z.infer<typeof clientNoteInputSchema>) {
  const key = await noteKey(salonId, orderId)
  await db.beautyClientNote.upsert({ where: { salonId_customerId: key }, create: { ...key, ...input }, update: input })
  return readNote(ownerId, salonId, orderId)
}

export async function salonDay(salonId: string, date: string): Promise<SalonDayDto> {
  const { start, end: until } = wholeDay(date)
  const within = { gte: new Date(start), lt: new Date(until) }
  const [bills, noShows, shop] = await Promise.all([
    db.beautyAppointment.aggregate({
      where: { salonId, completedAt: within, order: { status: 'completed' } },
      _count: true,
      _sum: { paidPaise: true, refundPaise: true, collectedPaise: true, commissionPaise: true, planPaise: true, couponPaise: true },
    }),
    db.beautyAppointment.count({ where: { salonId, startAt: within, order: { status: 'no_show' } } }),
    shopTotals(salonId, within),
  ])
  const { paidPaise, refundPaise, collectedPaise } = bills._sum
  const planPaise = bills._sum.planPaise ?? 0
  // The platform pays the coupons to the salon, like an online payment.
  const onlinePaise = (paidPaise ?? 0) - (refundPaise ?? 0) + (bills._sum.couponPaise ?? 0) + planPaise + shop.onlinePaise
  const salonPaise = (collectedPaise ?? 0) + shop.salonPaise
  const commissionPaise = (bills._sum.commissionPaise ?? 0) + shop.commissionPaise
  return {
    date, noShows, visits: bills._count, onlinePaise, salonPaise, planPaise,
    shopPaise: shop.onlinePaise + shop.salonPaise,
    salesPaise: onlinePaise + salonPaise,
    commissionPaise,
    balancePaise: onlinePaise - commissionPaise,
  }
}
export const ownerBalance = async (ownerId: string) => ({ balancePaise: await balanceOf(ownerId) })

/* ---------- Time limits ---------- */

/** Runs in the worker every minute. */
export async function sweepVisits() {
  const rows = await db.beautyAppointment.findMany({
    where: { answerBy: { lte: new Date() }, order: { status: { in: ['awaiting_payment', 'requested', 'rescheduled'] } } },
    include: { order: true, salon: { select: { autoConfirm: true } } },
    orderBy: { answerBy: 'asc' },
    take: 200,
  })
  for (const { orderId, order, paidPaise, movedBy, salon } of rows) {
    if (order.status === 'awaiting_payment') {
      if (paidPaise > 0) await settlePaid(orderId)
      else await end(orderId, { to: 'expired', reason: 'The visit was not paid in time.' }).catch(ignoreConflict)
    } else if (order.status === 'requested') {
      await end(orderId, { to: 'declined', reason: 'The salon did not answer in time.' }).catch(ignoreConflict)
    } else if (movedBy === 'customer' && salon.autoConfirm) {
      await confirmMove(orderId).catch(ignoreConflict)
    } else {
      await end(orderId, { to: 'cancelled', reason: 'The new time was not accepted in time.' }).catch(ignoreConflict)
    }
  }
}
