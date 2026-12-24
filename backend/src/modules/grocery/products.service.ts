import type { z } from 'zod'
import { PRODUCT_PAGE, type AdminCategoryDto, type AdminProductDto, type listAdminProductsSchema } from '@contracts/grocery/products'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import type { Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import * as catalog from './catalog.service'

/** The admin's lists of products and categories, and what they delete. Saving is in catalog.service.ts. */

const withNames = {
  ...catalog.withPacks,
  store: { select: { name: true } },
  category: { select: { name: true, parent: { select: { name: true } } } },
} satisfies Prisma.GroceryProductInclude

const toAdminDto = (row: Prisma.GroceryProductGetPayload<{ include: typeof withNames }>): AdminProductDto => ({
  ...catalog.toProductDto(row),
  packs: row.packs.map(({ id, label, pricePaise, mrpPaise, stock, sku, lowStockAt }) => ({ id, label, pricePaise, mrpPaise, stock, sku, lowStockAt })),
  storeName: row.store.name,
  categoryName: [row.category.parent?.name, row.category.name].filter(Boolean).join(' › '),
  approvalStatus: row.approvalStatus as AdminProductDto['approvalStatus'],
  priceAdjustBps: row.priceAdjustBps,
})

export async function list({ search, storeId, categoryId, page }: z.infer<typeof listAdminProductsSchema>) {
  const contains = { contains: search, mode: 'insensitive' } as const
  const where: Prisma.GroceryProductWhereInput = {
    storeId,
    AND: [
      categoryId ? { OR: [{ categoryId }, { category: { parentId: categoryId } }] } : {},
      search
        ? { OR: [{ name: contains }, { brand: contains }, { store: { name: contains } }, { category: { name: contains } }, { packs: { some: { sku: contains } } }] }
        : {},
    ],
  }
  const [rows, total] = await Promise.all([
    db.groceryProduct.findMany({
      where,
      include: withNames,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: (page - 1) * PRODUCT_PAGE,
      take: PRODUCT_PAGE,
    }),
    db.groceryProduct.count({ where }),
  ])
  return { rows: rows.map(toAdminDto), total }
}

export async function remove(id: string, staffId: string) {
  const product = await db.groceryProduct.findUnique({ where: { id }, select: { name: true, storeId: true } })
  if (!product) throw ApiError.notFound('Product')
  const answer = await catalog.removeProduct(id)
  await recordAudit(staffId, answer.deleted ? 'grocery.product.delete' : 'grocery.product.switch_off', 'grocery_product', id, product)
  return answer
}

/* ---------- Categories ---------- */

export async function categories(): Promise<AdminCategoryDto[]> {
  const rows = await db.groceryCategory.findMany({
    include: { _count: { select: { products: true, children: true } } },
    orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
  })
  return rows.map(({ id, parentId, name, image, isActive, sortOrder, _count }) => ({
    id,
    parentId,
    name,
    image,
    isActive,
    sortOrder,
    productCount: _count.products,
    subCount: _count.children,
  }))
}

export async function removeCategory(id: string, staffId: string) {
  // Both conditions are asked in the delete itself, so a product added a moment ago is not left without a category.
  const { count } = await db.groceryCategory.deleteMany({ where: { id, products: { none: {} }, children: { none: {} } } })
  if (!count) {
    if (!(await db.groceryCategory.count({ where: { id } }))) throw ApiError.notFound('Category')
    throw ApiError.conflict('This category has products or sub-categories. Move them first, or switch the category off.', 'CATEGORY_IN_USE')
  }
  await recordAudit(staffId, 'grocery.category.delete', 'grocery_category', id)
  return { id }
}
