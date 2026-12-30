import type { B2bStockItem, B2bStockItemInput, B2bSupplyShop } from '@contracts/b2b'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import type { Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { running, specsSchema, tiersOf, toDeal, unique } from './catalog.service'

/** What Infinity sells to suppliers. */

const include = { category: { select: { name: true } } } satisfies Prisma.B2bStockItemInclude
const toItem = (row: Prisma.B2bStockItemGetPayload<{ include: typeof include }>): B2bStockItem => ({
  id: row.id,
  categoryId: row.categoryId,
  categoryName: row.category.name,
  name: row.name,
  brand: row.brand,
  description: row.description,
  images: row.images,
  unit: row.unit,
  moq: row.moq,
  pricePaise: row.pricePaise,
  tiers: tiersOf(row.tiers),
  gstPercent: row.gstPercent,
  hsn: row.hsn,
  stock: row.stock,
  leadDays: row.leadDays,
  specs: specsSchema.parse(row.specs),
  isActive: row.isActive,
  soldCount: row.soldCount,
})

/** A category that is switched off is hidden from suppliers too. */
export const shownItem = { isActive: true, category: { isActive: true } } satisfies Prisma.B2bStockItemWhereInput
const list = async (where: Prisma.B2bStockItemWhereInput) => (await db.b2bStockItem.findMany({ where, include, orderBy: [{ updatedAt: 'desc' }], take: 1000 })).map(toItem)

export const items = () => list({})
export async function shop(): Promise<B2bSupplyShop> {
  const [shown, deals] = await Promise.all([list(shownItem), db.b2bPromotion.findMany({ where: { ...running(), supplierId: null }, orderBy: { percent: 'desc' } })])
  return { items: shown, deals: deals.map(toDeal) }
}

/** The products suppliers already sell get the new name, photos and tax too. Their own price and minimum stay. */
export async function saveItem(staffId: string, { stockBefore, ...input }: B2bStockItemInput, id?: string) {
  const { categoryId, name, brand, description, images, unit, gstPercent, hsn, specs } = input
  const saved = await unique(() =>
    db.$transaction(async (tx) => {
      if (!id) return tx.b2bStockItem.create({ data: input })
      const before = await tx.b2bStockItem.findUnique({ where: { id }, include: { _count: { select: { products: true } } } })
      if (!before) throw ApiError.notFound('Product')
      if (before.unit !== unit && before._count.products) throw ApiError.validation({ unit: 'Suppliers already have this product in stock, so its unit cannot change.' })
      await tx.b2bProduct.updateMany({ where: { stockItemId: id }, data: { categoryId, name, brand, description, images, gstPercent, hsn, specs } })
      const change = input.stock - (stockBefore ?? before.stock)
      const { count } = await tx.b2bStockItem.updateMany({ where: { id, stock: { gte: -change } }, data: { ...input, stock: { increment: change } } })
      if (!count) throw ApiError.validation({ stock: 'Some of it was just sold. Please open the product again.' })
      return before
    })
  )
  await recordAudit(staffId, 'b2b.stock.save', 'b2b_stock_items', saved.id, input)
  return { id: saved.id }
}
