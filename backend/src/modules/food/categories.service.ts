import type { z } from 'zod'
import type { Decision } from '@contracts/accounts'
import { categoryEditSchema, categoryInputSchema, type FoodCategoryDto } from '@contracts/food'
import type { AdminCategoryDto, AdminCategoryInput, browseCategoriesSchema, DietScope } from '@contracts/food/categories'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import { Prisma, type FoodCategory } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { needsApproval, shownCategory } from './categories'
import { readSetting, writeSetting } from './saved-settings'
import { check } from './zones.service'

/**
 * Menu categories. One without a restaurant is shared by all of them and belongs to the admin.
 * One that a restaurant makes waits for an admin, who can approve it, reject it or share it with everybody.
 */

type CategoryInput = z.infer<typeof categoryInputSchema>
const entity = 'food_category'
const inOrder = [{ sortOrder: 'asc' }, { name: 'asc' }] satisfies Prisma.FoodCategoryOrderByWithRelationInput[]
const editOf = (row: FoodCategory) => (row.pendingEdit ? categoryEditSchema.parse(row.pendingEdit) : null)

export const toCategoryDto = (row: FoodCategory): FoodCategoryDto => ({
  id: row.id,
  restaurantId: row.restaurantId,
  name: row.name,
  image: row.image,
  isActive: row.isActive,
  sortOrder: row.sortOrder,
  approvalStatus: row.approvalStatus as FoodCategoryDto['approvalStatus'],
  rejectionReason: row.rejectionReason,
  pendingEdit: editOf(row),
})

/* ---------- Customer ---------- */

/** The categories customers choose from on the first food page, also those without a dish. Those of another zone are left out. */
export async function browse({ latitude, longitude }: z.infer<typeof browseCategoriesSchema>) {
  const zone = latitude === undefined || longitude === undefined ? null : (await check({ latitude, longitude })).zone
  const rows = await db.foodCategory.findMany({
    where: {
      restaurantId: null,
      ...shownCategory,
      OR: [{ zoneId: null }, ...(zone ? [{ zoneId: zone.id }] : [])],
    },
    orderBy: inOrder,
  })
  return rows.map(toCategoryDto)
}

/** "All", the first one in the app's row, is not a category. Only its picture is kept; without one the app draws its own icon. */
const ALL = 'category-all'
export const allSchema = categoryInputSchema.pick({ image: true })
export const getAll = async () => allSchema.parse(await readSetting(ALL))
export async function saveAll(value: z.infer<typeof allSchema>, staffId: string) {
  await writeSetting(ALL, value, staffId, 'food.category.all')
  return value
}

/* ---------- Owner. The routes have already checked that the restaurant is theirs. ---------- */

export const createOwn = async (restaurantId: string, input: CategoryInput) =>
  toCategoryDto(await db.foodCategory.create({ data: { ...input, restaurantId, approvalStatus: 'pending' } }))

export function updateOwn(restaurantId: string, id: string, { name, image, isActive, sortOrder }: CategoryInput) {
  return db.$transaction(async (tx) => {
    const row = await tx.foodCategory.findFirst({ where: { id, restaurantId } })
    if (!row) throw ApiError.notFound('Category')
    const shown = { name, image }
    const change: Prisma.FoodCategoryUpdateInput =
      row.approvalStatus !== 'approved'
        ? { ...shown, approvalStatus: 'pending', rejectionReason: '' }
        : needsApproval(row, shown)
          ? { pendingEdit: shown, rejectionReason: '' }
          : {}
    return toCategoryDto(await tx.foodCategory.update({ where: { id }, data: { isActive, sortOrder, ...change } }))
  })
}

/* ---------- Admin ---------- */

const adminParts = {
  restaurant: { select: { name: true } },
  createdBy: { select: { name: true } },
  zone: { select: { name: true } },
  parent: { select: { name: true } },
  _count: { select: { children: true, items: { where: { isDeleted: false } } } },
} satisfies Prisma.FoodCategoryInclude

const toAdminDto = (row: Prisma.FoodCategoryGetPayload<{ include: typeof adminParts }>): AdminCategoryDto => ({
  ...toCategoryDto(row),
  dietScope: row.dietScope as DietScope,
  zoneId: row.zoneId,
  zoneName: row.zone?.name ?? '',
  parentId: row.parentId,
  parentName: row.parent?.name ?? '',
  subCount: row._count.children,
  itemCount: row._count.items,
  createdByName: (row.restaurant ?? row.createdBy)?.name ?? '',
})
const getOne = async (id: string) => toAdminDto(await db.foodCategory.findUniqueOrThrow({ where: { id }, include: adminParts }))

/** Every category: the shared ones first. */
export const list = async () =>
  (
    await db.foodCategory.findMany({
      include: adminParts,
      orderBy: [{ restaurantId: { sort: 'asc', nulls: 'first' } }, ...inOrder],
      take: 1000,
    })
  ).map(toAdminDto)

async function checkPlace(id: string | null, { parentId, zoneId }: AdminCategoryInput) {
  if (zoneId && !(await db.foodZone.count({ where: { id: zoneId } }))) throw ApiError.validation({ zoneId: 'Choose a zone from the list.' })
  if (!parentId) return
  const parent = await db.foodCategory.count({ where: { id: parentId, restaurantId: null, parentId: null, approvalStatus: 'approved' } })
  if (!parent || parentId === id) throw ApiError.validation({ parentId: 'Choose a shared top-level category.' })
  if (id && (await db.foodCategory.count({ where: { parentId: id } }))) {
    throw ApiError.validation({ parentId: 'This category has sub-categories, so it stays at the top level.' })
  }
}

/** A new one is shared and needs no approval. An existing one keeps its owner and its approval. */
export async function save(id: string | null, staffId: string, input: AdminCategoryInput) {
  if (id && !(await db.foodCategory.count({ where: { id } }))) throw ApiError.notFound('Category')
  await checkPlace(id, input)
  const row = id
    ? await db.foodCategory.update({ where: { id }, data: input })
    : await db.foodCategory.create({ data: input })
  await recordAudit(staffId, `food.category.${id ? 'update' : 'create'}`, entity, row.id, input)
  return getOne(row.id)
}

export async function setActive(id: string, staffId: string, isActive: boolean) {
  const { count } = await db.foodCategory.updateMany({ where: { id }, data: { isActive } })
  if (!count) throw ApiError.notFound('Category')
  await recordAudit(staffId, 'food.category.active', entity, id, { isActive })
  return getOne(id)
}

/** Answers a new category, or a change to an approved one. An approved one of a restaurant can still be rejected. */
export async function decide(id: string, staffId: string, answer: Decision) {
  await db.$transaction(async (tx) => {
    const row = await tx.foodCategory.findUnique({ where: { id } })
    if (!row) throw ApiError.notFound('Category')
    const edit = editOf(row)
    if (answer.decision === 'approve') {
      if (row.approvalStatus === 'approved' && !edit) throw ApiError.conflict('This category is already approved.', 'NOTHING_WAITING')
      await tx.foodCategory.update({
        where: { id },
        data: { ...edit, approvalStatus: 'approved', rejectionReason: '', pendingEdit: Prisma.DbNull },
      })
      return
    }
    if (!row.restaurantId) throw ApiError.conflict('A shared category cannot be rejected. Switch it off instead.', 'IS_SHARED')
    await tx.foodCategory.update({
      where: { id },
      // A refused change leaves the approved category as it was.
      data: { ...(edit ? {} : { approvalStatus: 'rejected' }), rejectionReason: answer.reason, pendingEdit: Prisma.DbNull },
    })
  })
  await recordAudit(staffId, `food.category.${answer.decision}`, entity, id)
  return getOne(id)
}

/** Gives an approved category of one restaurant to every restaurant. From then on only an admin can change it. */
export async function share(id: string, staffId: string) {
  const row = await db.foodCategory.findUnique({ where: { id } })
  if (!row) throw ApiError.notFound('Category')
  if (!row.restaurantId) throw ApiError.conflict('This category is shared already.', 'IS_SHARED')
  if (row.approvalStatus !== 'approved') throw ApiError.conflict('Approve this category first.', 'NOT_APPROVED')
  await db.foodCategory.update({ where: { id }, data: { restaurantId: null, createdById: row.restaurantId, pendingEdit: Prisma.DbNull } })
  await recordAudit(staffId, 'food.category.share', entity, id, { restaurantId: row.restaurantId })
  return getOne(id)
}

/** Only an empty category can go. Removed dishes count too, because old orders still lead to them. */
export async function remove(id: string, staffId: string) {
  const row = await db.foodCategory.findUnique({ where: { id }, include: { _count: { select: { items: true, children: true } } } })
  if (!row) throw ApiError.notFound('Category')
  const inUse = (what: string) => ApiError.conflict(`${what} Switch it off instead to hide it from customers.`, 'IN_USE')
  if (row._count.children) throw inUse('This category has sub-categories.')
  if (row._count.items) throw inUse('Dishes are linked to this category, or were before they were removed.')
  if (await db.foodBanner.count({ where: { linkType: 'category', linkValue: id } })) throw inUse('A banner opens this category.')
  await db.foodCategory.delete({ where: { id } })
  await recordAudit(staffId, 'food.category.delete', entity, id, { name: row.name })
}
