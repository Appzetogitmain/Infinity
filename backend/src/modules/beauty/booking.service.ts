import { randomInt } from 'node:crypto'
import type { z } from 'zod'
import type { DayExceptions, WeekHours } from '@contracts/booking'
import type { AppointmentDto, BookVisit, bookRepairSchema, repairSlotsSchema, SlotListDto, slotSearchSchema, WalkIn } from '@contracts/beauty'
import { db } from '@/config/database'
import { lockCalendar, takeTime } from '@/core/booking/calendar'
import { addDays, afterOpenMinutes, dateOf } from '@/core/booking/hours'
import { findStarts, placeVisit, type Placed } from '@/core/booking/slots'
import { createOrder } from '@/core/orders/orders.service'
import type { Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { flowFrom } from './beauty.flow'
import {
  closedReason, dayOf, loadSalon, pricesOf, resourcesOf, salonHours, sum, takenBy, toLines, toSteps, type Line, type SalonFull,
} from './planner.service'
import { getSettings } from './settings.service'
import { customerScope, getVisit, ownerScope } from './visits.view'

const module = 'beauty'
const MINUTE = 60_000
const HOUR = 60 * MINUTE
/** Slots that one customer can hold at the same time without paying, and visits still to come. */
const MAX_UNPAID = 2
const MAX_OPEN = 10
const REPAIR_MINUTES = 30

/* ---------- Free times ---------- */

/** The first moment that can be booked. A service with a patch test needs time for the test. */
const earliestFor = (lines: Line[], patchTestHours: number, now = Date.now()) =>
  lines.some(({ service }) => service.needsPatchTest) ? now + patchTestHours * HOUR : now

async function slotsFor(salon: SalonFull, lines: Line[], date: string, exceptOrderId?: string, skipPatchWait = false): Promise<SlotListDto> {
  const settings = await getSettings()
  const none = (emptyReason: string) => ({ slots: [], emptyReason })
  const closed = closedReason(salon)
  if (closed) return none(closed)
  const today = dateOf(new Date())
  if (date < today) return none('This day is over.')
  if (date > addDays(today, settings.maxDaysAhead)) return none(`You can book up to ${settings.maxDaysAhead} days ahead.`)
  const open = salonHours(salon, date)
  if (!open.length) return none('The salon is closed on this day.')
  if (!salon.chairs.length) return none('This salon is not ready for bookings yet.')

  const earliest = skipPatchWait ? Date.now() : earliestFor(lines, settings.patchTestHours)
  const found = findStarts(await toSteps(salon, lines, date, db, exceptOrderId), open, settings.slotStepMinutes, earliest)
  if (!found.length) {
    const waits = !skipPatchWait && earliest > open.at(-1)!.end && lines.some(({ service }) => service.needsPatchTest)
    return none(
      waits
        ? `This service needs a patch test ${settings.patchTestHours} hours before. Please choose a later day.`
        : 'No free time on this day. Try another day or another person.'
    )
  }
  return {
    emptyReason: '',
    slots: found.map(({ start, placed }) => ({
      startAt: new Date(start).toISOString(),
      endAt: new Date(placed.at(-1)!.end).toISOString(),
      totalPaise: sum(pricesOf(lines, placed)),
      staffIds: placed.map(({ personId }) => personId),
    })),
  }
}

export async function searchSlots({ salonId, items, date }: z.infer<typeof slotSearchSchema>) {
  const salon = await loadSalon(salonId)
  return slotsFor(salon, toLines(salon, items), date)
}

/** Free times for moving a visit. Its own time counts as free. */
export async function moveSlots(orderId: string, date: string) {
  const visit = await db.beautyAppointment.findUniqueOrThrow({
    where: { orderId },
    include: { items: { where: { state: 'planned' }, orderBy: { sortOrder: 'asc' }, include: { service: true } } },
  })
  const salon = await loadSalon(visit.salonId)
  const isTested = visit.items.every((item) => !item.needsPatchTest || item.patchResult)
  return slotsFor(salon, linesOf(salon, visit.items), date, orderId, isTested)
}

type ItemRow = Prisma.BeautyAppointmentItemGetPayload<{ include: { service: true } }>
/** Booked services as lines again, with the price and time they were booked for. */
export const linesOf = (salon: SalonFull, items: ItemRow[], staffId?: string | null): Line[] =>
  items.map((item) => {
    const wanted = staffId ?? item.staffId
    const staff = salon.staff.filter((one) => one.id === wanted && (one.id === item.staffId || one.serviceIds.includes(item.serviceId)))
    if (!staff.length) throw ApiError.conflict('This person cannot do every service of the visit.', 'STAFF_CANNOT')
    return {
      service: {
        id: item.serviceId, category: item.service.category, name: item.name, needsPatchTest: item.needsPatchTest, safetyCheck: item.safetyCheck,
      } as Line['service'],
      choice: { option: { id: item.optionId, label: item.option, pricePaise: item.pricePaise, minutes: 0 }, addons: [] },
      work: item.work as Line['work'],
      staff,
      fixedPrice: item.pricePaise,
    }
  })

/* ---------- Booking ---------- */

/** Easy to read out: no 0, O, 1 or I. */
const letters = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'
const newNumber = () => 'B' + Array.from({ length: 7 }, () => letters[randomInt(letters.length)]).join('')

const toItem = ({ service, choice, work }: Line, placed: Placed, pricePaise: number, sortOrder: number) => ({
  serviceId: service.id,
  staffId: placed.personId,
  chairId: placed.placeId,
  name: service.name,
  optionId: choice.option.id,
  option: choice.option.label,
  addonIds: choice.addons.map(({ id }) => id),
  addons: choice.addons.map(({ label }) => label),
  pricePaise,
  work,
  startAt: new Date(placed.start),
  endAt: new Date(placed.end),
  needsPatchTest: service.needsPatchTest,
  safetyCheck: service.safetyCheck,
  sortOrder,
})
export { toItem }

type Details = Omit<
  Prisma.BeautyAppointmentUncheckedCreateInput,
  'orderId' | 'salonId' | 'number' | 'startAt' | 'endAt' | 'items' | 'freeCancelHours' | 'lateFeeBps'
>
type NewVisit = {
  salon: SalonFull
  lines: Line[]
  startAt: Date
  /** Null: whatever it costs. */
  expectedTotalPaise: number | null
  accountId: string
  idempotencyKey: string
  initial: 'awaiting_payment' | 'requested' | 'confirmed'
  details: Details
  /** More to check inside the same transaction. */
  check?: (tx: Prisma.TransactionClient) => Promise<void>
}

const taken = () => ApiError.conflict('This time was just taken. Please choose another one.', 'SLOT_TAKEN')

/**
 * Plans the visit twice: once for the price, and once more after the calendar of the salon is locked. Two people who
 * want the last slot wait for each other there, and the second one is told that it is gone.
 */
async function create({ salon, lines, startAt, expectedTotalPaise, accountId, idempotencyKey, initial, details, check }: NewVisit) {
  const settings = await getSettings()
  const date = dayOf(startAt)
  const first = placeVisit(await toSteps(salon, lines, date), startAt.getTime())
  if (!first) throw taken()
  const totalPaise = sum(pricesOf(lines, first))
  const priceChanged = () => ApiError.conflict('The price has changed. Please check it again.', 'PRICE_CHANGED')
  if (expectedTotalPaise !== null && expectedTotalPaise !== totalPaise) throw priceChanged()

  return createOrder({
    module, flow: flowFrom(initial), customerId: accountId, totalPaise, idempotencyKey,
    alsoSave: async (tx, { id }) => {
      await lockCalendar(tx, resourcesOf(salon))
      await check?.(tx)
      const placed = placeVisit(await toSteps(salon, lines, date, tx), startAt.getTime())
      if (!placed) throw taken()
      const prices = pricesOf(lines, placed)
      if (sum(prices) !== totalPaise) throw priceChanged()
      await tx.beautyAppointment.create({
        data: {
          ...details,
          orderId: id,
          salonId: salon.id,
          number: newNumber(),
          startAt,
          endAt: new Date(placed.at(-1)!.end),
          freeCancelHours: settings.freeCancelHours,
          lateFeeBps: settings.lateFeeBps,
          items: { create: lines.map((line, i) => toItem(line, placed[i]!, prices[i]!, i)) },
        },
      })
      await takeTime(tx, module, id, takenBy(placed))
    },
  })
}

/** A repeated request gets the visit it made the first time, also when that visit has changed since. */
const madeBefore = (customerId: string, idempotencyKey: string) =>
  db.order.findUnique({ where: { customerId_idempotencyKey: { customerId, idempotencyKey } } })

/** Until when the salon must answer: some working minutes, and never after the visit starts. */
export async function answerTime(salon: SalonFull, startAt: Date) {
  const { answerWithinMinutes } = await getSettings()
  const by = afterOpenMinutes(Date.now(), answerWithinMinutes, salon.hours as WeekHours, salon.exceptions as DayExceptions)
  return new Date(Math.min(by ?? Infinity, startAt.getTime()))
}

function checkMoment(startAt: Date, lines: Line[], settings: { maxDaysAhead: number; patchTestHours: number }) {
  if (startAt.getTime() < Date.now()) throw ApiError.validation({ startAt: 'This time is over.' })
  if (startAt.getTime() < earliestFor(lines, settings.patchTestHours) - MINUTE) {
    throw ApiError.validation({ startAt: `This service needs a patch test ${settings.patchTestHours} hours before.` })
  }
  if (dayOf(startAt) > addDays(dateOf(new Date()), settings.maxDaysAhead)) {
    throw ApiError.validation({ startAt: `You can book up to ${settings.maxDaysAhead} days ahead.` })
  }
  if (startAt.getTime() % MINUTE) throw ApiError.validation({ startAt: 'Choose one of the free times.' })
}

export async function book(customerId: string, input: BookVisit, idempotencyKey: string): Promise<AppointmentDto> {
  const earlier = await madeBefore(customerId, idempotencyKey)
  if (earlier) return getVisit(customerScope(customerId), earlier.id)

  const [salon, settings] = await Promise.all([loadSalon(input.salonId), getSettings()])
  const closed = closedReason(salon)
  if (closed) throw ApiError.conflict(closed, 'SALON_CLOSED')
  const lines = toLines(salon, input.items)
  const startAt = new Date(input.startAt)
  checkMoment(startAt, lines, settings)

  // Nothing to pay means nothing to wait for.
  const isOnline = input.payBy === 'online' && input.expectedTotalPaise > 0
  const next = salon.autoConfirm ? 'confirmed' : 'requested'
  const answerBy = isOnline
    ? new Date(Date.now() + settings.payWithinMinutes * MINUTE)
    : next === 'requested' ? await answerTime(salon, startAt) : null

  const order = await create({
    salon, lines, startAt, expectedTotalPaise: input.expectedTotalPaise, accountId: customerId, idempotencyKey,
    initial: isOnline ? 'awaiting_payment' : next,
    details: {
      payBy: input.payBy, answerBy, health: input.health, note: input.note, isForChild: input.isForChild,
      mayKeepNotes: input.mayKeepNotes,
    },
    check: async (tx) => {
      // The new order is already saved here, so it counts too.
      await tx.$queryRaw`SELECT id FROM accounts WHERE id = ${customerId}::uuid FOR UPDATE`
      const open = await tx.order.groupBy({
        by: ['status'],
        where: { module, customerId, status: { in: ['awaiting_payment', 'requested', 'confirmed', 'rescheduled'] } },
        _count: true,
      })
      const unpaid = open.find(({ status }) => status === 'awaiting_payment')?._count ?? 0
      if (unpaid > MAX_UNPAID) throw ApiError.conflict('Please pay for or cancel your other booking first.', 'TOO_MANY_UNPAID')
      if (sum(open.map(({ _count }) => _count)) > MAX_OPEN) {
        throw ApiError.conflict('You have many visits ahead. Please finish some of them first.', 'TOO_MANY_VISITS')
      }
    },
  })
  return getVisit(customerScope(customerId), order.id)
}

/** Somebody at the desk. The same calendar, so the app stops offering this time at once. */
export async function walkIn(ownerId: string, salonId: string, input: WalkIn, idempotencyKey: string) {
  const earlier = await madeBefore(ownerId, idempotencyKey)
  if (earlier) return getVisit(ownerScope(salonId), earlier.id)

  const salon = await loadSalon(salonId)
  if (salon.status !== 'approved') throw ApiError.conflict('Your salon is not approved yet.', 'SALON_CLOSED')
  const lines = toLines(salon, input.items)
  let startAt = input.startAt ? new Date(input.startAt) : null
  if (!startAt) {
    const now = Date.now()
    const date = dateOf(now)
    // On a five minute mark, counted from now and not from the opening time.
    const from = Math.ceil(now / (5 * MINUTE)) * 5 * MINUTE
    const open = salonHours(salon, date).map((span) => ({ start: Math.max(span.start, from), end: span.end }))
    const next = findStarts(await toSteps(salon, lines, date), open, 5, from)[0]
    if (!next) throw ApiError.conflict('There is no free time left today.', 'NO_SLOT')
    startAt = new Date(next.start)
  }
  if (startAt.getTime() < Date.now() - 5 * MINUTE) throw ApiError.validation({ startAt: 'This time is over.' })
  const order = await create({
    salon, lines, startAt, expectedTotalPaise: null, accountId: ownerId, idempotencyKey, initial: 'confirmed',
    details: { payBy: 'salon', isWalkIn: true, walkInName: input.name, walkInPhone: input.phone, health: input.health },
  })
  return getVisit(ownerScope(salonId), order.id)
}

/* ---------- Free repair (F06) ---------- */

async function repairLines(customerId: string, itemId: string) {
  const item = await db.beautyAppointmentItem.findFirst({
    where: { id: itemId, state: 'done', appointment: { isWalkIn: false, order: { customerId, status: 'completed' } } },
    include: { appointment: true, service: true },
  })
  if (!item) throw ApiError.notFound('Service')
  if (!item.repairUntil || item.repairUntil < new Date()) {
    throw ApiError.conflict('The time for a free repair is over.', 'REPAIR_OVER')
  }
  const salon = await loadSalon(item.appointment.salonId)
  // The same person first, then anyone who can do it.
  const staff = salon.staff
    .filter((one) => one.id === item.staffId || one.serviceIds.includes(item.serviceId))
    .sort((a, b) => Number(b.id === item.staffId) - Number(a.id === item.staffId))
  const line: Line = {
    service: { id: item.serviceId, category: item.service.category, name: item.name, needsPatchTest: false, safetyCheck: item.safetyCheck } as Line['service'],
    choice: { option: { id: 'repair', label: 'Free repair', pricePaise: 0, minutes: REPAIR_MINUTES }, addons: [] },
    work: { minutes: REPAIR_MINUTES, gapMinutes: 0, finishMinutes: 0, cleanupMinutes: 0, isGapFree: false },
    staff,
    fixedPrice: 0,
  }
  return { item, salon, lines: [line], until: item.repairUntil }
}

export async function repairSlots(customerId: string, { itemId, date }: z.infer<typeof repairSlotsSchema>) {
  const { salon, lines, until } = await repairLines(customerId, itemId)
  const { slots, emptyReason } = await slotsFor(salon, lines, date)
  const inTime = slots.filter((slot) => new Date(slot.startAt) <= until)
  return { slots: inTime, emptyReason: inTime.length ? '' : emptyReason || 'The time for a free repair is over by then.' }
}

export async function bookRepair(customerId: string, { itemId, startAt: at }: z.infer<typeof bookRepairSchema>, idempotencyKey: string) {
  const earlier = await madeBefore(customerId, idempotencyKey)
  if (earlier) return getVisit(customerScope(customerId), earlier.id)
  const { item, salon, lines, until } = await repairLines(customerId, itemId)
  const startAt = new Date(at)
  const closed = closedReason(salon)
  if (closed) throw ApiError.conflict(closed, 'SALON_CLOSED')
  checkMoment(startAt, lines, await getSettings())
  if (startAt > until) throw ApiError.validation({ startAt: 'The time for a free repair is over by then.' })
  const order = await create({
    salon, lines, startAt, expectedTotalPaise: 0, accountId: customerId, idempotencyKey, initial: 'confirmed',
    details: { payBy: 'salon', repairOfItemId: item.id, health: item.appointment.health ?? {} },
    check: async (tx) => {
      if (await tx.beautyAppointment.count({ where: { repairOfItemId: item.id } })) {
        throw ApiError.conflict('A repair for this service is already booked.', 'REPAIR_BOOKED')
      }
    },
  })
  return getVisit(customerScope(customerId), order.id)
}
