import type { z } from 'zod'
import {
  accessoryCategories, foodCategories, type browseProductsSchema, type OfferDto, type ProductCard, type ProductCategory, type ProductPage, type QuoteShop, type ShopQuote,
} from '@contracts/pet-care/shop'
import { db } from '@/config/database'
import type { Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { addDays, dayOf, today } from './days'
import { ratingOf } from './discover.service'
import * as pets from './pets.service'
import { visible } from './providers.service'
import { getSettings } from './settings.service'
import { noteDto, validNote } from './shop.notes'
import { productDto, productParts, variantDto } from './shop.products'
import { deliveryFor, isFor, perKg, suggestSize, warningsFor, type PetFacts } from './shop.rules'
import { availableOf, openBatches } from './shop.stock'

/** What a customer finds in the shop for one pet, and what a basket costs. */

/** Sellers that take orders now. */
export const selling = () => ({ ...visible(), works: { has: 'shop' }, isAccepting: true })
const DAYS = 4

const sellerParts = { batches: true, provider: { include: { shopTerms: true } } } satisfies Prisma.PetShopOfferInclude
type SellerRow = Prisma.PetShopOfferGetPayload<{ include: typeof sellerParts }>
type Sold = { category: string; netGrams: number | null; minDaysLeft: number }

export async function petFacts(customerId: string, petId: string): Promise<PetFacts> {
  const pet = await pets.get(customerId, petId)
  const allergies = (await pets.healthOf(petId)).filter(({ kind }) => kind === 'allergy').map(({ title, note }) => `${title} ${note}`)
  const { name, species, size, birthDate, neckMm, lengthCm, weightGrams } = pet
  return { name, species, size, birthDate, neckMm, lengthCm, weightGrams, allergies: allergies.join(' . ') }
}

function offerDto(row: SellerRow, { category, netGrams, minDaysLeft }: Sold): OfferDto {
  const { provider, pricePaise } = row
  const batches = openBatches(row.batches, category, minDaysLeft)
  const deliveryPaise = deliveryFor(provider.shopTerms, pricePaise)
  return {
    id: row.id, seller: { id: provider.id, name: provider.name, city: provider.city, rating: ratingOf(provider), ratingCount: provider.ratingCount },
    pricePaise, deliveryPaise, totalPaise: pricePaise + deliveryPaise, deliveryDays: provider.shopTerms?.deliveryDays ?? DAYS,
    perKgPaise: perKg(pricePaise, netGrams), expiresOn: dayOf(batches[0]?.expiresOn ?? null), available: availableOf(batches),
  }
}
const cheapestFirst = (a: OfferDto, b: OfferDto) => a.totalPaise - b.totalPaise || a.deliveryDays - b.deliveryDays

const soldParts = () => ({ variants: { orderBy: { position: 'asc' }, include: { offers: { where: { isActive: true, provider: selling() }, include: sellerParts } } } }) satisfies Prisma.PetProductInclude
type SoldProduct = Prisma.PetProductGetPayload<{ include: ReturnType<typeof soldParts> }>
/** The sellers of each variant that have it now. */
const offersOf = ({ category, variants }: SoldProduct, minDaysLeft: number) =>
  variants.map((variant) => ({
    variantId: variant.id,
    offers: variant.offers.map((row) => offerDto(row, { category, netGrams: variant.netGrams, minDaysLeft })).filter(({ available }) => available > 0).sort(cheapestFirst),
  }))

export async function browse(customerId: string, { petId, kind, category, search, sort }: z.infer<typeof browseProductsSchema>): Promise<ProductCard[]> {
  const [pet, { shop }] = await Promise.all([petId ? petFacts(customerId, petId) : null, getSettings()])
  const kinds = { food: [...foodCategories], accessory: [...accessoryCategories] }
  const named = { contains: search, mode: 'insensitive' as const }
  const rows = await db.petProduct.findMany({
    where: {
      status: 'approved', ...(pet ? { species: { has: pet.species } } : {}),
      AND: [...(kind ? [{ category: { in: kinds[kind] } }] : []), ...(category ? [{ category }] : []), ...(search ? [{ OR: [{ name: named }, { brand: named }] }] : [])],
    },
    include: soldParts(), orderBy: { createdAt: 'desc' }, take: 500,
  })
  const day = today()
  const cards = rows.filter((row) => !pet || isFor(row, pet, day)).flatMap((row): ProductCard[] => {
    const offers = offersOf(row, shop.minDaysLeft).flatMap((one) => one.offers)
    const first = [...offers].sort((a, b) => a.pricePaise - b.pricePaise)[0]
    if (!first) return []
    const kilos = offers.flatMap(({ perKgPaise }) => perKgPaise ?? [])
    return [{
      id: row.id, kind: productDto(row).kind, category: row.category as ProductCategory, name: row.name, brand: row.brand, image: row.images[0] ?? '',
      fromPaise: first.pricePaise, perKgPaise: kilos.length ? Math.min(...kilos) : null, sellers: new Set(offers.map(({ seller }) => seller.id)).size,
      warnings: warningsFor(row, row.variants.map(variantDto), pet, first.expiresOn, addDays(day, shop.soonDays)),
    }]
  })
  const by = {
    price: (a: ProductCard, b: ProductCard) => a.fromPaise - b.fromPaise,
    per_kg: (a: ProductCard, b: ProductCard) => (a.perKgPaise ?? Infinity) - (b.perKgPaise ?? Infinity) || 0,
    name: (a: ProductCard, b: ProductCard) => a.name.localeCompare(b.name),
  }[sort]
  return cards.sort((a, b) => by(a, b) || a.name.localeCompare(b.name))
}

export async function productPage(customerId: string, id: string, petId?: string): Promise<ProductPage> {
  const [pet, { shop }, row, note] = await Promise.all([
    petId ? petFacts(customerId, petId) : null, getSettings(), db.petProduct.findFirst({ where: { id, status: 'approved' }, include: soldParts() }), petId ? validNote(petId) : null,
  ])
  if (!row) throw ApiError.notFound('Product')
  const offers = offersOf(row, shop.minDaysLeft)
  const soonBefore = addDays(today(), shop.soonDays)
  const sizes = row.variants.map((one) => ({ ...variantDto(one), isThere: offers.some(({ variantId, offers }) => variantId === one.id && offers.length > 0) }))
  const needsVetNote = row.category === 'prescription'
  return {
    product: productDto(row), offers, soonBefore, needsVetNote, vetNote: needsVetNote && note ? noteDto(note) : null,
    warnings: warningsFor(row, sizes, pet, null, soonBefore),
    ...(pet ? suggestSize(row.category as ProductCategory, sizes, pet) : { suggestion: null, missing: null }),
  }
}

/* ---------- A basket ---------- */

const basketParts = { ...sellerParts, variant: { include: { product: { include: productParts } } } } satisfies Prisma.PetShopOfferInclude
type BasketRow = Prisma.PetShopOfferGetPayload<{ include: typeof basketParts }>
export type Basket = { quote: ShopQuote; rows: { row: BasketRow; quantity: number }[]; pet: PetFacts }

/** The price of a basket. All of it comes from one seller. Where too little is left, another seller of the same variant is named, and the owner decides. */
export async function basketOf(customerId: string, { petId, items }: QuoteShop): Promise<Basket> {
  const [pet, { shop }, note] = await Promise.all([petFacts(customerId, petId), getSettings(), validNote(petId)])
  const found = await db.petShopOffer.findMany({ where: { id: { in: items.map(({ offerId }) => offerId) } }, include: basketParts })
  const rows = items.map(({ offerId, quantity }) => {
    const row = found.find(({ id }) => id === offerId)
    if (!row || row.variant.product.status !== 'approved') throw ApiError.notFound('Product')
    return { row, quantity }
  })
  const { provider } = rows[0]!.row
  if (rows.some(({ row }) => row.providerId !== provider.id)) throw ApiError.validation({ items: 'One order has one seller. Order from the other seller on its own.' })
  const [isOpen, others] = await Promise.all([
    db.petProvider.count({ where: { AND: [{ id: provider.id }, selling()] } }),
    db.petShopOffer.findMany({ where: { variantId: { in: rows.map(({ row }) => row.variantId) }, providerId: { not: provider.id }, isActive: true, provider: selling() }, include: sellerParts }),
  ])
  const soonDay = addDays(today(), shop.soonDays)
  const lines = rows.map(({ row, quantity }): ShopQuote['lines'][number] => {
    const { variant } = row
    const { product } = variant
    const sold = { category: product.category, netGrams: variant.netGrams, minDaysLeft: shop.minDaysLeft }
    const own = offerDto(row, sold)
    const available = isOpen && row.isActive ? own.available : 0
    const forAll = (one: OfferDto) => {
      const itemsPaise = one.pricePaise * quantity
      return itemsPaise + deliveryFor(others.find(({ id }) => id === one.id)!.provider.shopTerms, itemsPaise)
    }
    const enough = available >= quantity ? [] : others.filter(({ variantId }) => variantId === variant.id).map((one) => offerDto(one, sold)).filter((one) => one.available >= quantity)
    return {
      offerId: row.id, productId: product.id, variantId: variant.id, name: product.name, variant: variant.name, image: variant.image || (product.images[0] ?? ''), quantity, pricePaise: row.pricePaise,
      available, other: enough.sort((a, b) => forAll(a) - forAll(b))[0] ?? null, warnings: warningsFor(product, [variantDto(variant)], pet, own.expiresOn, soonDay),
    }
  })
  const itemsPaise = lines.reduce((sum, { pricePaise, quantity }) => sum + pricePaise * quantity, 0)
  const deliveryPaise = deliveryFor(provider.shopTerms, itemsPaise)
  const needsVetNote = rows.some(({ row }) => row.variant.product.category === 'prescription')
  const vetNote = needsVetNote && note ? noteDto(note) : null
  return {
    pet, rows,
    quote: {
      seller: { id: provider.id, name: provider.name, deliveryDays: provider.shopTerms?.deliveryDays ?? DAYS }, lines, itemsPaise, deliveryPaise, totalPaise: itemsPaise + deliveryPaise,
      needsVetNote, vetNote, canOrder: lines.every(({ available, quantity }) => available >= quantity) && (!needsVetNote || vetNote !== null),
    },
  }
}
export const quote = async (customerId: string, input: QuoteShop) => (await basketOf(customerId, input)).quote
