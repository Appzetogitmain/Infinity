import type { HealthCouponDto, HealthCouponInput, HealthCouponOfferDto, CheckCoupon, CouponAnswer } from '@contracts/healthcare/coupons'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import type { HealthCoupon, Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { judgeCoupon } from './rules'

/**
 * Coupons are made by an admin and paid for by the platform. The fee of an appointment is what is left to pay, and
 * the clinic gets the discount together with its share when it is completed.
 */

type Client = Prisma.TransactionClient
/** An appointment that ended without being done gives its coupon back. */
const used = { order: { status: { notIn: ['cancelled', 'declined', 'expired'] } } }

const usesOf = (couponId: string, client: Client = db) => client.healthAppointment.count({ where: { couponId, ...used } })

/* ---------- Customer ---------- */

/** Coupons the app lists for a clinic now. The check still looks at the rest, such as the smallest amount. */
export async function listOffers(placeId: string, usedFor: 'doctor' | 'care'): Promise<HealthCouponOfferDto[]> {
  const now = new Date()
  const rows = await db.healthCoupon.findMany({
    where: {
      isActive: true, isListed: true, usedFor: { in: ['all', usedFor] },
      AND: [
        { OR: [{ placeId: null }, { placeId }] },
        { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
        { OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
      ],
    },
    orderBy: { minOrderPaise: 'asc' }, take: 20,
  })
  return rows.map(({ code, discountType, percentBps, flatPaise, maxDiscountPaise, minOrderPaise, isFirstOrderOnly }) => ({
    code, discountType: discountType as HealthCouponOfferDto['discountType'], percentBps, flatPaise, maxDiscountPaise, minOrderPaise, isFirstOrderOnly,
  }))
}

async function judge(customerId: string, { code, placeId, usedFor, amountPaise }: CheckCoupon, client: Client = db) {
  const coupon = await client.healthCoupon.findUnique({ where: { code } })
  const mine = { order: { customerId, ...used.order } }
  const [timesUsed, everyUse, previousOrders] = coupon
    ? await Promise.all([
        client.healthAppointment.count({ where: { couponId: coupon.id, ...mine } }), usesOf(coupon.id, client), client.healthAppointment.count({ where: mine }),
      ])
    : [0, 0, 0]
  return { coupon, ...judgeCoupon(coupon, { placeId, usedFor, amountPaise, previousOrders, timesUsed, everyUse }) }
}

export async function checkCoupon(customerId: string, input: CheckCoupon): Promise<CouponAnswer> {
  const { discountPaise, message } = await judge(customerId, input)
  return { code: input.code, discountPaise, message }
}

export type CouponUse = { couponId: string; couponCode: string; couponPaise: number }
const refused = (message: string) => ApiError.conflict(message, 'COUPON_REFUSED')

/** The discount for an appointment that is being made. Without a code there is none. */
export async function couponFor(customerId: string, input: CheckCoupon): Promise<CouponUse | null> {
  if (!input.code) return null
  const { coupon, discountPaise, message } = await judge(customerId, input)
  if (!coupon || !discountPaise) throw refused(message)
  return { couponId: coupon.id, couponCode: coupon.code, couponPaise: discountPaise }
}

/** Once more while the coupon is locked and before it is saved, so its last use is given to one customer only. */
export async function holdCoupon(tx: Client, use: CouponUse | null, customerId: string, input: CheckCoupon) {
  if (!use) return
  await tx.$queryRaw`SELECT id FROM health_coupons WHERE id = ${use.couponId}::uuid FOR UPDATE`
  const { discountPaise, message } = await judge(customerId, input, tx)
  if (discountPaise !== use.couponPaise) throw refused(message || 'This coupon has just changed. Please check it again.')
}

/* ---------- Admin ---------- */

const toDto = (row: HealthCoupon, placeName: string, usedCount: number): HealthCouponDto => ({
  id: row.id, code: row.code, placeId: row.placeId, placeName, usedCount,
  usedFor: row.usedFor as HealthCouponDto['usedFor'], discountType: row.discountType as HealthCouponDto['discountType'],
  percentBps: row.percentBps, flatPaise: row.flatPaise, maxDiscountPaise: row.maxDiscountPaise, minOrderPaise: row.minOrderPaise,
  isFirstOrderOnly: row.isFirstOrderOnly, usageLimit: row.usageLimit, perUserLimit: row.perUserLimit,
  startsAt: row.startsAt?.toISOString() ?? null, endsAt: row.endsAt?.toISOString() ?? null, isListed: row.isListed, isActive: row.isActive,
})

export async function listCoupons(): Promise<HealthCouponDto[]> {
  const rows = await db.healthCoupon.findMany({ orderBy: { createdAt: 'desc' }, take: 500 })
  const where = { couponId: { in: rows.map(({ id }) => id) }, ...used }
  const [places, counts] = await Promise.all([
    db.healthPlace.findMany({ where: { id: { in: rows.flatMap(({ placeId }) => placeId ?? []) } }, select: { id: true, name: true } }),
    db.healthAppointment.groupBy({ by: ['couponId'], where, _count: true }),
  ])
  const names = new Map(places.map(({ id, name }) => [id, name]))
  const uses = new Map(counts.map(({ couponId, _count }) => [couponId, _count]))
  return rows.map((row) => toDto(row, names.get(row.placeId ?? '') ?? '', uses.get(row.id) ?? 0))
}

export async function saveCoupon(id: string | null, staffId: string, input: HealthCouponInput): Promise<HealthCouponDto> {
  const [sameCode, place] = await Promise.all([
    db.healthCoupon.findUnique({ where: { code: input.code } }),
    input.placeId ? db.healthPlace.findUnique({ where: { id: input.placeId } }) : null,
  ])
  if (sameCode && sameCode.id !== id) throw ApiError.validation({ code: 'This code is already used.' })
  if (input.placeId && !place) throw ApiError.validation({ placeId: 'Choose a clinic.' })
  if (id && !(await db.healthCoupon.count({ where: { id } }))) throw ApiError.notFound('Coupon')
  const row = id ? await db.healthCoupon.update({ where: { id }, data: input }) : await db.healthCoupon.create({ data: input })
  await recordAudit(staffId, id ? 'healthcare.coupon.update' : 'healthcare.coupon.create', 'health_coupon', row.id, input)
  return toDto(row, place?.name ?? '', await usesOf(row.id))
}

/** Only a coupon that nothing points at, also not a cancelled booking. */
export async function removeCoupon(id: string, staffId: string) {
  await db.$transaction(async (tx) => {
    const [row] = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM health_coupons WHERE id = ${id}::uuid FOR UPDATE`
    if (!row) throw ApiError.notFound('Coupon')
    if (await tx.healthAppointment.count({ where: { couponId: id } })) {
      throw ApiError.conflict('This coupon has been used, so it cannot be deleted. Switch it off instead.', 'COUPON_USED')
    }
    await tx.healthCoupon.delete({ where: { id } })
  })
  await recordAudit(staffId, 'healthcare.coupon.delete', 'health_coupon', id)
}
