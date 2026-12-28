import type { CouponDto, CouponInput } from '@contracts/fitness/services'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import type { FitnessCoupon, Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { dayIn, discountOf, fromDate, toDate } from './rules'

/** Coupons for memberships, packages and batches. One of a venue is paid by the venue, one of an admin by Infinity. */

type Tx = Prisma.TransactionClient

async function find(client: Tx, code: string, venueId: string, customerId: string, pricePaise: number) {
  const row = await client.fitnessCoupon.findUnique({ where: { code } })
  const today = dayIn(new Date())
  if (!row?.isActive || (row.venueId && row.venueId !== venueId) || today < fromDate(row.fromDay) || today > fromDate(row.toDay)) {
    throw ApiError.validation({ coupon: 'This coupon is not valid here.' })
  }
  if (pricePaise < row.minimumPaise) throw ApiError.validation({ coupon: `This coupon is for Rs ${row.minimumPaise / 100} or more.` })
  const uses = await client.fitnessCouponUse.findMany({ where: { couponId: row.id }, select: { orderId: true, customerId: true } })
  // An order that was never paid gives its use back.
  const given = uses.length ? await client.order.findMany({ where: { id: { in: uses.map(({ orderId }) => orderId) }, status: { in: ['cancelled', 'expired'] }, OR: [{ fitnessMember: { paymentStatus: 'not_needed' } }, { fitnessPackage: { paymentStatus: 'not_needed' } }] }, select: { id: true } }) : []
  const real = uses.filter(({ orderId }) => !given.some(({ id }) => id === orderId))
  if (real.some((use) => use.customerId === customerId)) throw ApiError.validation({ coupon: 'You already used this coupon.' })
  if (real.length >= row.maxUses) throw ApiError.validation({ coupon: 'This coupon is used up.' })
  return { row, discountPaise: discountOf(row, pricePaise) }
}

export async function quote(customerId: string, code: string, venueId: string, pricePaise: number) {
  if (!code) return { discountPaise: 0, totalPaise: pricePaise }
  const { discountPaise } = await find(db, code, venueId, customerId, pricePaise)
  return { discountPaise, totalPaise: pricePaise - discountPaise }
}

/** Saved with the order, while the coupon is locked, so the last use is given once. */
export async function use(tx: Tx, code: string, sale: { orderId: string; venueId: string; customerId: string; pricePaise: number; discountPaise: number }) {
  if (!code) return
  await tx.$queryRaw`SELECT id FROM fitness_coupons WHERE code = ${code} FOR UPDATE`
  const { row, discountPaise } = await find(tx, code, sale.venueId, sale.customerId, sale.pricePaise)
  if (discountPaise !== sale.discountPaise) throw ApiError.conflict('The price has changed. Please check it again.', 'PRICE_CHANGED')
  await tx.fitnessCouponUse.create({
    data: { orderId: sale.orderId, couponId: row.id, customerId: sale.customerId, venueId: sale.venueId, discountPaise, isOurs: row.venueId === null },
  })
}

/* ---------- Making them ---------- */

const dto = (row: FitnessCoupon & { _count: { uses: number } }): CouponDto => ({
  id: row.id, code: row.code, percentBps: row.percentBps, amountPaise: row.amountPaise, minimumPaise: row.minimumPaise, fromDay: fromDate(row.fromDay), toDay: fromDate(row.toDay),
  maxUses: row.maxUses, isActive: row.isActive, used: row._count.uses, isOurs: row.venueId === null,
})
const include = { _count: { select: { uses: true } } } satisfies Prisma.FitnessCouponInclude

/** `null`: those of Infinity. */
export const list = async (venueId: string | null) => (await db.fitnessCoupon.findMany({ where: { venueId }, include, orderBy: { createdAt: 'desc' }, take: 200 })).map(dto)

export async function save(venueId: string | null, actorId: string, id: string | null, input: CouponInput) {
  const data = { ...input, fromDay: toDate(input.fromDay), toDay: toDate(input.toDay) }
  const same = await db.fitnessCoupon.findUnique({ where: { code: input.code } })
  if (same && same.id !== id) throw ApiError.validation({ code: 'This code is taken. Choose another one.' })
  if (id && !(await db.fitnessCoupon.count({ where: { id, venueId } }))) throw ApiError.notFound('Coupon')
  const row = id ? await db.fitnessCoupon.update({ where: { id }, data, include }) : await db.fitnessCoupon.create({ data: { ...data, venueId }, include })
  await recordAudit(actorId, 'fitness.coupon.save', 'fitness_coupon', row.id, input)
  return dto(row)
}
