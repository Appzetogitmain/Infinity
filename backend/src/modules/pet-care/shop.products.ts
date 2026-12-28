import type { Decision } from '@contracts/accounts'
import {
  kindOfCategory, type AdminProduct, type Allergen, type ProductCategory, type ProductDto, type ProductInput, type VariantDto, type VariantInput,
} from '@contracts/pet-care/shop'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import type { PetProductVariant, Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'

/** The shared product record. Sellers put their price on it; only our team changes it. */

const MAX_WAITING = 50
type Tx = Prisma.TransactionClient
export const productParts = { variants: { orderBy: { position: 'asc' } } } satisfies Prisma.PetProductInclude
export type ProductRow = Prisma.PetProductGetPayload<{ include: typeof productParts }>

const range = (min: number | null, max: number | null) => (min !== null && max !== null ? { min, max } : null)
export const variantDto = (row: PetProductVariant): VariantDto => ({
  id: row.id, name: row.name, colour: row.colour, size: row.size, barcode: row.barcode ?? '', image: row.image, netGrams: row.netGrams,
  neckMm: range(row.neckMinMm, row.neckMaxMm), petGrams: range(row.petMinGrams, row.petMaxGrams), lengthCm: range(row.lengthMinCm, row.lengthMaxCm),
})
export const productDto = (row: ProductRow): ProductDto => ({
  id: row.id, kind: kindOfCategory(row.category as ProductCategory), category: row.category as ProductCategory, name: row.name, brand: row.brand, about: row.about, images: row.images,
  species: row.species as ProductDto['species'], sizes: row.sizes as ProductDto['sizes'], stages: row.stages as ProductDto['stages'],
  ingredients: row.ingredients, allergens: row.allergens as Allergen[], material: row.material, chewStrength: row.chewStrength as ProductDto['chewStrength'],
  isWashable: row.isWashable, hasSmallParts: row.hasSmallParts, sizeGuide: row.sizeGuide, safetyNote: row.safetyNote,
  variants: row.variants.map(variantDto), status: row.status as ProductDto['status'], rejectionReason: row.rejectionReason, createdAt: row.createdAt.toISOString(),
})

/* ---------- Saving ---------- */

/** Keeps only what this kind of product has, so a food never says how strongly it can be chewed. */
function toRow(product: ProductInput) {
  // The variants are rows of their own.
  const input = { ...product, variants: undefined }
  return kindOfCategory(input.category) === 'food'
    ? { ...input, material: '', chewStrength: '', isWashable: false, hasSmallParts: false, sizeGuide: '' }
    : { ...input, ingredients: '', allergens: [], chewStrength: input.category === 'toy' ? input.chewStrength : '' }
}
const variantRow = (category: ProductCategory, one: VariantInput, position: number) => ({
  position, name: one.name, colour: one.colour, size: one.size, barcode: one.barcode || null, image: one.image,
  netGrams: kindOfCategory(category) === 'food' ? one.netGrams : null,
  neckMinMm: category === 'collar' ? (one.neckMm?.min ?? null) : null, neckMaxMm: category === 'collar' ? (one.neckMm?.max ?? null) : null,
  lengthMinCm: category === 'bed' ? (one.lengthCm?.min ?? null) : null, lengthMaxCm: category === 'bed' ? (one.lengthCm?.max ?? null) : null,
  petMinGrams: one.petGrams?.min ?? null, petMaxGrams: one.petGrams?.max ?? null,
})

const barcodeTaken = (name: string) => ApiError.conflict(`This barcode is already on "${name}". Use that product.`, 'BARCODE_EXISTS')
/** One barcode is one variant. A refused suggestion does not keep it, so a better one can be sent. */
async function checkBarcodes(tx: Tx, variants: VariantInput[], productId: string | null) {
  const codes = variants.map(({ barcode }) => barcode).filter(Boolean)
  if (new Set(codes).size !== codes.length) throw ApiError.validation({ variants: 'Two sizes have the same barcode.' })
  if (!codes.length) return
  for (const row of await tx.petProductVariant.findMany({ where: { barcode: { in: codes } }, include: { product: true } })) {
    if (row.productId === productId) continue
    if (row.product.status !== 'rejected') throw barcodeTaken(`${row.product.brand} ${row.product.name}`)
    await tx.petProductVariant.update({ where: { id: row.id }, data: { barcode: null } })
  }
}
/** Two people sent the same barcode at the same moment. */
async function saving<T>(work: () => Promise<T>) {
  try {
    return await work()
  } catch (error) {
    if ((error as { code?: string }).code === 'P2002') throw barcodeTaken('another product')
    throw error
  }
}

const create = (input: ProductInput, more: { status: string; suggestedById: string | null }) =>
  saving(() =>
    db.$transaction(async (tx) => {
      await checkBarcodes(tx, input.variants, null)
      const { id } = await tx.petProduct.create({ data: { ...toRow(input), ...more } })
      await tx.petProductVariant.createMany({ data: input.variants.map((one, position) => ({ ...variantRow(input.category, one, position), productId: id })) })
      return id
    })
  )
async function read(id: string) {
  const row = await db.petProduct.findUnique({ where: { id }, include: productParts })
  if (!row) throw ApiError.notFound('Product')
  return row
}

/* ---------- A seller ---------- */

/** Products to put a price on: all that are approved, and the own suggestions with the answer of our team. */
export async function catalogue(providerId: string, { search, category }: { search: string; category?: ProductCategory | undefined }) {
  const named = (text: string) => ({ contains: text, mode: 'insensitive' as const })
  const barcode = /^\d{8,14}$/.test(search) ? await db.petProductVariant.findFirst({ where: { barcode: search } }) : null
  const rows = await db.petProduct.findMany({
    where: {
      AND: [
        { OR: [{ status: 'approved' }, { suggestedById: providerId }] },
        ...(category ? [{ category }] : []),
        ...(barcode ? [{ id: barcode.productId }] : search ? [{ OR: [{ name: named(search) }, { brand: named(search) }] }] : []),
      ],
    },
    include: productParts, orderBy: { createdAt: 'desc' }, take: 200,
  })
  return rows.map(productDto)
}

export async function suggest(providerId: string, input: ProductInput) {
  if ((await db.petProduct.count({ where: { suggestedById: providerId, status: 'pending' } })) >= MAX_WAITING) {
    throw ApiError.conflict('Our team is still looking at your other products. Please wait for the answer.', 'TOO_MANY_WAITING')
  }
  return productDto(await read(await create(input, { status: 'pending', suggestedById: providerId })))
}

/* ---------- Our team ---------- */

async function adminDtos(rows: ProductRow[]): Promise<AdminProduct[]> {
  const [offers, sellers] = await Promise.all([
    db.petShopOffer.findMany({ where: { variantId: { in: rows.flatMap(({ variants }) => variants.map(({ id }) => id)) } }, select: { variantId: true } }),
    db.petProvider.findMany({ where: { id: { in: rows.flatMap(({ suggestedById }) => suggestedById ?? []) } }, select: { id: true, name: true } }),
  ])
  const counts = new Map<string, number>()
  for (const { variantId } of offers) counts.set(variantId, (counts.get(variantId) ?? 0) + 1)
  return rows.map((row) => ({
    ...productDto(row), suggestedBy: sellers.find(({ id }) => id === row.suggestedById)?.name ?? '', offers: row.variants.reduce((sum, { id }) => sum + (counts.get(id) ?? 0), 0),
  }))
}
const forAdmin = async (id: string) => (await adminDtos([await read(id)]))[0]!

export const listForAdmin = async (status?: string) =>
  adminDtos(await db.petProduct.findMany({ where: status ? { status } : {}, include: productParts, orderBy: { createdAt: 'desc' }, take: 1000 }))

export async function addForAdmin(staffId: string, input: ProductInput) {
  const id = await create(input, { status: 'approved', suggestedById: null })
  await recordAudit(staffId, 'pet-care.product.add', 'pet_product', id, { name: input.name })
  return forAdmin(id)
}

/** A variant is known by its id, so its sellers stay with it. One that a seller sells cannot be taken away. */
export async function changeForAdmin(staffId: string, id: string, input: ProductInput) {
  await saving(() =>
    db.$transaction(async (tx) => {
      const before = await tx.petProduct.findUnique({ where: { id }, include: productParts })
      if (!before) throw ApiError.notFound('Product')
      const known = before.variants.map((one) => one.id)
      const kept = input.variants.flatMap((one) => one.id ?? [])
      if (kept.some((one) => !known.includes(one)) || new Set(kept).size !== kept.length) throw ApiError.conflict('The sizes were changed meanwhile. Open the product again.', 'CHANGED')
      const offers = await tx.petShopOffer.findMany({ where: { variantId: { in: known } }, select: { variantId: true } })
      const isSold = (variantId: string) => offers.some((offer) => offer.variantId === variantId)
      const gone = known.filter((one) => !kept.includes(one))
      if (gone.some(isSold)) throw ApiError.conflict('A seller sells a size that you took away. Keep it.', 'VARIANT_SOLD')
      if (offers.length && kindOfCategory(input.category) !== kindOfCategory(before.category as ProductCategory)) {
        throw ApiError.conflict('Sellers sell this already, so food stays food and an accessory stays one.', 'KIND_FIXED')
      }
      await checkBarcodes(tx, input.variants, id)
      await tx.petProduct.update({ where: { id }, data: toRow(input) })
      await tx.petProductVariant.deleteMany({ where: { id: { in: gone } } })
      // First without barcodes: two sizes may have swapped theirs.
      await tx.petProductVariant.updateMany({ where: { productId: id }, data: { barcode: null } })
      for (const [position, one] of input.variants.entries()) {
        const data = variantRow(input.category, one, position)
        if (one.id) await tx.petProductVariant.update({ where: { id: one.id }, data })
        else await tx.petProductVariant.create({ data: { ...data, productId: id } })
      }
    })
  )
  await recordAudit(staffId, 'pet-care.product.change', 'pet_product', id, { name: input.name })
  return forAdmin(id)
}

/** Approves a suggestion, or refuses it with a reason the seller reads. Refusing one that was approved takes it out of the shop. */
export async function decide(staffId: string, id: string, answer: Decision) {
  const status = answer.decision === 'approve' ? 'approved' : 'rejected'
  const rejectionReason = answer.decision === 'reject' ? answer.reason : ''
  const { count } = await db.petProduct.updateMany({ where: { id, status: { not: status } }, data: { status, rejectionReason } })
  const product = await forAdmin(id)
  if (!count) throw ApiError.conflict('This was answered already.', 'CHANGED')
  await recordAudit(staffId, `pet-care.product.${answer.decision}`, 'pet_product', id, { reason: rejectionReason })
  return product
}
