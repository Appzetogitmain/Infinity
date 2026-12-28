import { slotKinds, HOLD_MINUTES, OFFER_MINUTES, DAYS_AHEAD, type BookClass, type BookingDto, type BookingState, type BuyDayPass, type Learner, type Repeated, type reviewInputSchema } from '@contracts/fitness'
import type { BookSlot } from '@contracts/fitness/resources'
import type { z } from 'zod'
import { db } from '@/config/database'
import { changeOrderStatus, createOrder } from '@/core/orders/orders.service'
import { postEntry } from '@/core/payments/wallet'
import type { Account, Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { holdsPlace, startingAt } from './fitness.flow'
import { DAY, MINUTE, addDays, bookingRefund, bookingTotal, dayIn, entryProblem, membershipProblem, startOfDay } from './rules'
import { bookableResource, checkSlotDay, slotsFor, takeResources } from './resources.service'
import { ageProblem } from './slots'
import { termOf } from './terms'
import { lockSession, waitingInLine } from './sessions.service'

/** Places in classes, and day passes. Every booking is an order of the module "fitness". */

const module = 'fitness'
type Tx = Prisma.TransactionClient

const parts = { order: true, venue: true, session: { include: { details: true } }, review: true, learner: true } satisfies Prisma.FitnessBookingInclude
type Row = Prisma.FitnessBookingGetPayload<{ include: typeof parts }>
/** A booking that is neither over nor given up. */
const open = ['awaiting_payment', 'waitlisted', 'confirmed', 'checked_in']

/* ---------- Reading ---------- */

const paidOf = (row: Row) => (row.paymentStatus === 'paid' ? Number(row.order.totalPaise) : 0)

function cancelOf(row: Row, now: Date) {
  const status = row.order.status
  const isUnpaid = status === 'awaiting_payment' && row.paymentStatus === 'due'
  const canCancel = isUnpaid || (['awaiting_payment', 'waitlisted', 'confirmed'].includes(status) && now < row.startsAt)
  return { canCancel, cancelRefundPaise: canCancel ? bookingRefund(paidOf(row), row.startsAt, now) : 0 }
}

function toDto(row: Row, waitlistNumber: number | null): BookingDto {
  const { venue, session, order } = row
  const isOffered = order.status === 'waitlisted' && row.deadlineAt !== null
  return {
    id: row.orderId,
    kind: row.kind as BookingDto['kind'],
    status: order.status as BookingState,
    venue: {
      id: venue.id, name: venue.name, phone: venue.phone, addressLine: venue.addressLine, area: venue.area, city: venue.city,
      location: { latitude: venue.latitude, longitude: venue.longitude },
    },
    session: session && {
      id: session.id, name: session.name, category: session.category as NonNullable<BookingDto['session']>['category'],
      trainerName: session.trainerName, note: session.note, isOnline: Boolean(session.details?.onlineUrl),
      lengthMinutes: Math.round((session.endsAt.getTime() - session.startsAt.getTime()) / MINUTE),
    },
    startsAt: row.startsAt.toISOString(),
    guests: row.guests,
    learner: row.learner && { name: row.learner.name, age: row.learner.age, guardianName: row.learner.guardianName, guardianPhone: row.learner.guardianPhone },
    places: row.places,
    totalPaise: Number(order.totalPaise),
    usesMembership: row.membershipId !== null,
    paymentStatus: row.paymentStatus as BookingDto['paymentStatus'],
    deadlineAt: order.status === 'awaiting_payment' || isOffered ? (row.deadlineAt?.toISOString() ?? null) : null,
    waitlistNumber,
    isOffered,
    ...cancelOf(row, new Date()),
    refundPaise: row.refundPaise,
    cancelReason: row.cancelReason,
    review: row.review && { rating: row.review.rating, comment: row.review.comment },
    customer: { name: row.customerName, phone: row.customerPhone },
    createdAt: row.createdAt.toISOString(),
  }
}

async function toDtos(rows: Row[]) {
  const waitingFor = [...new Set(rows.filter((row) => row.order.status === 'waitlisted' && !row.deadlineAt).map((row) => row.sessionId!))]
  const line = waitingFor.length
    ? await db.fitnessBooking.findMany({
        where: { sessionId: { in: waitingFor }, ...waitingInLine }, select: { orderId: true, sessionId: true }, orderBy: inLine,
      })
    : []
  const numberOf = ({ orderId, sessionId }: Row) => {
    const at = line.filter((other) => other.sessionId === sessionId).findIndex((other) => other.orderId === orderId)
    return at < 0 ? null : at + 1
  }
  return rows.map((row) => toDto(row, numberOf(row)))
}
const inLine = [{ createdAt: 'asc' }, { orderId: 'asc' }] satisfies Prisma.FitnessBookingOrderByWithRelationInput[]

/** Whose bookings are asked for. Every read and change is limited to them. */
export type Scope = { customerId: string } | { venueId: string } | { sessionId: string } | 'all'
const within = (scope: Scope): Prisma.FitnessBookingWhereInput =>
  scope === 'all' ? {} : 'customerId' in scope ? { order: { customerId: scope.customerId } } : scope

async function find(scope: Scope, id: string) {
  const row = await db.fitnessBooking.findFirst({ where: { AND: [{ orderId: id }, within(scope)] }, include: parts })
  if (!row) throw ApiError.notFound('Booking')
  return row
}

export async function get(scope: Scope, id: string) {
  await find(scope, id)
  // The payment came in a moment ago: do not make the customer wait for the next sweep.
  await confirmPaid(id)
  return (await toDtos([await find(scope, id)]))[0]!
}

export const list = async (scope: Scope, status?: BookingState) =>
  toDtos(
    await db.fitnessBooking.findMany({
      where: { AND: [within(scope), status ? { order: { status } } : {}] },
      include: parts,
      orderBy: { startsAt: 'desc' },
      take: 200,
    })
  )

/** The hours of a court or trainer that are booked on a day. Its classes have a list of their own. */
export const ofResource = async (resourceId: string, day: string) =>
  toDtos(
    await db.fitnessBooking.findMany({
      where: {
        startsAt: { gte: startOfDay(day), lt: new Date(startOfDay(day).getTime() + DAY) },
        session: { category: { in: [...slotKinds] }, uses: { some: { resourceId } } },
        order: { status: { in: [...open, 'completed', 'no_show'] } },
      },
      include: parts, orderBy: { startsAt: 'asc' },
    })
  )

/* ---------- Booking ---------- */

type Customer = Pick<Account, 'id' | 'name' | 'phone'>
const person = ({ name, phone }: Customer) => ({ customerName: name || 'Member', customerPhone: phone })
const deadline = (minutes: number) => new Date(Date.now() + minutes * MINUTE)

/** The same request again gets the first answer. */
async function earlier(customerId: string, idempotencyKey: string) {
  const order = await db.order.findUnique({ where: { customerId_idempotencyKey: { customerId, idempotencyKey } } })
  return order && get({ customerId }, order.id)
}

function checkPrice(totalPaise: number, expected: number) {
  if (totalPaise !== expected) throw ApiError.conflict('The price has changed. Please check it again.', 'PRICE_CHANGED')
}

/** The customer's membership that pays for a class here on this day. */
async function coveringMembership(customerId: string, venueId: string, day: string) {
  const rows = await db.fitnessMembership.findMany({
    where: { venueId, includesClasses: true, order: { customerId, status: { in: ['active', 'frozen'] } } },
  })
  const found = rows.find((row) => !membershipProblem(termOf(row), day))
  if (!found) throw ApiError.conflict('You have no membership that includes this class on that day.', 'NO_MEMBERSHIP')
  return found.orderId
}

/** One person is in one place at a time. A parent can book two children, or go to another class meanwhile. */
async function refuseOverlap(customerId: string, startsAt: Date, endsAt: Date, learner?: Learner) {
  const other = await db.fitnessBooking.findFirst({
    where: { kind: 'class', learner: learner ? { name: { equals: learner.name, mode: 'insensitive' } } : null, startsAt: { lt: endsAt }, endsAt: { gt: startsAt }, order: { customerId, status: { in: open } } },
    include: { session: true },
  })
  if (other) throw ApiError.conflict(`${learner ? `${learner.name} already has` : 'You already have'} a booking at that time: ${other.session?.name ?? 'a class'}.`, 'OVERLAPS')
}

async function needsIntroduction(customerId: string, category: string) {
  const done = await db.fitnessBooking.count({
    where: { session: { category, entry: 'introduction' }, order: { customerId, status: { in: ['checked_in', 'completed'] } } },
  })
  if (!done) throw ApiError.conflict('Finish an introduction class first. Then you can book this one.', 'INTRODUCTION_NEEDED')
}

export async function bookClass(customer: Customer, input: BookClass, idempotencyKey: string): Promise<BookingDto> {
  const before = await earlier(customer.id, idempotencyKey)
  if (before) return before

  const session = await db.fitnessSession.findFirst({
    where: { id: input.sessionId, category: { notIn: [...slotKinds] }, venue: { isActive: true } }, include: { venue: true, details: true },
  })
  if (!session) throw ApiError.notFound('Class')
  const { learner } = input
  if (learner && input.guests.length) throw ApiError.validation({ guests: 'Book each learner on their own.' })
  if (learner) checkAge(learner, session.details)
  const { startsAt, endsAt, venueId } = session
  const day = dayIn(startsAt)
  const places = 1 + input.guests.length
  const membershipId = input.useMembership ? await coveringMembership(customer.id, venueId, day) : null
  const totalPaise = bookingTotal(session.pricePaise, places, membershipId !== null)
  checkPrice(totalPaise, input.expectedTotalPaise)
  if (session.entry === 'after_introduction') await needsIntroduction(customer.id, session.category)
  await refuseOverlap(customer.id, startsAt, endsAt, learner)

  const create = (initial: 'awaiting_payment' | 'waitlisted' | 'confirmed') =>
    createOrder({
      module, flow: startingAt(initial), customerId: customer.id, totalPaise, idempotencyKey,
      alsoSave: async (tx, { id }) => {
        const now = await lockSession(tx, session.id)
        if (now.status !== 'scheduled' || now.startsAt <= new Date()) throw ApiError.conflict('This class can no longer be booked.', 'CLASS_CLOSED')
        // Someone new never goes before those who already wait.
        const hasPlace = now._count.bookings === 0 && now.held + places <= now.capacity
        if (initial === 'waitlisted') {
          if (places > now.capacity) throw ApiError.conflict('This class is too small for your group.', 'GROUP_TOO_BIG')
          if (hasPlace) throw ApiError.conflict('A place just opened. Please book again.', 'PLACE_OPENED')
        } else if (!hasPlace) throw ApiError.conflict('This class is full.', 'CLASS_FULL')
        else await tx.fitnessSession.update({ where: { id: session.id }, data: { held: { increment: places } } })

        await tx.fitnessBooking.create({
          data: {
            ...person(customer), orderId: id, kind: 'class', venueId, sessionId: session.id, membershipId, guests: input.guests, places,
            startsAt, endsAt, commissionBps: session.venue.commissionBps,
            paymentStatus: totalPaise > 0 ? 'due' : 'not_needed',
            deadlineAt: initial === 'awaiting_payment' ? deadline(HOLD_MINUTES) : null,
            ...(learner ? { learner: { create: learner } } : {}),
          },
        })
      },
    })

  const order = await create(totalPaise > 0 ? 'awaiting_payment' : 'confirmed').catch((error: unknown) => {
    // A refused order was not saved at all, so the same key is still free.
    if (input.joinWaitlist && error instanceof ApiError && error.code === 'CLASS_FULL') return create('waitlisted')
    throw error
  })
  return get({ customerId: customer.id }, order.id)
}

function checkAge({ age }: Learner, limits: { minAge: number | null; maxAge: number | null } | null) {
  const problem = ageProblem(age, limits ?? { maxAge: null, minAge: null })
  if (problem) throw ApiError.validation({ age: problem })
}

/** The same class on the same weekday in the weeks after. Each week is a booking of its own, so each can be cancelled. */
export async function repeatWeekly(customer: Customer, id: string, weeks: number): Promise<Repeated> {
  const { session, startsAt, order, membershipId, learner, venueId } = await find({ customerId: customer.id }, id)
  if (!session || order.status !== 'confirmed' || slotKinds.includes(session.category as never)) throw ApiError.conflict('Only a booked class can be repeated.', 'NOT_ALLOWED')
  if (order.totalPaise > 0n) throw ApiError.conflict('Only free places and places of a membership can be repeated.', 'NOT_FREE_OF_CHARGE')
  const answer: Repeated = { booked: 0, missed: [] }
  for (let week = 1; week <= weeks; week++) {
    const at = new Date(startsAt.getTime() + week * 7 * DAY)
    const next = await db.fitnessSession.findFirst({ where: { venueId, name: session.name, category: session.category, startsAt: at, status: 'scheduled' } })
    try {
      if (!next) throw ApiError.conflict('It is not on the timetable yet.', 'NO_CLASS')
      await bookClass(customer, {
        sessionId: next.id, guests: [], useMembership: membershipId !== null, joinWaitlist: false, expectedTotalPaise: 0, cautionRead: true,
        ...(learner ? { learner: { name: learner.name, age: learner.age, guardianName: learner.guardianName, guardianPhone: learner.guardianPhone } } : {}),
      }, `weekly:${id}:${week}`)
      answer.booked++
    } catch (error) {
      if (!(error instanceof ApiError)) throw error
      answer.missed.push(`${dayIn(at)}: ${error.message}`)
    }
  }
  return answer
}

/** An hour of a court or with a trainer. It becomes a class of its own that is full from the start. */
export async function bookSlot(customer: Customer, input: BookSlot, idempotencyKey: string) {
  const before = await earlier(customer.id, idempotencyKey)
  if (before) return before

  const resource = await bookableResource(input.resourceId)
  const day = dayIn(new Date(input.startsAt))
  checkSlotDay(day)
  const slot = (await slotsFor(resource, day)).find(({ startsAt }) => startsAt === new Date(input.startsAt).toISOString())
  if (!slot?.isFree) throw ApiError.conflict('This time was just taken. Please choose another one.', 'NOT_FREE')
  checkPrice(slot.pricePaise, input.expectedTotalPaise)
  const { learner, guests } = input
  const places = 1 + guests.length
  if (places > resource.capacity) throw ApiError.validation({ guests: `At most ${resource.capacity} ${resource.capacity === 1 ? 'person' : 'people'} can come.` })
  const isTrainer = resource.kind === 'trainer'
  if (learner && isTrainer) checkAge(learner, { minAge: resource.childSafe ? 0 : null, maxAge: null })
  const time = { startsAt: new Date(slot.startsAt), endsAt: slot.endsAt }
  await refuseOverlap(customer.id, time.startsAt, time.endsAt, learner)

  const order = await createOrder({
    module, flow: startingAt('awaiting_payment'), customerId: customer.id, totalPaise: slot.pricePaise, idempotencyKey,
    alsoSave: async (tx, { id }) => {
      await takeResources(tx, [resource], [time])
      const session = await tx.fitnessSession.create({
        data: {
          ...time, venueId: resource.venueId, name: isTrainer ? `Training with ${resource.name}` : resource.name, category: isTrainer ? 'training' : 'court',
          trainerName: isTrainer ? resource.name : '', pricePaise: slot.pricePaise, capacity: places, held: places,
          uses: { create: { ...time, resourceId: resource.id } },
        },
      })
      await tx.fitnessBooking.create({
        data: {
          ...person(customer), ...time, orderId: id, kind: 'class', venueId: resource.venueId, sessionId: session.id, guests, places,
          commissionBps: resource.venue.commissionBps, paymentStatus: 'due', deadlineAt: deadline(HOLD_MINUTES),
          ...(learner ? { learner: { create: learner } } : {}),
        },
      })
    },
  })
  return get({ customerId: customer.id }, order.id)
}

export async function buyDayPass(customer: Customer, input: BuyDayPass, idempotencyKey: string) {
  const before = await earlier(customer.id, idempotencyKey)
  if (before) return before

  const venue = await db.fitnessVenue.findFirst({ where: { id: input.venueId, isActive: true } })
  if (!venue) throw ApiError.notFound('Venue')
  if (!venue.dayPassPaise) throw ApiError.conflict('This venue does not sell day passes.', 'NO_DAY_PASS')
  checkPrice(venue.dayPassPaise, input.expectedTotalPaise)
  const today = dayIn(new Date())
  if (input.day < today || input.day > addDays(today, DAYS_AHEAD)) {
    throw ApiError.validation({ day: `Choose a day from today to ${DAYS_AHEAD} days ahead.` })
  }
  const startsAt = startOfDay(input.day)
  const same = { kind: 'day_pass', venueId: venue.id, startsAt, order: { customerId: customer.id, status: { in: open } } }
  if (await db.fitnessBooking.count({ where: same })) throw ApiError.conflict('You already have a day pass for that day.', 'ALREADY_BOOKED')

  const order = await createOrder({
    module, flow: startingAt('awaiting_payment'), customerId: customer.id, totalPaise: venue.dayPassPaise, idempotencyKey,
    alsoSave: async (tx, { id }) => {
      await tx.fitnessBooking.create({
        data: {
          ...person(customer), orderId: id, kind: 'day_pass', venueId: venue.id, startsAt, endsAt: new Date(startsAt.getTime() + DAY),
          commissionBps: venue.commissionBps, paymentStatus: 'due', deadlineAt: deadline(HOLD_MINUTES),
        },
      })
    },
  })
  return get({ customerId: customer.id }, order.id)
}

/* ---------- Changing ---------- */

/** Gives free places to those who wait, strictly in order. The class must be locked. */
async function offerPlaces(tx: Tx, sessionId: string) {
  const session = await tx.fitnessSession.findUniqueOrThrow({ where: { id: sessionId } })
  if (session.status !== 'scheduled' || session.startsAt <= new Date()) return
  let free = session.capacity - session.held
  const line = await tx.fitnessBooking.findMany({ where: { sessionId, ...waitingInLine }, orderBy: inLine, take: 50 })
  const until = new Date(Math.min(deadline(OFFER_MINUTES).getTime(), session.startsAt.getTime()))
  for (const next of line) {
    if (next.places > free) break
    free -= next.places
    await tx.fitnessBooking.update({ where: { orderId: next.orderId }, data: { deadlineAt: until } })
    await tx.fitnessSession.update({ where: { id: sessionId }, data: { held: { increment: next.places } } })
  }
}

type Change = {
  to: BookingState
  actorId?: string
  reason?: string
  /** Checked on the booking as it is while it is locked. Throw to refuse. */
  check?: (row: Row) => void
  /** What goes back to the customer's balance. Only for a booking that was paid. */
  refund?: (paidPaise: number, row: Row) => number
  deadlineAt?: Date | null
}

/** Every status change goes through here, so places are always given back and money is returned once. */
async function move(id: string, { to, actorId, reason, check, refund, deadlineAt = null }: Change) {
  await changeOrderStatus({
    module, flow: startingAt('awaiting_payment'), id, to, actorId, reason,
    alsoSave: async (tx, before) => {
      // Always the class before the booking, so two changes never wait for each other.
      const { sessionId } = await tx.fitnessBooking.findUniqueOrThrow({ where: { orderId: id }, select: { sessionId: true } })
      if (sessionId) await lockSession(tx, sessionId)
      await tx.$queryRaw`SELECT order_id FROM fitness_bookings WHERE order_id = ${id}::uuid FOR UPDATE`
      const row = { ...(await tx.fitnessBooking.findUniqueOrThrow({ where: { orderId: id }, include: parts })), order: before }
      check?.(row)

      const isOver = to === 'cancelled' || to === 'expired'
      const refundPaise = isOver && refund ? refund(paidOf(row), row) : 0
      await tx.fitnessBooking.update({
        where: { orderId: id },
        data: {
          deadlineAt,
          ...(isOver ? { refundPaise, cancelReason: reason ?? '' } : {}),
          // A payment that arrives after this goes to the customer's balance.
          ...(isOver && row.paymentStatus === 'due' ? { paymentStatus: 'not_needed' } : {}),
        },
      })
      await postEntry(tx, { accountId: before.customerId, amountPaise: refundPaise, kind: 'refund', reference: `fitness-refund:${id}` })
      if (isOver && sessionId && holdsPlace(before.status, row.deadlineAt)) {
        await tx.fitnessSession.update({ where: { id: sessionId }, data: { held: { decrement: row.places } } })
        await offerPlaces(tx, sessionId)
      }
    },
  })
}

export async function cancelOwn(customerId: string, id: string, reason: string) {
  await find({ customerId }, id)
  await move(id, {
    to: 'cancelled', actorId: customerId, reason: reason || 'Cancelled by the customer.',
    check: (row) => {
      if (!cancelOf(row, new Date()).canCancel) throw ApiError.conflict('This booking can no longer be cancelled.', 'NOT_ALLOWED')
    },
    refund: (paid, row) => bookingRefund(paid, row.startsAt, new Date()),
  })
  return get({ customerId }, id)
}

/** The venue or an admin cancels: the customer gets everything back, however late it is. */
export async function cancelFor(scope: Scope, id: string, reason: string, actorId?: string) {
  await find(scope, id)
  await move(id, { to: 'cancelled', reason, ...(actorId ? { actorId } : {}), refund: (paid) => paid })
  return get(scope, id)
}

/** The whole class. It is closed first, so nobody books while the others are being cancelled. */
export async function cancelSession(venueId: string, sessionId: string, reason: string, actorId: string) {
  await db.$transaction(async (tx) => {
    const found = await tx.fitnessSession.count({ where: { id: sessionId, venueId } })
    if (!found) throw ApiError.notFound('Class')
    const session = await lockSession(tx, sessionId)
    if (session.status === 'scheduled' && session.startsAt <= new Date()) {
      throw ApiError.conflict('This class has started. Cancel single bookings instead.', 'NOT_ALLOWED')
    }
    await tx.fitnessSession.update({ where: { id: sessionId }, data: { status: 'cancelled', cancelReason: reason } })
  })
  await cancelAll({ sessionId }, reason, actorId)
}

/** The bookings of a class or a membership that are still to come. The sweep repeats what fails here. */
export async function cancelAll(where: Prisma.FitnessBookingWhereInput, reason: string, actorId?: string) {
  const rows = await db.fitnessBooking.findMany({
    where: { AND: [where, { order: { status: { in: ['awaiting_payment', 'waitlisted', 'confirmed'] } } }] }, select: { orderId: true },
  })
  for (const { orderId } of rows) await cancelFor('all', orderId, reason, actorId)
  return rows.length
}

/** Takes the place that was offered. Then it is booked, or waits for the payment. */
export async function acceptOffer(customerId: string, id: string) {
  const row = await find({ customerId }, id)
  const isDue = row.paymentStatus === 'due'
  await move(id, {
    to: isDue ? 'awaiting_payment' : 'confirmed', actorId: customerId, deadlineAt: isDue ? deadline(HOLD_MINUTES) : null,
    check: ({ order, deadlineAt }) => {
      if (order.status !== 'waitlisted' || !deadlineAt || deadlineAt <= new Date()) {
        throw ApiError.conflict('This offer has ended. The place went to the next person.', 'OFFER_ENDED')
      }
    },
  })
  return get({ customerId }, id)
}

/* ---------- Payments ---------- */

export async function bookingDue(tx: Tx, id: string) {
  const row = await tx.fitnessBooking.findUniqueOrThrow({ where: { orderId: id }, include: { order: true } })
  if (row.order.status !== 'awaiting_payment' || row.paymentStatus !== 'due' || !row.deadlineAt || row.deadlineAt <= new Date()) {
    throw ApiError.conflict('There is nothing to pay for this booking.', 'NOTHING_TO_PAY')
  }
  return Number(row.order.totalPaise)
}

/** False when the place was given up in the meantime: the money then goes to the customer's balance. */
export async function onBookingPaid(tx: Tx, id: string, amountPaise: number) {
  const { count } = await tx.fitnessBooking.updateMany({
    where: { orderId: id, paymentStatus: 'due', order: { status: 'awaiting_payment', totalPaise: amountPaise } },
    data: { paymentStatus: 'paid' },
  })
  return count > 0
}

/** The payment and the status are saved one after the other: reading the booking, or the sweep, does the second part. */
export async function confirmPaid(id: string) {
  const row = await db.fitnessBooking.findFirst({ where: { orderId: id, paymentStatus: 'paid', order: { status: 'awaiting_payment' } } })
  if (row) await move(id, { to: 'confirmed' }).catch(alreadyMoved)
}

/** Someone else made the same change a moment before. */
export function alreadyMoved(error: unknown) {
  if (!(error instanceof ApiError && ['ORDER_CHANGED', 'INVALID_TRANSITION'].includes(error.code))) throw error
}

/* ---------- The door ---------- */

/** `isStaffed`: the partner marks someone who is in the class, so being late does not matter until it is over. */
export async function checkIn(scope: Scope, id: string, actorId: string, isStaffed = false) {
  await confirmPaid(id)
  const row = await find(scope, id)
  if (row.order.status === 'checked_in') throw ApiError.conflict('This booking was already used.', 'ALREADY_USED')
  if (row.order.status !== 'confirmed') throw ApiError.conflict('This booking is not confirmed.', 'NOT_CONFIRMED')
  const now = new Date()
  const problem = isStaffed && now > row.startsAt && now < row.endsAt ? '' : entryProblem(row, now)
  if (problem) throw ApiError.conflict(problem, 'NOT_NOW')
  await move(id, { to: 'checked_in', actorId })
  return db.fitnessVisit.create({
    data: { venueId: row.venueId, orderId: id, customerName: row.customerName, what: row.session?.name ?? 'Day pass', people: row.places },
  })
}

/** The link of an online class, from 30 minutes before until its end. Asking for it is the check-in. */
export async function join(customerId: string, id: string) {
  await confirmPaid(id)
  const row = await find({ customerId }, id)
  const url = row.session?.details?.onlineUrl
  if (!url) throw ApiError.conflict('This class is not online.', 'NOT_ONLINE')
  const now = new Date()
  if (now >= row.endsAt) throw ApiError.conflict('This class is over.', 'NOT_NOW')
  if (row.order.status === 'confirmed') await checkIn({ customerId }, id, customerId, true)
  else if (row.order.status !== 'checked_in') throw ApiError.conflict('This booking is not confirmed.', 'NOT_CONFIRMED')
  return { url }
}

/* ---------- Ratings ---------- */

export async function review(customerId: string, id: string, input: z.infer<typeof reviewInputSchema>) {
  const row = await find({ customerId }, id)
  if (!['checked_in', 'completed'].includes(row.order.status)) throw ApiError.conflict('You can rate it after your visit.', 'NOT_VISITED')
  await db.$transaction(async (tx) => {
    const { count } = await tx.fitnessReview.createMany({
      data: [{ orderId: id, venueId: row.venueId, customerName: row.customerName, ...input }], skipDuplicates: true,
    })
    if (!count) throw ApiError.conflict('You already rated this.', 'ALREADY_RATED')
    await tx.fitnessVenue.update({ where: { id: row.venueId }, data: { ratingSum: { increment: input.rating }, ratingCount: { increment: 1 } } })
  })
  return get({ customerId }, id)
}

/* ---------- What the clock does ---------- */

const ids = async (where: Prisma.FitnessBookingWhereInput) =>
  (await db.fitnessBooking.findMany({ where, select: { orderId: true }, take: 500 })).map(({ orderId }) => orderId)

/** Work the sweep still has to do. Each piece is done on its own, so one that fails does not stop the others. */
export async function overdue(now = new Date()): Promise<(() => Promise<unknown>)[]> {
  const [paid, unpaid, unanswered, tooLate, visited, missed, orphans, freed] = await Promise.all([
    ids({ paymentStatus: 'paid', order: { status: 'awaiting_payment' } }),
    ids({ paymentStatus: 'due', deadlineAt: { lt: now }, order: { status: 'awaiting_payment' } }),
    ids({ deadlineAt: { lt: now }, order: { status: 'waitlisted' } }),
    ids({ deadlineAt: null, startsAt: { lt: now }, order: { status: 'waitlisted' } }),
    ids({ endsAt: { lt: now }, order: { status: 'checked_in' } }),
    ids({ endsAt: { lt: now }, order: { status: 'confirmed' } }),
    ids({ session: { status: 'cancelled' }, order: { status: { in: ['awaiting_payment', 'waitlisted', 'confirmed'] } } }),
    db.fitnessSession.findMany({
      where: { status: 'scheduled', startsAt: { gt: now }, bookings: { some: waitingInLine } }, select: { id: true }, take: 500,
    }),
  ])
  const expire = (reason: string, check: (row: Row) => boolean) => (id: string) => () =>
    move(id, { to: 'expired', reason, check: (row) => { if (!check(row)) throw ApiError.conflict('Changed in the meantime.', 'ORDER_CHANGED') } })
  return [
    ...paid.map((id) => () => confirmPaid(id)),
    ...unpaid.map(expire('It was not paid in time.', (row) => row.paymentStatus === 'due')),
    ...unanswered.map(expire('The offered place was not taken in time.', (row) => row.deadlineAt !== null)),
    ...tooLate.map(expire('No place opened before the class.', (row) => row.deadlineAt === null)),
    ...visited.map((id) => () => move(id, { to: 'completed' })),
    ...missed.map((id) => () => move(id, { to: 'no_show' })),
    ...orphans.map((id) => () => cancelFor('all', id, 'The class was cancelled.')),
    ...freed.map(({ id }) => () => db.$transaction(async (tx) => { await lockSession(tx, id); await offerPlaces(tx, id) })),
  ]
}
