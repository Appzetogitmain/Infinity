import { randomInt } from 'node:crypto'
import type { Address } from '@contracts/addresses'
import type { Buy, ListSales, PlanInput, SaleDto, SaleKind, SaleState } from '@contracts/beauty'
import { deliveryPayOf } from '@contracts/captain-pay'
import { db } from '@/config/database'
import { logger } from '@/config/logger'
import { recordAudit } from '@/core/audit/audit'
import { startOfDate } from '@/core/booking/hours'
import { metersBetween } from '@/core/location/geo'
import { changeOrderStatus, createOrder } from '@/core/orders/orders.service'
import { postDelivery } from '@/core/payments/captain-wallet'
import { postEntry } from '@/core/payments/wallet'
import { getCaptainPay } from '@/core/settings/captain-pay'
import type { Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { couponFor, holdCoupon } from './coupons.service'
import { newNumber } from './number'
import type { Line } from './planner.service'
import { closeOrderCard, tellSalonOfOrder } from './push'
import { calls, askRiders, closeRiders } from './riders'
import { settleProducts, shareOf, shareValue } from './rules'
import { deliveryStates, outStates, paidState, saleFlow } from './sale.flow'
import { getSettings } from './settings.service'
import { lockCourse, pricedSessions, seatsTaken } from './shop.service'
import { assertPaymentChoice } from '@/core/settings/payment-modes'

const module = 'beauty'
const MINUTE = 60_000
const DAY = 86_400_000
const MAX_UNPAID = 2
/** Products that wait at a salon for one customer without being paid. */
const MAX_TO_COLLECT = 5
const CODE_TRIES = 5

type Tx = Prisma.TransactionClient
export const saleParts = { order: true, salon: true, sessions: { orderBy: { id: 'asc' } } } as const satisfies Prisma.BeautySaleInclude
export type SaleRow = Prisma.BeautySaleGetPayload<{ include: typeof saleParts }>
export type SavedLine = { productId?: string; name: string; quantity: number; pricePaise: number }
export const refuse = (message: string, code = 'NOT_ALLOWED') => ApiError.conflict(message, code)

/* ---------- Reading ---------- */

type Scope = Prisma.BeautySaleWhereInput
export const saleOfCustomer = (customerId: string): Scope => ({ order: { customerId } })
export const saleOfSalon = (salonId: string): Scope => ({ salonId })
export const anySale: Scope = {}

export const totalOf = (row: SaleRow) => Number(row.order.totalPaise)
const statusOf = (row: SaleRow) => row.order.status as SaleState
export const dueOf = (row: SaleRow) =>
  ['awaiting_payment', 'placed', 'ready', ...deliveryStates].includes(row.order.status) ? Math.max(0, totalOf(row) - row.paidPaise - row.collectedPaise) : 0

/** What the customer gets back when they cancel now. Null: they no longer can. */
export function refundNow(row: SaleRow, now = Date.now()): number | null {
  const status = statusOf(row)
  if (status === 'awaiting_payment' || status === 'placed' || status === 'ready') return row.paidPaise
  if (status === 'active') {
    if (row.expiresAt!.getTime() <= now || row.sessions.some(({ state }) => state === 'held')) return null
    const free = row.sessions.filter(({ state }) => state === 'free')
    return free.length ? free.reduce((sum, { valuePaise }) => sum + valuePaise, 0) : null
  }
  if (status === 'enrolled') {
    if (row.startsAt!.getTime() <= now) return null
    return row.freeCancelUntil!.getTime() >= now ? row.paidPaise : 0
  }
  return null
}

type Person = { name: string; phone: string }
type Rider = Person & { vehicleNumber: string }

function toDto(row: SaleRow, isCustomer: boolean, person?: Person, rider?: Rider): SaleDto {
  const sessions = new Map<string, SaleDto['sessions'][number]>()
  for (const { serviceId, optionId, name, option, state } of row.sessions) {
    const key = `${serviceId} ${optionId}`
    const group = sessions.get(key) ?? { serviceId, optionId, name, option, left: 0, booked: 0, used: 0 }
    if (state === 'free') group.left++
    else if (state === 'held') group.booked++
    else if (state === 'used' || state === 'lost') group.used++
    sessions.set(key, group)
  }
  return {
    id: row.orderId,
    number: row.number,
    kind: row.kind as SaleKind,
    status: statusOf(row),
    name: row.name,
    salon: { id: row.salon.id, name: row.salon.name, addressLine: row.salon.addressLine, phone: row.salon.phone },
    customer: { name: person?.name ?? '', phone: person?.phone ?? '' },
    lines: (row.lines as SavedLine[]).map(({ name, quantity, pricePaise }) => ({ name, quantity, pricePaise })),
    sessions: [...sessions.values()],
    discountBps: row.discountBps,
    totalPaise: totalOf(row),
    couponCode: row.couponCode,
    couponPaise: row.couponPaise,
    paidPaise: row.paidPaise + row.collectedPaise,
    duePaise: dueOf(row),
    delivery: row.address
      ? {
          address: row.address as Address, feePaise: row.deliveryPaise, distanceKm: row.distanceKm, rider: rider ?? null,
          code: isCustomer && ['placed', 'ready', ...deliveryStates].includes(row.order.status) ? row.deliveryOtp : null,
        }
      : null,
    payBy: row.payBy as SaleDto['payBy'],
    refundPaise: row.refundPaise,
    cancelRefundPaise: refundNow(row),
    answerBy: row.answerBy?.toISOString() ?? null,
    startsAt: row.startsAt?.toISOString() ?? null,
    expiresAt: row.expiresAt?.toISOString() ?? null,
    reason: row.reason,
    createdAt: row.createdAt.toISOString(),
  }
}
/** Name and phone number of customers and delivery partners, by account. */
export async function peopleOf(ids: (string | null)[]) {
  const people = await db.account.findMany({
    where: { id: { in: ids.flatMap((id) => id ?? []) } }, select: { id: true, name: true, phone: true, driver: { select: { vehicleNumber: true } } },
  })
  return new Map(people.map(({ id, name, phone, driver }) => [id, { name, phone, vehicleNumber: driver?.vehicleNumber ?? '' }]))
}
/** Only the customer sees the delivery code. */
async function toDtos(rows: SaleRow[], isCustomer: boolean) {
  const people = await peopleOf(rows.flatMap(({ order, driverId }) => [order.customerId, driverId]))
  return rows.map((row) => toDto(row, isCustomer, people.get(row.order.customerId), people.get(row.driverId ?? '')))
}

export async function findSale(scope: Scope, orderId: string) {
  const row = await db.beautySale.findFirst({ where: { AND: [scope, { orderId }] }, include: saleParts })
  if (!row) throw ApiError.notFound('Order')
  return row
}
export async function getSale(scope: Scope, orderId: string, isCustomer = false) {
  let row = await findSale(scope, orderId)
  if (row.order.status === 'awaiting_payment' && row.paidPaise > 0) {
    await settlePaidSale(orderId)
    row = await findSale(scope, orderId)
  }
  return (await toDtos([row], isCustomer))[0]!
}
export async function listSales(scope: Scope, { kind, status, salonId, limit }: ListSales, isCustomer = false) {
  const rows = await db.beautySale.findMany({
    where: { AND: [scope, kind ? { kind } : {}, salonId ? { salonId } : {}, status ? { order: { status } } : {}] },
    include: saleParts, orderBy: { createdAt: 'desc' }, take: limit,
  })
  return toDtos(rows, isCustomer)
}

/** Orders of products that are brought to the customer, the newest first. For the admin. */
export async function listDeliverySales() {
  const rows = await db.beautySale.findMany({
    where: { kind: 'product', deliveryOtp: { not: '' } }, include: saleParts, orderBy: { createdAt: 'desc' }, take: 300,
  })
  const dtos = await toDtos(rows, false)
  return rows.map((row, i) => ({ row, dto: dtos[i]! }))
}

/** Product orders to pack that were made after `since`, in all salons of the owner, the oldest first. */
export async function incomingOrders(ownerId: string, since: Date) {
  const rows = await db.beautySale.findMany({
    where: { kind: 'product', createdAt: { gt: since }, salon: { ownerId }, order: { status: 'placed' } },
    include: saleParts, orderBy: { createdAt: 'asc' }, take: 50,
  })
  return toDtos(rows, false)
}

/* ---------- Buying ---------- */

type Wanted = Pick<Prisma.BeautySaleUncheckedCreateInput, 'name' | 'itemId' | 'validDays' | 'discountBps' | 'freeCancelUntil' | 'startsAt' | 'expiresAt'> & {
  lines: SavedLine[]
  /** Takes the stock or the seat, or writes the visits, in the same transaction. */
  save: (tx: Tx, orderId: string) => Promise<void>
}

async function wantedOf(input: Buy): Promise<Wanted> {
  const { salonId } = input
  if (input.kind === 'plan') {
    const plan = await db.beautyPlan.findFirst({ where: { id: input.planId, salonId, isActive: true } })
    if (!plan) throw ApiError.notFound('Package')
    const services = await db.beautyService.findMany({ where: { salonId, isActive: true } })
    const sessions = pricedSessions(plan.sessions as PlanInput['sessions'], services)
    if (sessions.some(({ pricePaise }) => pricePaise === undefined)) throw refuse('This package is no longer offered.', 'SERVICE_GONE')
    const each = sessions.flatMap(({ count, ...session }) => Array.from({ length: count }, () => session))
    const values = shareValue(plan.pricePaise, each.map(({ pricePaise }) => pricePaise!))
    return {
      name: plan.name, itemId: plan.id, validDays: plan.validDays, discountBps: plan.discountBps,
      lines: [{ name: plan.name, quantity: 1, pricePaise: plan.pricePaise }],
      save: async (tx, saleId) =>
        void (await tx.beautySession.createMany({
          data: each.map(({ serviceId, optionId, name, option }, i) => ({ saleId, serviceId, optionId, name, option, valuePaise: values[i]! })),
        })),
    }
  }
  if (input.kind === 'course') {
    const course = await db.beautyCourse.findFirst({ where: { id: input.courseId, salonId, isActive: true } })
    if (!course) throw ApiError.notFound('Course')
    const startsAt = startOfDate(course.startDate.toISOString().slice(0, 10))
    if (startsAt <= Date.now()) throw refuse('This course has already started.', 'COURSE_STARTED')
    return {
      name: course.name, itemId: course.id, startsAt: new Date(startsAt),
      freeCancelUntil: new Date(startsAt - course.freeCancelDays * DAY),
      expiresAt: new Date(startOfDate(course.endDate.toISOString().slice(0, 10)) + DAY),
      lines: [{ name: course.name, quantity: 1, pricePaise: course.pricePaise }],
      save: async (tx) => {
        await lockCourse(tx, course.id)
        const { seats } = await tx.beautyCourse.findUniqueOrThrow({ where: { id: course.id } })
        // The new order is already saved, so it counts too.
        if ((await seatsTaken(course.id, tx)) > seats) throw refuse('This course is full.', 'COURSE_FULL')
      },
    }
  }
  const products = await db.beautyProduct.findMany({ where: { id: { in: input.lines.map(({ productId }) => productId) }, salonId, isActive: true } })
  // Always in the same order, so two orders never wait for each other in a circle.
  const lines = [...input.lines]
    .sort((a, b) => a.productId.localeCompare(b.productId))
    .map(({ productId, quantity }) => {
      const product = products.find(({ id }) => id === productId)
      if (!product) throw refuse('A product is no longer sold. Please choose again.', 'PRODUCT_GONE')
      return { productId, quantity, name: [product.name, product.size].filter(Boolean).join(', '), pricePaise: product.pricePaise }
    })
  return {
    name: lines.map(({ name }) => name).join(' + ').slice(0, 200), lines,
    save: async (tx) => {
      for (const { productId, quantity, name } of lines) {
        const { count } = await tx.beautyProduct.updateMany({ where: { id: productId, stock: { gte: quantity } }, data: { stock: { decrement: quantity } } })
        if (!count) throw refuse(`There is not enough left of "${name}".`, 'OUT_OF_STOCK')
      }
    },
  }
}

/** What home delivery costs for this address, or why it is not possible. */
async function deliveryOf(salonId: string, address: Address, goodsPaise: number) {
  const { deliveryFeePaise, deliveryKm, riderPayPaise } = await getSettings()
  if (!deliveryKm) throw refuse('Home delivery is not possible now. You can collect it at the salon.', 'NO_DELIVERY')
  const salon = await db.beautySalon.findUniqueOrThrow({ where: { id: salonId } })
  const meters = metersBetween(salon, address.location)
  if (meters > deliveryKm * 1000) throw refuse(`This address is too far. Delivery is possible up to ${deliveryKm} km from the salon.`, 'TOO_FAR')
  const distanceKm = Math.round(meters / 100) / 10
  // The one rule of Global > Captain Commission, once it is saved. Until then, Beauty's own amount.
  const { delivery } = await getCaptainPay()
  return {
    address, riderPayPaise: delivery ? deliveryPayOf(delivery, distanceKm, goodsPaise) : riderPayPaise, deliveryPaise: deliveryFeePaise, distanceKm,
    deliveryOtp: String(randomInt(10_000)).padStart(4, '0'),
  }
}

export async function buy(customerId: string, input: Buy, idempotencyKey: string) {
  const mine = saleOfCustomer(customerId)
  const earlier = await db.order.findUnique({ where: { customerId_idempotencyKey: { customerId, idempotencyKey } } })
  if (earlier) return getSale(mine, earlier.id, true)
  if (!(await db.beautySalon.count({ where: { id: input.salonId, status: 'approved', isActive: true } }))) throw ApiError.notFound('Salon')

  const { save, lines, ...wanted } = await wantedOf(input)
  const goodsPaise = lines.reduce((sum, { quantity, pricePaise }) => sum + quantity * pricePaise, 0)
  const delivery = input.kind === 'product' && input.address ? await deliveryOf(input.salonId, input.address, goodsPaise) : undefined
  const asked = { code: input.kind === 'product' ? input.couponCode : '', salonId: input.salonId, usedFor: 'product' as const, amountPaise: goodsPaise }
  const coupon = await couponFor(customerId, asked)
  const totalPaise = goodsPaise - (coupon?.couponPaise ?? 0) + (delivery?.deliveryPaise ?? 0)
  if (totalPaise !== input.expectedTotalPaise) throw refuse('The price has changed. Please check it again.', 'PRICE_CHANGED')
  const payBy = input.kind === 'product' ? input.payBy : 'online'
  if (totalPaise > 0) await assertPaymentChoice(payBy === 'salon' ? 'cash' : 'online')
  const initial = payBy === 'online' && totalPaise > 0 ? 'awaiting_payment' : paidState[input.kind]
  const { payWithinMinutes } = await getSettings()

  const order = await createOrder({
    module, flow: { ...saleFlow, initial }, customerId, totalPaise, idempotencyKey,
    alsoSave: async (tx, { id: orderId }) => {
      await tx.$queryRaw`SELECT id FROM accounts WHERE id = ${customerId}::uuid FOR UPDATE`
      await holdCoupon(tx, coupon, customerId, asked)
      await tx.beautySale.create({
        data: {
          ...wanted, ...delivery, ...coupon, orderId, salonId: input.salonId, number: newNumber('S'), kind: input.kind, lines, payBy,
          answerBy: initial === 'awaiting_payment' ? new Date(Date.now() + payWithinMinutes * MINUTE) : null,
        },
      })
      const count = (where: Prisma.BeautySaleWhereInput) => tx.beautySale.count({ where: { AND: [mine, where] } })
      if ((await count({ order: { status: 'awaiting_payment' } })) > MAX_UNPAID) throw refuse('Please pay for or cancel your other order first.', 'TOO_MANY_UNPAID')
      if ((await count({ payBy: 'salon', order: { status: { in: ['placed', 'ready', ...deliveryStates] } } })) > MAX_TO_COLLECT) {
        throw refuse('Please wait for or collect your other orders first.', 'TOO_MANY_ORDERS')
      }
      await save(tx, orderId)
    },
  })
  // One that waits for a payment rings when it is paid.
  if (initial === 'placed') void tellSalonOfOrder(order.id)
  return getSale(mine, order.id, true)
}

/* ---------- Paying ---------- */

export async function lock(tx: Tx, orderId: string): Promise<SaleRow> {
  await tx.$queryRaw`SELECT order_id FROM beauty_sales WHERE order_id = ${orderId}::uuid FOR UPDATE`
  return tx.beautySale.findUniqueOrThrow({ where: { orderId }, include: saleParts })
}
export const isSale = async (tx: Tx, orderId: string) => (await tx.beautySale.count({ where: { orderId } })) > 0

export async function saleDue(tx: Tx, orderId: string) {
  const due = dueOf(await tx.beautySale.findUniqueOrThrow({ where: { orderId }, include: saleParts }))
  if (!due) throw refuse('There is nothing to pay for this order.', 'NOTHING_TO_PAY')
  return due
}
export async function onSalePaid(tx: Tx, orderId: string, amountPaise: number) {
  const row = await lock(tx, orderId)
  if (dueOf(row) !== amountPaise) return false
  await tx.beautySale.update({ where: { orderId }, data: { paidPaise: { increment: amountPaise } } })
  // As for visits: the sweep and the next look at the order do this too.
  if (row.order.status === 'awaiting_payment') setTimeout(() => void settlePaidSale(orderId), 500)
  return true
}

/** Two of these can run at once. The second one finds the work done. */
const ignoreConflict = (error: unknown) => {
  if (!(error instanceof ApiError)) throw error
}

export async function settlePaidSale(orderId: string) {
  try {
    const row = await db.beautySale.findUniqueOrThrow({ where: { orderId }, include: saleParts })
    if (row.order.status !== 'awaiting_payment' || row.paidPaise < totalOf(row)) return
    const isMine = await changeOrderStatus({
      module, flow: saleFlow, id: orderId, to: paidState[row.kind as SaleKind],
      alsoSave: async (tx) =>
        void (await tx.beautySale.update({
          where: { orderId },
          data: { answerBy: null, ...(row.kind === 'plan' ? { expiresAt: new Date(Date.now() + row.validDays * DAY) } : {}) },
        })),
    }).then(() => true, ignoreConflict)
    if (isMine) void tellSalonOfOrder(orderId)
  } catch (error) {
    logger.error({ error, orderId }, 'A paid order was not confirmed yet')
  }
}

/* ---------- Ending ---------- */

type Ending = { to: 'cancelled' | 'expired'; actorId?: string; reason: string; by: 'customer' | 'salon' | 'admin' | 'system' }

async function end(orderId: string, { to, actorId, reason, by }: Ending) {
  let wasWaiting = false
  let wasPlaced = false
  await changeOrderStatus({
    module, flow: saleFlow, id: orderId, to, reason, ...(actorId ? { actorId } : {}),
    alsoSave: async (tx, before) => {
      const row = { ...(await lock(tx, orderId)), order: before }
      if (to === 'expired' && row.paidPaise > 0) throw refuse('This order was just paid.', 'ORDER_CHANGED')
      if (before.status === 'active' && row.sessions.some(({ state }) => state === 'held')) {
        throw refuse('First cancel the visits that are booked with it.', 'VISITS_BOOKED')
      }
      if (outStates.includes(before.status) && by !== 'admin') throw refuse('The order is already on its way. Please contact support.', 'TOO_LATE')
      wasPlaced = before.status === 'placed'
      wasWaiting = before.status === 'ready' && !!row.address && !row.driverId
      const now = refundNow(row)
      // The salon gives everything back for a course it does not hold. What is left of a plan goes back in any case.
      const refundPaise = by === 'customer' || !['enrolled', ...deliveryStates].includes(before.status) ? now : row.paidPaise
      if (refundPaise === null) throw refuse('This can no longer be cancelled.', 'TOO_LATE')

      await tx.beautySession.updateMany({ where: { saleId: orderId, state: 'free' }, data: { state: 'refunded' } })
      if (row.kind === 'product') {
        for (const { productId, quantity } of row.lines as SavedLine[]) {
          await tx.beautyProduct.updateMany({ where: { id: productId! }, data: { stock: { increment: quantity } } })
        }
      }
      const keptPaise = before.status === 'enrolled' ? row.paidPaise - refundPaise : 0
      const commissionPaise = shareOf(keptPaise, (await getSettings()).courseBps)
      await tx.beautySale.update({ where: { orderId }, data: { refundPaise, reason, answerBy: null, commissionPaise: { increment: commissionPaise } } })
      await postEntry(tx, { accountId: before.customerId, amountPaise: refundPaise, kind: 'refund', reference: `beauty-refund:${orderId}` })
      await postEntry(tx, { accountId: row.salon.ownerId, amountPaise: keptPaise - commissionPaise, kind: 'beauty.late-fee', reference: `beauty-fee:${orderId}` })
    },
  })
  if (wasWaiting) void closeRiders(orderId)
  if (wasPlaced) void closeOrderCard(orderId)
}

export async function cancelSaleAsCustomer(customerId: string, orderId: string, reason: string) {
  const scope = saleOfCustomer(customerId)
  await findSale(scope, orderId)
  await end(orderId, { to: 'cancelled', actorId: customerId, reason, by: 'customer' })
  return getSale(scope, orderId, true)
}
export async function cancelSaleAsSalon(ownerId: string, salonId: string, orderId: string, reason: string) {
  const scope = saleOfSalon(salonId)
  await findSale(scope, orderId)
  await end(orderId, { to: 'cancelled', actorId: ownerId, reason, by: 'salon' })
  await recordAudit(ownerId, 'beauty.sale.cancel', 'order', orderId, { reason })
  return getSale(scope, orderId)
}
export async function cancelSaleAsAdmin(staffId: string, orderId: string, reason: string) {
  await findSale(anySale, orderId)
  await end(orderId, { to: 'cancelled', actorId: staffId, reason, by: 'admin' })
  await recordAudit(staffId, 'beauty.sale.cancel', 'order', orderId, { reason })
  return getSale(anySale, orderId)
}

export async function markReady(ownerId: string, salonId: string, orderId: string) {
  const scope = saleOfSalon(salonId)
  await findSale(scope, orderId)
  await changeOrderStatus({ module, flow: saleFlow, id: orderId, to: 'ready', actorId: ownerId })
  void closeOrderCard(orderId)
  void askRiders(orderId)
  return getSale(scope, orderId)
}

const readyAt = async (orderId: string) =>
  (await db.orderEvent.findFirst({ where: { orderId, toStatus: 'ready' }, orderBy: { createdAt: 'desc' } }))?.createdAt ?? null

/** The salon asks the delivery partners again, while nobody has taken the order. */
export async function askAgain(salonId: string, orderId: string) {
  const scope = saleOfSalon(salonId)
  const row = await findSale(scope, orderId)
  if (!row.address || row.driverId || row.order.status !== 'ready') throw refuse('This order is not waiting for a delivery partner.', 'NOT_WAITING')
  calls.resend(orderId, await readyAt(orderId))
  void askRiders(orderId)
  return getSale(scope, orderId)
}

/** Counts wrong codes. After five the order can only be cancelled, so nobody can try all 10,000. */
export async function checkCode(row: SaleRow, otp?: string) {
  if (!otp) throw ApiError.validation({ otp: "Enter the customer's 4-digit code." })
  const { otpAttempts } = await db.beautySale.update({ where: { orderId: row.orderId }, data: { otpAttempts: { increment: 1 } } })
  if (otpAttempts > CODE_TRIES) throw new ApiError(429, 'Too many wrong codes for this order.', 'OTP_LOCKED')
  if (otp !== row.deliveryOtp) throw new ApiError(400, 'This code is wrong. Ask the customer for the code in their app.', 'OTP_WRONG')
}

/** The product was collected or delivered, or the course is over: the salon gets its money. `driverId` is who delivered it. */
export async function complete(orderId: string, bps: number, paidBy: string | null, actorId?: string, driverId: string | null = null) {
  await changeOrderStatus({
    module, flow: saleFlow, id: orderId, to: 'completed', ...(actorId ? { actorId } : {}),
    alsoSave: async (tx) => {
      const row = await lock(tx, orderId)
      if (row.driverId !== driverId) throw refuse('A delivery partner has this order now.', 'NOT_ALLOWED')
      const bill = settleProducts(totalOf(row), row.paidPaise, bps, row.deliveryPaise, driverId !== null, row.couponPaise)
      if (bill.collectPaise && !paidBy) throw ApiError.validation({ paidBy: 'Choose how the customer paid.' })
      await tx.beautySale.update({
        where: { orderId },
        data: {
          collectedPaise: bill.collectPaise, collectedBy: bill.collectPaise ? paidBy! : '', commissionPaise: bill.commissionPaise, completedAt: new Date(),
        },
      })
      if (driverId) await postDelivery(tx, { driverId, orderId, payPaise: row.riderPayPaise, cashPaise: bill.collectPaise })
      await postEntry(tx, { accountId: row.salon.ownerId, amountPaise: bill.salonPaise, kind: `beauty.${row.kind}`, reference: `beauty:${orderId}` })
    },
  })
}
export async function handOver(ownerId: string, salonId: string, orderId: string, paidBy: string | null, otp?: string) {
  const scope = saleOfSalon(salonId)
  const row = await findSale(scope, orderId)
  if (row.kind !== 'product') throw refuse('Only products are handed over.')
  // The salon may bring a home delivery itself while no delivery partner has it.
  if (row.address) {
    if (row.driverId || row.order.status !== 'ready') throw refuse('A delivery partner has this order now.', 'NOT_ALLOWED')
    await checkCode(row, otp)
  }
  await complete(orderId, (await getSettings()).productBps, paidBy, ownerId)
  if (row.address) void closeRiders(orderId)
  return getSale(scope, orderId)
}

/* ---------- Visits of a plan ---------- */

/** Pays services with the visits of a plan, and lowers the price of the others when it is a membership. */
export async function applyPlan(customerId: string, saleId: string, salonId: string, lines: Line[]) {
  const sale = await db.beautySale.findFirst({ where: { orderId: saleId, salonId, kind: 'plan', order: { customerId, status: 'active' } }, include: saleParts })
  if (!sale || sale.expiresAt!.getTime() <= Date.now()) throw refuse('This package can no longer be used here.', 'PLAN_OVER')
  const free = sale.sessions.filter(({ state }) => state === 'free')
  const used = new Set<string>()
  const paid = lines.map((line): Line => {
    const session = free.find(({ id, serviceId, optionId }) => !used.has(id) && serviceId === line.service.id && optionId === line.choice.option.id)
    if (session) used.add(session.id)
    return { ...line, discountBps: sale.discountBps, ...(session ? { sessionId: session.id } : {}) }
  })
  if (!used.size && !sale.discountBps) throw refuse('Your package has no visit left for these services.', 'PLAN_EMPTY')
  return { lines: paid, until: sale.expiresAt! }
}

const idsOf = (items: { sessionId: string | null }[]) => items.flatMap(({ sessionId }) => (sessionId ? [sessionId] : []))

export async function holdSessions(tx: Tx, ids: string[]) {
  if (!ids.length) return
  // A cancellation of the package waits here, so a visit is never both booked and paid back.
  await tx.$queryRaw`SELECT order_id FROM beauty_sales WHERE order_id IN (SELECT sale_id FROM beauty_sessions WHERE id = ANY(${ids}::uuid[])) FOR UPDATE`
  const { count } = await tx.beautySession.updateMany({
    where: { id: { in: ids }, state: 'free', sale: { order: { status: 'active' } } }, data: { state: 'held' },
  })
  if (count !== ids.length) throw refuse('A visit of your package was just used. Please choose again.', 'PLAN_EMPTY')
}
/** The visit did not happen: the package gets it back. */
export const freeSessions = async (tx: Tx, items: { sessionId: string | null }[]) =>
  void (await tx.beautySession.updateMany({ where: { id: { in: idsOf(items) }, state: 'held' }, data: { state: 'free' } }))

/** The salon gets the money of these visits of a plan, less commission. */
async function release(tx: Tx, where: Prisma.BeautySessionWhereInput, state: 'used' | 'lost' | 'expired', ownerId: string, bps: number) {
  const rows = await tx.beautySession.findMany({ where })
  let paise = 0
  let commissionPaise = 0
  for (const { id, valuePaise } of rows) {
    const { count } = await tx.beautySession.updateMany({ where: { id, state: { in: ['free', 'held'] } }, data: { state } })
    if (!count) continue
    const commission = shareOf(valuePaise, bps)
    paise += valuePaise
    commissionPaise += commission
    await postEntry(tx, { accountId: ownerId, amountPaise: valuePaise - commission, kind: 'beauty.package', reference: `beauty-session:${id}` })
  }
  return { paise, commissionPaise }
}
export const useSessions = (tx: Tx, items: { sessionId: string | null }[], state: 'used' | 'lost', ownerId: string, bps: number) =>
  release(tx, { id: { in: idsOf(items) }, state: 'held' }, state, ownerId, bps)

/** The last day a visit with these services can be. */
export async function planEnd(items: { sessionId: string | null }[]) {
  const sale = await db.beautySale.findFirst({ where: { sessions: { some: { id: { in: idsOf(items) } } } } })
  return sale?.expiresAt ?? null
}

/* ---------- Time limits ---------- */

/** What is left of a plan after its last day belongs to the salon. A visit that is booked is waited for. */
async function closePlan(orderId: string, isOver: boolean) {
  const settings = await getSettings()
  const isDone = await db.$transaction(async (tx) => {
    const row = await lock(tx, orderId)
    if (row.order.status !== 'active') return false
    if (isOver) {
      const { commissionPaise } = await release(
        tx, { saleId: orderId, state: 'free' }, 'expired', row.salon.ownerId, row.salon.commissionBps ?? settings.repeatCustomerBps
      )
      await tx.beautySale.update({ where: { orderId }, data: { commissionPaise: { increment: commissionPaise } } })
    }
    return !(await tx.beautySession.count({ where: { saleId: orderId, state: { in: ['free', 'held'] } } }))
  })
  if (!isDone) return
  await changeOrderStatus({
    module, flow: saleFlow, id: orderId, to: 'completed',
    alsoSave: async (tx) => void (await tx.beautySale.update({ where: { orderId }, data: { completedAt: new Date() } })),
  })
}

/** Runs in the worker every minute. */
export async function sweepSales() {
  const now = new Date()
  const find = (where: Prisma.BeautySaleWhereInput) => db.beautySale.findMany({ where, include: saleParts, orderBy: { createdAt: 'asc' }, take: 200 })
  for (const { orderId, paidPaise } of await find({ answerBy: { lte: now }, order: { status: 'awaiting_payment' } })) {
    if (paidPaise > 0) await settlePaidSale(orderId)
    else await end(orderId, { to: 'expired', reason: 'It was not paid in time.', by: 'system' }).catch(ignoreConflict)
  }
  const { courseBps } = await getSettings()
  for (const { orderId } of await find({ kind: 'course', expiresAt: { lte: now }, order: { status: 'enrolled' } })) {
    await complete(orderId, courseBps, null).catch(ignoreConflict)
  }
  const over = { expiresAt: { lte: now }, sessions: { some: { state: 'free' } } }
  const empty = { sessions: { none: { state: { in: ['free', 'held'] } } } }
  for (const { orderId, expiresAt } of await find({ kind: 'plan', order: { status: 'active' }, OR: [over, empty] })) {
    await closePlan(orderId, expiresAt! <= now).catch(ignoreConflict)
  }
}

/** Products and courses that were finished between two moments. */
export async function shopTotals(salonId: string, within: { gte: Date; lt: Date }) {
  const add = (driverId: null | { not: null }) =>
    db.beautySale.aggregate({
      where: { salonId, driverId, kind: { in: ['product', 'course'] }, completedAt: within, order: { status: 'completed' } },
      _sum: { paidPaise: true, collectedPaise: true, commissionPaise: true, deliveryPaise: true, couponPaise: true },
    })
  const [{ _sum: own }, { _sum: byRider }] = await Promise.all([add(null), add({ not: null })])
  // What a delivery partner collected goes to the platform, like an online payment. The delivery charge is not the salon's.
  const viaRiders = (byRider.paidPaise ?? 0) + (byRider.collectedPaise ?? 0) + (byRider.couponPaise ?? 0) - (byRider.deliveryPaise ?? 0)
  return {
    onlinePaise: (own.paidPaise ?? 0) + (own.couponPaise ?? 0) + viaRiders,
    salonPaise: own.collectedPaise ?? 0,
    commissionPaise: (own.commissionPaise ?? 0) + (byRider.commissionPaise ?? 0),
  }
}
