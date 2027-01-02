import type { z } from 'zod'
import type { BuyProducts, EndShopOrder, packOrderSchema, ShopOrderDto, ShopOrderState, ShopReview, shipOrderSchema } from '@contracts/pet-care/shop'
import { db } from '@/config/database'
import { logger } from '@/config/logger'
import { recordAudit } from '@/core/audit/audit'
import { changeOrderStatus, createOrder } from '@/core/orders/orders.service'
import { lockWallet, postEntry } from '@/core/payments/wallet'
import type { Account, Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { addDays, dateOf, plusMinutes, today } from './days'
import { stepNotice } from './notices'
import { nextProductStates, productFlow as flow, type Actor } from './pet-care.flow'
import { reviewOf } from './reviews.service'
import { getSettings } from './settings.service'
import { basketOf } from './shop.browse'
import { validNote } from './shop.notes'
import { closeShopOrder, tellShopOrder } from './shop.push'
import { returnRefund } from './shop.rules'
import { isFood, lockOffers, notEnough, putBack, reserve } from './shop.stock'
import { dueNow, orderDtos, orderParts, showsNote, statusOf, type OrderRow, type Reader } from './shop.view'

/** Orders of the shop, from the basket to the delivery. Returns are in shop.returns.ts. */

const module = 'pet-care'
/** A packed order leaves within this, or the owner gets the money back. */
const SHIP_DAYS = 7
const DAY = 24 * 60
type Tx = Prisma.TransactionClient

/* ---------- Finding one ---------- */

export type Whose = { customerId: string } | { providerId: string } | null
const mine = (whose: Whose): Prisma.PetShopOrderWhereInput =>
  // A seller never hears of an order nobody paid.
  !whose ? {} : 'customerId' in whose ? { order: { customerId: whose.customerId } } : { providerId: whose.providerId, paidOnlinePaise: { gt: 0 }, order: { status: { not: 'awaiting_payment' } } }
const readerOf = (whose: Whose): Reader => (!whose ? 'admin' : 'customerId' in whose ? 'customer' : 'partner')

export async function find(id: string, whose: Whose) {
  const row = await db.petShopOrder.findFirst({ where: { orderId: id, ...mine(whose) }, include: orderParts })
  if (!row) throw ApiError.notFound('Order')
  return row
}
export const getOrder = async (id: string, whose: Whose): Promise<ShopOrderDto> => (await orderDtos([await find(id, whose)], readerOf(whose)))[0]!
export async function listOrders(whose: Whose, status?: ShopOrderState) {
  const where = { AND: [mine(whose), ...(status ? [{ order: { status } }] : [])] }
  return orderDtos(await db.petShopOrder.findMany({ where, include: orderParts, orderBy: { createdAt: 'desc' }, take: 300 }), readerOf(whose))
}

/* ---------- Buying ---------- */

export async function buy(customer: Account, input: BuyProducts, idempotencyKey: string) {
  const customerId = customer.id
  const before = await db.order.findUnique({ where: { customerId_idempotencyKey: { customerId, idempotencyKey } } })
  if (before) return getOrder(before.id, { customerId })
  const [{ quote, rows, pet }, { shop }] = await Promise.all([basketOf(customerId, input), getSettings()])
  if (quote.lines.some(({ available, quantity }) => available < quantity)) throw notEnough()
  if (quote.totalPaise !== input.expectedTotalPaise) throw ApiError.conflict('The price has changed. Please check it again.', 'PRICE_CHANGED')
  const allergy = quote.lines.flatMap(({ warnings }) => warnings).find(({ kind }) => kind === 'allergy')
  if (allergy && !input.isWarningRead) throw ApiError.conflict(`${allergy.text} Confirm that you have read this.`, 'ALLERGY')
  const note = quote.needsVetNote && input.vetNoteId ? await validNote(input.petId, input.vetNoteId) : null
  if (quote.needsVetNote && !note) throw ApiError.conflict(`A prescription diet needs a valid note from the vet of ${pet.name}.`, 'VET_NOTE_NEEDED')
  const { commissionBps } = rows[0]!.row.provider
  const { id } = await createOrder({
    module, flow, customerId, totalPaise: quote.totalPaise, idempotencyKey,
    alsoSave: async (tx, { id }) => {
      await lockOffers(tx, rows.map(({ row }) => row.id))
      const now = await tx.petShopOffer.findMany({ where: { id: { in: rows.map(({ row }) => row.id) } } })
      if (rows.some(({ row }) => !now.some((one) => one.id === row.id && one.isActive))) throw notEnough()
      if (rows.some(({ row }) => !now.some((one) => one.id === row.id && one.pricePaise === row.pricePaise))) throw ApiError.conflict('The price has changed. Please check it again.', 'PRICE_CHANGED')
      await tx.petShopOrder.create({
        data: {
          orderId: id, providerId: quote.seller.id, petId: input.petId, customerName: customer.name, customerPhone: customer.phone, address: input.address,
          itemsPaise: quote.itemsPaise, deliveryPaise: quote.deliveryPaise, commissionBps, payBy: plusMinutes(new Date(), shop.payMinutes),
          needsVetNote: quote.needsVetNote, vetNoteId: note?.id ?? null, isWarningRead: Boolean(allergy),
        },
      })
      for (const [index, { row, quantity }] of rows.entries()) {
        const { productId, variantId, name, variant, image, pricePaise } = quote.lines[index]!
        const { category } = row.variant.product
        const line = await tx.petShopLine.create({ data: { orderId: id, offerId: row.id, productId, variantId, category, name, variant, image, quantity, pricePaise } })
        const taken = await reserve(tx, row.id, category, quantity, shop.minDaysLeft)
        await tx.petShopLineBatch.createMany({ data: taken.map((one) => ({ ...one, lineId: line.id })) })
      }
    },
  })
  return getOrder(id, { customerId })
}

/* ---------- Changing it ---------- */

/** A payment, an answer and a cancellation at the same moment wait for each other. */
export async function lock(tx: Tx, id: string) {
  await tx.$queryRaw`SELECT order_id FROM pet_shop_orders WHERE order_id = ${id}::uuid FOR UPDATE`
  return tx.petShopOrder.findUniqueOrThrow({ where: { orderId: id }, include: orderParts })
}

type Move = { id: string; to: ShopOrderState; actor: Actor; actorId?: string; reason?: string; save?: (tx: Tx, row: OrderRow, from: ShopOrderState) => Promise<Prisma.PetShopOrderUncheckedUpdateInput> }
/** Money can go back here. */
const mayRefund: readonly ShopOrderState[] = ['cancelled', 'rejected', 'returned', 'completed']
export async function move({ id, to, actor, actorId, reason, save }: Move) {
  const notice = stepNotice('shop', { id, to, actor })
  await changeOrderStatus({
    module, flow, id, to, ...(actorId ? { actorId } : {}), ...(reason ? { reason } : {}),
    alsoSave: async (tx, before) => {
      const from = before.status as ShopOrderState
      if (!nextProductStates(actor, from).includes(to)) throw ApiError.conflict('This cannot be done now.', 'INVALID_TRANSITION')
      // Paying from the wallet locks the account first, so it is done in the same order here.
      if (mayRefund.includes(to)) await lockWallet(tx, before.customerId)
      const data = (await save?.(tx, await lock(tx, id), from)) ?? {}
      const refundPaise = (data.refundPaise as number | undefined) ?? 0
      if (refundPaise) await postEntry(tx, { accountId: before.customerId, amountPaise: refundPaise, kind: 'refund', reference: `pet-refund:${id}` })
      await tx.petShopOrder.update({ where: { orderId: id }, data })
      notice.saved(before, { isRefunded: refundPaise > 0 })
    },
  })
  notice.send()
  if (['packed', 'cancelled', 'rejected'].includes(to)) void closeShopOrder(id)
}
/** Someone else did it at this very moment. */
export const ignoreConflict = (error: unknown) => {
  if (!(error instanceof ApiError)) throw error
}

const piecesOf = (row: OrderRow) => row.lines.flatMap(({ batches }) => batches.filter(({ isReplacement }) => !isReplacement).map(({ batchId, quantity }) => ({ batchId, quantity })))
/** It never left the seller: the pieces are for sale again and everything that was paid goes back. */
async function undo(tx: Tx, row: OrderRow, reason: string) {
  await putBack(tx, row.lines.map(({ offerId }) => offerId), piecesOf(row))
  return { cancelReason: reason, refundPaise: row.paidOnlinePaise }
}
/** It was sent and not delivered. Only a parcel that is back at the seller can be sold again, and food never. */
async function undeliverable(tx: Tx, row: OrderRow, from: ShopOrderState, reason: string, isBack: boolean) {
  // Delivered and asked back at this very moment: that is settled as a return.
  if (from !== 'shipped') throw ApiError.conflict('This cannot be done now.', 'INVALID_TRANSITION')
  const lines = isBack ? row.lines.filter(({ category }) => !isFood(category)) : []
  await putBack(tx, lines.map(({ offerId }) => offerId), piecesOf({ ...row, lines }))
  return { cancelReason: reason, refundPaise: row.paidOnlinePaise }
}

export async function cancelOwn(customerId: string, id: string, reason: string) {
  await find(id, { customerId })
  await move({ id, to: 'cancelled', actor: 'customer', actorId: customerId, reason, save: (tx, row) => undo(tx, row, reason) })
  return getOrder(id, { customerId })
}

/** A shipped order was not delivered, and one that comes back is settled as the return says. Everything else goes back in full. */
export async function cancelForAdmin(staffId: string, id: string, { note: reason, isBack }: EndShopOrder) {
  const status = statusOf(await find(id, null))
  const by = { id, actor: 'admin' as const, actorId: staffId, reason }
  if (status === 'return_requested') {
    await move({
      ...by, to: 'returned',
      save: async (tx, row) => {
        const refundPaise = pieceRefund(row)
        // An exchange ends with the money: no other size is sent.
        await endReturn(tx, row, { status: 'received', answer: reason, refundPaise, kind: 'return', offerId: null, wanted: '' })
        return { cancelReason: reason, refundPaise }
      },
    })
  } else if (status === 'shipped') {
    if (isBack === undefined) throw ApiError.validation({ isBack: 'Say whether the parcel is back at the seller.' })
    await move({ ...by, to: 'returned', save: (tx, row, from) => undeliverable(tx, row, from, reason, isBack) })
  } else await move({ ...by, to: 'cancelled', save: (tx, row) => undo(tx, row, reason) })
  await recordAudit(staffId, 'pet-care.shop-order.cancel', 'order', id, { reason, ...(isBack === undefined ? {} : { isBack }) })
  return getOrder(id, null)
}

/** The money for the pieces of the return, never more than was paid. */
export function pieceRefund({ shopReturn, lines, deliveryPaise, paidOnlinePaise }: OrderRow) {
  const { lineId, quantity, reason } = shopReturn!
  return Math.min(paidOnlinePaise, returnRefund(lines.find(({ id }) => id === lineId)!, quantity, reason, deliveryPaise))
}
/** Closes a return. A size that was kept for the exchange and is not sent is for sale again. */
export async function endReturn(tx: Tx, row: OrderRow, data: Prisma.PetShopReturnUncheckedUpdateInput, keepsReplacement = false) {
  const replaced = keepsReplacement ? [] : row.lines.flatMap(({ batches }) => batches).filter(({ isReplacement }) => isReplacement)
  if (replaced.length) {
    await putBack(tx, replaced.map(({ batch }) => batch.offerId), replaced.map(({ batchId, quantity }) => ({ batchId, quantity })))
    await tx.petShopLineBatch.deleteMany({ where: { id: { in: replaced.map(({ id }) => id) } } })
  }
  await tx.petShopReturn.update({ where: { orderId: row.orderId }, data: { ...data, dueAt: null } })
}

/* ---------- The seller ---------- */

type Step = { actorId: string; providerId: string; id: string }
async function step({ actorId, providerId, id }: Step, to: ShopOrderState, save: Move['save'], reason?: string) {
  await find(id, { providerId })
  await move({ id, to, actor: 'partner', actorId, ...(reason ? { reason } : {}), ...(save ? { save } : {}) })
  return getOrder(id, { providerId })
}

export const pack = (who: Step, { isVetNoteChecked }: z.infer<typeof packOrderSchema>) =>
  step(who, 'packed', async (_tx, row) => {
    if (row.lines.some(({ batches }) => batches.some(({ batch }) => batch.isStopped))) {
      throw ApiError.conflict('Our team stopped a batch of this order. Do not send it. Reject the order, so the owner gets the money back.', 'BATCH_STOPPED')
    }
    if (row.needsVetNote && !isVetNoteChecked) throw ApiError.validation({ isVetNoteChecked: 'Look at the note of the vet first.' })
    return { packedAt: new Date() }
  })
export const ship = (who: Step, input: z.infer<typeof shipOrderSchema>) =>
  step(who, 'shipped', async (_tx, row) => {
    if (row.lines.some(({ batches }) => batches.some(({ batch }) => batch.isStopped))) {
      throw ApiError.conflict('Our team stopped a batch of this order. Do not send it. Cancel the order, so the owner gets the money back.', 'BATCH_STOPPED')
    }
    return { ...input, shippedAt: new Date() }
  })
export async function delivered(who: Step) {
  const { shop } = await getSettings()
  return step(who, 'delivered', async () => ({ deliveredAt: new Date(), returnUntil: shop.returnDays ? dateOf(addDays(today(), shop.returnDays)) : null }))
}
/** The parcel is with the seller again, so the owner gets everything back. */
export const cameBack = (who: Step, reason: string) => step(who, 'returned', (tx, row, from) => undeliverable(tx, row, from, reason, true), reason)
/** "reject" is for an order that waits. "cancel" is also for one that is packed. */
export const giveUp = (who: Step, to: 'rejected' | 'cancelled', reason: string) => step(who, to, (tx, row) => undo(tx, row, reason), reason)

/** Where the note of the vet is. The seller reads it only while the order is theirs, and every look is written down. */
export async function noteFile(actorId: string, id: string, whose: { providerId: string } | null) {
  const row = await find(id, whose)
  if (!row.vetNote || (whose && !showsNote(statusOf(row)))) throw ApiError.notFound('Document')
  await recordAudit(actorId, 'pet-care.vet-note.read', 'pet_vet_note', row.vetNote.id, { orderId: id })
  return row.vetNote.filePath
}

/* ---------- Paying ---------- */

export const isShopOrder = async (tx: Tx, id: string) => (await tx.petShopOrder.count({ where: { orderId: id } })) > 0

export async function shopDue(tx: Tx, id: string) {
  const due = dueNow(await tx.petShopOrder.findUniqueOrThrow({ where: { orderId: id }, include: orderParts }))
  if (!due) throw ApiError.conflict('There is nothing to pay for this order now.', 'NOTHING_TO_PAY')
  return due
}
/** False when it was cancelled meanwhile: the money then goes to the balance of the customer. */
export async function onShopPaid(tx: Tx, id: string, amountPaise: number) {
  // Money that is not used is booked on the account afterwards, so the account is locked first here too.
  await lockWallet(tx, (await tx.order.findUniqueOrThrow({ where: { id } })).customerId)
  const row = await lock(tx, id)
  if (dueNow(row) !== amountPaise) return false
  await tx.petShopOrder.update({ where: { orderId: id }, data: { paidOnlinePaise: amountPaise } })
  // As for a stay: the job for time limits does this when the server stops before.
  setTimeout(() => void settleShop(id).catch((error: unknown) => logger.error({ error: error instanceof Error ? error.message : error, orderId: id }, 'A paid shop order was not placed yet')), 500)
  return true
}
export async function settleShop(id: string) {
  const row = await db.petShopOrder.findUnique({ where: { orderId: id }, include: { order: true } })
  if (!row || statusOf(row) !== 'awaiting_payment' || !row.paidOnlinePaise) return
  const { shop } = await getSettings()
  const isPlaced = await move({ id, to: 'placed', actor: 'system', save: async () => ({ packBy: plusMinutes(new Date(), shop.packHours * 60) }) }).then(() => true, ignoreConflict)
  if (isPlaced) void tellShopOrder(id)
}

/* ---------- Afterwards ---------- */

export async function review(customerId: string, id: string, { fit, ...stars }: ShopReview) {
  await find(id, { customerId })
  await reviewOf(customerId, id, stars)
  await db.petShopOrder.update({ where: { orderId: id }, data: { fit } })
  return getOrder(id, { customerId })
}

/** What ended for good. A return leaves only what was kept. A cancelled order was paid back in full, so it is not here. */
export async function shopEarned(client: Tx, providerId?: string) {
  const rows = await client.petShopOrder.findMany({
    where: { ...(providerId ? { providerId } : {}), order: { status: { in: ['completed', 'returned'] } } },
    select: { providerId: true, paidOnlinePaise: true, refundPaise: true, commissionBps: true },
  })
  return rows.map(({ providerId, paidOnlinePaise, refundPaise, commissionBps }) => ({ providerId, paidOnlinePaise, paidCashPaise: 0, refundPaise, commissionBps }))
}

/** Runs in the worker: paid while the server stopped, not paid, not packed and not sent in time, and past the days for a return. */
export async function keepOrderLimits() {
  const now = new Date()
  const some = (where: Prisma.PetShopOrderWhereInput) => db.petShopOrder.findMany({ where, select: { orderId: true }, take: 100 })
  for (const { orderId } of await some({ paidOnlinePaise: { gt: 0 }, order: { status: 'awaiting_payment' } })) await settleShop(orderId)
  const end = (id: string, to: 'cancelled' | 'rejected', reason: string, mustBeUnpaid = false) =>
    move({
      id, to, actor: 'system', reason,
      save: async (tx, row) => {
        if (mustBeUnpaid && row.paidOnlinePaise) throw ApiError.conflict('It was just paid.', 'JUST_PAID')
        return undo(tx, row, reason)
      },
    }).catch(ignoreConflict)
  for (const { orderId } of await some({ payBy: { lte: now }, paidOnlinePaise: 0, order: { status: 'awaiting_payment' } })) await end(orderId, 'cancelled', 'It was not paid in time.', true)
  for (const { orderId } of await some({ packBy: { lte: now }, order: { status: 'placed' } })) await end(orderId, 'rejected', 'The seller did not pack it in time.')
  for (const { orderId } of await some({ packedAt: { lte: plusMinutes(now, -SHIP_DAYS * DAY) }, order: { status: 'packed' } })) await end(orderId, 'cancelled', 'The seller did not send it in time.')
  for (const { orderId } of await some({ OR: [{ returnUntil: null }, { returnUntil: { lt: dateOf(today())! } }], order: { status: 'delivered' } })) {
    await move({ id: orderId, to: 'completed', actor: 'system' }).catch(ignoreConflict)
  }
}
