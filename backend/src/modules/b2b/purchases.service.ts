import {
  b2bAddressSchema,
  b2bLineSchema,
  type B2bAdminPurchase,
  type B2bCart,
  type B2bPlacePurchase,
  type B2bPurchase,
  type B2bPurchaseState,
  type B2bPurchaseStatus,
  type B2bSettings,
  type B2bSupplyBill,
} from '@contracts/b2b'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import { pushNotice } from '@/core/notifications/push'
import { changeOrderStatus, createOrder } from '@/core/orders/orders.service'
import { balanceOf, lockWallet, postEntry } from '@/core/payments/wallet'
import type { B2bSupplier, Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { b2bFlow as flow } from './b2b.flow'
import { advanceOf, billOf, dueOf, lineOf, purchaseNext, purchaseNumber, quantityProblem, withBestDeal } from './b2b.rules'
import { getSettings, running, tiersOf } from './catalog.service'
import { mustFit, samePlaced } from './orders.service'
import { shownItem } from './stock.service'

/** Suppliers buy from Infinity. What they confirm as received becomes their own stock. */

const module = 'b2b'
type Tx = Prisma.TransactionClient
const include = {
  order: { include: { events: { orderBy: { createdAt: 'asc' as const } } } },
  supplier: { select: { id: true, name: true, gstin: true, phone: true, accountId: true } },
} satisfies Prisma.B2bPurchaseInclude
type Row = Prisma.B2bPurchaseGetPayload<{ include: typeof include }>

const stateOf = (row: Row) => row.order.status as B2bPurchaseState
const due = (row: { advancePaise: number; paidPaise: number; order: { status: string; totalPaise: bigint } }) =>
  dueOf(row.order.status, { ...row, totalPaise: Number(row.order.totalPaise) })

function toDto(row: Row, { bankDetails }: B2bSettings): B2bPurchase {
  const duePaise = due(row)
  return {
    id: row.orderId,
    number: purchaseNumber(row.serial),
    status: stateOf(row),
    createdAt: row.order.createdAt.toISOString(),
    deliverTo: b2bAddressSchema.parse(row.deliverTo),
    note: row.note,
    bill: {
      lines: b2bLineSchema.array().parse(row.lines),
      goodsPaise: row.goodsPaise,
      discountPaise: row.discountPaise,
      gstPaise: row.gstPaise,
      freightPaise: 0,
      totalPaise: Number(row.order.totalPaise),
    },
    advancePaise: row.advancePaise,
    paidPaise: row.paidPaise,
    duePaise,
    bankDetails: duePaise ? bankDetails : '',
    transferStatus: row.transferStatus as B2bPurchase['transferStatus'],
    transferReference: row.transferReference,
    transport: row.transport,
    trackingNumber: row.trackingNumber,
    problem: row.problem,
    cancelReason: row.cancelReason,
    history: row.order.events.map((event) => ({ status: event.toStatus, at: event.createdAt.toISOString() })),
  }
}
const toAdminDto = (row: Row, settings: B2bSettings): B2bAdminPurchase => {
  const { id, name, gstin, phone } = row.supplier
  return { ...toDto(row, settings), supplier: { id, name, gstin, phone }, next: purchaseNext(stateOf(row)) }
}

/** The purchase of another supplier is "not found". */
async function find(orderId: string, supplierId?: string) {
  const row = await db.b2bPurchase.findFirst({ where: { orderId, supplierId }, include })
  if (!row) throw ApiError.notFound('Purchase')
  return row
}
const list = (where: Prisma.B2bPurchaseWhereInput, take: number) => db.b2bPurchase.findMany({ where, include, orderBy: { serial: 'desc' }, take })

export const one = async (supplierId: string, id: string) => toDto(await find(id, supplierId), await getSettings())
export async function mine(supplierId: string) {
  const [rows, settings] = await Promise.all([list({ supplierId }, 200), getSettings()])
  return rows.map((row) => toDto(row, settings))
}
const adminOne = async (id: string) => toAdminDto(await find(id), await getSettings())
export async function all() {
  const [rows, settings] = await Promise.all([list({}, 500), getSettings()])
  return rows.map((row) => toAdminDto(row, settings))
}

const tell = (row: Row, body: string) => void pushNotice([row.supplier.accountId], { key: row.orderId, title: `Purchase ${purchaseNumber(row.serial)}`, body })

/* ---------- Buying ---------- */

/** Prices come from the database, with the best offer that runs now. */
export async function priced(items: B2bCart['items']): Promise<B2bSupplyBill> {
  const [rows, deals, settings] = await Promise.all([
    db.b2bStockItem.findMany({ where: { ...shownItem, id: { in: items.map(({ productId }) => productId) } } }),
    db.b2bPromotion.findMany({ where: { ...running(), supplierId: null } }),
    getSettings(),
  ])
  const lines = items.map(({ productId, quantity }) => {
    const row = rows.find(({ id }) => id === productId)
    if (!row) throw ApiError.conflict('A product in your cart is no longer sold. Please remove it.', 'PRODUCT_GONE')
    const problem = quantityProblem(row, quantity)
    if (problem) throw ApiError.conflict(problem, 'QUANTITY')
    return lineOf({ ...row, tiers: tiersOf(row.tiers) }, quantity)
  })
  const bill = billOf(withBestDeal(lines, deals))
  mustFit(bill.totalPaise)
  return { ...bill, advancePaise: advanceOf(bill.totalPaise, settings) }
}

export async function place(supplier: B2bSupplier, input: B2bPlacePurchase, idempotencyKey: string) {
  const repeat = await samePlaced(supplier.accountId, idempotencyKey)
  if (repeat) return one(supplier.id, repeat.id)
  if (!supplier.city || !supplier.gstin) throw ApiError.conflict('Complete your company profile first.', 'PROFILE_MISSING')
  const { lines, goodsPaise, discountPaise, gstPaise, totalPaise, advancePaise } = await priced(input.items)
  if (totalPaise !== input.expectedTotalPaise) throw ApiError.conflict('A price has changed. Please check the new total.', 'PRICE_CHANGED')
  const order = await createOrder({
    module,
    flow,
    customerId: supplier.accountId,
    totalPaise,
    idempotencyKey,
    alsoSave: async (tx, { id }) => {
      // Always in the same order, so two purchases of the same products cannot wait for each other.
      for (const { productId, quantity, name } of [...lines].sort((a, b) => (a.productId ?? '').localeCompare(b.productId ?? ''))) {
        const { count } = await tx.b2bStockItem.updateMany({ where: { id: productId ?? '', stock: { gte: quantity } }, data: { stock: { decrement: quantity } } })
        if (!count) throw ApiError.conflict(`${name} was just sold. Please check the quantity.`, 'QUANTITY')
      }
      await tx.b2bPurchase.create({
        data: { orderId: id, supplierId: supplier.id, deliverTo: input.deliverTo, note: input.note, lines, goodsPaise, discountPaise, gstPaise, advancePaise },
      })
    },
  })
  return one(supplier.id, order.id)
}

/* ---------- Paying ---------- */

/** Locks the purchase, so it is paid, cancelled or received one after the other. */
async function locked(tx: Tx, orderId: string) {
  await tx.$queryRaw`SELECT order_id FROM b2b_purchases WHERE order_id = ${orderId}::uuid FOR UPDATE`
  return tx.b2bPurchase.findUniqueOrThrow({ where: { orderId }, include: { order: true } })
}
/** The same, with what is to be paid now. */
async function payable(tx: Tx, orderId: string) {
  const row = await locked(tx, orderId)
  const duePaise = due(row)
  if (!duePaise) throw ApiError.conflict('There is nothing to pay for this purchase now.', 'NOT_PAYABLE')
  return { row, duePaise }
}

export async function payFromBalance(supplier: B2bSupplier, id: string) {
  const { serial } = await find(id, supplier.id)
  await db.$transaction(async (tx) => {
    await lockWallet(tx, supplier.accountId)
    const { row, duePaise } = await payable(tx, id)
    if (row.transferStatus === 'submitted') throw ApiError.conflict('We are checking your bank transfer.', 'TRANSFER_SUBMITTED')
    if ((await balanceOf(supplier.accountId, tx)) < duePaise) throw ApiError.conflict('Your balance is too low. Please pay by bank transfer.', 'BALANCE_TOO_LOW')
    await postEntry(tx, { accountId: supplier.accountId, amountPaise: -duePaise, kind: 'b2b.purchase', reference: `b2b:purchase:${id}:${row.paidPaise}`, note: purchaseNumber(serial) })
    await tx.b2bPurchase.update({ where: { orderId: id }, data: { paidPaise: { increment: duePaise }, transferStatus: 'none' } })
  })
  return one(supplier.id, id)
}

export async function submitTransfer(supplierId: string, id: string, reference: string) {
  await find(id, supplierId)
  if (!(await getSettings()).bankDetails) throw ApiError.conflict('Bank transfer is not available yet. Please contact support.', 'PAYMENT_METHOD_OFF')
  await db.$transaction(async (tx) => {
    const { row } = await payable(tx, id)
    if (row.transferStatus === 'submitted') throw ApiError.conflict('We are already checking your bank transfer.', 'TRANSFER_SUBMITTED')
    await tx.b2bPurchase.update({ where: { orderId: id }, data: { transferStatus: 'submitted', transferReference: reference } })
  })
  return one(supplierId, id)
}

export async function answerTransfer(staffId: string, id: string, isReceived: boolean) {
  const before = await find(id)
  const amountPaise = await db.$transaction(async (tx) => {
    const { row, duePaise } = await payable(tx, id)
    if (row.transferStatus !== 'submitted') throw ApiError.conflict('This transfer was already answered.', 'ANSWERED')
    await tx.b2bPurchase.update({ where: { orderId: id }, data: isReceived ? { paidPaise: { increment: duePaise }, transferStatus: 'none' } : { transferStatus: 'rejected' } })
    return duePaise
  })
  await recordAudit(staffId, 'b2b.purchase.transfer', 'b2b_purchases', id, { isReceived, amountPaise, reference: before.transferReference })
  tell(before, isReceived ? 'We received your bank transfer.' : 'We could not find your bank transfer. Please check the reference number.')
  return adminOne(id)
}

/* ---------- The steps ---------- */

/** Ends a purchase: the goods go back to our stock, and what was paid to the supplier's balance. */
async function end(row: Row, to: 'rejected' | 'cancelled', reason: string, actorId: string, onlyUnpaid = false) {
  await changeOrderStatus({
    module, flow, id: row.orderId, to, actorId, reason,
    alsoSave: async (tx) => {
      const now = await tx.b2bPurchase.update({ where: { orderId: row.orderId }, data: { cancelReason: reason } })
      if (now.transferStatus === 'submitted') throw ApiError.conflict('A bank transfer for this purchase is being checked. It has to be answered first.', 'TRANSFER_SUBMITTED')
      if (onlyUnpaid && now.paidPaise) throw ApiError.conflict('A paid purchase can only be cancelled by Infinity. Please contact support.', 'TOO_LATE')
      await postEntry(tx, { accountId: row.supplier.accountId, amountPaise: now.paidPaise, kind: 'b2b.purchase', reference: `b2b:purchase-refund:${row.orderId}`, note: purchaseNumber(row.serial) })
      for (const { productId, quantity } of b2bLineSchema.array().parse(now.lines)) {
        if (productId) await tx.b2bStockItem.updateMany({ where: { id: productId }, data: { stock: { increment: quantity } } })
      }
    },
  })
}

export async function cancel(supplier: B2bSupplier, id: string, reason: string) {
  const row = await find(id, supplier.id)
  if (row.order.status !== 'placed' && row.order.status !== 'accepted') throw ApiError.conflict('This purchase can no longer be cancelled. Please contact support.', 'TOO_LATE')
  await end(row, 'cancelled', reason, supplier.accountId, true)
  return one(supplier.id, id)
}

export async function notReceived(supplier: B2bSupplier, id: string, problem: string) {
  await find(id, supplier.id)
  await changeOrderStatus({
    module, flow, id, to: 'problem', actorId: supplier.accountId, reason: problem,
    alsoSave: async (tx) => void (await tx.b2bPurchase.update({ where: { orderId: id }, data: { problem } })),
  })
  return one(supplier.id, id)
}

/** The goods are paid and here: they become stock the supplier can sell, hidden until they have set their price. */
export async function received(supplier: B2bSupplier, id: string) {
  const { order } = await find(id, supplier.id)
  if (order.status !== 'arrived' && order.status !== 'problem') throw ApiError.conflict('This purchase has not been delivered yet.', 'INVALID_TRANSITION')
  await changeOrderStatus({
    module, flow, id, to: 'delivered', actorId: supplier.accountId,
    alsoSave: async (tx, { totalPaise }) => {
      const row = await locked(tx, id)
      if (row.paidPaise < Number(totalPaise)) throw ApiError.conflict('Please pay the rest first. Then the goods are added to your stock.', 'NOT_PAID')
      for (const { productId: stockItemId, quantity, amountPaise, discountPaise } of b2bLineSchema.array().parse(row.lines)) {
        if (!stockItemId) continue
        const item = await tx.b2bStockItem.update({ where: { id: stockItemId }, data: { soldCount: { increment: quantity } } })
        const { categoryId, name, brand, description, images, unit, gstPercent, hsn, leadDays, pricePaise } = item
        const buyPricePaise = Math.round((amountPaise - discountPaise) / quantity)
        await tx.b2bProduct.upsert({
          where: { supplierId_stockItemId: { supplierId: supplier.id, stockItemId } },
          create: {
            supplierId: supplier.id, stockItemId, categoryId, name, brand, description, images, unit, gstPercent, hsn, leadDays, pricePaise, specs: item.specs ?? [],
            moq: 1, isActive: false, status: 'approved', stock: quantity, boughtCount: quantity, buyPricePaise,
          },
          update: { stock: { increment: quantity }, boughtCount: { increment: quantity }, buyPricePaise },
        })
      }
    },
  })
  return one(supplier.id, id)
}

const notices = {
  accepted: 'Infinity accepted your purchase.',
  packed: 'Your purchase is packed.',
  dispatched: 'Your purchase is on its way.',
  arrived: 'Your purchase was delivered. Please confirm it.',
} as const

export async function adminStatus(staffId: string, id: string, { to, reason, transport, trackingNumber }: B2bPurchaseStatus) {
  const row = await find(id)
  if (!purchaseNext(stateOf(row)).includes(to)) throw ApiError.conflict('This purchase cannot move to that status now.', 'INVALID_TRANSITION')
  if (to === 'rejected' || to === 'cancelled') {
    await end(row, to, reason, staffId)
    tell(row, `${to === 'rejected' ? 'Refused' : 'Cancelled'} by Infinity: ${reason}`)
  } else {
    await changeOrderStatus({
      module, flow, id, to, actorId: staffId, reason: reason || undefined,
      alsoSave: async (tx, { status }) => {
        const now = await locked(tx, id)
        // Read before the change: an accepted purchase waits for its advance.
        if (to === 'packed' && dueOf(status, { ...now, totalPaise: Number(now.order.totalPaise) })) throw ApiError.conflict('The advance is not paid yet.', 'NOT_PAID')
        if (to === 'dispatched') await tx.b2bPurchase.update({ where: { orderId: id }, data: { transport, trackingNumber } })
        if (to === 'arrived') await tx.b2bPurchase.update({ where: { orderId: id }, data: { problem: '' } })
      },
    })
    if (to in notices) tell(row, notices[to as keyof typeof notices])
  }
  await recordAudit(staffId, 'b2b.purchase.status', 'b2b_purchases', id, { to, reason })
  return adminOne(id)
}
