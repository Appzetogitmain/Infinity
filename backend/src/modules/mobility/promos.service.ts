import type { Charge, PromoDto, PromoInput } from '@contracts/mobility'
import { db } from '@/config/database'
import type { Prisma, TaxiPromo } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { discountOn } from './fare'

const refuse = (message: string) => ApiError.validation({ promoCode: message })
/** A cancelled ride gives its use back. */
const used = (promoId: string) => ({ promoId, order: { status: { not: 'cancelled' } } }) satisfies Prisma.TaxiRideWhereInput

type Fare = { zoneId: string; vehicleTypeId: string; farePaise: number }

/** Checks a code for this customer. Throws the reason when it cannot be used at all. */
export async function findPromo(customerId: string, code: string, tx: Prisma.TransactionClient = db, now = new Date()) {
  const promo = await tx.taxiPromo.findUnique({ where: { code } })
  if (!promo?.isActive || (promo.startsAt && promo.startsAt > now)) throw refuse('This code does not exist.')
  if (promo.endsAt && promo.endsAt < now) throw refuse('This code has expired.')
  const [all, mine, finished] = await Promise.all([
    promo.usageLimit === null ? 0 : tx.taxiRide.count({ where: used(promo.id) }),
    promo.perUserLimit === null
      ? 0
      : tx.taxiRide.count({ where: { AND: [used(promo.id), { order: { customerId } }] } }),
    promo.isFirstRideOnly ? tx.taxiRide.count({ where: { order: { customerId, status: { not: 'cancelled' } } } }) : 0,
  ])
  if (promo.usageLimit !== null && all >= promo.usageLimit) throw refuse('This code was used up.')
  if (promo.perUserLimit !== null && mine >= promo.perUserLimit) throw refuse('You have already used this code.')
  if (finished) throw refuse('This code is only for the first ride.')

  /** 0 when the code is not for this zone, vehicle or price. */
  const discountFor = ({ zoneId, vehicleTypeId, farePaise }: Fare) => {
    const fits = (ids: string[], id: string) => !ids.length || ids.includes(id)
    if (!fits(promo.zoneIds, zoneId) || !fits(promo.vehicleTypeIds, vehicleTypeId)) return 0
    if (farePaise < promo.minFarePaise) return 0
    return discountOn(farePaise, promo.discount as Charge, promo.maxDiscountPaise)
  }
  return { id: promo.id, discountFor }
}

/** Two bookings at the same moment must not both take the last use of a code. */
export const lockPromo = (tx: Prisma.TransactionClient, id: string) =>
  tx.$queryRaw`SELECT id FROM taxi_promos WHERE id = ${id}::uuid FOR UPDATE`

const toDto = (row: TaxiPromo, usedCount: number): PromoDto => ({
  ...row,
  discount: row.discount as Charge,
  startsAt: row.startsAt?.toISOString() ?? null,
  endsAt: row.endsAt?.toISOString() ?? null,
  usedCount,
})

export async function listPromos() {
  const [rows, counts] = await Promise.all([
    db.taxiPromo.findMany({ orderBy: { createdAt: 'desc' } }),
    db.taxiRide.groupBy({ by: ['promoId'], where: { promoId: { not: null }, order: { status: { not: 'cancelled' } } }, _count: true }),
  ])
  const countOf = new Map(counts.map((row) => [row.promoId, row._count]))
  return rows.map((row) => toDto(row, countOf.get(row.id) ?? 0))
}

export const savePromo = async (id: string | null, data: PromoInput) =>
  toDto(
    id ? await db.taxiPromo.update({ where: { id }, data }) : await db.taxiPromo.create({ data }),
    id ? await db.taxiRide.count({ where: used(id) }) : 0
  )
