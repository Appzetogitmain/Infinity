import type { AnswerReturn, AskReturn, ReturnStats } from '@contracts/pet-care/shop'
import { db } from '@/config/database'
import type { Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { plusMinutes } from './days'
import { tellCustomer } from './notices'
import { getSettings } from './settings.service'
import { endReturn, find, getOrder, ignoreConflict, lock, move, pieceRefund } from './shop.orders'
import { isFault, isSoldAgain, returnRefund, takeFrom } from './shop.rules'
import { availableOf, isFood, lockOffers, notEnough, openBatches, putBack, reserve } from './shop.stock'
import { canReturn, statusOf, type OrderRow } from './shop.view'

/** What comes back: a return for the money, or one exchange of the wrong size. */

const DAY = 24 * 60
/** The seller answers within this, or the answer is yes. */
const ANSWER_DAYS = 3
/** After a yes, the seller says within this that the item is back or did not come. Otherwise the owner gets the money. */
const ARRIVE_DAYS = 14
const STATS_DAYS = 90
type Tx = Prisma.TransactionClient

/* ---------- The owner ---------- */

/** The other size, from the same product and seller. A dearer one is refused: nothing more can be paid for an order that has arrived. */
async function wantedOffer(row: OrderRow, line: OrderRow['lines'][number], { offerId, quantity }: AskReturn) {
  const offer = await db.petShopOffer.findFirst({ where: { id: offerId!, providerId: row.providerId, isActive: true }, include: { batches: true, variant: true } })
  if (!offer || offer.variant.productId !== line.productId || offer.variantId === line.variantId) throw ApiError.validation({ offerId: 'Choose another size of the same product.' })
  if (offer.pricePaise > line.pricePaise) throw ApiError.validation({ offerId: 'This size costs more, so it cannot be exchanged. Return the old one and order this one.' })
  const { shop } = await getSettings()
  if (availableOf(openBatches(offer.batches, line.category, shop.minDaysLeft)) < quantity) throw ApiError.validation({ offerId: 'The seller does not have enough of this size.' })
  return offer
}

export async function ask(customerId: string, id: string, input: AskReturn) {
  const row = await find(id, { customerId })
  if (row.shopReturn) throw ApiError.conflict('An order can be returned or exchanged once.', 'RETURNED_BEFORE')
  if (!canReturn(row)) throw ApiError.conflict('The time for a return has passed, or the order has not arrived yet.', 'RETURN_CLOSED')
  const line = row.lines.find((one) => one.id === input.lineId)
  if (!line) throw ApiError.validation({ lineId: 'Choose a product of this order.' })
  if (input.quantity > line.quantity) throw ApiError.validation({ quantity: `You bought ${line.quantity} of this.` })
  if (input.kind === 'exchange' && (input.reason !== 'wrong_size' || isFood(line.category))) throw ApiError.validation({ kind: 'Only an accessory of the wrong size can be exchanged. Choose a return.' })
  if (isFault(input.reason) && !input.photos.length) throw ApiError.validation({ photos: 'Add a photo that shows it.' })
  if (!isFault(input.reason) && !input.isUnused) {
    throw ApiError.validation({ isUnused: isFood(line.category) ? 'Opened food cannot come back.' : line.category === 'toy' ? 'A used toy cannot come back.' : 'Only a clean and unused product can come back.' })
  }
  const wanted = input.kind === 'exchange' ? await wantedOffer(row, line, input) : null
  await move({
    id, to: 'return_requested', actor: 'customer', actorId: customerId, reason: input.reason,
    save: async (tx, now) => {
      if (now.shopReturn) throw ApiError.conflict('An order can be returned or exchanged once.', 'RETURNED_BEFORE')
      const { kind, lineId, quantity, reason, note, photos } = input
      const data = { orderId: id, kind, lineId, quantity, reason, note, photos, dueAt: plusMinutes(new Date(), ANSWER_DAYS * DAY) }
      await tx.petShopReturn.create({
        data: wanted
          ? { ...data, offerId: wanted.id, wanted: wanted.variant.name, refundPaise: (line.pricePaise - wanted.pricePaise) * quantity }
          : { ...data, refundPaise: Math.min(row.paidOnlinePaise, returnRefund(line, quantity, reason, row.deliveryPaise)) },
      })
      return {}
    },
  })
  return getOrder(id, { customerId })
}

/* ---------- The seller ---------- */

const lineOf = ({ lines, shopReturn }: OrderRow) => lines.find(({ id }) => id === shopReturn!.lineId)!
async function lockReturn(tx: Tx, id: string, status: readonly string[]) {
  const row = await lock(tx, id)
  if (statusOf(row) !== 'return_requested' || !row.shopReturn || !status.includes(row.shopReturn.status)) throw ApiError.conflict('This cannot be done now.', 'INVALID_TRANSITION')
  return row
}

/** Yes: the item may come back. The size that is wanted is kept for the owner. */
async function approve(id: string, answer: string, isBySystem = false) {
  const { shop } = await getSettings()
  const { order } = await find(id, null)
  await db.$transaction(async (tx) => {
    const row = await lockReturn(tx, id, ['requested'])
    const { offerId, quantity } = row.shopReturn!
    const line = lineOf(row)
    let change: Prisma.PetShopReturnUncheckedUpdateInput = { status: 'approved', answer, dueAt: plusMinutes(new Date(), ARRIVE_DAYS * DAY) }
    if (offerId) {
      await lockOffers(tx, [offerId])
      const batches = openBatches(await tx.petShopBatch.findMany({ where: { offerId } }), line.category, shop.minDaysLeft)
      if (takeFrom(batches, quantity)) {
        const taken = await reserve(tx, offerId, line.category, quantity, shop.minDaysLeft)
        await tx.petShopLineBatch.createMany({ data: taken.map((one) => ({ ...one, lineId: line.id, isReplacement: true })) })
      } else if (isBySystem) {
        // The size was sold meanwhile. Nothing else is sent instead: the owner gets the money.
        change = { ...change, kind: 'return', offerId: null, wanted: '', refundPaise: pieceRefund(row), answer: 'The other size is sold out, so you get the money back when the item is there.' }
      } else throw ApiError.conflict('This size is sold out now. Add stock first, or refuse the exchange and say why.', notEnough().code)
    }
    await tx.petShopReturn.update({ where: { orderId: id }, data: change })
  })
  tellCustomer(order.customerId, id, 'You can send it back', 'Open the app to see what to do now.')
}

/** The item is back and can be sold again, except food and what is damaged. */
async function backOnShelf(tx: Tx, row: OrderRow) {
  const line = lineOf(row)
  const { quantity, reason } = row.shopReturn!
  if (!isSoldAgain(line.category, reason)) return
  const pieces = line.batches.filter(({ isReplacement }) => !isReplacement).map(({ batchId, quantity }) => ({ batchId, stock: quantity }))
  await putBack(tx, [line.offerId], (takeFrom(pieces, quantity) ?? []).map(({ batch, quantity }) => ({ batchId: batch.batchId, quantity })))
}

export async function answer(actorId: string, providerId: string, id: string, { action, answer, carrier, trackingNumber }: AnswerReturn) {
  const { shopReturn } = await find(id, { providerId })
  const by = { id, actor: 'partner' as const, actorId }
  const isReady = (row: OrderRow, status: readonly string[]) => {
    if (!row.shopReturn || !status.includes(row.shopReturn.status)) throw ApiError.conflict('This cannot be done now.', 'INVALID_TRANSITION')
    return row.shopReturn
  }
  if (action === 'approve') await approve(id, answer)
  else if (action === 'reject') {
    if (answer.length < 3) throw ApiError.validation({ answer: 'Tell the owner why.' })
    // Also after a yes: it did not come back, or it was used.
    await move({ ...by, to: 'completed', reason: answer, save: async (tx, row) => (isReady(row, ['requested', 'approved']), await endReturn(tx, row, { status: 'rejected', answer, refundPaise: 0 }), {}) })
  } else {
    const isExchange = shopReturn?.kind === 'exchange'
    if (isExchange && carrier.length < 2) throw ApiError.validation({ carrier: 'Enter who brings the other size.' })
    await move({
      ...by, to: isExchange ? 'completed' : 'returned',
      save: async (tx, row) => {
        const back = isReady(row, ['approved'])
        if ((back.kind === 'exchange') !== isExchange) throw ApiError.conflict('This return was just changed. Please look at it again.', 'CHANGED')
        if (isExchange && row.lines.some(({ batches }) => batches.some(({ isReplacement, batch }) => isReplacement && batch.isStopped))) {
          throw ApiError.conflict('Our team stopped the batch of the other size. Do not send it. Ask our team to give the owner the money back.', 'BATCH_STOPPED')
        }
        await backOnShelf(tx, row)
        await endReturn(tx, row, { status: 'received', ...(answer ? { answer } : {}), ...(isExchange ? { carrier, trackingNumber } : {}) }, true)
        return { refundPaise: back.refundPaise }
      },
    })
  }
  return getOrder(id, { providerId })
}

/** Runs in the worker: a seller who does not answer said yes, and one who does not say that the item is back pays. */
export async function keepReturnLimits() {
  const late = (status: string) => db.petShopReturn.findMany({ where: { status, dueAt: { lte: new Date() } }, select: { orderId: true }, take: 100 })
  for (const { orderId } of await late('requested')) await approve(orderId, 'The seller did not answer in time, so you can send it back.', true).catch(ignoreConflict)
  for (const { orderId } of await late('approved')) {
    // "completed" and not "returned": nobody said that the item is back.
    await move({
      id: orderId, to: 'completed', actor: 'system',
      save: async (tx, row) => {
        if (row.shopReturn?.status !== 'approved') throw ApiError.conflict('It was just answered.', 'CHANGED')
        const refundPaise = pieceRefund(row)
        await endReturn(tx, row, { answer: 'The seller did not say in time whether it came back, so you got the money.', refundPaise })
        return { refundPaise }
      },
    }).catch(ignoreConflict)
  }
}

/* ---------- Why things come back ---------- */

export async function stats(providerId: string): Promise<ReturnStats> {
  const orders = await db.petShopOrder.findMany({
    where: { providerId, deliveredAt: { gte: plusMinutes(new Date(), -STATS_DAYS * DAY) } }, include: { lines: true, shopReturn: true }, orderBy: { createdAt: 'desc' }, take: 5000,
  })
  const all = new Map<string, ReturnStats[number]>()
  for (const { lines, shopReturn, fit } of orders) {
    const sized = lines.filter(({ category }) => !isFood(category))
    for (const line of lines) {
      const one = all.get(line.variantId) ?? { product: line.name, variant: line.variant, sold: 0, returned: 0, reasons: {}, tooSmall: 0, tooLarge: 0 }
      one.sold += line.quantity
      if (shopReturn?.lineId === line.id && shopReturn.status !== 'rejected') {
        one.returned += shopReturn.quantity
        one.reasons[shopReturn.reason] = (one.reasons[shopReturn.reason] ?? 0) + 1
      }
      // The owner rates the fit of the whole order, so it says something only when one thing in it has a size.
      if (sized.length === 1 && sized[0] === line) {
        if (fit === 'small') one.tooSmall += 1
        if (fit === 'large') one.tooLarge += 1
      }
      all.set(line.variantId, one)
    }
  }
  return [...all.values()].sort((a, b) => b.returned - a.returned || b.sold - a.sold)
}
