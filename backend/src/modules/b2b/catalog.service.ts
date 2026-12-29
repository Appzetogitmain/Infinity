import {
  b2bAddressSchema,
  b2bSettingsSchema,
  b2bStartCategories,
  b2bTierSchema,
  B2B_PAGE_SIZE,
  stateName,
  type B2bBannerInput,
  type B2bCategory,
  type B2bCategoryInput,
  type B2bConfig,
  type B2bHome,
  type B2bOwnProduct,
  type B2bProduct,
  type B2bProductQuery,
  type B2bSettings,
  type B2bSupplierCard,
  type B2bSupplierPage,
} from '@contracts/b2b'
import { z } from 'zod'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import { Prisma, type B2bSupplier } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'

/** Turns a repeated name into a message the form can show. */
export async function unique<T>(work: () => Promise<T>) {
  try {
    return await work()
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === 'P2002') throw ApiError.validation({ name: 'This name is already used.' })
      if (error.code === 'P2003') throw ApiError.validation({ categoryId: 'This category does not exist.' })
      if (error.code === 'P2025') throw ApiError.notFound('Item')
    }
    throw error
  }
}

/* ---------- Settings ---------- */

export async function getSettings(): Promise<B2bSettings> {
  const row = await db.b2bSettings.findUnique({ where: { id: 'default' } })
  return b2bSettingsSchema.parse(row?.value ?? {})
}

export async function saveSettings(staffId: string, value: B2bSettings) {
  if (value.bankTransferEnabled && value.bankDetails.length < 10) {
    throw ApiError.validation({ bankDetails: 'Enter the bank account before you switch on bank transfer.' })
  }
  await db.b2bSettings.upsert({ where: { id: 'default' }, create: { value }, update: { value } })
  await recordAudit(staffId, 'b2b.settings.save', 'b2b_settings', undefined, value)
  return value
}

export async function config(): Promise<B2bConfig> {
  const { onlineEnabled, bankTransferEnabled, buyersNeedApproval, answerHours, payDays, maxSuppliersPerRfq } = await getSettings()
  return { onlineEnabled, bankTransferEnabled, buyersNeedApproval, answerHours, payDays, maxSuppliersPerRfq }
}

/* ---------- What customers see ---------- */

/** A supplier without a city has not completed their profile. */
export const shownSupplier = { isActive: true, city: { not: '' } } satisfies Prisma.B2bSupplierWhereInput
export const shownProduct = {
  isActive: true,
  status: 'approved',
  category: { isActive: true },
  supplier: shownSupplier,
} satisfies Prisma.B2bProductWhereInput

export const ratingOf = ({ ratingSum, ratingCount }: Pick<B2bSupplier, 'ratingSum' | 'ratingCount'>) =>
  ratingCount ? Math.round((ratingSum / ratingCount) * 10) / 10 : 0

export const productInclude = { category: { select: { name: true } }, supplier: true } satisfies Prisma.B2bProductInclude
type ProductRow = Prisma.B2bProductGetPayload<{ include: typeof productInclude }>
const specsSchema = z.array(z.object({ label: z.string(), value: z.string() }))
export const tiersOf = (value: unknown) => b2bTierSchema.array().parse(value)

export const smallSupplier = (row: B2bSupplier) => ({ id: row.id, name: row.name, city: row.city, rating: ratingOf(row), ratingCount: row.ratingCount })

export const toProduct = (row: ProductRow): B2bProduct => ({
  id: row.id,
  categoryId: row.categoryId,
  categoryName: row.category.name,
  supplier: smallSupplier(row.supplier),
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
  isFeatured: row.isFeatured,
})
export const toOwnProduct = (row: ProductRow): B2bOwnProduct => ({
  ...toProduct(row),
  isActive: row.isActive,
  status: row.status as B2bOwnProduct['status'],
  rejectionReason: row.rejectionReason,
})

const orders = {
  popular: [{ isFeatured: 'desc' }, { soldCount: 'desc' }, { id: 'desc' }],
  price_low: [{ pricePaise: 'asc' }, { id: 'desc' }],
  price_high: [{ pricePaise: 'desc' }, { id: 'desc' }],
  newest: [{ createdAt: 'desc' }, { id: 'desc' }],
} satisfies Record<string, Prisma.B2bProductOrderByWithRelationInput[]>

export async function products({ q, category, supplier, sort, maxMoq, page }: B2bProductQuery) {
  const contains = { contains: q, mode: 'insensitive' as const }
  const rows = await db.b2bProduct.findMany({
    where: {
      ...shownProduct,
      categoryId: category,
      supplierId: supplier,
      moq: maxMoq ? { lte: maxMoq } : undefined,
      ...(q ? { OR: [{ name: contains }, { brand: contains }, { category: { name: contains } }, { supplier: { name: contains } }] } : {}),
    },
    include: productInclude,
    orderBy: orders[sort],
    skip: page * B2B_PAGE_SIZE,
    take: B2B_PAGE_SIZE + 1,
  })
  return { products: rows.slice(0, B2B_PAGE_SIZE).map(toProduct), hasMore: rows.length > B2B_PAGE_SIZE }
}

export async function product(id: string) {
  const row = await db.b2bProduct.findFirst({ where: { ...shownProduct, id }, include: productInclude })
  if (!row) throw ApiError.notFound('Product')
  return toProduct(row)
}

export const supplierInclude = { _count: { select: { products: { where: { isActive: true, status: 'approved' } } } } } satisfies Prisma.B2bSupplierInclude
export type SupplierRow = Prisma.B2bSupplierGetPayload<{ include: typeof supplierInclude }>
export function toSupplierCard(row: SupplierRow): B2bSupplierCard {
  const address = b2bAddressSchema.safeParse(row.address)
  return {
    ...smallSupplier(row),
    logo: row.logo,
    state: address.success ? stateName(address.data.stateCode) : '',
    isFeatured: row.isFeatured,
    productCount: row._count.products,
  }
}

export async function suppliers({ q, category }: { q: string; category?: string }, take = 100) {
  const contains = { contains: q, mode: 'insensitive' as const }
  const rows = await db.b2bSupplier.findMany({
    where: {
      ...shownSupplier,
      products: { some: { isActive: true, status: 'approved', categoryId: category, category: { isActive: true } } },
      ...(q ? { OR: [{ name: contains }, { city: contains }] } : {}),
    },
    include: supplierInclude,
    orderBy: [{ isFeatured: 'desc' }, { ratingCount: 'desc' }, { name: 'asc' }],
    take,
  })
  return rows.map(toSupplierCard)
}

export async function supplierPage(id: string): Promise<B2bSupplierPage> {
  const [row, reviews] = await Promise.all([
    db.b2bSupplier.findFirst({ where: { ...shownSupplier, id }, include: supplierInclude }),
    db.b2bOrder.findMany({ where: { supplierId: id, rating: { not: null } }, orderBy: { serial: 'desc' }, take: 20, select: { rating: true, review: true, deliveredAt: true } }),
  ])
  if (!row) throw ApiError.notFound('Supplier')
  return {
    ...toSupplierCard(row),
    about: row.about,
    gstin: row.gstin,
    since: row.createdAt.toISOString(),
    reviews: reviews.map(({ rating, review, deliveredAt }) => ({ rating: rating ?? 0, review, createdAt: (deliveredAt ?? row.createdAt).toISOString() })),
  }
}

export async function home(): Promise<B2bHome> {
  const newest = { ...shownProduct, isFeatured: false }
  const [{ sections, texts }, shownBanners, shownCategories, featured, fresh, verified] = await Promise.all([
    getSettings(),
    banners(true),
    categories(true),
    db.b2bProduct.findMany({ where: { ...shownProduct, isFeatured: true }, include: productInclude, orderBy: { updatedAt: 'desc' }, take: 10 }),
    db.b2bProduct.findMany({ where: newest, include: productInclude, orderBy: orders.newest, take: 12 }),
    suppliers({ q: '' }, 10),
  ])
  return {
    texts,
    sections: sections.filter(({ isShown }) => isShown),
    banners: shownBanners,
    categories: shownCategories,
    featured: featured.map(toProduct),
    newest: fresh.map(toProduct),
    suppliers: verified,
  }
}

/* ---------- Categories and banners ---------- */

export async function categories(onlyShown = false): Promise<B2bCategory[]> {
  const rows = await db.b2bCategory.findMany({
    where: onlyShown ? { isActive: true } : {},
    orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    include: { _count: { select: { products: onlyShown ? { where: { isActive: true, status: 'approved', supplier: shownSupplier } } : true } } },
  })
  return rows.map(({ _count, ...row }) => ({ ...row, productCount: _count.products }))
}

export async function saveCategory(staffId: string, input: B2bCategoryInput, id?: string) {
  const row = await unique(() => (id ? db.b2bCategory.update({ where: { id }, data: input }) : db.b2bCategory.create({ data: input })))
  await recordAudit(staffId, 'b2b.category.save', 'b2b_categories', row.id, input)
  return { id: row.id }
}

/** Adds the categories of the brief that are not there yet. */
export async function addStartCategories(staffId: string) {
  await db.b2bCategory.createMany({ data: b2bStartCategories.map((name, i) => ({ name, sortOrder: i + 1 })), skipDuplicates: true })
  await recordAudit(staffId, 'b2b.category.start', 'b2b_categories')
  return categories()
}

export const banners = (onlyShown = false) =>
  db.b2bBanner.findMany({ where: onlyShown ? { isActive: true } : {}, orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }] })

export async function saveBanner(staffId: string, input: B2bBannerInput, id?: string) {
  const row = await unique(() => (id ? db.b2bBanner.update({ where: { id }, data: input }) : db.b2bBanner.create({ data: input })))
  await recordAudit(staffId, 'b2b.banner.save', 'b2b_banners', row.id, input)
  return { id: row.id }
}

export async function removeBanner(staffId: string, id: string) {
  const { count } = await db.b2bBanner.deleteMany({ where: { id } })
  if (!count) throw ApiError.notFound('Banner')
  await recordAudit(staffId, 'b2b.banner.remove', 'b2b_banners', id)
}
