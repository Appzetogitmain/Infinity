import { kindOfCategory, MAX_QUANTITY, type ProductCategory } from '@contracts/pet-care/shop'
import type { PetShopBatch, Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { addDays, today } from './days'
import { sellable, takeFrom } from './shop.rules'

/** The pieces of every seller. Whoever changes a batch holds the row of its offer, so the last piece is sold once. */

type Tx = Prisma.TransactionClient
export const isFood = (category: string) => kindOfCategory(category as ProductCategory) === 'food'

/** Always in the same order, so two orders never wait for each other. */
export const lockOffers = (tx: Tx, ids: string[]) => tx.$queryRaw`SELECT id FROM pet_shop_offers WHERE id = ANY(${[...new Set(ids)].sort()}::uuid[]) ORDER BY id FOR UPDATE`

/** What can be sold of an offer now, the pack that ends first in front. */
export const openBatches = <T extends PetShopBatch>(batches: T[], category: string, minDaysLeft: number) => sellable(batches, isFood(category), addDays(today(), minDaysLeft))
export const piecesOf = (batches: { stock: number }[]) => batches.reduce((sum, { stock }) => sum + stock, 0)
/** As a customer sees it. */
export const availableOf = (batches: { stock: number }[]) => Math.min(MAX_QUANTITY, piecesOf(batches))

export const notEnough = () => ApiError.conflict('Not enough of this is left. Please check your basket.', 'NOT_ENOUGH')

/** Takes the pieces out of the batches and says from which. The offer must be locked. */
export async function reserve(tx: Tx, offerId: string, category: string, quantity: number, minDaysLeft: number) {
  const taken = takeFrom(openBatches(await tx.petShopBatch.findMany({ where: { offerId } }), category, minDaysLeft), quantity)
  if (!taken) throw notEnough()
  for (const { batch, quantity } of taken) await tx.petShopBatch.update({ where: { id: batch.id }, data: { stock: { increment: -quantity } } })
  return taken.map(({ batch, quantity }) => ({ batchId: batch.id, quantity }))
}

/** Puts pieces back where they came from. */
export async function putBack(tx: Tx, offerIds: string[], pieces: { batchId: string; quantity: number }[]) {
  if (!pieces.length) return
  await lockOffers(tx, offerIds)
  for (const { batchId, quantity } of pieces) await tx.petShopBatch.update({ where: { id: batchId }, data: { stock: { increment: quantity } } })
}
