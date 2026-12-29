import type { CategoryDto, CategoryInput, ProductDto, ShelfDto } from '@contracts/grocery'
import type { AdminProductInput } from '@contracts/grocery/products'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import type { GroceryCategory, Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { campaignPrices } from './marketing.service'
import { recordStock } from './stock.service'
import { onShelf, toStoreDto } from './stores.service'

const toCategoryDto = ({ id, parentId, name, image, isActive, sortOrder }: GroceryCategory): CategoryDto => ({
  id,
  parentId,
  name,
  image,
  isActive,
  sortOrder,
})

export const withPacks = { packs: { orderBy: { sortOrder: 'asc' } } } satisfies Prisma.GroceryProductInclude
type ProductRow = Prisma.GroceryProductGetPayload<{ include: typeof withPacks }>

export const toProductDto = (row: ProductRow): ProductDto => ({
  id: row.id,
  storeId: row.storeId,
  categoryId: row.categoryId,
  name: row.name,
  brand: row.brand,
  description: row.description,
  image: row.image,
  isAvailable: row.isAvailable,
  packs: row.packs.map(({ id, label, pricePaise, mrpPaise, stock }) => ({ id, label, pricePaise, mrpPaise, stock })),
})

const inOrder = [{ sortOrder: 'asc' }, { name: 'asc' }] satisfies Prisma.GroceryCategoryOrderByWithRelationInput[]

export const allCategories = async () =>
  (await db.groceryCategory.findMany({ orderBy: inOrder })).map(toCategoryDto)

/** Active main categories and sub-categories. A sub-category of a hidden one is hidden too. */
export async function browseCategories() {
  const rows = await db.groceryCategory.findMany({
    where: { isActive: true, OR: [{ parentId: null }, { parent: { isActive: true } }] },
    orderBy: inOrder,
  })
  return rows.map(toCategoryDto)
}

/** One store's products for a customer. */
export async function shelf(storeId: string): Promise<ShelfDto> {
  const store = await db.groceryStore.findFirst({ where: { id: storeId, isActive: true } })
  if (!store) throw ApiError.notFound('Store')
  const [categories, products] = await Promise.all([
    browseCategories(),
    db.groceryProduct.findMany({ where: { storeId, ...onShelf }, include: withPacks, orderBy: { name: 'asc' }, take: 2000 }),
  ])
  const shown = new Set(categories.map((c) => c.id))
  const sold = products.filter((p) => shown.has(p.categoryId))
  const used = new Set(sold.map((p) => p.categoryId))
  for (const category of categories) if (category.parentId && used.has(category.id)) used.add(category.parentId)
  // A running campaign shows as the price, with the normal price struck through.
  const special = await campaignPrices(sold.flatMap((p) => p.packs.map((pack) => pack.id)))
  const priced = sold.map(toProductDto).map((product) => ({
    ...product,
    packs: product.packs.map((pack) => {
      const pricePaise = special.get(pack.id)
      return pricePaise !== undefined && pricePaise < pack.pricePaise
        ? { ...pack, pricePaise, mrpPaise: pack.mrpPaise || pack.pricePaise }
        : pack
    }),
  }))
  return { store: toStoreDto(store), categories: categories.filter((c) => used.has(c.id)), products: priced }
}

/* ---------- Admin ---------- */

export async function saveCategory(id: string | null, staffId: string, input: CategoryInput) {
  if (id && !(await db.groceryCategory.findUnique({ where: { id } }))) throw ApiError.notFound('Category')
  if (input.parentId) {
    const parent = await db.groceryCategory.findUnique({ where: { id: input.parentId } })
    const hasChildren = id ? await db.groceryCategory.count({ where: { parentId: id } }) : 0
    if (!parent || parent.parentId || parent.id === id || hasChildren) {
      throw ApiError.validation({ parentId: 'Choose a main category. There are only two levels.' })
    }
  }
  const row = id
    ? await db.groceryCategory.update({ where: { id }, data: input })
    : await db.groceryCategory.create({ data: input })
  await recordAudit(staffId, id ? 'grocery.category.update' : 'grocery.category.create', 'grocery_category', row.id, input)
  return toCategoryDto(row)
}

export const listProducts = async (storeId?: string) =>
  (await db.groceryProduct.findMany({ where: { storeId }, include: withPacks, orderBy: { name: 'asc' }, take: 2000 })).map(
    toProductDto
  )

/** Nobody else changes the product until this transaction ends. */
export const lockProduct = (tx: Prisma.TransactionClient, id: string) =>
  tx.$executeRaw`SELECT id FROM grocery_products WHERE id = ${id}::uuid FOR UPDATE`

/** What is left out keeps its value. */
type PackFields = { id?: string; label: string; pricePaise: number; mrpPaise: number; stock?: number | null; sku?: string; lowStockAt?: number | null }

/**
 * Makes the packs of a product the ones given, in this order. Packs that keep their id keep their place in carts.
 * Those left out are removed. A pack without `stock` keeps its count.
 */
export async function writePacks(
  tx: Prisma.TransactionClient,
  productId: string,
  packs: PackFields[],
  by: { reason: 'form' | 'seller'; actorId: string }
) {
  const live = await tx.groceryPack.findMany({ where: { productId } })
  const stockOf = new Map(live.map((pack) => [pack.id, pack.stock]))
  await tx.groceryPack.deleteMany({ where: { productId, id: { notIn: packs.flatMap((pack) => pack.id ?? []) } } })
  for (const [sortOrder, { id, stock, ...pack }] of packs.entries()) {
    if (id && stockOf.has(id)) {
      await tx.groceryPack.update({ where: { id }, data: { ...pack, stock, sortOrder } })
      if (stock !== undefined) await recordStock(tx, { packId: id, before: stockOf.get(id)!, after: stock, ...by })
    } else {
      await tx.groceryPack.create({ data: { ...pack, id, productId, stock: stock ?? null, sortOrder } })
    }
  }
}

export const requirePacksOf = (sent: { id?: string }[], own: Set<string>) => {
  if (sent.some((pack) => pack.id && !own.has(pack.id))) throw ApiError.validation({ packs: 'A pack size is not of this product.' })
}

/** A product saved by an admin is live at once. A seller's change that waits is left as it is. */
export async function saveProduct(
  id: string | null,
  staffId: string,
  { packs, ...input }: Omit<AdminProductInput, 'packs'> & { packs: PackFields[] }
) {
  const row = await db.$transaction(async (tx) => {
    if (id) await lockProduct(tx, id)
    const store = await tx.groceryStore.findUnique({ where: { id: input.storeId } })
    const category = await tx.groceryCategory.findUnique({ where: { id: input.categoryId } })
    const old = id ? await tx.groceryProduct.findUnique({ where: { id }, include: withPacks }) : null
    if (!store) throw ApiError.validation({ storeId: 'Choose a seller.' })
    if (!category) throw ApiError.validation({ categoryId: 'Choose a category.' })
    if (id && !old) throw ApiError.notFound('Product')
    if (old && old.storeId !== input.storeId) throw ApiError.validation({ storeId: 'A product stays with its seller.' })
    requirePacksOf(packs, new Set(old?.packs.map((pack) => pack.id)))

    const { id: productId } = old
      ? await tx.groceryProduct.update({ where: { id: old.id }, data: input })
      : await tx.groceryProduct.create({ data: input })
    await writePacks(tx, productId, packs, { reason: 'form', actorId: staffId })
    return tx.groceryProduct.findUniqueOrThrow({ where: { id: productId }, include: withPacks })
  })
  await recordAudit(staffId, id ? 'grocery.product.update' : 'grocery.product.create', 'grocery_product', row.id, { ...input, packs })
  return toProductDto(row)
}

/** A product that was ordered before is part of those orders, so it is only switched off. */
export async function removeProduct(id: string) {
  if (await db.groceryOrderItem.findFirst({ where: { productId: id }, select: { id: true } })) {
    await db.groceryProduct.updateMany({ where: { id }, data: { isAvailable: false } })
    return { deleted: false }
  }
  await db.$transaction([
    db.groceryFavorite.deleteMany({ where: { kind: 'product', targetId: id } }),
    db.groceryProduct.deleteMany({ where: { id } }),
  ])
  return { deleted: true }
}
