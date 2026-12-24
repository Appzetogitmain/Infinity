import { adminBannerSchema, type AdminBannerDto, type BannerInput } from '@contracts/food'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import type { FoodBanner } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'

/** The admin's side of the banners. What customers get is `banners` in feed.service. */
const toDto = (row: FoodBanner): AdminBannerDto =>
  adminBannerSchema.parse({
    ...row,
    startsAt: row.startsAt?.toISOString() ?? null,
    endsAt: row.endsAt?.toISOString() ?? null,
  })

export const list = async () =>
  (await db.foodBanner.findMany({ orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }], take: 200 })).map(toDto)

/** A banner must open something that exists, or a tap in the app leads nowhere. */
async function checkLink({ linkType, linkValue }: BannerInput) {
  const found =
    linkType === 'restaurant'
      ? await db.foodRestaurant.count({ where: { id: linkValue } })
      : linkType === 'category'
        ? await db.foodCategory.count({ where: { id: linkValue, restaurantId: null } })
        : 1
  if (!found) throw ApiError.validation({ linkValue: `Choose a ${linkType} that exists.` })
}

export async function save(id: string | null, staffId: string, input: BannerInput) {
  await checkLink(input)
  if (id && !(await db.foodBanner.count({ where: { id } }))) throw ApiError.notFound('Banner')
  // A link of "none" keeps no old value behind.
  const data = { ...input, linkValue: input.linkType === 'none' ? '' : input.linkValue }
  const banner = id ? await db.foodBanner.update({ where: { id }, data }) : await db.foodBanner.create({ data })
  await recordAudit(staffId, id ? 'food.banner.update' : 'food.banner.create', 'food_banner', banner.id, data)
  return toDto(banner)
}

/** Really deleted: nothing else points at a banner. The picture stays in file storage. */
export async function remove(id: string, staffId: string) {
  const { count } = await db.foodBanner.deleteMany({ where: { id } })
  if (!count) throw ApiError.notFound('Banner')
  await recordAudit(staffId, 'food.banner.delete', 'food_banner', id)
}
