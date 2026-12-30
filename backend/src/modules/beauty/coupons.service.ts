import type { BeautyCouponDto, BeautyCouponInput, BeautyOfferDto, CheckCoupon, CouponAnswer } from '@contracts/beauty/coupons'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import type { BeautyCoupon, Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { judgeCoupon } from './rules'

/**
 * Coupons are made by an admin and paid for by the platform. The total of a visit or order is what is left to pay, and
 * the salon gets the discount together with its share when the work is done.
 */

type Client = Prisma.TransactionClient
/** A visit or order that ended without being done gives its coupon back. */
const used = { order: { status: { notIn: ['cancelled', 'declined', 'expired'] } } }

const usesOf = async (couponId: string, client: Client = db) => {
  const [visits, sales] = await Promise.all([
    client.beautyAppointment.count({ where: { couponId, ...used } }), client.beautySale.count({ where: { couponId, ...used } }),
  ])
  return visits + sales
}

/* ---------- Customer ---------- */

/** Coupons the app lists for a salon now. The check still looks at the rest, such as the smallest amount. */
export async function listOffers(salonId: string, usedFor: 'visit' | 'product'): Promise<BeautyOfferDto[]> {
  const now = new Date()
  const rows = await db.beautyCoupon.findMany({
    where: {
      isActive: true, isListed: true, usedFor: { in: ['all', usedFor] },
      AND: [
        { OR: [{ salonId: null }, { salonId }] },
        { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
        { OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
      ],
    },
    orderBy: { minOrderPaise: 'asc' }, take: 20,
  })
  return rows.map(({ code, discountType, percentBps, flatPaise, maxDiscountPaise, minOrderPaise, isFirstOrderOnly }) => ({
    code, discountType: discountType as BeautyOfferDto['discountType'], percentBps, flatPaise, maxDiscountPaise, minOrderPaise, isFirstOrderOnly,
  }))
}

async function judge(customerId: string, { code, salonId, usedFor, amountPaise }: CheckCoupon, client: Client = db) {
  const coupon = await client.beautyCoupon.findUnique({ where: { code } })
  const mine = { order: { customerId, ...used.order } }
  const couponId = coupon?.id
  const [timesUsed, everyUse, myVisits, mySales] = coupon
    ? await Promise.all([
        Promise.all([
          client.beautyAppointment.count({ where: { couponId: couponId!, ...mine } }), client.beautySale.count({ where: { couponId: couponId!, ...mine } }),
        ]).then(([visits, sales]) => visits + sales),
        usesOf(coupon.id, client),
        client.beautyAppointment.count({ where: { isWalkIn: false, ...mine } }),
        client.beautySale.count({ where: mine }),
      ])
    : [0, 0, 0, 0]
  return { coupon, ...judgeCoupon(coupon, { salonId, usedFor, amountPaise, previousOrders: myVisits + mySales, timesUsed, everyUse }) }
}

export async function checkCoupon(customerId: string, input: CheckCoupon): Promise<CouponAnswer> {
  const { discountPaise, message } = await judge(customerId, input)
  return { code: input.code, discountPaise, message }
}

export type CouponUse = { couponId: string; couponCode: string; couponPaise: number }
const refused = (message: string) => ApiError.conflict(message, 'COUPON_REFUSED')

/** The discount for a booking or order that is being made. Without a code there is none. */
export async function couponFor(customerId: string, input: CheckCoupon): Promise<CouponUse | null> {
  if (!input.code) return null
  const { coupon, discountPaise, message } = await judge(customerId, input)
  if (!coupon || !discountPaise) throw refused(message)
  return { couponId: coupon.id, couponCode: coupon.code, couponPaise: discountPaise }
}

/** Once more while the coupon is locked and before it is saved, so its last use is given to one customer only. */
export async function holdCoupon(tx: Client, use: CouponUse | null, customerId: string, input: CheckCoupon) {
  if (!use) return
  await tx.$queryRaw`SELECT id FROM beauty_coupons WHERE id = ${use.couponId}::uuid FOR UPDATE`
  const { discountPaise, message } = await judge(customerId, input, tx)
  if (discountPaise !== use.couponPaise) throw refused(message || 'This coupon has just changed. Please check it again.')
}

/* ---------- Admin ---------- */

const toDto = (row: BeautyCoupon, salonName: string, usedCount: number): BeautyCouponDto => ({
  id: row.id, code: row.code, salonId: row.salonId, salonName, usedCount,
  usedFor: row.usedFor as BeautyCouponDto['usedFor'], discountType: row.discountType as BeautyCouponDto['discountType'],
  percentBps: row.percentBps, flatPaise: row.flatPaise, maxDiscountPaise: row.maxDiscountPaise, minOrderPaise: row.minOrderPaise,
  isFirstOrderOnly: row.isFirstOrderOnly, usageLimit: row.usageLimit, perUserLimit: row.perUserLimit,
  startsAt: row.startsAt?.toISOString() ?? null, endsAt: row.endsAt?.toISOString() ?? null, isListed: row.isListed, isActive: row.isActive,
})

export async function listCoupons(): Promise<BeautyCouponDto[]> {
  const rows = await db.beautyCoupon.findMany({ orderBy: { createdAt: 'desc' }, take: 500 })
  const where = { couponId: { in: rows.map(({ id }) => id) }, ...used }
  const [salons, visits, sales] = await Promise.all([
    db.beautySalon.findMany({ where: { id: { in: rows.flatMap(({ salonId }) => salonId ?? []) } }, select: { id: true, name: true } }),
    db.beautyAppointment.groupBy({ by: ['couponId'], where, _count: true }),
    db.beautySale.groupBy({ by: ['couponId'], where, _count: true }),
  ])
  const names = new Map(salons.map(({ id, name }) => [id, name]))
  const uses = new Map<string | null, number>()
  for (const { couponId, _count } of [...visits, ...sales]) uses.set(couponId, (uses.get(couponId) ?? 0) + _count)
  return rows.map((row) => toDto(row, names.get(row.salonId ?? '') ?? '', uses.get(row.id) ?? 0))
}

export async function saveCoupon(id: string | null, staffId: string, input: BeautyCouponInput): Promise<BeautyCouponDto> {
  const [sameCode, salon] = await Promise.all([
    db.beautyCoupon.findUnique({ where: { code: input.code } }),
    input.salonId ? db.beautySalon.findUnique({ where: { id: input.salonId } }) : null,
  ])
  if (sameCode && sameCode.id !== id) throw ApiError.validation({ code: 'This code is already used.' })
  if (input.salonId && !salon) throw ApiError.validation({ salonId: 'Choose a salon.' })
  if (id && !(await db.beautyCoupon.count({ where: { id } }))) throw ApiError.notFound('Coupon')
  const row = id ? await db.beautyCoupon.update({ where: { id }, data: input }) : await db.beautyCoupon.create({ data: input })
  await recordAudit(staffId, id ? 'beauty.coupon.update' : 'beauty.coupon.create', 'beauty_coupon', row.id, input)
  return toDto(row, salon?.name ?? '', await usesOf(row.id))
}

/** Only a coupon that nothing points at, also not a cancelled booking. */
export async function removeCoupon(id: string, staffId: string) {
  await db.$transaction(async (tx) => {
    const [row] = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM beauty_coupons WHERE id = ${id}::uuid FOR UPDATE`
    if (!row) throw ApiError.notFound('Coupon')
    const where = { couponId: id }
    if ((await tx.beautyAppointment.count({ where })) + (await tx.beautySale.count({ where }))) {
      throw ApiError.conflict('This coupon has been used, so it cannot be deleted. Switch it off instead.', 'COUPON_USED')
    }
    await tx.beautyCoupon.delete({ where: { id } })
  })
  await recordAudit(staffId, 'beauty.coupon.delete', 'beauty_coupon', id)
}
