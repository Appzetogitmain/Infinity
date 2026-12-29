import { randomInt } from 'node:crypto'
import {
  homeServiceStates,
  HOME_SERVICE_UTC_OFFSET_MINUTES,
  hsDetailsSchema,
  hsExtraSchema,
  hsItemSchema,
  type HomeServiceState,
  type HsAdminBooking,
  type HsBook,
  type HsBooking,
  type HsCart,
  type HsDashboard,
  type HsItem,
  type HsReviewInput,
  type HsStatusInput,
} from '@contracts/home-services'
import { addressSchema } from '@contracts/addresses'
import { changeOrderStatus, createOrder } from '@/core/orders/orders.service'
import { balanceOf, lockWallet, postEntry } from '@/core/payments/wallet'
import { recordAudit } from '@/core/audit/audit'
import { db } from '@/config/database'
import type { Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { getSettings, shown } from './catalog.service'
import { homeServicesFlow as flow } from './home-services.flow'
import {
  adminMayAssign,
  adminNext,
  billOf,
  customerMayCancel,
  customerMayReschedule,
  earningOf,
  isOpenSlot,
  commissionOf,
  withPlan,
} from './home-services.rules'
import { checkPlan, runningPlan } from './plans.service'
import { payRewards } from './rewards.service'
import { returnCredits } from './team.service'
import { mustServe, pricedFor, zoneOf } from './zones.service'
import { assertPaymentChoice } from '@/core/settings/payment-modes'

const module = 'home-services'
/** Four digits, for the customer to tell the professional. */
const code = () => String(randomInt(1000, 10_000))
type Tx = Prisma.TransactionClient

/* ---------- Price ---------- */

/** The coupon a customer typed, or a message saying why it cannot be used. */
async function couponFor(customerId: string | undefined, code: string, itemsPaise: number) {
  const coupon = await db.homeServiceCoupon.findUnique({ where: { code } })
  const no = (why: string) => ApiError.conflict(why, 'COUPON')
  if (!coupon || !coupon.isActive || (coupon.expiresAt && coupon.expiresAt <= new Date())) {
    throw no('This coupon code is not valid.')
  }
  if (itemsPaise < coupon.minItemsPaise) throw no(`This coupon needs services of at least Rs ${coupon.minItemsPaise / 100}.`)
  if (coupon.perCustomer && customerId) {
    const used = await db.homeServiceBooking.count({
      where: { couponCode: code, order: { customerId, status: { notIn: ['cancelled_by_customer', 'cancelled_by_admin'] } } },
    })
    if (used >= coupon.perCustomer) throw no('You have already used this coupon.')
  }
  return coupon
}

/** Prices come from the database. Nothing about money is taken from the app. */
export async function quote(customerId: string | undefined, cart: HsCart) {
  return (await priced(customerId, cart)).bill
}

async function priced(customerId: string | undefined, cart: HsCart) {
  const rows = await db.homeServiceItem.findMany({ where: { id: { in: cart.items.map((i) => i.serviceId) }, ...shown } })
  const zone = await zoneOf(cart.zoneId)
  const named = cart.items.map((line): HsItem => {
    const found = rows.find((r) => r.id === line.serviceId)
    const row = found && pricedFor({ ...found, details: hsDetailsSchema.parse(found.details) }, zone)
    const gone = () => ApiError.conflict('A service in your cart is no longer offered. Please remove it.', 'SERVICE_GONE')
    if (!row) throw gone()
    const { details } = row
    const options = [...new Set(line.optionIds)].map((id) => {
      const option = details.options.find((o) => o.id === id && o.isActive)
      if (!option) throw gone()
      return option
    })
    // A service that lives from its options cannot be booked without one.
    if (!options.length && (!line.withBase || (!row.pricePaise && details.kind !== 'consultation'))) {
      throw ApiError.conflict(`Choose an option of "${row.name}".`, 'OPTION_NEEDED')
    }
    const added = options.reduce((sum, o) => sum + o.pricePaise, 0)
    const longer = details.kind === 'minute' ? Math.ceil(Math.max(0, line.minutes - row.durationMinutes) / 10) * details.extraTenMinutesPaise : 0
    const base = line.withBase ? row.pricePaise + longer : 0
    const saving = line.withBase ? Math.max(0, row.originalPricePaise - row.pricePaise) : 0
    return {
      serviceId: row.id,
      categoryId: row.categoryId,
      name: row.name,
      image: options.length === 1 && options[0]?.image ? options[0].image : row.image,
      pricePaise: base + added,
      originalPricePaise: saving ? base + added + saving : 0,
      quantity: line.quantity,
      options: [...options.map((o) => o.title), ...(longer ? [`${line.minutes} minutes`] : [])],
      planQuantity: 0,
    }
  })
  const [settings, plan] = await Promise.all([getSettings(), customerId ? runningPlan(customerId) : null])
  const items = plan ? withPlan(named, plan.left) : named
  const freeVisits = plan?.freeVisits ?? false
  // Only a plan that gives something is noted on the booking.
  const planId = plan && (freeVisits || items.some((i) => i.planQuantity)) ? plan.id : null
  if (cart.isInstant && !settings.instantEnabled) throw ApiError.conflict('Instant booking is not available now.', 'INSTANT_OFF')
  const bill = billOf(items, settings, undefined, cart.isInstant, freeVisits)
  if (!cart.couponCode) return { bill, planId }
  const coupon = await couponFor(customerId, cart.couponCode, bill.itemsPaise - bill.planPaise)
  return { bill: billOf(items, settings, coupon, cart.isInstant, freeVisits), planId }
}

/* ---------- Reading ---------- */

export const include = { order: true, professional: true, worker: true } satisfies Prisma.HomeServiceBookingInclude
export type Row = Prisma.HomeServiceBookingGetPayload<{ include: typeof include }>

const isUnpaidOnline = (row: Pick<Row, 'paymentMethod' | 'paidAt'>) => row.paymentMethod === 'online' && !row.paidAt

/** What the customer still has to pay for the booking itself and for accepted extra work. */
export function dueOf(row: Row) {
  const status = row.order.status
  if (status === 'completed' || status.startsWith('cancelled')) return 0
  return (row.paidAt ? 0 : Number(row.order.totalPaise) - row.walletPaise) + (row.extrasStatus === 'accepted' ? row.extrasPaise : 0)
}

function toDto(row: Row, isForCustomer = true): HsBooking {
  const status = row.order.status as HomeServiceState
  return {
    id: row.orderId,
    status,
    createdAt: row.order.createdAt.toISOString(),
    scheduledAt: row.scheduledAt.toISOString(),
    contactName: row.contactName,
    phone: row.phone,
    address: addressSchema.parse(row.address),
    note: row.note,
    paymentMethod: row.paymentMethod === 'online' ? 'online' : 'cash',
    isPaid: row.paidAt !== null,
    bill: {
      items: hsItemSchema.array().parse(row.items),
      itemsPaise: row.itemsPaise,
      savingsPaise: row.savingsPaise,
      visitFeePaise: row.visitFeePaise,
      instantFeePaise: row.instantFeePaise,
      couponCode: row.couponCode,
      discountPaise: row.discountPaise,
      planPaise: row.planPaise,
      totalPaise: Number(row.order.totalPaise),
    },
    professional: row.professional && {
      id: row.professional.id,
      name: row.professional.name,
      phone: row.professional.phone,
      photo: row.professional.photo,
      location:
        status === 'on_the_way' && row.professional.latitude !== null && row.professional.longitude !== null
          ? { latitude: row.professional.latitude, longitude: row.professional.longitude }
          : null,
    },
    worker: row.worker && { name: row.worker.name, phone: row.worker.phone },
    isInstant: row.isInstant,
    walletPaise: row.walletPaise,
    extras: hsExtraSchema.array().parse(row.extras),
    extrasPaise: row.extrasPaise,
    extrasStatus: row.extrasStatus as HsBooking['extrasStatus'],
    duePaise: dueOf(row),
    cancelReason: row.cancelReason,
    rating: row.rating,
    review: row.review,
    canCancel: customerMayCancel(status),
    canReschedule: customerMayReschedule(status),
    canReview: status === 'completed' && row.rating === null,
    startCode: isForCustomer && (status === 'assigned' || status === 'on_the_way') ? row.startCode : '',
    doneCode: isForCustomer && (status === 'in_progress' || status === 'work_done') ? row.doneCode : '',
  }
}

const toAdminDto = (row: Row): HsAdminBooking => {
  const status = row.order.status as HomeServiceState
  return {
    ...toDto(row, false),
    next: adminNext(status, isUnpaidOnline(row)),
    canAssign: adminMayAssign(status, isUnpaidOnline(row)),
    refusals: row.refusedBy.length,
    isBookedByAdmin: row.bookedBy !== null,
  }
}

/** Someone else's booking is "not found". */
async function find(id: string, customerId?: string) {
  const row = await db.homeServiceBooking.findFirst({
    where: { orderId: id, order: { module, customerId } },
    include,
  })
  if (!row) throw ApiError.notFound('Booking')
  return row
}

export const get = async (customerId: string, id: string) => toDto(await find(id, customerId))

export async function list(customerId: string) {
  const rows = await db.homeServiceBooking.findMany({
    where: { order: { customerId } },
    include,
    orderBy: { order: { createdAt: 'desc' } },
    take: 100,
  })
  return rows.map((row) => toDto(row))
}

/* ---------- Booking ---------- */

export async function book(customer: { id: string; phone: string }, input: HsBook, idempotencyKey: string) {
  // The same request again gets the same booking, even when prices or times have moved on.
  const repeat = await db.order.findUnique({
    where: { customerId_idempotencyKey: { customerId: customer.id, idempotencyKey } },
  })
  if (repeat) return get(customer.id, repeat.id)

  const settings = await getSettings()
  if (input.paymentMethod === 'cash' ? !settings.cashEnabled : !settings.onlineEnabled) {
    throw ApiError.conflict('This way to pay is not available. Choose the other one.', 'PAYMENT_METHOD_OFF')
  }
  await assertPaymentChoice(input.paymentMethod)
  const zone = await mustServe(input.address.location, input.address.city, settings, input.paymentMethod)
  if (!input.isInstant && !isOpenSlot(settings, input.scheduledAt)) {
    throw ApiError.conflict('This time is no longer free. Choose another one.', 'SLOT_GONE')
  }
  const scheduledAt = input.isInstant ? new Date(Date.now() + settings.instantHours * 3_600_000) : new Date(input.scheduledAt)
  const { bill, planId } = await priced(customer.id, { ...input, zoneId: zone?.id ?? null })
  if (bill.totalPaise !== input.expectedTotalPaise) {
    throw ApiError.conflict('The price has changed. Please check the new total.', 'PRICE_CHANGED')
  }
  if (input.walletPaise > Math.floor((bill.totalPaise * settings.maxWalletPercent) / 100)) {
    throw ApiError.conflict(`Up to ${settings.maxWalletPercent}% can be paid from the balance.`, 'WALLET_LIMIT')
  }
  const order = await createOrder({
    module,
    flow,
    customerId: customer.id,
    totalPaise: bill.totalPaise,
    idempotencyKey,
    alsoSave: async (tx, saved) => {
      if (planId || input.walletPaise) await lockWallet(tx, customer.id)
      if (planId) await checkPlan(tx, customer.id, planId, bill.items)
      if (input.walletPaise) {
        if ((await balanceOf(customer.id, tx)) < input.walletPaise) throw ApiError.conflict('Your balance is too low.', 'BALANCE_TOO_LOW')
        await postEntry(tx, { accountId: customer.id, amountPaise: -input.walletPaise, kind: 'payment', reference: `home-services:wallet:${saved.id}` })
      }
      await tx.homeServiceBooking.create({
        data: {
          orderId: saved.id,
          contactName: input.contactName,
          phone: customer.phone,
          address: input.address,
          note: input.note,
          scheduledAt,
          isInstant: input.isInstant,
          instantFeePaise: bill.instantFeePaise,
          walletPaise: input.walletPaise,
          // Nothing is left to pay when the balance covers it.
          paidAt: input.walletPaise === bill.totalPaise ? new Date() : null,
          paymentMethod: input.paymentMethod,
          items: bill.items,
          itemsPaise: bill.itemsPaise,
          savingsPaise: bill.savingsPaise,
          visitFeePaise: bill.visitFeePaise,
          couponCode: bill.couponCode,
          discountPaise: bill.discountPaise,
          zoneId: zone?.id ?? null,
          planPurchaseId: planId,
          planPaise: bill.planPaise,
          startCode: code(),
          doneCode: code(),
        },
      })
    },
  })
  return get(customer.id, order.id)
}

/** Money already paid goes back to the balance of the customer, once. */
async function cancelSave(tx: Tx, id: string, customerId: string, reason: string) {
  const row = await tx.homeServiceBooking.update({
    where: { orderId: id },
    data: { cancelReason: reason },
    include: { order: true },
  })
  if (row.creditsUsed && row.professionalId) {
    await returnCredits(tx, row.professionalId, row.creditsUsed, `Job #${id.slice(-6).toUpperCase()} was cancelled`)
    await tx.homeServiceBooking.update({ where: { orderId: id }, data: { creditsUsed: 0 } })
  }
  const back = row.paidAt ? Number(row.order.totalPaise) : row.walletPaise
  if (back) {
    await postEntry(tx, {
      accountId: customerId,
      amountPaise: back,
      kind: 'refund',
      reference: `home-services:refund:${id}`,
    })
  }
}

export async function cancel(customerId: string, id: string, reason: string) {
  const row = await find(id, customerId)
  if (!customerMayCancel(row.order.status as HomeServiceState)) {
    throw ApiError.conflict('This booking can no longer be cancelled.', 'TOO_LATE')
  }
  await changeOrderStatus({
    module,
    flow,
    id,
    to: 'cancelled_by_customer',
    actorId: customerId,
    reason,
    alsoSave: (tx) => cancelSave(tx, id, customerId, reason),
  })
  return get(customerId, id)
}

export async function reschedule(customerId: string, id: string, scheduledAt: string) {
  const row = await find(id, customerId)
  if (!customerMayReschedule(row.order.status as HomeServiceState)) {
    throw ApiError.conflict('This booking can no longer be moved.', 'TOO_LATE')
  }
  if (!isOpenSlot(await getSettings(), scheduledAt)) {
    throw ApiError.conflict('This time is no longer free. Choose another one.', 'SLOT_GONE')
  }
  await db.homeServiceBooking.update({ where: { orderId: id }, data: { scheduledAt: new Date(scheduledAt) } })
  return get(customerId, id)
}

/** The customer answers to work that was added at the visit. */
export async function answerExtras(customerId: string, id: string, accept: boolean) {
  await find(id, customerId)
  const { count } = await db.homeServiceBooking.updateMany({
    where: { orderId: id, extrasStatus: 'asked' },
    data: { extrasStatus: accept ? 'accepted' : 'refused' },
  })
  if (!count) throw ApiError.conflict('There is nothing to answer.', 'NO_EXTRAS')
  return get(customerId, id)
}

/** Runs with the change to "completed": rewards for the customer and the money of the professional, once. */
export async function finish(tx: Tx, id: string, customerId: string) {
  const row = await tx.homeServiceBooking.findUniqueOrThrow({ where: { orderId: id }, include })
  const servicesPaise = row.itemsPaise - row.discountPaise
  await payRewards(tx, id, customerId, servicesPaise - row.planPaise)
  const accountId = row.professional?.accountId
  if (!accountId) return
  const commissionPercent = commissionOf(await getSettings(), row.professional?.level ?? 3)
  const extras = row.extrasStatus === 'accepted' ? row.extrasPaise : 0
  // Cash is already in the hands of the professional, so it is taken off: the balance can go below zero.
  const cash = (row.paidAt ? 0 : Number(row.order.totalPaise) - row.walletPaise) + extras
  await postEntry(tx, {
    accountId,
    amountPaise: earningOf(servicesPaise + extras, commissionPercent) - cash,
    kind: 'home-services.job',
    reference: `home-services:job:${id}`,
  })
}

export async function review(customerId: string, id: string, { rating, review }: HsReviewInput) {
  const row = await find(id, customerId)
  if (row.order.status !== 'completed') {
    throw ApiError.conflict('You can rate after the work is done.', 'NOT_DONE')
  }
  await db.$transaction(async (tx) => {
    const { count } = await tx.homeServiceBooking.updateMany({
      where: { orderId: id, rating: null },
      data: { rating, review },
    })
    if (!count) throw ApiError.conflict('You have already rated this booking.', 'ALREADY_RATED')
    await tx.homeServiceItem.updateMany({
      where: { id: { in: hsItemSchema.array().parse(row.items).map((i) => i.serviceId) } },
      data: { ratingSum: { increment: rating }, ratingCount: { increment: 1 } },
    })
  })
  return get(customerId, id)
}

/* ---------- Online payment ---------- */

const unpaidOnline = async (tx: Tx, orderId: string) => {
  const row = await tx.homeServiceBooking.findUnique({ where: { orderId }, include: { order: true } })
  const isDue =
    row && row.paymentMethod === 'online' && !row.paidAt && !row.order.status.startsWith('cancelled')
  return isDue ? row : undefined
}

export async function amountDue(tx: Tx, orderId: string) {
  const row = await unpaidOnline(tx, orderId)
  if (!row) throw ApiError.conflict('There is nothing to pay for this booking.', 'NOT_PAYABLE')
  return Number(row.order.totalPaise) - row.walletPaise
}

export async function onPaid(tx: Tx, orderId: string, amountPaise: number) {
  const row = await unpaidOnline(tx, orderId)
  if (!row || Number(row.order.totalPaise) - row.walletPaise !== amountPaise) return false
  const { count } = await tx.homeServiceBooking.updateMany({
    where: { orderId, paidAt: null },
    data: { paidAt: new Date() },
  })
  return count === 1
}

/* ---------- Admin ---------- */

export async function adminList(status?: HomeServiceState) {
  const rows = await db.homeServiceBooking.findMany({
    where: { order: { module, status } },
    include,
    orderBy: { order: { createdAt: 'desc' } },
    take: 500,
  })
  return rows.map(toAdminDto)
}

export const adminGet = async (id: string) => toAdminDto(await find(id))

export async function adminStatus(staffId: string, id: string, { to, reason }: HsStatusInput) {
  const row = await find(id)
  const status = row.order.status as HomeServiceState
  if (!adminNext(status, isUnpaidOnline(row)).includes(to)) {
    throw ApiError.conflict('This booking cannot move to that status now.', 'INVALID_TRANSITION')
  }
  await changeOrderStatus({
    module,
    flow,
    id,
    to,
    actorId: staffId,
    reason,
    alsoSave: async (tx, order) => {
      if (to === 'cancelled_by_admin') await cancelSave(tx, id, order.customerId, reason)
      if (to === 'completed') await finish(tx, id, order.customerId)
      // Without a visit there is nobody on the job.
      if (to === 'confirmed') await tx.homeServiceBooking.update({ where: { orderId: id }, data: { professionalId: null, workerId: null } })
    },
  })
  await recordAudit(staffId, 'home-services.booking.status', 'orders', id, { to, reason })
  return adminGet(id)
}

export async function assign(staffId: string, id: string, professionalId: string) {
  const row = await find(id)
  const status = row.order.status as HomeServiceState
  if (!adminMayAssign(status, isUnpaidOnline(row))) {
    throw ApiError.conflict('A professional cannot be assigned to this booking now.', 'CANNOT_ASSIGN')
  }
  const professional = await db.homeServiceProfessional.findFirst({ where: { id: professionalId, isActive: true } })
  if (!professional) throw ApiError.validation({ professionalId: 'Choose an active professional.' })
  if (status === 'assigned') {
    // The helper belongs to the one before.
    await db.homeServiceBooking.update({ where: { orderId: id }, data: { professionalId, workerId: null } })
  } else {
    await changeOrderStatus({
      module,
      flow,
      id,
      to: 'assigned',
      actorId: staffId,
      alsoSave: async (tx) => {
        await tx.homeServiceBooking.update({ where: { orderId: id }, data: { professionalId } })
      },
    })
  }
  await recordAudit(staffId, 'home-services.booking.assign', 'orders', id, { professionalId })
  return adminGet(id)
}

export async function dashboard(now = new Date()): Promise<HsDashboard> {
  const offset = HOME_SERVICE_UTC_OFFSET_MINUTES * 60_000
  const day = 24 * 60 * 60_000
  const from = new Date(Math.floor((now.getTime() + offset) / day) * day - offset)
  const [byStatus, todayVisits, revenue, services, professionals, openAlerts, openLeaves] = await Promise.all([
    db.order.groupBy({ by: ['status'], where: { module }, _count: true }),
    db.homeServiceBooking.count({
      where: {
        scheduledAt: { gte: from, lt: new Date(from.getTime() + day) },
        order: { status: { notIn: ['cancelled_by_customer', 'cancelled_by_admin'] } },
      },
    }),
    db.order.aggregate({ where: { module, status: 'completed' }, _sum: { totalPaise: true } }),
    db.homeServiceItem.count({ where: { isActive: true } }),
    db.homeServiceProfessional.count({ where: { isActive: true } }),
    db.homeServiceAlert.count({ where: { resolvedAt: null } }),
    db.homeServiceLeave.count({ where: { status: 'asked' } }),
  ])
  const count = (...states: readonly string[]) =>
    byStatus.filter((row) => states.includes(row.status)).reduce((sum, row) => sum + row._count, 0)
  return {
    bookings: count(...homeServiceStates),
    open: count('created', 'confirmed', 'assigned', 'on_the_way', 'in_progress', 'work_done'),
    completed: count('completed'),
    cancelled: count('cancelled_by_customer', 'cancelled_by_admin'),
    todayVisits,
    revenuePaise: Number(revenue._sum.totalPaise ?? 0),
    services,
    professionals,
    openAlerts,
    openLeaves,
  }
}

export async function reviews() {
  const rows = await db.homeServiceBooking.findMany({
    where: { rating: { not: null } },
    include,
    orderBy: { order: { updatedAt: 'desc' } },
    take: 500,
  })
  return rows.map(toAdminDto)
}
