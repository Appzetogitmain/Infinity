import type { z } from 'zod'
import { diningSettingsSchema, type DiningSettings } from '@contracts/food/dining'
import type {
  AdminDiningChanges, AdminDiningDto, AdminTableBookingDto, AnswerDining, BookTable, browseDiningSchema, DiningChanges, DiningDto, DiningPlaceDto, DiningState,
  TableBill, TableBookingDto, tableReviewSchema, TableStatus, tableTimeQuerySchema, tableTimeSchema,
} from '@contracts/food/dining'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import { changeOrderStatus, createOrder } from '@/core/orders/orders.service'
import { Prisma, type Account, type FoodDining } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { changed } from './changes'
import {
  billOf, indianTime, near, numberOf, seatedStates, seatsLeft, splitOf, tableAt, tableFlow as flow,
} from './dining'
import { distanceKm } from './pricing'
import { toRestaurantDto } from './restaurants.service'
import { readSetting, writeSetting } from './saved-settings'
import { indianDay } from './withdrawals'

/**
 * Eating at the restaurant: its page, booking a table, the bill and the review.
 *
 * A booking is an order of the module "food_dining", so the reports and counts of delivered food never see it, and the
 * customer pays it online through core/payments. The restaurant's share of an online bill, less our commission on bills
 * it was paid itself, goes into the same balance as its delivered orders (see payouts.service).
 */

export const DINING_MODULE = 'food_dining'
const module = DINING_MODULE
const MOST_ROWS = 500
type Tx = Prisma.TransactionClient

/* ---------- The GST of every bill ---------- */

const SETTINGS = 'dining'
export const getSettings = async (): Promise<DiningSettings> => diningSettingsSchema.parse({ gstBps: 500, ...((await readSetting(SETTINGS)) as object) })
/** Counts for bills that are made or changed from now on. */
export async function saveSettings(staffId: string, value: DiningSettings) {
  await writeSetting(SETTINGS, value, staffId, 'food.dining.settings')
  return value
}

/* ---------- The page of a restaurant ---------- */

const empty = {
  access: 'locked', rejectReason: '', isEnabled: false, isAllowed: true, openTime: '', closeTime: '', seats: 0, about: '', amenities: [], coverImage: '',
  foodPhotos: [], placePhotos: [], menuPhotos: [],
} satisfies Omit<DiningDto, 'gstBps'>

const shownOf = (row: Omit<DiningDto, 'access' | 'rejectReason' | 'isEnabled' | 'isAllowed' | 'gstBps'>) => ({
  openTime: row.openTime, closeTime: row.closeTime, seats: row.seats, about: row.about,
  amenities: row.amenities, coverImage: row.coverImage, foodPhotos: row.foodPhotos, placePhotos: row.placePhotos, menuPhotos: row.menuPhotos,
})
const toDto = (row: FoodDining | null): Omit<DiningDto, 'gstBps'> =>
  row
    ? { ...shownOf(row), access: row.access as DiningDto['access'], rejectReason: row.rejectReason, isEnabled: row.isEnabled, isAllowed: row.isAllowed }
    : empty

export async function getSetup(restaurantId: string): Promise<DiningDto> {
  const [row, { gstBps }] = await Promise.all([db.foodDining.findUnique({ where: { restaurantId } }), getSettings()])
  return { ...toDto(row), gstBps }
}

/** The owner asks for dining. Asking again while it waits, or after the approval, changes nothing. */
export async function requestAccess(restaurantId: string) {
  const restaurant = await db.foodRestaurant.findUnique({ where: { id: restaurantId } })
  if (restaurant?.status !== 'approved') throw new ApiError(403, 'Your restaurant has to be approved first.', 'NOT_APPROVED')
  await db.foodDining.upsert({ where: { restaurantId }, create: { restaurantId }, update: {} })
  await db.foodDining.updateMany({
    where: { restaurantId, access: { in: ['locked', 'rejected'] } },
    data: { access: 'requested', requestedAt: new Date(), rejectReason: '' },
  })
  return getSetup(restaurantId)
}

export async function needAccess(restaurantId: string) {
  const setup = await getSetup(restaurantId)
  if (setup.access !== 'approved') throw new ApiError(403, 'Dining is not approved for this restaurant yet.', 'DINING_LOCKED')
  return setup
}

export async function saveSetup(restaurantId: string, changes: DiningChanges) {
  const next = { ...(await needAccess(restaurantId)), ...changes }
  // Customers cannot book without these.
  if (next.isEnabled && !(next.openTime && next.closeTime && next.seats)) {
    throw ApiError.validation({ isEnabled: 'Fill in the timings and the seats first.' })
  }
  const row = await db.foodDining.update({ where: { restaurantId }, data: changes })
  changed()
  return { ...toDto(row), gstBps: next.gstBps }
}

/* ---------- Customers: finding a place ---------- */

const isShown = { access: 'approved', isEnabled: true, isAllowed: true, restaurant: { status: 'approved', isActive: true } } satisfies Prisma.FoodDiningWhereInput

/** The stars customers gave after eating there. */
async function ratingsOf(restaurantIds: string[]) {
  const groups = await db.foodTableBooking.groupBy({
    by: ['restaurantId'],
    where: { restaurantId: { in: restaurantIds }, rating: { not: null }, isReviewHidden: false },
    _avg: { rating: true },
    _count: true,
  })
  const found = new Map(groups.map((row) => [row.restaurantId, { rating: Math.round((row._avg.rating ?? 0) * 10) / 10, ratingCount: row._count }]))
  return (id: string) => found.get(id) ?? { rating: 0, ratingCount: 0 }
}

/** Every restaurant with tables, the nearest first. Guests travel, so the delivery distance does not count. */
export async function browse({ latitude, longitude }: z.infer<typeof browseDiningSchema>): Promise<DiningPlaceDto[]> {
  const rows = await db.foodDining.findMany({ where: isShown, include: { restaurant: true }, take: MOST_ROWS })
  const rating = await ratingsOf(rows.map((row) => row.restaurantId))
  const here = latitude === undefined || longitude === undefined ? undefined : { latitude, longitude }
  return rows
    .map((row) => ({
      restaurant: toRestaurantDto(row.restaurant, here ? distanceKm(row.restaurant, here) : null),
      dining: { ...shownOf(row), ...rating(row.restaurantId) },
    }))
    .sort((a, b) => (a.restaurant.distanceKm ?? 0) - (b.restaurant.distanceKm ?? 0) || a.restaurant.name.localeCompare(b.restaurant.name))
}

async function findPlace(restaurantId: string) {
  const row = await db.foodDining.findFirst({ where: { ...isShown, restaurantId }, include: { restaurant: true } })
  if (!row) throw new ApiError(404, 'This restaurant does not take table bookings now.', 'NO_DINING')
  return row
}

export async function getPlace(restaurantId: string): Promise<DiningPlaceDto> {
  const row = await findPlace(restaurantId)
  return { restaurant: toRestaurantDto(row.restaurant), dining: { ...shownOf(row), ...(await ratingsOf([restaurantId]))(restaurantId) } }
}

const takenNear = (client: Tx, restaurantId: string, at: number) =>
  client.foodTableBooking.findMany({
    where: { restaurantId, startsAt: near(at), order: { status: { in: seatedStates } }, paymentStatus: { not: 'paid' } },
    select: { startsAt: true, guests: true },
  })

const fullFor = (guests: number) => `No table is free for ${guests} ${guests === 1 ? 'guest' : 'guests'} at this time. Please choose another time.`

/** Whether a table can be booked at the time the customer set on the clock. */
export async function checkTime(restaurantId: string, { date, time, guests }: z.infer<typeof tableTimeQuerySchema>): Promise<z.infer<typeof tableTimeSchema>> {
  const place = await findPlace(restaurantId)
  const start = tableAt(date, time, place, Date.now())
  if ('problem' in start) return { startsAt: null, problem: start.problem }
  if (seatsLeft(place.seats, await takenNear(db, restaurantId, start.at), start.at) < guests) return { startsAt: null, problem: fullFor(guests) }
  return { startsAt: new Date(start.at).toISOString(), problem: '' }
}

/* ---------- Bookings ---------- */

const parts = { order: { select: { status: true } }, restaurant: true } satisfies Prisma.FoodTableBookingInclude
type Row = Prisma.FoodTableBookingGetPayload<{ include: typeof parts }>
/** Limits every read and change to the bookings of the person asking. */
type Scope = Prisma.FoodTableBookingWhereInput
export const ofCustomer = (customerId: string): Scope => ({ order: { customerId } })
export const ofRestaurant = (restaurantId: string): Scope => ({ restaurantId })

function toBooking(row: Row): TableBookingDto {
  const { restaurant } = row
  return {
    id: row.orderId,
    number: numberOf(row.number),
    status: row.order.status === 'requested' ? 'confirmed' : (row.order.status as DiningState),
    startsAt: row.startsAt.toISOString(),
    guests: row.guests,
    note: row.note,
    reason: row.reason,
    restaurant: {
      id: row.restaurantId,
      name: restaurant.name,
      address: [restaurant.addressLine, restaurant.area, restaurant.city].filter(Boolean).join(', '),
      phone: restaurant.phone,
      image: restaurant.logo || restaurant.coverImage,
    },
    customer: { name: row.customerName, phone: row.customerPhone },
    bill: row.paymentStatus === 'none' ? null : { items: row.billItems as TableBill['items'], foodPaise: row.foodPaise, gstBps: row.gstBps, gstPaise: row.gstPaise, totalPaise: row.totalPaise },
    payment: row.paymentStatus as TableBookingDto['payment'],
    paymentMethod: row.paymentMethod as TableBookingDto['paymentMethod'],
    paidAt: row.paidAt?.toISOString() ?? null,
    review: row.rating && row.reviewedAt
      ? { rating: row.rating, comment: row.comment, createdAt: row.reviewedAt.toISOString(), isHidden: row.isReviewHidden }
      : null,
    createdAt: row.createdAt.toISOString(),
  }
}

async function find(scope: Scope, orderId: string) {
  const row = await db.foodTableBooking.findFirst({ where: { AND: [scope, { orderId }] }, include: parts })
  if (!row) throw ApiError.notFound('Booking')
  return row
}

export const list = async (scope: Scope) =>
  (await db.foodTableBooking.findMany({ where: scope, include: parts, orderBy: { startsAt: 'desc' }, take: MOST_ROWS })).map(toBooking)
export const get = async (scope: Scope, id: string) => toBooking(await find(scope, id))

/** Two guests who want the last table wait for each other here. */
const lockTables = (tx: Tx, restaurantId: string) =>
  tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`food_dining|${restaurantId}`}))`

export async function book(customer: Account, input: BookTable, idempotencyKey: string) {
  // A repeat gets the first booking back, also when the time has gone in between.
  const earlier = await db.order.findUnique({ where: { customerId_idempotencyKey: { customerId: customer.id, idempotencyKey } } })
  if (earlier) return get(ofCustomer(customer.id), earlier.id)

  const place = await findPlace(input.restaurantId)
  const at = Date.parse(input.startsAt)
  // A time after midnight belongs to the evening before it.
  const starts = [at, at - 86_400_000].map((day) => tableAt(indianDay(day), indianTime(at), place, Date.now()))
  if (!starts.some((start) => 'at' in start && start.at === at)) {
    const [first] = starts
    throw ApiError.validation({ startsAt: first && 'problem' in first ? first.problem : 'This time cannot be booked. Choose another one.' })
  }

  const { id } = await createOrder({
    module, flow, customerId: customer.id, totalPaise: 0, idempotencyKey,
    alsoSave: async (tx, order) => {
      await lockTables(tx, input.restaurantId)
      if (seatsLeft(place.seats, await takenNear(tx, input.restaurantId, at), at) < input.guests) {
        throw ApiError.conflict(fullFor(input.guests), 'TABLE_TAKEN')
      }
      await tx.foodTableBooking.create({
        data: {
          orderId: order.id,
          restaurantId: input.restaurantId,
          customerName: customer.name || 'Guest',
          customerPhone: customer.phone,
          startsAt: new Date(at),
          guests: input.guests,
          note: input.note,
          commissionBps: place.commissionBps ?? place.restaurant.commissionBps,
        },
      })
    },
  })
  return get(ofCustomer(customer.id), id)
}

export async function cancel(customerId: string, orderId: string) {
  await find(ofCustomer(customerId), orderId)
  await changeOrderStatus({ module, flow, id: orderId, to: 'cancelled_by_customer', actorId: customerId })
  return get(ofCustomer(customerId), orderId)
}

/* ---------- The restaurant ---------- */

export async function answer(restaurantId: string, actorId: string, orderId: string, change: TableStatus) {
  const scope = ofRestaurant(restaurantId)
  const row = await find(scope, orderId)
  if (change.to === 'no_show' && row.startsAt > new Date()) throw ApiError.conflict('The time of this table has not come yet.', 'TOO_EARLY')
  const reason = change.to === 'cancelled_by_restaurant' ? change.reason : ''
  await changeOrderStatus({
    module, flow, id: orderId, to: change.to, actorId, ...(reason ? { reason } : {}),
    alsoSave: async (tx) => {
      if (change.to !== 'cancelled_by_restaurant') return
      const { count } = await tx.foodTableBooking.updateMany({
        where: { orderId, paymentStatus: { in: ['none', 'due'] } },
        data: { reason, ...(row.order.status === 'billed' ? { paymentStatus: 'not_needed' } : {}) },
      })
      if (!count) throw ApiError.conflict('This bill is already paid.', 'ALREADY_PAID')
    },
  })
  return get(scope, orderId)
}

/** Sends the bill, or corrects one that is not paid yet. */
export async function sendBill(restaurantId: string, actorId: string, orderId: string, input: TableBill) {
  const scope = ofRestaurant(restaurantId)
  const row = await find(scope, orderId)
  if (indianDay(row.startsAt.getTime()) > indianDay(Date.now())) {
    throw ApiError.conflict('Send the bill on the day of the table.', 'TOO_EARLY')
  }
  const { gstBps } = await getSettings()
  const bill = billOf(input.items.reduce((sum, { pricePaise }) => sum + pricePaise, 0), gstBps)
  const save = async (tx: Tx) => {
    const { count } = await tx.foodTableBooking.updateMany({
      where: { orderId, paymentStatus: { in: ['none', 'due'] } },
      data: { ...bill, billItems: input.items, paymentStatus: 'due' },
    })
    if (!count) throw ApiError.conflict('This bill is already paid.', 'ALREADY_PAID')
    await tx.order.update({ where: { id: orderId }, data: { totalPaise: bill.totalPaise } })
  }
  if (row.order.status === 'billed') await db.$transaction(save)
  else await changeOrderStatus({ module, flow, id: orderId, to: 'billed', actorId, alsoSave: save })
  return get(scope, orderId)
}

/** Closes a bill of exactly this amount. False when it was paid, changed or cancelled in the meantime. */
async function settle(tx: Tx, orderId: string, amountPaise: number, paymentMethod: 'online' | 'wallet' | 'cash') {
  const row = await tx.foodTableBooking.findUnique({ where: { orderId } })
  if (!row) return false
  const { count } = await tx.foodTableBooking.updateMany({
    where: { orderId, paymentStatus: 'due', totalPaise: amountPaise },
    data: { ...splitOf(amountPaise, row.commissionBps), paymentStatus: 'paid', paymentMethod, paidAt: new Date() },
  })
  return count > 0
}

/** The guest paid the restaurant itself. */
export async function paidAtRestaurant(restaurantId: string, actorId: string, orderId: string) {
  const scope = ofRestaurant(restaurantId)
  const row = await find(scope, orderId)
  if (!(await db.$transaction((tx) => settle(tx, orderId, row.totalPaise, 'cash')))) {
    throw ApiError.conflict('There is no bill to pay for this table.', 'NOTHING_TO_PAY')
  }
  await recordAudit(actorId, 'food.dining.paid', 'order', orderId, { totalPaise: row.totalPaise })
  return get(scope, orderId)
}

/* ---------- Paying in the app: what core/payments asks ---------- */

export async function amountDue(tx: Tx, orderId: string) {
  const row = await tx.foodTableBooking.findUnique({ where: { orderId } })
  if (row?.paymentStatus !== 'due') throw ApiError.conflict('There is nothing to pay for this table.', 'NOTHING_TO_PAY')
  return row.totalPaise
}
/** False when the bill was paid or changed in the meantime: the money then goes to the balance of the customer. */
export async function onPaid(tx: Tx, orderId: string, amountPaise: number) {
  // core/payments does not say where the money came from. An online payment is saved just before this. An older one that
  // came too late was given back to the balance, so it is not the one that pays this bill.
  const payment = await tx.payment.findFirst({ where: { orderId, status: 'paid' }, orderBy: { paidAt: 'desc' } })
  const isOnline = payment !== null && !(await tx.walletEntry.count({ where: { reference: `payment:${payment.id}` } }))
  return settle(tx, orderId, amountPaise, isOnline ? 'online' : 'wallet')
}

/* ---------- Reviews ---------- */

export async function review(customerId: string, orderId: string, { rating, comment }: z.infer<typeof tableReviewSchema>) {
  await find(ofCustomer(customerId), orderId)
  const { count } = await db.foodTableBooking.updateMany({
    where: { orderId, paymentStatus: 'paid', rating: null },
    data: { rating, comment, reviewedAt: new Date() },
  })
  if (!count) throw ApiError.conflict('A visit can be rated once, after the bill is paid.', 'NOT_ALLOWED')
  return get(ofCustomer(customerId), orderId)
}

/* ---------- Admin ---------- */

const toAdminBooking = (row: Row): AdminTableBookingDto => ({
  ...toBooking(row),
  commissionBps: row.commissionBps,
  commissionPaise: row.commissionPaise,
  restaurantPaise: row.restaurantPaise,
})
export const adminBookings = async () =>
  (await db.foodTableBooking.findMany({ include: parts, orderBy: { createdAt: 'desc' }, take: MOST_ROWS })).map(toAdminBooking)

export async function hideReview(staffId: string, orderId: string, isReviewHidden: boolean) {
  const { count } = await db.foodTableBooking.updateMany({ where: { orderId, rating: { not: null } }, data: { isReviewHidden } })
  if (!count) throw ApiError.notFound('Review')
  await recordAudit(staffId, 'food.dining.review', 'order', orderId, { isReviewHidden })
  return toAdminBooking(await find({}, orderId))
}

/** Every restaurant that asked for dining, also those that wait for an answer or were refused. */
export async function adminPlaces(restaurantId?: string): Promise<AdminDiningDto[]> {
  const rows = await db.foodDining.findMany({ where: { restaurantId }, include: { restaurant: true }, orderBy: { createdAt: 'desc' }, take: MOST_ROWS })
  const ids = rows.map((row) => row.restaurantId)
  const [rating, counts, paid] = await Promise.all([
    ratingsOf(ids),
    db.foodTableBooking.groupBy({ by: ['restaurantId'], where: { restaurantId: { in: ids } }, _count: true }),
    db.foodTableBooking.groupBy({
      by: ['restaurantId', 'paymentMethod'],
      where: { restaurantId: { in: ids }, paymentStatus: 'paid' },
      _count: true,
      _sum: { restaurantPaise: true, commissionPaise: true },
    }),
  ])
  return rows.map((row) => {
    const bills = paid.filter((group) => group.restaurantId === row.restaurantId)
    return {
      ...toDto(row),
      restaurantId: row.restaurantId,
      name: row.restaurant.name,
      image: row.coverImage || row.restaurant.logo || row.restaurant.coverImage,
      area: [row.restaurant.area, row.restaurant.city].filter(Boolean).join(', '),
      phone: row.restaurant.phone,
      requestedAt: row.requestedAt?.toISOString() ?? null,
      ...rating(row.restaurantId),
      bookings: counts.find((group) => group.restaurantId === row.restaurantId)?._count ?? 0,
      paidBills: bills.reduce((sum, group) => sum + group._count, 0),
      settlementPaise: bills.reduce(
        (sum, { paymentMethod, _sum }) => sum + (paymentMethod === 'cash' ? -(_sum.commissionPaise ?? 0) : (_sum.restaurantPaise ?? 0)),
        0
      ),
      ownCommissionBps: row.commissionBps,
      commissionBps: row.commissionBps ?? row.restaurant.commissionBps,
    }
  })
}

/** Approves or refuses a request. Two admins cannot both answer it. */
export async function answerRequest(staffId: string, restaurantId: string, answer: AnswerDining) {
  const data = answer.to === 'approved' ? { access: answer.to, commissionBps: answer.commissionBps } : { access: answer.to, rejectReason: answer.reason }
  const { count } = await db.foodDining.updateMany({ where: { restaurantId, access: 'requested' }, data })
  if (!count) throw ApiError.conflict('This request is already answered.', 'ALREADY_ANSWERED')
  await recordAudit(staffId, `food.dining.${answer.to}`, 'food_restaurant', restaurantId, data)
  return (await adminPlaces(restaurantId))[0]!
}

export async function adminSave(staffId: string, restaurantId: string, data: AdminDiningChanges) {
  const { count } = await db.foodDining.updateMany({ where: { restaurantId, access: 'approved' }, data })
  if (!count) throw ApiError.notFound('Restaurant')
  await recordAudit(staffId, 'food.dining.update', 'food_restaurant', restaurantId, data)
  return (await adminPlaces(restaurantId))[0]!
}
