import {
  hsDetailsSchema,
  hsSettingsSchema,
  type HsBannerInput,
  type HsCategory,
  type HsCategoryInput,
  type HsContentKey,
  type HsCoupon,
  type HsCouponInput,
  type HsGroupInput,
  type HsProfessional,
  type HsProfessionalInput,
  type HsService,
  type HsServiceInput,
  type HsSettings,
} from '@contracts/home-services'
import { recordAudit } from '@/core/audit/audit'
import { db } from '@/config/database'
import { Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { boxProblem, earnedLevel } from './home-services.rules'

/** Turns a repeated name or phone number into a message the form can show. */
export async function unique<T>(field: string, message: string, work: () => Promise<T>) {
  try {
    return await work()
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === 'P2002') throw ApiError.validation({ [field]: message })
      if (error.code === 'P2025') throw ApiError.notFound('Item')
    }
    throw error
  }
}

/* ---------- Settings ---------- */

export async function getSettings(): Promise<HsSettings> {
  const row = await db.homeServiceSettings.findUnique({ where: { id: 'default' } })
  return hsSettingsSchema.parse(row?.value ?? {})
}

export async function saveSettings(staffId: string, value: HsSettings) {
  await db.homeServiceSettings.upsert({ where: { id: 'default' }, create: { value }, update: { value } })
  await recordAudit(staffId, 'home-services.settings.save', 'home_service_settings', undefined, value)
  return value
}

/* ---------- Categories ---------- */

/** `onlyShown` is for customers: what is switched off is left out. */
export async function categories(onlyShown = false): Promise<HsCategory[]> {
  const rows = await db.homeServiceCategory.findMany({
    where: onlyShown ? { isActive: true } : {},
    orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    omit: { createdAt: true, updatedAt: true },
    include: { _count: { select: { services: onlyShown ? { where: { isActive: true } } : true } } },
  })
  return rows.map(({ _count, ...row }) => ({ ...row, serviceCount: _count.services }))
}

export async function saveCategory(staffId: string, data: HsCategoryInput, id?: string) {
  if (data.parentId) {
    // One level only: a box holds categories, and is not itself inside a box.
    const box = await db.homeServiceCategory.findUnique({ where: { id: data.parentId } })
    const holdsOthers = id ? await db.homeServiceCategory.count({ where: { parentId: id } }) : 0
    if (!box || box.parentId || box.id === id || holdsOthers) throw ApiError.validation({ parentId: 'This cannot go in that box.' })
  }
  const row = await unique('name', 'There is already a category with this name.', () =>
    id ? db.homeServiceCategory.update({ where: { id }, data }) : db.homeServiceCategory.create({ data })
  )
  await recordAudit(staffId, 'home-services.category.save', 'home_service_categories', row.id)
  return { id: row.id }
}

/**
 * A box is a category that holds others. It is saved together with what is in it: `categoryIds` come in, also out of
 * another box, and what is no longer named goes back to the first page.
 */
export async function saveBox(staffId: string, { categoryIds, ...input }: Omit<HsCategoryInput, 'parentId'> & { categoryIds: string[] }, id?: string) {
  const data = { ...input, parentId: null }
  const row = await unique('name', 'There is already a category or box with this name.', () =>
    db.$transaction(async (tx) => {
      const chosen = await tx.homeServiceCategory.findMany({ where: { id: { in: categoryIds } }, include: { _count: { select: { children: true } } } })
      const problem = boxProblem(categoryIds, chosen.map((c) => ({ id: c.id, holds: c._count.children })), id)
      if (problem) throw ApiError.validation({ categoryIds: problem })
      if (id) {
        const box = await tx.homeServiceCategory.findUniqueOrThrow({ where: { id }, include: { _count: { select: { services: true } } } })
        // The app shows only the categories of a box, so services of its own would be out of reach.
        if (box.parentId || box._count.services) throw ApiError.validation({ name: 'This is a category with services, not a box.' })
      }
      const saved = id ? await tx.homeServiceCategory.update({ where: { id }, data }) : await tx.homeServiceCategory.create({ data })
      await tx.homeServiceCategory.updateMany({ where: { parentId: saved.id, id: { notIn: categoryIds } }, data: { parentId: null } })
      await tx.homeServiceCategory.updateMany({ where: { id: { in: categoryIds } }, data: { parentId: saved.id } })
      return saved
    })
  )
  await recordAudit(staffId, 'home-services.box.save', 'home_service_categories', row.id, { categoryIds })
  return { id: row.id }
}

/** Removes only the box. Its categories go back to the first page. */
export async function removeBox(staffId: string, id: string) {
  await unique('id', '', () =>
    db.$transaction(async (tx) => {
      const box = await tx.homeServiceCategory.findUniqueOrThrow({ where: { id }, include: { _count: { select: { children: true, groups: true, services: true } } } })
      if (!box._count.children || box._count.services || box._count.groups) throw ApiError.conflict('This is a category with services, not a box. Switch it off instead.', 'NOT_A_BOX')
      await tx.homeServiceCategory.updateMany({ where: { parentId: id }, data: { parentId: null } })
      await tx.homeServiceCategory.delete({ where: { id } })
    })
  )
  await recordAudit(staffId, 'home-services.box.delete', 'home_service_categories', id)
}

/* ---------- Groups ---------- */

export const groups = (categoryId?: string, onlyShown = false) =>
  db.homeServiceGroup.findMany({
    where: { categoryId, ...(onlyShown ? { isActive: true } : {}) },
    orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
  })

export async function saveGroup(staffId: string, data: HsGroupInput, id?: string) {
  const row = await unique('name', 'This category already has this heading.', () =>
    id ? db.homeServiceGroup.update({ where: { id }, data }) : db.homeServiceGroup.create({ data })
  )
  await recordAudit(staffId, 'home-services.group.save', 'home_service_groups', row.id)
  return { id: row.id }
}

/* ---------- Services ---------- */

export async function services(where: Prisma.HomeServiceItemWhereInput = {}, take?: number): Promise<HsService[]> {
  const rows = await db.homeServiceItem.findMany({
    where,
    take,
    orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    omit: { createdAt: true, updatedAt: true },
  })
  return rows.map((row) => ({ ...row, details: hsDetailsSchema.parse(row.details) }))
}

/** What a customer can see and book. */
export const shown = {
  isActive: true,
  category: { isActive: true, isComingSoon: false },
} satisfies Prisma.HomeServiceItemWhereInput

export async function saveService(staffId: string, input: HsServiceInput, id?: string) {
  const data = { ...input, details: input.details as Prisma.InputJsonObject }
  const category = await db.homeServiceCategory.findUnique({ where: { id: data.categoryId } })
  if (!category) throw ApiError.validation({ categoryId: 'Choose a category.' })
  if (data.groupId) {
    const group = await db.homeServiceGroup.findFirst({ where: { id: data.groupId, categoryId: data.categoryId } })
    if (!group) throw ApiError.validation({ groupId: 'This heading is in another category.' })
  }
  const row = await unique('name', 'This service could not be saved.', () =>
    id ? db.homeServiceItem.update({ where: { id }, data }) : db.homeServiceItem.create({ data })
  )
  await recordAudit(staffId, 'home-services.service.save', 'home_service_items', row.id, { pricePaise: data.pricePaise })
  return { id: row.id }
}

/* ---------- Banners ---------- */

export const banners = (onlyShown = false) =>
  db.homeServiceBanner.findMany({ where: onlyShown ? { isActive: true } : {}, orderBy: { sortOrder: 'asc' } })

export async function saveBanner(staffId: string, data: HsBannerInput, id?: string) {
  const row = await unique('title', 'This banner could not be saved.', () =>
    id ? db.homeServiceBanner.update({ where: { id }, data }) : db.homeServiceBanner.create({ data })
  )
  await recordAudit(staffId, 'home-services.banner.save', 'home_service_banners', row.id)
  return { id: row.id }
}

export async function removeBanner(staffId: string, id: string) {
  await unique('id', '', () => db.homeServiceBanner.delete({ where: { id } }))
  await recordAudit(staffId, 'home-services.banner.delete', 'home_service_banners', id)
}

/* ---------- Professionals ---------- */

export async function professionals(): Promise<HsProfessional[]> {
  const [rows, done, settings] = await Promise.all([
    db.homeServiceProfessional.findMany({
      orderBy: { name: 'asc' },
      include: {
        _count: {
          select: { bookings: { where: { order: { status: { in: ['assigned', 'on_the_way', 'in_progress', 'work_done'] } } } } },
        },
      },
    }),
    db.homeServiceBooking.groupBy({ by: ['professionalId'], where: { order: { status: 'completed' } }, _count: true, _avg: { rating: true } }),
    getSettings(),
  ])
  return rows.map((p) => {
    const work = done.find((d) => d.professionalId === p.id)
    const jobsDone = work?._count ?? 0
    const rating = Math.round((work?._avg.rating ?? 0) * 10) / 10
    return {
      id: p.id, name: p.name, phone: p.phone, categoryIds: p.categoryIds, isActive: p.isActive, isOnline: p.isOnline, city: p.city, openJobs: p._count.bookings,
      hasApp: p.accountId !== null, level: p.level, earnedLevel: earnedLevel(settings, jobsDone, rating), zoneIds: p.zoneIds, credits: p.credits,
      subscriptionEndsAt: p.subscriptionEndsAt?.toISOString() ?? null, trainingScore: p.trainingScore, jobsDone, rating,
    }
  })
}

export async function saveProfessional(staffId: string, data: HsProfessionalInput, id?: string) {
  const row = await unique('phone', 'Another professional has this phone number.', () =>
    id ? db.homeServiceProfessional.update({ where: { id }, data }) : db.homeServiceProfessional.create({ data })
  )
  await recordAudit(staffId, 'home-services.professional.save', 'home_service_professionals', row.id)
  return { id: row.id }
}

/* ---------- Coupons ---------- */

const toCoupon = ({ expiresAt, ...row }: Omit<Prisma.HomeServiceCouponModel, 'createdAt'>): HsCoupon => ({
  ...row,
  expiresAt: expiresAt?.toISOString() ?? null,
})

/** `onlyShown` is for customers: what is on and not over. */
export async function coupons(onlyShown = false, now = new Date()) {
  const rows = await db.homeServiceCoupon.findMany({
    where: onlyShown ? { isActive: true, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] } : {},
    orderBy: { createdAt: 'desc' },
    omit: { createdAt: true },
  })
  return rows.map(toCoupon)
}

export async function saveCoupon(staffId: string, input: HsCouponInput, id?: string) {
  const data = { ...input, expiresAt: input.expiresAt ? new Date(input.expiresAt) : null }
  const row = await unique('code', 'There is already a coupon with this code.', () =>
    id ? db.homeServiceCoupon.update({ where: { id }, data }) : db.homeServiceCoupon.create({ data })
  )
  await recordAudit(staffId, 'home-services.coupon.save', 'home_service_coupons', row.id)
  return { id: row.id }
}

/* ---------- Texts and sections ---------- */

/** What the admin wrote for a page. An empty object when nothing was written yet. */
export async function content(key: HsContentKey): Promise<Record<string, unknown>> {
  const row = await db.homeServiceSettings.findUnique({ where: { id: `content:${key}` } })
  return (row?.value ?? {}) as Record<string, unknown>
}

export async function saveContent(staffId: string, key: HsContentKey, value: Record<string, unknown>) {
  const json = value as Prisma.InputJsonObject
  await db.homeServiceSettings.upsert({ where: { id: `content:${key}` }, create: { id: `content:${key}`, value: json }, update: { value: json } })
  await recordAudit(staffId, 'home-services.content.save', 'home_service_settings', undefined, { key })
  return value
}
