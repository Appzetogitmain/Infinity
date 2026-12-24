import type { AddonInput, ItemInput } from '@contracts/food'
import type { ItemMarks } from '@contracts/food/menu-admin'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import { Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { shelfPrice, sizesProblem } from './menu.rules'
import * as menu from './menu.service'
import { checkShelfPrice } from './store99.service'

/**
 * What an admin does on the menu of a restaurant. It works at once: the admin's own word needs no approval.
 * The same checks as for the owner are used, from menu.service.
 */

const answerFirst = (what: string) =>
  ApiError.conflict(`The restaurant's own change to this ${what} is waiting. Approve or reject it first.`, 'CHANGE_WAITING')

async function checkRestaurant(id: string) {
  if (!(await db.foodRestaurant.count({ where: { id } }))) throw ApiError.validation({ restaurantId: 'Choose a restaurant.' })
}

async function findItem(id: string) {
  const item = await db.foodItem.findFirst({ where: { id, isDeleted: false }, include: { variants: true } })
  if (!item) throw ApiError.notFound('Item')
  return item
}

async function findAddon(id: string) {
  const addon = await db.foodAddon.findFirst({ where: { id, isDeleted: false } })
  if (!addon) throw ApiError.notFound('Add-on')
  return addon
}

/* ---------- Dishes ---------- */

async function checkItem(restaurantId: string, input: ItemInput, marks: ItemMarks) {
  const problem = sizesProblem(input.variants)
  if (problem) throw ApiError.validation({ variants: problem })
  if (marks.brandId && !(await db.foodBrand.count({ where: { id: marks.brandId } }))) throw ApiError.validation({ brandId: 'Choose a brand from the list.' })
  await menu.checkLinks(restaurantId, input)
}

export async function createItem(restaurantId: string, staffId: string, input: ItemInput, marks: ItemMarks) {
  await checkRestaurant(restaurantId)
  await checkItem(restaurantId, input, marks)
  if (marks.inStore99) await checkShelfPrice(input)
  const { id } = await db.foodItem.create({ data: { restaurantId, ...menu.itemData(input), ...marks, approvalStatus: 'approved' } })
  await recordAudit(staffId, 'food.item.create', 'food_item', id, { restaurantId, ...input, ...marks })
  return menu.getItem(id)
}

/** Changes the live dish. A new or refused one keeps waiting for its answer in Food Approvals. */
export async function updateItem(id: string, staffId: string, input: ItemInput, marks: ItemMarks) {
  const before = await findItem(id)
  await checkItem(before.restaurantId, input, marks)
  // One that is on the shelf already may stay there: only its price going up is judged.
  if (marks.inStore99 && (!before.inStore99 || shelfPrice(input) > shelfPrice(before))) await checkShelfPrice(input)
  await db.$transaction(async (tx) => {
    // Locks the row, so an owner's change that is saved at the same moment is not lost.
    const { count } = await tx.foodItem.updateMany({
      where: { id, isDeleted: false, pendingEdit: { equals: Prisma.DbNull } },
      data: { isDeleted: false },
    })
    if (!count) throw answerFirst('dish')
    await menu.applyItem(tx, id, input, marks)
  })
  await recordAudit(staffId, 'food.item.update', 'food_item', id, { ...input, ...marks })
  return menu.getItem(id)
}

export async function setItemAvailable(id: string, staffId: string, isAvailable: boolean) {
  const { restaurantId } = await findItem(id)
  const item = await menu.setItemAvailable(restaurantId, id, isAvailable)
  await recordAudit(staffId, 'food.item.available', 'food_item', id, { isAvailable })
  return item
}

export async function removeItem(id: string, staffId: string) {
  const { restaurantId, name } = await findItem(id)
  await menu.removeItem(restaurantId, id)
  await recordAudit(staffId, 'food.item.delete', 'food_item', id, { name, restaurantId })
}

/* ---------- Add-ons ---------- */

async function checkAddonName(restaurantId: string, name: string, id?: string) {
  const same = await db.foodAddon.count({
    where: { restaurantId, isDeleted: false, name: { equals: name, mode: 'insensitive' }, ...(id ? { id: { not: id } } : {}) },
  })
  if (same) throw ApiError.validation({ name: 'This restaurant already has an add-on with this name.' })
}

export async function createAddon(restaurantId: string, staffId: string, input: AddonInput) {
  await checkRestaurant(restaurantId)
  await checkAddonName(restaurantId, input.name)
  const { id } = await db.foodAddon.create({ data: { restaurantId, ...input, approvalStatus: 'approved' } })
  await recordAudit(staffId, 'food.addon.create', 'food_addon', id, { restaurantId, ...input })
  return menu.getAddon(id)
}

export async function updateAddon(id: string, staffId: string, input: AddonInput & { isAvailable: boolean }) {
  const before = await findAddon(id)
  await checkAddonName(before.restaurantId, input.name, id)
  const { count } = await db.foodAddon.updateMany({
    where: { id, isDeleted: false, pendingEdit: { equals: Prisma.DbNull } },
    data: input,
  })
  if (!count) throw answerFirst('add-on')
  await recordAudit(staffId, 'food.addon.update', 'food_addon', id, input)
  return menu.getAddon(id)
}

export async function removeAddon(id: string, staffId: string) {
  const { restaurantId, name } = await findAddon(id)
  await menu.removeAddon(restaurantId, id)
  await recordAudit(staffId, 'food.addon.delete', 'food_addon', id, { name, restaurantId })
}

/* ---------- Approvals ---------- */

/** Approves every dish, add-on and change that waits, of all restaurants or of one. Each has its own line in the audit log. */
export async function approveAll(staffId: string, restaurantId?: string) {
  const where = { isDeleted: false, ...menu.waiting, ...(restaurantId ? { restaurantId } : {}) }
  const [items, addons] = await Promise.all([
    db.foodItem.findMany({ where, select: { id: true } }),
    db.foodAddon.findMany({ where, select: { id: true } }),
  ])
  let approved = 0
  const approve = async (answer: () => Promise<unknown>) => {
    try {
      await answer()
      approved++
    } catch (error) {
      // Someone else answered it, or the owner removed it, since the list was read.
      if (!(error instanceof ApiError && ['NOTHING_WAITING', 'NOT_FOUND'].includes(error.code))) throw error
    }
  }
  for (const { id } of items) await approve(() => menu.decideItem(id, staffId, { decision: 'approve' }))
  for (const { id } of addons) await approve(() => menu.decideAddon(id, staffId, { decision: 'approve' }))
  return { approved }
}
