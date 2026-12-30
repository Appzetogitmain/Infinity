import {
  b2bAddressSchema,
  type B2bAcceptQuote,
  type B2bAdminRfq,
  type B2bCounter,
  type B2bQuote,
  type B2bQuoteInput,
  type B2bRfq,
  type B2bRfqInput,
  type B2bSupplierRfq,
} from '@contracts/b2b'
import { db } from '@/config/database'
import { pushNotice } from '@/core/notifications/push'
import { createOrder } from '@/core/orders/orders.service'
import type { B2bSupplier, Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { quotedFlow } from './b2b.flow'
import { billOf, endOfDay, gstOf, quantityProblem, quoteTotal, rfqNumber } from './b2b.rules'
import { approvedBuyer } from './buyers.service'
import { getSettings, shownProduct, shownSupplier, smallSupplier } from './catalog.service'
import { buyerOrder, orderData, payByOf, samePlaced, takeStock } from './orders.service'

/** Requests for quotation, the quotations and their negotiation. */

const include = {
  buyer: { select: { companyName: true, phone: true } },
  category: { select: { name: true } },
  suppliers: { include: { supplier: { select: { name: true } } } },
  quotes: { include: { supplier: true, product: true, offers: { orderBy: { createdAt: 'asc' as const } } }, orderBy: { createdAt: 'asc' as const } },
} satisfies Prisma.B2bRfqInclude
type Row = Prisma.B2bRfqGetPayload<{ include: typeof include }>
type QuoteRow = Row['quotes'][number]

const toQuote = (quote: QuoteRow, quantity: number): B2bQuote => ({
  id: quote.id,
  supplier: smallSupplier(quote.supplier),
  status: quote.status as B2bQuote['status'],
  productId: quote.productId,
  productName: quote.product?.name ?? '',
  pricePaise: quote.pricePaise,
  gstPercent: quote.gstPercent,
  hsn: quote.hsn,
  freightPaise: quote.freightPaise,
  leadDays: quote.leadDays,
  validUntil: quote.validUntil.toISOString(),
  totalPaise: quoteTotal(quote, quantity),
  counterPaise: quote.counterPaise,
  offers: quote.offers.map((offer) => ({
    id: offer.id, by: offer.by === 'buyer' ? 'buyer' : 'supplier', pricePaise: offer.pricePaise, message: offer.message, createdAt: offer.createdAt.toISOString(),
  })),
  updatedAt: quote.updatedAt.toISOString(),
})

const fields = (row: Row) => ({
  id: row.id,
  number: rfqNumber(row.serial),
  status: row.status as B2bRfq['status'],
  title: row.title,
  details: row.details,
  categoryName: row.category.name,
  quantity: row.quantity,
  unit: row.unit,
  targetPricePaise: row.targetPricePaise,
  deliverTo: b2bAddressSchema.parse(row.deliverTo),
  closesAt: row.closesAt.toISOString(),
  createdAt: row.createdAt.toISOString(),
  orderId: row.orderId,
})
const answerOf = (row: Row, supplierId: string) =>
  row.quotes.some((quote) => quote.supplierId === supplierId)
    ? ('quoted' as const)
    : row.suppliers.some((one) => one.supplierId === supplierId && one.isDeclined)
      ? ('declined' as const)
      : ('waiting' as const)

const toRfq = (row: Row): B2bRfq => ({
  ...fields(row),
  suppliers: row.suppliers.map(({ supplierId, supplier }) => ({ id: supplierId, name: supplier.name, answer: answerOf(row, supplierId) })),
  quotes: row.quotes.map((quote) => toQuote(quote, row.quantity)),
})

function toSupplierRfq(row: Row, supplierId: string): B2bSupplierRfq {
  const quote = row.quotes.find((one) => one.supplierId === supplierId)
  const isMine = quote?.status === 'accepted'
  const all = fields(row)
  return {
    ...all,
    // Which order it became is only for the supplier who got it, and the street only after that.
    orderId: isMine ? all.orderId : null,
    deliverTo: isMine ? all.deliverTo : { ...all.deliverTo, line: 'Shown after the order' },
    buyerName: row.buyer.companyName,
    answer: answerOf(row, supplierId),
    quote: quote ? toQuote(quote, row.quantity) : null,
  }
}

const list = (where: Prisma.B2bRfqWhereInput, take: number) => db.b2bRfq.findMany({ where, include, orderBy: { serial: 'desc' }, take })
async function find(where: Prisma.B2bRfqWhereInput) {
  const row = await db.b2bRfq.findFirst({ where, include })
  if (!row) throw ApiError.notFound('Request')
  return row
}

export const buyerRfqs = async (buyerId: string) => (await list({ buyerId }, 100)).map(toRfq)
export const buyerRfq = async (buyerId: string, id: string) => toRfq(await find({ id, buyerId }))
export const supplierRfqs = async (supplierId: string) => (await list({ suppliers: { some: { supplierId } } }, 200)).map((row) => toSupplierRfq(row, supplierId))
export const supplierRfq = async (supplierId: string, id: string) => toSupplierRfq(await find({ id, suppliers: { some: { supplierId } } }), supplierId)
export const adminRfqs = async (): Promise<B2bAdminRfq[]> =>
  (await list({}, 300)).map((row) => ({ ...toRfq(row), buyerName: row.buyer.companyName, buyerPhone: row.buyer.phone }))

const tell = (accountIds: string[], id: string, serial: number, body: string) => void pushNotice(accountIds, { key: id, title: rfqNumber(serial), body })

/* ---------- The buyer ---------- */

export async function ask(buyerId: string, input: B2bRfqInput) {
  const supplierIds = [...new Set(input.supplierIds)]
  const closesAt = endOfDay(input.closesOn)
  const [, { maxSuppliersPerRfq }, suppliers, category, product] = await Promise.all([
    approvedBuyer(buyerId),
    getSettings(),
    db.b2bSupplier.findMany({ where: { ...shownSupplier, id: { in: supplierIds } }, select: { accountId: true } }),
    db.b2bCategory.count({ where: { id: input.categoryId, isActive: true } }),
    input.productId ? db.b2bProduct.count({ where: { ...shownProduct, id: input.productId } }) : 1,
  ])
  if (supplierIds.length > maxSuppliersPerRfq) throw ApiError.validation({ supplierIds: `Choose at most ${maxSuppliersPerRfq} suppliers.` })
  if (suppliers.length !== supplierIds.length) throw ApiError.validation({ supplierIds: 'One of these suppliers takes no requests now.' })
  if (!category) throw ApiError.validation({ categoryId: 'Choose a category.' })
  if (!product) throw ApiError.validation({ productId: 'This product is no longer sold.' })
  if (closesAt <= new Date()) throw ApiError.validation({ closesOn: 'Choose a day that is not over.' })
  const { productId, categoryId, title, details, quantity, unit, targetPricePaise, deliverTo } = input
  const { id, serial } = await db.b2bRfq.create({
    data: {
      buyerId, productId, categoryId, title, details, quantity, unit, targetPricePaise, deliverTo, closesAt,
      suppliers: { create: supplierIds.map((supplierId) => ({ supplierId })) },
    },
  })
  tell(suppliers.map(({ accountId }) => accountId), id, serial, `New request: ${quantity} ${unit} of ${title}.`)
  return buyerRfq(buyerId, id)
}

export async function close(buyerId: string, id: string) {
  await find({ id, buyerId })
  const { count } = await db.b2bRfq.updateMany({ where: { id, buyerId, status: 'open' }, data: { status: 'closed' } })
  if (!count) throw ApiError.conflict('This request is already closed.', 'RFQ_CLOSED')
  return buyerRfq(buyerId, id)
}

/** A quotation of this buyer that can still be negotiated. */
async function openQuote(buyerId: string, quoteId: string) {
  const row = await find({ buyerId, quotes: { some: { id: quoteId } } })
  const quote = row.quotes.find(({ id }) => id === quoteId)
  if (!quote || row.status !== 'open' || quote.status !== 'sent') throw ApiError.conflict('This quotation is closed.', 'QUOTE_CLOSED')
  return { row, quote }
}

export async function counter(buyerId: string, quoteId: string, { pricePaise, message }: B2bCounter) {
  const { row, quote } = await openQuote(buyerId, quoteId)
  await db.$transaction([
    db.b2bOffer.create({ data: { quoteId, by: 'buyer', pricePaise, message } }),
    db.b2bQuote.update({ where: { id: quoteId }, data: pricePaise === null ? {} : { counterPaise: pricePaise } }),
  ])
  tell([quote.supplier.accountId], row.id, row.serial, pricePaise === null ? 'The buyer sent a message.' : 'The buyer asked for another price.')
  return buyerRfq(buyerId, row.id)
}

export async function refuse(buyerId: string, quoteId: string) {
  const { row, quote } = await openQuote(buyerId, quoteId)
  await db.b2bQuote.updateMany({ where: { id: quoteId, status: 'sent' }, data: { status: 'rejected' } })
  tell([quote.supplier.accountId], row.id, row.serial, 'The buyer refused your quotation.')
  return buyerRfq(buyerId, row.id)
}

/** Makes the purchase order. The quotation must still be the one the buyer looked at. */
export async function acceptQuote(buyerId: string, quoteId: string, input: B2bAcceptQuote, idempotencyKey: string) {
  const repeat = await samePlaced(buyerId, idempotencyKey)
  if (repeat) return buyerOrder(buyerId, repeat.id)

  const { row, quote } = await openQuote(buyerId, quoteId)
  if (!quote.product) throw ApiError.conflict('Ask the supplier to send this quotation again.', 'QUOTE_CLOSED')
  if (quote.validUntil <= new Date()) throw ApiError.conflict('This price is no longer valid. Ask the supplier for a new one.', 'QUOTE_EXPIRED')
  const [buyer, settings] = await Promise.all([approvedBuyer(buyerId), getSettings()])
  const amountPaise = quote.pricePaise * row.quantity
  const bill = billOf(
    [{
      productId: quote.productId, name: quote.product.name, image: quote.product.images[0] ?? '', hsn: quote.hsn, unit: row.unit, quantity: row.quantity,
      pricePaise: quote.pricePaise, gstPercent: quote.gstPercent, amountPaise, discountPaise: 0, gstPaise: gstOf(amountPaise, quote.gstPercent),
    }],
    quote.freightPaise
  )
  const changed = () => ApiError.conflict('The quotation has changed. Please check the new total.', 'PRICE_CHANGED')
  if (bill.totalPaise !== input.expectedTotalPaise) throw changed()
  const data = orderData({ ...input, buyer, supplier: quote.supplier, bill, settings, deliverTo: b2bAddressSchema.parse(row.deliverTo), quoteId })
  const order = await createOrder({
    module: 'b2b',
    flow: quotedFlow,
    customerId: buyerId,
    totalPaise: bill.totalPaise,
    idempotencyKey,
    alsoSave: async (tx, { id }) => {
      // Only one quotation of a request can win, also when two are accepted at the same moment.
      const won = await tx.b2bRfq.updateMany({ where: { id: row.id, status: 'open' }, data: { status: 'awarded', orderId: id } })
      const { productId, pricePaise, freightPaise, gstPercent, hsn } = quote
      const same = await tx.b2bQuote.updateMany({ where: { id: quoteId, status: 'sent', productId, pricePaise, freightPaise, gstPercent, hsn }, data: { status: 'accepted' } })
      if (!won.count || !same.count) throw changed()
      await takeStock(tx, bill.lines)
      await tx.b2bQuote.updateMany({ where: { rfqId: row.id, status: 'sent' }, data: { status: 'rejected' } })
      await tx.b2bOrder.create({ data: { ...data, orderId: id, payBy: payByOf(settings) } })
    },
  })
  tell([quote.supplier.accountId], row.id, row.serial, 'The buyer accepted your quotation.')
  const others = row.quotes.filter(({ id, status }) => id !== quoteId && status === 'sent').map(({ supplier }) => supplier.accountId)
  if (others.length) tell(others, row.id, row.serial, 'The buyer chose another supplier.')
  return buyerOrder(buyerId, order.id)
}

/* ---------- The supplier ---------- */

/** The first quotation, or a new price in the negotiation. */
export async function sendQuote(supplier: B2bSupplier, rfqId: string, { message, validUntil, ...input }: B2bQuoteInput) {
  const row = await find({ id: rfqId, suppliers: { some: { supplierId: supplier.id } } })
  const before = row.quotes.find(({ supplierId }) => supplierId === supplier.id)
  if (row.status !== 'open' || (before && before.status !== 'sent')) throw ApiError.conflict('This request is closed.', 'RFQ_CLOSED')
  if (!before && row.closesAt <= new Date()) throw ApiError.conflict('The last day for quotations is over.', 'RFQ_CLOSED')
  const until = endOfDay(validUntil)
  if (until <= new Date()) throw ApiError.validation({ validUntil: 'Choose a day that is not over.' })
  const product = await db.b2bProduct.findFirst({ where: { id: input.productId, supplierId: supplier.id, stockItemId: { not: null } } })
  if (!product) throw ApiError.validation({ productId: 'Choose one of your products.' })
  if (product.unit !== row.unit) throw ApiError.validation({ productId: `The buyer asks for ${row.unit}, this product is sold by ${product.unit}.` })
  const problem = quantityProblem({ ...product, moq: 1 }, row.quantity)
  if (problem) throw ApiError.validation({ productId: `${problem} Buy more from Infinity first.` })
  const data = { ...input, gstPercent: product.gstPercent, hsn: product.hsn, validUntil: until, counterPaise: null }
  await db.$transaction(async (tx) => {
    if (before) {
      const { count } = await tx.b2bQuote.updateMany({ where: { id: before.id, status: 'sent' }, data })
      if (!count) throw ApiError.conflict('This request is closed.', 'RFQ_CLOSED')
    }
    const quoteId = before?.id ?? (await tx.b2bQuote.create({ data: { ...data, rfqId, supplierId: supplier.id } })).id
    await tx.b2bOffer.create({ data: { quoteId, by: 'supplier', pricePaise: input.pricePaise, message } })
    await tx.b2bRfqSupplier.update({ where: { rfqId_supplierId: { rfqId, supplierId: supplier.id } }, data: { isDeclined: false } })
  })
  tell([row.buyerId], row.id, row.serial, before ? `${supplier.name} sent a new price.` : `${supplier.name} sent a quotation.`)
  return supplierRfq(supplier.id, rfqId)
}

export async function decline(supplier: B2bSupplier, rfqId: string) {
  const row = await find({ id: rfqId, suppliers: { some: { supplierId: supplier.id } } })
  if (row.status !== 'open' || row.quotes.some(({ supplierId }) => supplierId === supplier.id)) {
    throw ApiError.conflict('You have already answered this request.', 'ANSWERED')
  }
  await db.b2bRfqSupplier.update({ where: { rfqId_supplierId: { rfqId, supplierId: supplier.id } }, data: { isDeclined: true } })
  return supplierRfq(supplier.id, rfqId)
}
