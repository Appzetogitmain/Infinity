import type { CategoryDto, CategoryInput, ProductDto, ProductInput, ShelfDto } from '@contracts/grocery'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import type { GroceryCategory, Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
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
  return { store: toStoreDto(store), categories: categories.filter((c) => used.has(c.id)), products: sold.map(toProductDto) }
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

/** Packs that keep their id keep their place in carts. Those left out are removed. */
export async function saveProduct(id: string | null, staffId: string, { packs, ...input }: ProductInput) {
  const [store, category, old] = await Promise.all([
    db.groceryStore.findUnique({ where: { id: input.storeId } }),
    db.groceryCategory.findUnique({ where: { id: input.categoryId } }),
    id ? db.groceryProduct.findUnique({ where: { id }, include: withPacks }) : null,
  ])
  if (!store) throw ApiError.validation({ storeId: 'Choose a store.' })
  if (!category) throw ApiError.validation({ categoryId: 'Choose a category.' })
  if (id && !old) throw ApiError.notFound('Product')
  const own = new Set(old?.packs.map((p) => p.id))
  if (packs.some((p) => p.id && !own.has(p.id))) throw ApiError.validation({ packs: 'A pack size is not of this product.' })

  const rows = packs.map((pack, sortOrder) => ({ ...pack, sortOrder }))
  const newPack = ({ label, pricePaise, mrpPaise, stock, sortOrder }: (typeof rows)[number]) =>
    ({ label, pricePaise, mrpPaise, stock, sortOrder })
  const row = await db.groceryProduct.upsert({
    where: { id: id ?? '00000000-0000-0000-0000-000000000000' },
    create: { ...input, packs: { create: rows.map(newPack) } },
    update: {
      ...input,
      packs: {
        deleteMany: { id: { notIn: rows.flatMap((p) => p.id ?? []) } },
        update: rows.flatMap(({ id: packId, ...pack }) => (packId ? [{ where: { id: packId }, data: pack }] : [])),
        create: rows.filter((p) => !p.id).map(newPack),
      },
    },
    include: withPacks,
  })
  await recordAudit(staffId, id ? 'grocery.product.update' : 'grocery.product.create', 'grocery_product', row.id, input)
  return toProductDto(row)
}
