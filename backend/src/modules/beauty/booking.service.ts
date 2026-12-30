import type { z } from 'zod'
import type { DayExceptions, WeekHours } from '@contracts/booking'
import type { AppointmentDto, BookVisit, bookRepairSchema, repairSlotsSchema, SlotListDto, slotSearchSchema, WalkIn } from '@contracts/beauty'
import { db } from '@/config/database'
import { lockCalendar, takeTime } from '@/core/booking/calendar'
import { addDays, afterOpenMinutes, dateOf } from '@/core/booking/hours'
import type { Placed } from '@/core/booking/slots'
import { metersBetween } from '@/core/location/geo'
import { createOrder } from '@/core/orders/orders.service'
import type { Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { flowFrom } from './beauty.flow'
import { couponFor, holdCoupon, type CouponUse } from './coupons.service'
import { newNumber } from './number'
import {
  canOnePerson, clinicReason, closedReason, dayOf, findTimes, HOME, loadSalon, planVisit, pricesOf, resourcesOf, salonHours, sum, takenBy, toLines, toSteps, type Line, type SalonFull,
} from './planner.service'
import { advanceOf } from './rules'
import { applyPlan, holdSessions, planEnd } from './sales.service'
import { getSettings } from './settings.service'
import { customerScope, getVisit, ownerScope } from './visits.view'
import { assertPaymentChoice } from '@/core/settings/payment-modes'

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

/** How many days ahead these services can be booked. */
export const daysAhead = (categories: string[], settings: { maxDaysAhead: number; bridalDaysAhead: number }) =>
  categories.includes('bridal') ? Math.max(settings.maxDaysAhead, settings.bridalDaysAhead) : settings.maxDaysAhead
/** A service that was booked before has no advance any more: it is paid already. */
const advancePaid = (lines: Line[], prices: number[]) =>
  advanceOf(lines.map(({ service }, i) => ({ pricePaise: prices[i]!, advanceBps: service.advanceBps ?? 0 })))
const categoriesOf = (lines: Line[]) => lines.map(({ service }) => service.category as string)

type Search = {
  exceptOrderId?: string
  skipPatchWait?: boolean
  /** A visit at home, with its travel charge and the minutes on the way. */
  away?: { travelPaise: number; travelMinutes: number } | null
  /** The end of the package that pays. */
  until?: Date | null
}

async function slotsFor(salon: SalonFull, lines: Line[], date: string, { exceptOrderId, skipPatchWait = false, away = null, until = null }: Search = {}): Promise<SlotListDto> {
  const settings = await getSettings()
  const none = (emptyReason: string) => ({ slots: [], emptyReason })
  const closed = closedReason(salon)
  if (closed) return none(closed)
  const today = dateOf(new Date())
  if (date < today) return none('This day is over.')
  const ahead = daysAhead(categoriesOf(lines), settings)
  if (date > addDays(today, ahead)) return none(`You can book up to ${ahead} days ahead.`)
  if (until && date > dateOf(until)) return none('Your package ends before this day.')
  const noClinic = categoriesOf(lines).includes('laser') && clinicReason(salon, date)
  if (noClinic) return none(noClinic)
  const open = salonHours(salon, date)
  if (!open.length) return none('The salon is closed on this day.')
  if (!away && !salon.chairs.length) return none('This salon is not ready for bookings yet.')
  if (away && !canOnePerson(lines)) return none('No single person can do all of these at your home. Please book them one by one.')

  const earliest = skipPatchWait ? Date.now() : earliestFor(lines, settings.patchTestHours)
  const steps = await toSteps(salon, lines, date, db, exceptOrderId, away?.travelMinutes)
  const found = findTimes(steps, open, settings.slotStepMinutes, earliest, Boolean(away)).filter(({ start }) => !until || start < until.getTime())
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
      advancePaise: advancePaid(lines, pricesOf(lines, placed)),
      startAt: new Date(start).toISOString(),
      endAt: new Date(placed.at(-1)!.end).toISOString(),
      totalPaise: sum(pricesOf(lines, placed)) + (away?.travelPaise ?? 0),
      staffIds: placed.map(({ personId }) => personId),
    })),
  }
}

type Asked = Pick<BookVisit, 'items' | 'place' | 'saleId'>
/** The chosen services with the package of the customer, and the way when it is at home. */
async function linesFor(salon: SalonFull, { items, place, saleId }: Asked, customerId?: string) {
  if (place === 'home' && !salon.offersHome) throw ApiError.conflict('This salon does not come to customers.', 'NOT_AT_HOME')
  const lines = toLines(salon, items, place === 'home')
  const away = place === 'home' ? { travelPaise: salon.travelPaise, travelMinutes: salon.travelMinutes } : null
  if (!saleId || !customerId) return { lines, away, until: null }
  return { away, ...(await applyPlan(customerId, saleId, salon.id, lines)) }
}

/** Without a login the prices are those without a package. */
export async function searchSlots({ salonId, date, ...asked }: z.infer<typeof slotSearchSchema>, customerId?: string) {
  const salon = await loadSalon(salonId)
  const { lines, ...search } = await linesFor(salon, asked, customerId)
  return slotsFor(salon, lines, date, search)
}
export const awayOf = (visit: { place: string; travelPaise: number; travelMinutes: number }) => (visit.place === 'home' ? visit : null)

/** Free times for moving a visit. Its own time counts as free. */
export async function moveSlots(orderId: string, date: string) {
  const visit = await db.beautyAppointment.findUniqueOrThrow({
    where: { orderId },
    include: { items: { where: { state: 'planned' }, orderBy: { sortOrder: 'asc' }, include: { service: true } } },
  })
  const salon = await loadSalon(visit.salonId)
  const isTested = visit.items.every((item) => !item.needsPatchTest || item.patchResult)
  return slotsFor(salon, linesOf(salon, visit.items), date, {
    exceptOrderId: orderId, skipPatchWait: isTested, away: awayOf(visit), until: await planEnd(visit.items),
  })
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

const toItem = ({ service, choice, work, sessionId }: Line, placed: Placed, pricePaise: number, sortOrder: number) => ({
  serviceId: service.id,
  staffId: placed.personId,
  chairId: placed.placeId === HOME ? null : placed.placeId,
  sessionId: sessionId ?? null,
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
  /** Given what it costs and what must be paid now: where the visit starts and what is saved with it. */
  start: (money: { totalPaise: number; advancePaise: number }) => { initial: 'awaiting_payment' | 'requested' | 'confirmed'; details: Details }
  away?: { travelPaise: number; travelMinutes: number } | null
  /** The discount for these services, and its last check in the transaction. */
  coupon?: { find: (servicesPaise: number) => Promise<CouponUse | null>; hold: (tx: Prisma.TransactionClient, use: CouponUse, servicesPaise: number) => Promise<void> }
  /** More to check inside the same transaction. */
  check?: (tx: Prisma.TransactionClient) => Promise<void>
}

const taken = () => ApiError.conflict('This time was just taken. Please choose another one.', 'SLOT_TAKEN')

/**
 * Plans the visit twice: once for the price, and once more after the calendar of the salon is locked. Two people who
 * want the last slot wait for each other there, and the second one is told that it is gone.
 */
async function create({ salon, lines, startAt, expectedTotalPaise, accountId, idempotencyKey, start, away = null, coupon, check }: NewVisit) {
  const settings = await getSettings()
  const date = dayOf(startAt)
  const noClinic = categoriesOf(lines).includes('laser') && clinicReason(salon, date)
  if (noClinic) throw ApiError.conflict(noClinic, 'NO_CLINIC')
  const plan = async (tx?: Prisma.TransactionClient) =>
    planVisit(await toSteps(salon, lines, date, tx, undefined, away?.travelMinutes), startAt.getTime(), Boolean(away))
  const first = await plan()
  if (!first) throw taken()
  const firstPrices = pricesOf(lines, first)
  const travelPaise = away?.travelPaise ?? 0
  const servicesPaise = sum(firstPrices)
  const use = (await coupon?.find(servicesPaise)) ?? null
  const totalPaise = servicesPaise - (use?.couponPaise ?? 0) + travelPaise
  const advancePaise = Math.min(totalPaise, advancePaid(lines, firstPrices))
  const { initial, details } = start({ totalPaise, advancePaise })
  // Somebody who paid an advance has the days of the salon to change their mind.
  const freeDays = Math.max(0, ...lines.map(({ service }) => (service.advanceBps ? service.freeCancelDays : 0)))
  const priceChanged = () => ApiError.conflict('The price has changed. Please check it again.', 'PRICE_CHANGED')
  if (expectedTotalPaise !== null && expectedTotalPaise !== totalPaise) throw priceChanged()

  return createOrder({
    module, flow: flowFrom(initial), customerId: accountId, totalPaise, idempotencyKey,
    alsoSave: async (tx, { id }) => {
      await lockCalendar(tx, resourcesOf(salon))
      await check?.(tx)
      const placed = await plan(tx)
      if (!placed) throw taken()
      const prices = pricesOf(lines, placed)
      if (sum(prices) !== servicesPaise) throw priceChanged()
      if (use) await coupon!.hold(tx, use, servicesPaise)
      await holdSessions(tx, lines.flatMap(({ sessionId }) => (sessionId ? [sessionId] : [])))
      await tx.beautyAppointment.create({
        data: {
          ...details,
          ...use,
          orderId: id,
          salonId: salon.id,
          number: newNumber('B'),
          place: away ? 'home' : 'salon',
          travelPaise,
          travelMinutes: away?.travelMinutes ?? 0,
          startAt,
          endAt: new Date(placed.at(-1)!.end),
          freeCancelHours: Math.max(settings.freeCancelHours, freeDays * 24),
          lateFeeBps: settings.lateFeeBps,
          items: { create: lines.map((line, i) => toItem(line, placed[i]!, prices[i]!, i)) },
        },
      })
      await takeTime(tx, module, id, takenBy(placed, away?.travelMinutes))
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

function checkMoment(startAt: Date, lines: Line[], settings: { maxDaysAhead: number; bridalDaysAhead: number; patchTestHours: number }) {
  if (startAt.getTime() < Date.now()) throw ApiError.validation({ startAt: 'This time is over.' })
  if (startAt.getTime() < earliestFor(lines, settings.patchTestHours) - MINUTE) {
    throw ApiError.validation({ startAt: `This service needs a patch test ${settings.patchTestHours} hours before.` })
  }
  const ahead = daysAhead(categoriesOf(lines), settings)
  if (dayOf(startAt) > addDays(dateOf(new Date()), ahead)) {
    throw ApiError.validation({ startAt: `You can book up to ${ahead} days ahead.` })
  }
  if (startAt.getTime() % MINUTE) throw ApiError.validation({ startAt: 'Choose one of the free times.' })
}

export async function book(customerId: string, input: BookVisit, idempotencyKey: string): Promise<AppointmentDto> {
  const earlier = await madeBefore(customerId, idempotencyKey)
  if (earlier) return getVisit(customerScope(customerId), earlier.id)

  const [salon, settings] = await Promise.all([loadSalon(input.salonId), getSettings()])
  const closed = closedReason(salon)
  if (closed) throw ApiError.conflict(closed, 'SALON_CLOSED')
  const { lines, away, until } = await linesFor(salon, input, customerId)
  if (away && metersBetween(salon, input.address!.location) > salon.homeRadiusKm * 1000) {
    throw ApiError.validation({ address: `This salon comes to homes up to ${salon.homeRadiusKm} km away.` })
  }
  if (input.isForChild && categoriesOf(lines).includes('laser')) throw ApiError.validation({ isForChild: 'Laser is only for adults.' })
  const startAt = new Date(input.startAt)
  checkMoment(startAt, lines, settings)
  if (until && startAt >= until) throw ApiError.validation({ startAt: 'Your package ends before this day.' })
  // A visit of a package is paid already.
  if (!until) await assertPaymentChoice(input.payBy === 'salon' ? 'cash' : 'online')

  // Nothing to pay means nothing to wait for.
  const next = salon.autoConfirm ? 'confirmed' : 'requested'
  const answer = next === 'requested' ? await answerTime(salon, startAt) : null

  if (input.couponCode && until) throw ApiError.conflict('A coupon cannot be used together with a package.', 'COUPON_REFUSED')
  const asked = (amountPaise: number) => ({ code: input.couponCode, salonId: salon.id, usedFor: 'visit' as const, amountPaise })

  const order = await create({
    salon, lines, startAt, expectedTotalPaise: input.expectedTotalPaise, accountId: customerId, idempotencyKey, away,
    coupon: {
      find: (paise) => couponFor(customerId, asked(paise)),
      // The new order has no visit yet, so it does not count as a use of its own.
      hold: (tx, use, paise) => holdCoupon(tx, use, customerId, asked(paise)),
    },
    start: ({ totalPaise, advancePaise }) => {
      const paysNow = totalPaise > 0 && (input.payBy === 'online' || advancePaise > 0)
      return {
        initial: paysNow ? 'awaiting_payment' : next,
        details: {
          payBy: input.payBy, advancePaise, health: input.health, note: input.note, isForChild: input.isForChild, mayKeepNotes: input.mayKeepNotes,
          answerBy: paysNow ? new Date(Date.now() + settings.payWithinMinutes * MINUTE) : answer,
          ...(away ? { address: input.address! } : {}),
        },
      }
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
    const next = findTimes(await toSteps(salon, lines, date), open, 5, from, false)[0]
    if (!next) throw ApiError.conflict('There is no free time left today.', 'NO_SLOT')
    startAt = new Date(next.start)
  }
  if (startAt.getTime() < Date.now() - 5 * MINUTE) throw ApiError.validation({ startAt: 'This time is over.' })
  const order = await create({
    salon, lines, startAt, expectedTotalPaise: null, accountId: ownerId, idempotencyKey,
    start: () => ({
      initial: 'confirmed',
      details: { payBy: 'salon', isWalkIn: true, walkInName: input.name, walkInPhone: input.phone, health: input.health },
    }),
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
    salon, lines, startAt, expectedTotalPaise: 0, accountId: customerId, idempotencyKey,
    start: () => ({ initial: 'confirmed', details: { payBy: 'salon', repairOfItemId: item.id, health: item.appointment.health ?? {} } }),
    check: async (tx) => {
      if (await tx.beautyAppointment.count({ where: { repairOfItemId: item.id } })) {
        throw ApiError.conflict('A repair for this service is already booked.', 'REPAIR_BOOKED')
      }
    },
  })
  return getVisit(customerScope(customerId), order.id)
}
