import type { BatchInput, ChangeBatch, OfferInput, OwnedOffer, ShopTerms } from '@contracts/pet-care/shop'
import { shopTermsSchema } from '@contracts/pet-care/shop'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import type { PetShopOffer, Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { addDays, dateOf, dayOf, today } from './days'
import { quietly, tellCustomer } from './notices'
import { getSettings } from './settings.service'
import { variantDto } from './shop.products'
import { isFood, lockOffers, openBatches, piecesOf } from './shop.stock'

/** What a seller sells: the price on a shared variant, and the batches on the shelf. */

const MAX_OFFERS = 2000
const MAX_BATCHES = 200
type Tx = Prisma.TransactionClient
const offerParts = { batches: { orderBy: { createdAt: 'asc' } }, variant: { include: { product: true } } } satisfies Prisma.PetShopOfferInclude
type OfferRow = Prisma.PetShopOfferGetPayload<{ include: typeof offerParts }>

async function toDtos(rows: OfferRow[]): Promise<OwnedOffer[]> {
  const { shop } = await getSettings()
  const soon = addDays(today(), shop.soonDays)
  return rows.map(({ id, pricePaise, isActive, variant, batches }) => {
    const { product } = variant
    const food = isFood(product.category)
    return {
      id, pricePaise, isActive,
      product: {
        id: product.id, name: product.name, brand: product.brand, category: product.category as OwnedOffer['product']['category'], kind: food ? 'food' : 'accessory',
        status: product.status as OwnedOffer['product']['status'], rejectionReason: product.rejectionReason,
      },
      variant: variantDto(variant),
      batches: batches.map(({ id, code, expiresOn, stock, isStopped }) => {
        const day = dayOf(expiresOn)
        return { id, code, expiresOn: day, stock, isStopped, isExpiring: food && day !== null && day < soon }
      }),
      available: isActive ? piecesOf(openBatches(batches, product.category, shop.minDaysLeft)) : 0,
    }
  })
}
async function read(id: string) {
  return (await toDtos([await db.petShopOffer.findUniqueOrThrow({ where: { id }, include: offerParts })]))[0]!
}

export async function getTerms(providerId: string): Promise<ShopTerms> {
  return shopTermsSchema.parse((await db.petShopTerms.findUnique({ where: { providerId } })) ?? {})
}
export async function saveTerms(providerId: string, input: ShopTerms) {
  await db.petShopTerms.upsert({ where: { providerId }, create: { ...input, providerId }, update: input })
  return getTerms(providerId)
}

export const listOffers = async (providerId: string) =>
  toDtos(await db.petShopOffer.findMany({ where: { providerId }, include: offerParts, orderBy: { createdAt: 'desc' }, take: MAX_OFFERS }))

/** One price for each variant. An order that was made keeps its price. */
export async function saveOffer(providerId: string, { variantId, pricePaise, isActive }: OfferInput) {
  if (!(await db.petProvider.count({ where: { id: providerId, works: { has: 'shop' } } }))) throw ApiError.conflict('Add "Pet food & accessories" to your work first.', 'NOT_A_SHOP')
  const key = { providerId_variantId: { providerId, variantId } }
  const [variant, before] = await Promise.all([db.petProductVariant.findUnique({ where: { id: variantId }, include: { product: true } }), db.petShopOffer.findUnique({ where: key })])
  // An own suggestion can get its price while our team looks at it. Customers see it once it is approved.
  if (!variant || (!before && variant.product.status !== 'approved' && variant.product.suggestedById !== providerId)) throw ApiError.notFound('Product')
  if (!before && variant.product.status === 'rejected') throw ApiError.conflict('Our team refused this product.', 'PRODUCT_REFUSED')
  if (!before && (await db.petShopOffer.count({ where: { providerId } })) >= MAX_OFFERS) throw ApiError.conflict('You sell too many products here.', 'TOO_MANY_OFFERS')
  const { id } = await db.petShopOffer.upsert({ where: key, create: { providerId, variantId, pricePaise, isActive }, update: { pricePaise, isActive } })
  return read(id)
}

/* ---------- Batches ---------- */

const sameCode = () => ApiError.validation({ code: 'You have this batch already. Change its stock instead.' })
/** Food needs its date. The code is kept in capitals, so the same batch is found at every seller. */
function batchRow({ code, expiresOn, stock }: BatchInput, category: string) {
  if (isFood(category) && !expiresOn) throw ApiError.validation({ expiresOn: 'Enter the date on the pack.' })
  return { code: code.toUpperCase().replace(/\s+/g, ' '), expiresOn: isFood(category) ? dateOf(expiresOn) : null, stock }
}
async function lockOwn(tx: Tx, providerId: string, id: string) {
  await lockOffers(tx, [id])
  const row = await tx.petShopOffer.findFirst({ where: { id, providerId }, include: offerParts })
  if (!row) throw ApiError.notFound('Product')
  return row
}
/** A code that our team stopped at any seller is stopped here too. */
async function stoppedLike(tx: Tx, { variantId }: PetShopOffer, code: string) {
  const [other] = await tx.petShopBatch.findMany({ where: { variantId, code, isStopped: true }, take: 1 })
  return { isStopped: Boolean(other), stopReason: other?.stopReason ?? '' }
}
const checkDay = (day: Date | null) => {
  if (day && dayOf(day)! < today()) throw ApiError.validation({ expiresOn: 'This day has passed.' })
}

export async function addBatch(providerId: string, offerId: string, input: BatchInput) {
  await db.$transaction(async (tx) => {
    const offer = await lockOwn(tx, providerId, offerId)
    const data = batchRow(input, offer.variant.product.category)
    checkDay(data.expiresOn)
    if (offer.batches.some(({ code }) => code === data.code)) throw sameCode()
    if (offer.batches.length >= MAX_BATCHES) throw ApiError.conflict('This product has too many batches.', 'TOO_MANY_BATCHES')
    await tx.petShopBatch.create({ data: { ...data, offerId, variantId: offer.variantId, ...(await stoppedLike(tx, offer, data.code)) } })
  })
  return read(offerId)
}

/** The stock can always be changed. The code and the date stay once something was sold: a safety report looks for them. */
export async function changeBatch(providerId: string, id: string, { seenStock, ...input }: ChangeBatch) {
  const found = await db.petShopBatch.findFirst({ where: { id, offer: { providerId } } })
  if (!found) throw ApiError.notFound('Batch')
  await db.$transaction(async (tx) => {
    const offer = await lockOwn(tx, providerId, found.offerId)
    const before = offer.batches.find((one) => one.id === id)!
    const data = batchRow(input, offer.variant.product.category)
    // Sold or put back since the seller looked. Without a new number the stock stays as it is.
    if (seenStock !== before.stock) {
      if (data.stock !== seenStock) throw ApiError.conflict(`The stock has changed from ${seenStock} to ${before.stock}. Count again and save the new number.`, 'STOCK_CHANGED')
      data.stock = before.stock
    }
    if (data.code !== before.code || data.expiresOn?.getTime() !== before.expiresOn?.getTime()) {
      if (before.isStopped) throw ApiError.conflict('Our team stopped this batch, so only its stock can be changed.', 'BATCH_STOPPED')
      if (await tx.petShopLineBatch.count({ where: { batchId: id } })) {
        throw ApiError.conflict('Pieces of this batch were sold, so its number and date stay. Add a new batch instead.', 'BATCH_SOLD')
      }
      checkDay(data.expiresOn)
      if (offer.batches.some((one) => one.id !== id && one.code === data.code)) throw sameCode()
      Object.assign(data, await stoppedLike(tx, offer, data.code))
    }
    await tx.petShopBatch.update({ where: { id }, data })
  })
  return read(found.offerId)
}

/** The parcel is with the customer, or on its way. */
const withCustomer = ['shipped', 'delivered', 'return_requested', 'completed']
/** After a return some pieces may have stayed with the customer. One that was never delivered has no such day. */
const hasPieces = ({ order, deliveredAt }: { order: { status: string }; deliveredAt: Date | null }) =>
  withCustomer.includes(order.status) || (order.status === 'returned' && deliveredAt !== null)
/** Everyone who got pieces of a batch that was stopped, from any seller. */
async function warn(batch: { variantId: string; code: string }) {
  const sold = await db.petShopLineBatch.findMany({ where: { batch }, include: { line: { include: { shopOrder: { include: { order: true } } } } } })
  const orders = new Map(sold.filter(({ line: { shopOrder } }) => hasPieces(shopOrder)).map(({ line: { shopOrder } }) => [shopOrder.orderId, shopOrder.order.customerId]))
  for (const [id, customerId] of orders) tellCustomer(customerId, id, 'Please stop using a product', 'Our team has stopped a product you bought. Open the app to see which one.')
}

/** Our team stops a batch, or lets it be sold again. It counts for every seller of the variant who has this batch. */
export async function stopBatch(staffId: string, id: string, { isStopped, reason }: { isStopped: boolean; reason: string }) {
  const batch = await db.petShopBatch.findUnique({ where: { id } })
  if (!batch) throw ApiError.notFound('Batch')
  const same = { variantId: batch.variantId, code: batch.code }
  const isNew = isStopped && !batch.isStopped
  await db.$transaction(async (tx) => {
    await lockOffers(tx, (await tx.petShopBatch.findMany({ where: same, select: { offerId: true } })).map(({ offerId }) => offerId))
    await tx.petShopBatch.updateMany({ where: same, data: { isStopped, stopReason: isStopped ? reason : '' } })
  })
  await recordAudit(staffId, isStopped ? 'pet-care.batch.stop' : 'pet-care.batch.release', 'pet_shop_batch', id, { reason, code: batch.code })
  if (isNew) quietly(() => warn(same))
  return { id, isStopped }
}
