import {
  b2bAddressSchema,
  b2bLineSchema,
  B2B_MAX_ORDER_PAISE,
  type B2bAdminOrder,
  type B2bBill,
  type B2bCart,
  type B2bLine,
  type B2bOrder,
  type B2bParty,
  type B2bPaymentMethod,
  type B2bPlaceOrder,
  type B2bSettings,
  type B2bSupplierOrder,
} from '@contracts/b2b'
import { z } from 'zod'
import { db } from '@/config/database'
import { logger } from '@/config/logger'
import { recordAudit } from '@/core/audit/audit'
import { pushNotice } from '@/core/notifications/push'
import { changeOrderStatus, createOrder } from '@/core/orders/orders.service'
import { postEntry } from '@/core/payments/wallet'
import type { B2bBuyer, B2bSupplier, Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { b2bFlow as flow, clockFlow } from './b2b.flow'
import { adminNext, billOf, buyerMayCancel, DAY_MS, financialYear, invoiceNumber, lineOf, orderNumber, quantityProblem, shownState, supplierMayCancel, withBestDeal } from './b2b.rules'
import { addressLine, approvedBuyer, buyerParty } from './buyers.service'
import { getSettings, running, shownProduct, tiersOf } from './catalog.service'

const module = 'b2b'
type Tx = Prisma.TransactionClient

/* ---------- Reading ---------- */

const include = {
  order: { include: { events: { orderBy: { createdAt: 'asc' as const } } } },
  supplier: { select: { accountId: true } },
} satisfies Prisma.B2bOrderInclude
type Row = Prisma.B2bOrderGetPayload<{ include: typeof include }>

const partySchema = z.object({ name: z.string(), gstin: z.string(), address: z.string(), stateCode: z.string(), phone: z.string() })
const stateOf = (row: Row) => shownState(row.order.status, row.paidAt)

/** `isBuyer`: only the buyer sees our bank account. */
function toDto(row: Row, settings: B2bSettings, isBuyer = false): B2bOrder {
  const status = stateOf(row)
  const history = row.order.events.map((event) => ({ status: event.toStatus, at: event.createdAt.toISOString() }))
  if (row.paidAt) history.push({ status: 'paid', at: row.paidAt.toISOString() })
  return {
    id: row.orderId,
    number: orderNumber(row.serial),
    status,
    createdAt: row.order.createdAt.toISOString(),
    isFromQuote: row.quoteId !== null,
    supplierId: row.supplierId,
    supplier: partySchema.parse(row.supplierParty),
    buyer: partySchema.parse(row.buyerParty),
    deliverTo: b2bAddressSchema.parse(row.deliverTo),
    poReference: row.poReference,
    note: row.note,
    bill: {
      lines: b2bLineSchema.array().parse(row.lines),
      goodsPaise: row.goodsPaise,
      discountPaise: row.discountPaise,
      gstPaise: row.gstPaise,
      freightPaise: row.freightPaise,
      totalPaise: Number(row.order.totalPaise),
    },
    paymentMethod: row.paymentMethod as B2bPaymentMethod,
    isPaid: row.paidAt !== null,
    payBy: status === 'accepted' ? (row.payBy?.toISOString() ?? null) : null,
    bankDetails: isBuyer && status === 'accepted' && settings.bankTransferEnabled ? settings.bankDetails : '',
    transferStatus: row.transferStatus as B2bOrder['transferStatus'],
    transferReference: row.transferReference,
    transport: row.transport,
    trackingNumber: row.trackingNumber,
    dispatchedAt: row.dispatchedAt?.toISOString() ?? null,
    arrivedAt: row.arrivedAt?.toISOString() ?? null,
    confirmBy: status === 'arrived' && row.arrivedAt ? new Date(row.arrivedAt.getTime() + settings.confirmDays * DAY_MS).toISOString() : null,
    problem: row.problem,
    deliveredAt: row.deliveredAt?.toISOString() ?? null,
    invoiceNumber: row.invoiceNumber,
    invoiceDate: row.invoiceDate?.toISOString() ?? null,
    cancelReason: row.cancelReason,
    rating: row.rating,
    review: row.review,
    history: history.sort((a, b) => a.at.localeCompare(b.at)),
  }
}

const toAdminDto = (row: Row, settings: B2bSettings): B2bAdminOrder => ({ ...toDto(row, settings), next: adminNext(stateOf(row)) })

/** Someone else's order is "not found". */
async function find(orderId: string, whose: { buyerId?: string; supplierId?: string } = {}) {
  const row = await db.b2bOrder.findFirst({ where: { orderId, ...whose }, include })
  if (!row) throw ApiError.notFound('Order')
  return row
}
const list = (where: Prisma.B2bOrderWhereInput, take: number) => db.b2bOrder.findMany({ where, include, orderBy: { serial: 'desc' }, take })

export const buyerOrder = async (buyerId: string, id: string) => toDto(await find(id, { buyerId }), await getSettings(), true)
export async function buyerOrders(buyerId: string) {
  const [rows, settings] = await Promise.all([list({ buyerId }, 100), getSettings()])
  return rows.map((row) => toDto(row, settings, true))
}
export const supplierOrder = async (supplierId: string, id: string): Promise<B2bSupplierOrder> => toDto(await find(id, { supplierId }), await getSettings())
export async function supplierOrders(supplierId: string): Promise<B2bSupplierOrder[]> {
  const [rows, settings] = await Promise.all([list({ supplierId }, 200), getSettings()])
  return rows.map((row) => toDto(row, settings))
}
export const adminOrder = async (id: string) => toAdminDto(await find(id), await getSettings())
export async function adminOrders() {
  const [rows, settings] = await Promise.all([list({}, 500), getSettings()])
  return rows.map((row) => toAdminDto(row, settings))
}

/* ---------- Buying at the listed price ---------- */

/** Prices come from the database. Nothing about money is taken from the app. */
export async function priced({ supplierId, items }: B2bCart): Promise<B2bBill> {
  const [rows, deals] = await Promise.all([
    db.b2bProduct.findMany({ where: { ...shownProduct, supplierId, id: { in: items.map(({ productId }) => productId) } } }),
    db.b2bPromotion.findMany({ where: { ...running(), supplierId } }),
  ])
  const bill = billOf(
    withBestDeal(items.map(({ productId, quantity }) => {
      const row = rows.find(({ id }) => id === productId)
      if (!row) throw ApiError.conflict('A product in your cart is no longer sold. Please remove it.', 'PRODUCT_GONE')
      const problem = quantityProblem(row, quantity)
      if (problem) throw ApiError.conflict(problem, 'QUANTITY')
      return lineOf({ ...row, tiers: tiersOf(row.tiers) }, quantity)
    }), deals)
  )
  mustFit(bill.totalPaise)
  return bill
}

export function mustFit(totalPaise: number) {
  if (totalPaise > B2B_MAX_ORDER_PAISE) throw ApiError.conflict('One order can be up to Rs 2 crore. Please split it.', 'ORDER_TOO_LARGE')
}

function mustOffer(method: B2bPaymentMethod, { onlineEnabled, bankTransferEnabled }: B2bSettings) {
  if (method === 'online' ? !onlineEnabled : !bankTransferEnabled) {
    throw ApiError.conflict('This way to pay is not available. Choose another one.', 'PAYMENT_METHOD_OFF')
  }
}

function supplierParty(row: B2bSupplier): B2bParty {
  const address = b2bAddressSchema.safeParse(row.address)
  if (!address.success || !row.isActive) throw ApiError.conflict('This supplier takes no orders now.', 'SUPPLIER_OFF')
  return { name: row.name, gstin: row.gstin, address: addressLine(address.data), stateCode: address.data.stateCode, phone: row.phone }
}

type NewOrder = {
  buyer: B2bBuyer
  supplier: B2bSupplier
  bill: B2bBill
  settings: B2bSettings
  deliverTo: Prisma.InputJsonValue
  paymentMethod: B2bPaymentMethod
  poReference: string
  note: string
  quoteId?: string
}
/** The row of a new purchase order, with everything as it is today. */
export function orderData({ buyer, supplier, bill, settings, deliverTo, paymentMethod, poReference, note, quoteId }: NewOrder) {
  mustOffer(paymentMethod, settings)
  mustFit(bill.totalPaise)
  return {
    buyerId: buyer.accountId,
    supplierId: supplier.id,
    quoteId,
    buyerParty: buyerParty(buyer),
    supplierParty: supplierParty(supplier),
    deliverTo,
    lines: bill.lines,
    goodsPaise: bill.goodsPaise,
    discountPaise: bill.discountPaise,
    gstPaise: bill.gstPaise,
    freightPaise: bill.freightPaise,
    commissionPaise: 0,
    poReference,
    note,
    paymentMethod,
  }
}

export const payByOf = ({ payDays }: B2bSettings) => new Date(Date.now() + payDays * DAY_MS)
export const samePlaced = (customerId: string, idempotencyKey: string) =>
  db.order.findUnique({ where: { customerId_idempotencyKey: { customerId, idempotencyKey } } })

/** Always in the same order, so two carts with the same products cannot wait for each other. */
export async function takeStock(tx: Tx, lines: readonly B2bLine[]) {
  for (const { productId, quantity, name } of [...lines].sort((a, b) => (a.productId ?? '').localeCompare(b.productId ?? ''))) {
    const { count } = productId ? await tx.b2bProduct.updateMany({ where: { id: productId, stock: { gte: quantity } }, data: { stock: { decrement: quantity } } }) : { count: 0 }
    if (!count) throw ApiError.conflict(`${name} was just sold. Please check the quantity.`, 'QUANTITY')
  }
}

export async function place(buyerId: string, input: B2bPlaceOrder, idempotencyKey: string) {
  // The same request again gets the same order, even when prices or stock have moved on.
  const repeat = await samePlaced(buyerId, idempotencyKey)
  if (repeat) return buyerOrder(buyerId, repeat.id)

  const [buyer, supplier, settings, bill] = await Promise.all([
    approvedBuyer(buyerId),
    db.b2bSupplier.findUnique({ where: { id: input.supplierId } }),
    getSettings(),
    priced(input),
  ])
  if (!supplier) throw ApiError.notFound('Supplier')
  if (bill.totalPaise !== input.expectedTotalPaise) throw ApiError.conflict('A price has changed. Please check the new total.', 'PRICE_CHANGED')
  const data = orderData({ ...input, buyer, supplier, bill, settings })
  const order = await createOrder({
    module,
    flow,
    customerId: buyerId,
    totalPaise: bill.totalPaise,
    idempotencyKey,
    alsoSave: async (tx, { id }) => {
      await takeStock(tx, bill.lines)
      await tx.b2bOrder.create({ data: { ...data, orderId: id } })
    },
  })
  const dto = await buyerOrder(buyerId, order.id)
  tell(supplier.accountId, dto, `${dto.buyer.name} sent a new purchase order.`)
  return dto
}

/* ---------- Changing an order ---------- */

function tell(accountId: string, { id, number }: { id: string; number: string }, body: string) {
  void pushNotice([accountId], { key: id, title: `Order ${number}`, body })
}

/**
 * Ends an order. Updating our row first locks it, so a payment that comes at the same moment is either seen here and
 * given back, or finds the order ended. Money goes back to the buyer's Infinity balance.
 */
async function end(row: Row, to: 'rejected' | 'cancelled', reason: string, actorId?: string, onlyUnpaid = false) {
  await changeOrderStatus({
    module,
    flow,
    id: row.orderId,
    to,
    actorId,
    reason,
    alsoSave: async (tx, order) => {
      const now = await tx.b2bOrder.update({ where: { orderId: row.orderId }, data: { cancelReason: reason } })
      if (onlyUnpaid && (now.paidAt || now.transferStatus === 'submitted')) {
        throw ApiError.conflict('A payment for this order has just come in.', 'JUST_PAID')
      }
      if (now.paidAt) {
        await postEntry(tx, { accountId: now.buyerId, amountPaise: Number(order.totalPaise), kind: 'refund', reference: `b2b:refund:${now.orderId}` })
      }
      for (const line of b2bLineSchema.array().parse(now.lines)) {
        if (line.productId) await tx.b2bProduct.updateMany({ where: { id: line.productId }, data: { stock: { increment: line.quantity } } })
      }
    },
  })
}

export async function buyerCancel(buyerId: string, id: string, reason: string) {
  const row = await find(id, { buyerId })
  if (!buyerMayCancel(stateOf(row))) throw ApiError.conflict('This order can no longer be cancelled. Please contact support.', 'TOO_LATE')
  await end(row, 'cancelled', reason, buyerId, true)
  const dto = await buyerOrder(buyerId, id)
  tell(row.supplier.accountId, dto, 'The buyer cancelled this order.')
  return dto
}

export async function accept(supplier: B2bSupplier, id: string) {
  const row = await find(id, { supplierId: supplier.id })
  const settings = await getSettings()
  await changeOrderStatus({
    module, flow, id, to: 'accepted', actorId: supplier.accountId,
    alsoSave: async (tx) => void (await tx.b2bOrder.update({ where: { orderId: id }, data: { payBy: payByOf(settings) } })),
  })
  const dto = await supplierOrder(supplier.id, id)
  tell(row.buyerId, dto, 'The supplier accepted your order. Please pay to get it dispatched.')
  return dto
}

export async function supplierRefuse(supplier: B2bSupplier, id: string, reason: string) {
  const row = await find(id, { supplierId: supplier.id })
  const state = stateOf(row)
  if (state !== 'placed' && !supplierMayCancel(state)) throw ApiError.conflict('This order can no longer be refused.', 'TOO_LATE')
  await end(row, state === 'placed' ? 'rejected' : 'cancelled', reason, supplier.accountId)
  const dto = await supplierOrder(supplier.id, id)
  tell(row.buyerId, dto, `The supplier cannot deliver: ${reason}`)
  return dto
}

/** Only a paid order is packed. */
export async function pack(supplier: B2bSupplier, id: string) {
  const row = await find(id, { supplierId: supplier.id })
  await changeOrderStatus({
    module, flow, id, to: 'packed', actorId: supplier.accountId,
    alsoSave: async (tx) => {
      if (!(await tx.b2bOrder.count({ where: { orderId: id, paidAt: { not: null } } }))) throw ApiError.conflict('This order is not paid yet.', 'NOT_PAID')
    },
  })
  const dto = await supplierOrder(supplier.id, id)
  tell(row.buyerId, dto, 'Your order is packed.')
  return dto
}

/** The tax invoice is made when the goods leave, as GST asks. Its number is taken together with the change, so none is skipped. */
export async function dispatch(supplier: B2bSupplier, id: string, input: { transport: string; trackingNumber: string }) {
  const row = await find(id, { supplierId: supplier.id })
  await changeOrderStatus({
    module, flow, id, to: 'dispatched', actorId: supplier.accountId,
    alsoSave: async (tx) => {
      const at = new Date()
      const { count } = await tx.b2bOrder.updateMany({ where: { orderId: id, paidAt: { not: null } }, data: { ...input, dispatchedAt: at } })
      if (!count) throw ApiError.conflict('This order is not paid yet.', 'NOT_PAID')
      const year = financialYear(at)
      const { last } = await tx.b2bInvoiceCounter.upsert({
        where: { supplierId_year: { supplierId: supplier.id, year } },
        create: { supplierId: supplier.id, year, last: 1 },
        update: { last: { increment: 1 } },
      })
      await tx.b2bOrder.update({ where: { orderId: id }, data: { invoiceNumber: invoiceNumber(year, last), invoiceDate: at } })
    },
  })
  const dto = await supplierOrder(supplier.id, id)
  tell(row.buyerId, dto, `Your order is on its way with ${input.transport}.`)
  return dto
}

/** The goods are there, says the supplier, or an admin after a complaint. The buyer has some days to disagree. */
async function markArrived(row: Row, actorId: string, reason?: string) {
  await changeOrderStatus({
    module, flow, id: row.orderId, to: 'arrived', actorId, reason,
    alsoSave: async (tx) => void (await tx.b2bOrder.update({ where: { orderId: row.orderId }, data: { arrivedAt: new Date(), problem: '' } })),
  })
  const { confirmDays } = await getSettings()
  tell(row.buyerId, { id: row.orderId, number: orderNumber(row.serial) }, `Delivered. Please confirm it, or tell us within ${confirmDays} days that it did not arrive.`)
}

export async function arrived(supplier: B2bSupplier, id: string) {
  const row = await find(id, { supplierId: supplier.id })
  if (row.order.status !== 'dispatched') throw ApiError.conflict('This order is not on its way.', 'INVALID_TRANSITION')
  await markArrived(row, supplier.accountId)
  return supplierOrder(supplier.id, id)
}

/** Holds the money until an admin has looked at it. */
export async function notReceived(buyerId: string, id: string, problem: string) {
  const row = await find(id, { buyerId })
  await changeOrderStatus({
    module, flow, id, to: 'problem', actorId: buyerId, reason: problem,
    alsoSave: async (tx) => void (await tx.b2bOrder.update({ where: { orderId: id }, data: { problem } })),
  })
  const dto = await buyerOrder(buyerId, id)
  tell(row.supplier.accountId, dto, `The buyer did not receive the goods: ${problem}`)
  return dto
}

/** The supplier gets the money when the buyer has the goods. Without an actor it was the clock. */
async function deliver(row: Row, actorId?: string, reason?: string) {
  await changeOrderStatus({
    module, flow: actorId ? flow : clockFlow, id: row.orderId, to: 'delivered', actorId, reason,
    alsoSave: async (tx, order) => {
      await tx.b2bOrder.update({ where: { orderId: row.orderId }, data: { deliveredAt: new Date() } })
      await postEntry(tx, {
        accountId: row.supplier.accountId,
        amountPaise: Number(order.totalPaise),
        kind: 'b2b.order',
        reference: `b2b:order:${row.orderId}`,
        note: orderNumber(row.serial),
      })
      for (const { productId, quantity } of b2bLineSchema.array().parse(row.lines)) {
        if (productId) await tx.b2bProduct.updateMany({ where: { id: productId }, data: { soldCount: { increment: quantity } } })
      }
    },
  })
  tell(row.supplier.accountId, { id: row.orderId, number: orderNumber(row.serial) }, 'Completed. The money is in your balance.')
}

export async function received(buyerId: string, id: string) {
  await deliver(await find(id, { buyerId }), buyerId)
  return buyerOrder(buyerId, id)
}

export async function review(buyerId: string, id: string, input: { rating: number; review: string }) {
  const row = await find(id, { buyerId })
  if (row.order.status !== 'delivered') throw ApiError.conflict('You can rate after the delivery.', 'NOT_DELIVERED')
  await db.$transaction(async (tx) => {
    const { count } = await tx.b2bOrder.updateMany({ where: { orderId: id, rating: null }, data: input })
    if (!count) throw ApiError.conflict('You have already rated this order.', 'ALREADY_RATED')
    await tx.b2bSupplier.update({ where: { id: row.supplierId }, data: { ratingSum: { increment: input.rating }, ratingCount: { increment: 1 } } })
  })
  return buyerOrder(buyerId, id)
}

/* ---------- Payment ---------- */

/** Locks the order against `end`, and gives it only while it waits for money. */
async function unpaid(tx: Tx, orderId: string) {
  await tx.$queryRaw`SELECT order_id FROM b2b_orders WHERE order_id = ${orderId}::uuid FOR UPDATE`
  const row = await tx.b2bOrder.findUnique({ where: { orderId }, include: { order: true } })
  return row && row.order.status === 'accepted' && !row.paidAt ? row : undefined
}

/** An online payment is also possible for who first chose a bank transfer, until they say that they sent it. */
export async function amountDue(tx: Tx, orderId: string) {
  const [row, { onlineEnabled }] = [await unpaid(tx, orderId), await getSettings()]
  if (!row) throw ApiError.conflict('There is nothing to pay for this order now.', 'NOT_PAYABLE')
  if (row.transferStatus === 'submitted') throw ApiError.conflict('We are checking your bank transfer.', 'TRANSFER_SUBMITTED')
  if (!onlineEnabled) throw ApiError.conflict('Online payment is not available. Please pay by bank transfer.', 'PAYMENT_METHOD_OFF')
  return Number(row.order.totalPaise)
}

export async function onPaid(tx: Tx, orderId: string, amountPaise: number) {
  const row = await unpaid(tx, orderId)
  if (!row || Number(row.order.totalPaise) !== amountPaise) return false
  await tx.b2bOrder.update({ where: { orderId }, data: { paidAt: new Date(), paymentMethod: 'online', transferStatus: 'none' } })
  return true
}

export async function submitTransfer(buyerId: string, id: string, reference: string) {
  await find(id, { buyerId })
  if (!(await getSettings()).bankTransferEnabled) throw ApiError.conflict('Bank transfer is not available. Please pay online.', 'PAYMENT_METHOD_OFF')
  await db.$transaction(async (tx) => {
    if (!(await unpaid(tx, id))) throw ApiError.conflict('There is nothing to pay for this order now.', 'NOT_PAYABLE')
    await tx.b2bOrder.update({ where: { orderId: id }, data: { transferStatus: 'submitted', transferReference: reference, paymentMethod: 'bank_transfer' } })
  })
  return buyerOrder(buyerId, id)
}

export async function answerTransfer(staffId: string, id: string, isReceived: boolean) {
  const row = await find(id)
  await db.$transaction(async (tx) => {
    const now = await unpaid(tx, id)
    if (now?.transferStatus !== 'submitted') throw ApiError.conflict('This transfer was already answered.', 'ANSWERED')
    const data = isReceived ? { paidAt: new Date(), transferStatus: 'none' } : { transferStatus: 'rejected' }
    await tx.b2bOrder.update({ where: { orderId: id }, data })
  })
  await recordAudit(staffId, 'b2b.transfer.answer', 'b2b_orders', id, { isReceived, reference: row.transferReference })
  const dto = await adminOrder(id)
  tell(row.buyerId, dto, isReceived ? 'We received your bank transfer.' : 'We could not find your bank transfer. Please check the reference number.')
  if (isReceived) tell(row.supplier.accountId, dto, 'This order is paid. Please dispatch it.')
  return dto
}

/* ---------- Admin and the clock ---------- */

export async function adminStatus(staffId: string, id: string, to: 'arrived' | 'delivered' | 'cancelled', reason: string) {
  const row = await find(id)
  if (!adminNext(stateOf(row)).includes(to)) throw ApiError.conflict('This order cannot move to that status now.', 'INVALID_TRANSITION')
  if (to === 'delivered') await deliver(row, staffId, reason)
  else if (to === 'arrived') await markArrived(row, staffId, reason)
  else await end(row, 'cancelled', reason, staffId)
  await recordAudit(staffId, 'b2b.order.status', 'b2b_orders', id, { to, reason })
  const dto = await adminOrder(id)
  if (to === 'cancelled') for (const account of [row.buyerId, row.supplier.accountId]) tell(account, dto, `Cancelled by Infinity: ${reason}`)
  return dto
}

/** Runs every few minutes: orders nobody answered, nobody paid, or nobody confirmed. */
export async function sweep() {
  const { answerHours, confirmDays } = await getSettings()
  const [unanswered, late, unconfirmed] = await Promise.all([
    list({ order: { status: 'placed', createdAt: { lt: new Date(Date.now() - answerHours * 3_600_000) } } }, 100),
    list({ order: { status: 'accepted' }, paidAt: null, transferStatus: { not: 'submitted' }, payBy: { lt: new Date() } }, 100),
    list({ order: { status: 'arrived' }, arrivedAt: { lt: new Date(Date.now() - confirmDays * DAY_MS) } }, 100),
  ])
  const attempt = async (row: Row, work: () => Promise<void>) => {
    try {
      await work()
    } catch (error) {
      // Someone answered, paid or complained at the same moment. The others still have their turn.
      if (!(error instanceof ApiError)) logger.error({ error, orderId: row.orderId }, 'The clock could not finish a B2B order')
    }
  }
  const finish = (row: Row, reason: string) =>
    attempt(row, async () => {
      await end(row, 'cancelled', reason, undefined, true)
      for (const account of [row.buyerId, row.supplier.accountId]) tell(account, { id: row.orderId, number: orderNumber(row.serial) }, reason)
    })
  for (const row of unanswered) await finish(row, 'The supplier did not answer in time.')
  for (const row of late) await finish(row, 'The order was not paid in time.')
  for (const row of unconfirmed) await attempt(row, () => deliver(row, undefined, `The buyer did not answer for ${confirmDays} days.`))
  return { cancelled: unanswered.length + late.length, completed: unconfirmed.length }
}
