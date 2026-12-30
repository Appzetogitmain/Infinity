import type { B2bPromotion, B2bPromotionInput } from '@contracts/b2b'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import type { B2bPromotion as Row } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { dayInIndia, endOfDay, startOfDay } from './b2b.rules'

/** Offers. Without a supplier it is Infinity's offer for suppliers, else the supplier's offer for buyers. */

const toPromotion = ({ id, title, percent, minOrderPaise, maxDiscountPaise, startsAt, endsAt, isActive }: Row): B2bPromotion => ({
  id, title, percent, minOrderPaise, maxDiscountPaise, startsOn: dayInIndia(startsAt), endsOn: dayInIndia(endsAt), isActive,
})

export const list = async (supplierId: string | null) =>
  (await db.b2bPromotion.findMany({ where: { supplierId }, orderBy: { createdAt: 'desc' }, take: 200 })).map(toPromotion)

export async function save(supplierId: string | null, { startsOn, endsOn, ...input }: B2bPromotionInput, id?: string, staffId?: string) {
  const data = { ...input, startsAt: startOfDay(startsOn), endsAt: endOfDay(endsOn) }
  if (id && !(await db.b2bPromotion.count({ where: { id, supplierId } }))) throw ApiError.notFound('Offer')
  const row = id ? await db.b2bPromotion.update({ where: { id }, data }) : await db.b2bPromotion.create({ data: { ...data, supplierId } })
  if (staffId) await recordAudit(staffId, 'b2b.offer.save', 'b2b_promotions', row.id, input)
  return toPromotion(row)
}

/** Orders keep the discount they got. */
export async function remove(supplierId: string | null, id: string, staffId?: string) {
  const { count } = await db.b2bPromotion.deleteMany({ where: { id, supplierId } })
  if (!count) throw ApiError.notFound('Offer')
  if (staffId) await recordAudit(staffId, 'b2b.offer.remove', 'b2b_promotions', id)
}
