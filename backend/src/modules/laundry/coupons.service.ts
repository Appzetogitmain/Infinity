import type { CouponDto, SaveCoupon } from '@contracts/laundry/partner'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import { dateOf } from '@/core/booking/hours'
import type { LaundryCoupon, Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { share } from './rules'
import { dayText, toDay } from './shops.service'

/** Coupons. One of a shop is paid by the shop, one of an admin by Infinity. */

type Tx = Prisma.TransactionClient
/** An order that never happened gives its coupon back. */
const givenBack = ['cancelled', 'declined', 'expired', 'returned']

export const worth = ({ percentBps, amountPaise }: Pick<LaundryCoupon, 'percentBps' | 'amountPaise'>, servicePaise: number) =>
  Math.min(percentBps ? Math.min(share(servicePaise, percentBps), amountPaise || Infinity) : amountPaise, servicePaise)

/** Throws when it cannot be used. `lock`: while an order is saved, so the last use is given once. */
export async function check(client: Tx, code: string, sale: { shopId: string; customerId: string; servicePaise: number }, lock = false) {
  if (lock) await client.$queryRaw`SELECT id FROM laundry_coupons WHERE code = ${code} FOR UPDATE`
  const row = await client.laundryCoupon.findUnique({ where: { code } })
  const today = dateOf(Date.now())
  const refuse = (coupon: string) => ApiError.validation({ coupon })
  if (!row?.isActive || (row.shopId && row.shopId !== sale.shopId) || today < dayText(row.fromDay) || today > dayText(row.toDay)) throw refuse('This coupon is not valid here.')
  if (sale.servicePaise < row.minimumPaise) throw refuse(`This coupon is for Rs ${row.minimumPaise / 100} or more.`)
  const uses = { couponId: row.id, order: { order: { status: { notIn: givenBack } } } }
  if (await client.laundryCouponUse.count({ where: { ...uses, customerId: sale.customerId } })) throw refuse('You already used this coupon.')
  if ((await client.laundryCouponUse.count({ where: uses })) >= row.maxUses) throw refuse('This coupon is used up.')
  return { row, discountPaise: worth(row, sale.servicePaise) }
}

const include = { _count: { select: { uses: { where: { order: { order: { status: { notIn: givenBack } } } } } } } } satisfies Prisma.LaundryCouponInclude
const dto = (row: Prisma.LaundryCouponGetPayload<{ include: typeof include }>): CouponDto => ({
  id: row.id, code: row.code, percentBps: row.percentBps, amountPaise: row.amountPaise, minimumPaise: row.minimumPaise, fromDay: dayText(row.fromDay), toDay: dayText(row.toDay), maxUses: row.maxUses,
  used: row._count.uses, isActive: row.isActive, isOurs: row.shopId === null,
})
/** `null`: those of Infinity. */
export const list = async (shopId: string | null) => (await db.laundryCoupon.findMany({ where: { shopId }, include, orderBy: { createdAt: 'desc' }, take: 200 })).map(dto)

export async function save(shopId: string | null, actorId: string, id: string | null, input: SaveCoupon) {
  const same = await db.laundryCoupon.findUnique({ where: { code: input.code } })
  if (same && same.id !== id) throw ApiError.validation({ code: 'This code is taken. Choose another one.' })
  if (id && !(await db.laundryCoupon.count({ where: { id, shopId } }))) throw ApiError.notFound('Coupon')
  const data = { ...input, fromDay: toDay(input.fromDay), toDay: toDay(input.toDay) }
  const row = id ? await db.laundryCoupon.update({ where: { id }, data }) : await db.laundryCoupon.create({ data: { ...data, shopId } })
  await recordAudit(actorId, 'laundry.coupon.save', 'laundry_coupon', row.id, input)
  return list(shopId)
}

/** Shown on the first page: those of Infinity that can be used today. */
export async function openOffers() {
  const today = toDay(dateOf(Date.now()))
  const rows = await db.laundryCoupon.findMany({ where: { shopId: null, isActive: true, fromDay: { lte: today }, toDay: { gte: today } }, include, orderBy: { createdAt: 'desc' }, take: 6 })
  return rows.filter((row) => row._count.uses < row.maxUses).map(({ code, percentBps, amountPaise, minimumPaise }) => ({
    code,
    text: `${percentBps ? `${percentBps / 100}% off${amountPaise ? `, up to Rs ${amountPaise / 100}` : ''}` : `Rs ${amountPaise / 100} off`}${minimumPaise ? ` from Rs ${minimumPaise / 100}` : ''}`,
  }))
}
