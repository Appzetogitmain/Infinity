import type { z } from 'zod'
import type { Decision } from '@contracts/accounts'
import {
  addonInputSchema,
  itemInputSchema,
  type AddonInput,
  type categoryInputSchema,
  type ItemDto,
  type ItemFlags,
  type ItemInput,
  type MenuDto,
  type MenuItemDto,
} from '@contracts/food'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import { Prisma, type FoodAddon, type FoodCategory } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { isServedNow } from './hours'
import { toRestaurantDto } from './restaurants.service'

/**
 * New items and add-ons wait for an admin. A change to an approved one waits in `pendingEdit`
 * and customers keep seeing and paying the approved version until then.
 */
const itemParts = {
  variants: { orderBy: { sortOrder: 'asc' } },
  addons: true,
  restaurant: { select: { name: true } },
  brand: { select: { name: true } },
} satisfies Prisma.FoodItemInclude
type ItemRow = Prisma.FoodItemGetPayload<{ include: typeof itemParts }>

type Approval = ItemDto['approvalStatus']

const toItemDto = (row: ItemRow): ItemDto => ({
  id: row.id,
  restaurantId: row.restaurantId,
  restaurantName: row.restaurant.name,
  categoryId: row.categoryId,
  name: row.name,
  description: row.description,
  image: row.image,
  pricePaise: row.pricePaise,
  mrpPaise: row.mrpPaise,
  priceIncludesGst: row.priceIncludesGst,
  foodType: row.foodType as ItemDto['foodType'],
  dietaryTags: row.dietaryTags,
  minQuantity: row.minQuantity,
  maxQuantity: row.maxQuantity,
  packagingPaise: row.packagingPaise,
  packagingUnits: row.packagingUnits,
  availableDays: row.availableDays,
  mealTimes: row.mealTimes,
  isAvailable: row.isAvailable,
  isFreeDelivery: row.isFreeDelivery,
  isRecommended: row.isRecommended,
  inStore99: row.inStore99,
  brandId: row.brandId,
  brandName: row.brand?.name ?? '',
  variants: row.variants.map(({ id, name, pricePaise, minQuantity, maxQuantity }) => ({
    id,
    name,
    pricePaise,
    minQuantity,
    maxQuantity,
  })),
  addonIds: row.addons.map((a) => a.addonId),
  approvalStatus: row.approvalStatus as Approval,
  rejectionReason: row.rejectionReason,
  pendingEdit: row.pendingEdit ? itemInputSchema.parse(row.pendingEdit) : null,
})

const toAddonDto = (row: FoodAddon) => ({
  id: row.id,
  name: row.name,
  pricePaise: row.pricePaise,
  isAvailable: row.isAvailable,
  approvalStatus: row.approvalStatus as Approval,
  rejectionReason: row.rejectionReason,
  pendingEdit: row.pendingEdit ? addonInputSchema.parse(row.pendingEdit) : null,
})

const toCategoryDto = ({ id, restaurantId, name, image, isActive, sortOrder }: FoodCategory) => ({
  id,
  restaurantId,
  name,
  image,
  isActive,
  sortOrder,
})

const getItem = async (id: string) =>
  toItemDto(await db.foodItem.findUniqueOrThrow({ where: { id }, include: itemParts }))

/* ---------- Customer ---------- */

/** What a customer may see and buy, and the parts needed to show it. */
export const onSale = { approvalStatus: 'approved', isDeleted: false, category: { isActive: true } } satisfies Prisma.FoodItemWhereInput
export const menuParts = {
  variants: itemParts.variants,
  category: true,
  addons: { include: { addon: true } },
} satisfies Prisma.FoodItemInclude
type MenuRow = Prisma.FoodItemGetPayload<{ include: typeof menuParts }>

export const toMenuItem = (item: MenuRow): MenuItemDto => ({
  id: item.id,
  name: item.name,
  description: item.description,
  image: item.image,
  pricePaise: item.pricePaise,
  // A dish with sizes is sold at the price of the size, so it shows no discount of its own.
  mrpPaise: item.variants.length === 0 && item.mrpPaise > item.pricePaise ? item.mrpPaise : 0,
  foodType: item.foodType as ItemDto['foodType'],
  dietaryTags: item.dietaryTags,
  minQuantity: item.minQuantity,
  maxQuantity: item.maxQuantity,
  isAvailable: item.isAvailable && isServedNow(item),
  isFreeDelivery: item.isFreeDelivery,
  isRecommended: item.isRecommended,
  inStore99: item.inStore99,
  variants: item.variants.map(({ id, name, pricePaise, minQuantity, maxQuantity }) => ({ id, name, pricePaise, minQuantity, maxQuantity })),
  addons: item.addons
    .map(({ addon }) => addon)
    .filter((addon) => addon.approvalStatus === 'approved' && addon.isAvailable && !addon.isDeleted)
    .map(({ id, name, pricePaise }) => ({ id, name, pricePaise })),
})

export async function customerMenu(restaurantId: string): Promise<MenuDto> {
  const restaurant = await db.foodRestaurant.findFirst({ where: { id: restaurantId, status: 'approved', isActive: true } })
  if (!restaurant) throw ApiError.notFound('Restaurant')
  const items = await db.foodItem.findMany({ where: { restaurantId, ...onSale }, include: menuParts, orderBy: { name: 'asc' } })
  const categories = new Map<string, MenuDto['categories'][number] & { sortOrder: number }>()
  for (const item of items) {
    const { id, name, image, sortOrder } = item.category
    if (!categories.has(id)) categories.set(id, { id, name, image, sortOrder, items: [] })
    categories.get(id)!.items.push(toMenuItem(item))
  }
  return {
    restaurant: toRestaurantDto(restaurant),
    categories: [...categories.values()]
      .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name))
      .map(({ id, name, image, items }) => ({ id, name, image, items })),
  }
}

/* ---------- Owner. The routes have already checked that the restaurant is theirs. ---------- */

export async function ownerMenu(restaurantId: string) {
  const [categories, items, addons] = await Promise.all([
    db.foodCategory.findMany({
      where: { OR: [{ restaurantId }, { restaurantId: null, isActive: true }] },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    }),
    db.foodItem.findMany({ where: { restaurantId, isDeleted: false }, include: itemParts, orderBy: { name: 'asc' } }),
    db.foodAddon.findMany({ where: { restaurantId, isDeleted: false }, orderBy: { name: 'asc' } }),
  ])
  return { categories: categories.map(toCategoryDto), items: items.map(toItemDto), addons: addons.map(toAddonDto) }
}

/** An item can only use categories and add-ons its restaurant may use. */
async function checkLinks(restaurantId: string, { categoryId, addonIds }: ItemInput) {
  const ids = [...new Set(addonIds)]
  const [category, addons] = await Promise.all([
    db.foodCategory.count({ where: { id: categoryId, OR: [{ restaurantId }, { restaurantId: null }] } }),
    db.foodAddon.count({ where: { id: { in: ids }, restaurantId, isDeleted: false } }),
  ])
  if (!category) throw ApiError.validation({ categoryId: 'Choose a category of this restaurant.' })
  if (addons !== ids.length) throw ApiError.validation({ addonIds: 'Choose add-ons of this restaurant.' })
}

const itemData = ({ variants, addonIds, ...fields }: ItemInput) => ({
  ...fields,
  variants: { create: variants.map((variant, sortOrder) => ({ ...variant, sortOrder })) },
  addons: { create: [...new Set(addonIds)].map((addonId) => ({ addonId })) },
})

/** Replaces the live version, with its sizes and add-ons. */
const applyItem = (tx: Prisma.TransactionClient, id: string, input: ItemInput, extra: Prisma.FoodItemUncheckedUpdateInput) => {
  const { variants, addons, ...fields } = itemData(input)
  return tx.foodItem.update({
    where: { id },
    data: {
      ...fields,
      ...extra,
      pendingEdit: Prisma.DbNull,
      variants: { deleteMany: {}, ...variants },
      addons: { deleteMany: {}, ...addons },
    },
  })
}

export async function createItem(restaurantId: string, input: ItemInput) {
  await checkLinks(restaurantId, input)
  const { id } = await db.foodItem.create({ data: { restaurantId, ...itemData(input) } })
  return getItem(id)
}

export async function updateItem(restaurantId: string, id: string, input: ItemInput) {
  await checkLinks(restaurantId, input)
  await db.$transaction(async (tx) => {
    const item = await tx.foodItem.findFirst({ where: { id, restaurantId, isDeleted: false } })
    if (!item) throw ApiError.notFound('Item')
    if (item.approvalStatus === 'approved') {
      await tx.foodItem.update({ where: { id }, data: { pendingEdit: input, rejectionReason: '' } })
    } else {
      await applyItem(tx, id, input, { approvalStatus: 'pending', rejectionReason: '' })
    }
  })
  return getItem(id)
}

/** In or out of stock. It works at once: nobody has to approve it. */
export async function setItemAvailable(restaurantId: string, id: string, isAvailable: boolean) {
  const { count } = await db.foodItem.updateMany({ where: { id, restaurantId, isDeleted: false }, data: { isAvailable } })
  if (!count) throw ApiError.notFound('Item')
  return getItem(id)
}

export async function removeItem(restaurantId: string, id: string) {
  const { count } = await db.foodItem.updateMany({ where: { id, restaurantId, isDeleted: false }, data: { isDeleted: true } })
  if (!count) throw ApiError.notFound('Item')
}

export const createAddon = async (restaurantId: string, input: AddonInput) =>
  toAddonDto(await db.foodAddon.create({ data: { restaurantId, ...input } }))

async function changeAddon(restaurantId: string, id: string, data: (row: FoodAddon) => Prisma.FoodAddonUpdateInput) {
  return db.$transaction(async (tx) => {
    const row = await tx.foodAddon.findFirst({ where: { id, restaurantId, isDeleted: false } })
    if (!row) throw ApiError.notFound('Add-on')
    return toAddonDto(await tx.foodAddon.update({ where: { id }, data: data(row) }))
  })
}

export const updateAddon = (restaurantId: string, id: string, input: AddonInput) =>
  changeAddon(restaurantId, id, (row) =>
    row.approvalStatus === 'approved'
      ? { pendingEdit: input, rejectionReason: '' }
      : { ...input, approvalStatus: 'pending', rejectionReason: '' }
  )
export const setAddonAvailable = (restaurantId: string, id: string, isAvailable: boolean) =>
  changeAddon(restaurantId, id, () => ({ isAvailable }))
export const removeAddon = (restaurantId: string, id: string) => changeAddon(restaurantId, id, () => ({ isDeleted: true }))

/* ---------- Categories: shared ones (null) belong to the admin ---------- */

type CategoryInput = z.infer<typeof categoryInputSchema>

export const listSharedCategories = async () =>
  (
    await db.foodCategory.findMany({ where: { restaurantId: null }, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] })
  ).map(toCategoryDto)

/** The categories customers choose from on the first food page. Empty ones are left out. */
export const browseCategories = async () =>
  (
    await db.foodCategory.findMany({
      where: {
        restaurantId: null,
        isActive: true,
        items: { some: { approvalStatus: 'approved', isDeleted: false, restaurant: { status: 'approved', isActive: true } } },
      },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    })
  ).map(toCategoryDto)

export const createCategory = async (restaurantId: string | null, input: CategoryInput) =>
  toCategoryDto(await db.foodCategory.create({ data: { restaurantId, ...input } }))

export async function updateCategory(restaurantId: string | null, id: string, input: CategoryInput) {
  const { count } = await db.foodCategory.updateMany({ where: { id, restaurantId }, data: input })
  if (!count) throw ApiError.notFound('Category')
  return toCategoryDto(await db.foodCategory.findUniqueOrThrow({ where: { id } }))
}

/* ---------- Admin ---------- */

/** "waiting" is everything an admin has to answer: new ones and changes to approved ones. */
const waiting = { OR: [{ approvalStatus: 'pending' }, { pendingEdit: { not: Prisma.DbNull } }] }

export const listItems = async (onlyWaiting: boolean) =>
  (
    await db.foodItem.findMany({
      where: { isDeleted: false, ...(onlyWaiting ? waiting : {}) },
      include: itemParts,
      orderBy: { updatedAt: 'desc' },
      take: 500,
    })
  ).map(toItemDto)

export const listAddons = async (onlyWaiting: boolean) =>
  (
    await db.foodAddon.findMany({
      where: { isDeleted: false, ...(onlyWaiting ? waiting : {}) },
      orderBy: { updatedAt: 'desc' },
      take: 500,
    })
  ).map(toAddonDto)

const nothingWaiting = () => ApiError.conflict('Nothing is waiting for approval here.', 'NOTHING_WAITING')
const refused = (isNew: boolean, reason: string) => ({
  ...(isNew ? { approvalStatus: 'rejected' } : { pendingEdit: Prisma.DbNull }),
  rejectionReason: reason,
})

export async function decideItem(id: string, staffId: string, answer: Decision) {
  await db.$transaction(async (tx) => {
    const item = await tx.foodItem.findFirst({ where: { id, isDeleted: false } })
    if (!item) throw ApiError.notFound('Item')
    const isNew = item.approvalStatus === 'pending'
    if (!isNew && !item.pendingEdit) throw nothingWaiting()
    if (answer.decision === 'reject') {
      await tx.foodItem.update({ where: { id }, data: refused(isNew, answer.reason) })
    } else if (isNew) {
      await tx.foodItem.update({ where: { id }, data: { approvalStatus: 'approved', rejectionReason: '' } })
    } else {
      await applyItem(tx, id, itemInputSchema.parse(item.pendingEdit), { rejectionReason: '' })
    }
  })
  await recordAudit(staffId, `food.item.${answer.decision}`, 'food_item', id)
  return getItem(id)
}

export async function decideAddon(id: string, staffId: string, answer: Decision) {
  const addon = await db.$transaction(async (tx) => {
    const row = await tx.foodAddon.findFirst({ where: { id, isDeleted: false } })
    if (!row) throw ApiError.notFound('Add-on')
    const isNew = row.approvalStatus === 'pending'
    if (!isNew && !row.pendingEdit) throw nothingWaiting()
    const approved = {
      ...(row.pendingEdit ? addonInputSchema.parse(row.pendingEdit) : {}),
      approvalStatus: 'approved',
      rejectionReason: '',
      pendingEdit: Prisma.DbNull,
    }
    return tx.foodAddon.update({
      where: { id },
      data: answer.decision === 'approve' ? approved : refused(isNew, answer.reason),
    })
  })
  await recordAudit(staffId, `food.addon.${answer.decision}`, 'food_addon', id)
  return toAddonDto(addon)
}

export async function setFreeDelivery(id: string, staffId: string, isFreeDelivery: boolean) {
  const { count } = await db.foodItem.updateMany({ where: { id, isDeleted: false }, data: { isFreeDelivery } })
  if (!count) throw ApiError.notFound('Item')
  await recordAudit(staffId, 'food.item.free_delivery', 'food_item', id, { isFreeDelivery })
  return getItem(id)
}

/** "Recommended" and the 99 Store mark. Only an admin sets them, and they work at once. */
export async function setItemFlags(id: string, staffId: string, flags: ItemFlags) {
  const { count } = await db.foodItem.updateMany({ where: { id, isDeleted: false }, data: flags })
  if (!count) throw ApiError.notFound('Item')
  await recordAudit(staffId, 'food.item.flags', 'food_item', id, flags)
  return getItem(id)
}

/** Puts a dish under a brand, or under none. */
export async function setItemBrand(id: string, staffId: string, brandId: string | null) {
  if (brandId && !(await db.foodBrand.count({ where: { id: brandId } }))) throw ApiError.notFound('Brand')
  const { count } = await db.foodItem.updateMany({ where: { id, isDeleted: false }, data: { brandId } })
  if (!count) throw ApiError.notFound('Item')
  await recordAudit(staffId, 'food.item.brand', 'food_item', id, { brandId })
  return getItem(id)
}
