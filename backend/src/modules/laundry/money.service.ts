import type { RecordPayout, ShopMoney } from '@contracts/laundry/admin'
import type { Earnings } from '@contracts/laundry/partner'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import { dateOf } from '@/core/booking/hours'
import type { LaundryOrder, Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { settle, share } from './rules'

/** What shops earned and were paid. Counted from the orders themselves every time, so it can never drift away from them. */

type Tx = Prisma.TransactionClient
type Sold = LaundryOrder & { couponUse: { isOurs: boolean } | null; tasks: { payPaise: number }[]; claims?: { refundPaise: number; paidBy: string }[] }

/** The fees of the journeys that the shop makes itself. A customer who comes to the counter pays none. */
const ownJourneys = (row: LaundryOrder) => (row.pickupBy === 'infinity' ? 0 : row.pickupPaise) + (row.returnBy === 'infinity' ? 0 : row.returnPaise)
/** What a plan paid for was sold with the plan, so it earns nothing a second time. */
export const settledOf = (row: Sold) =>
  settle({
    servicePaise: row.servicePaise, discountPaise: row.discountPaise, isOurCoupon: row.couponUse?.isOurs ?? false, commissionBps: row.commissionBps, pickupPaise: row.pickupPaise, returnPaise: row.returnPaise,
    platformPaise: row.platformPaise, ridersPaise: row.tasks.reduce((sum, { payPaise }) => sum + payPaise, 0), ownJourneysPaise: ownJourneys(row), spentPaise: row.spentPaise,
  })

const planTotals = (row: { startDay: Date; endDay: Date; refundPaise: number; commissionBps: number; order: { status: string; totalPaise: bigint } }) => {
  const kept = Number(row.order.totalPaise) - row.refundPaise
  if (row.order.status !== 'active') return { earned: kept, later: 0 }
  // A running plan is earned day by day, so there is money to give back when a shop closes.
  const day = 86_400_000
  const all = Math.round((row.endDay.getTime() - row.startDay.getTime()) / day) + 1
  const over = Math.min(all, Math.max(0, Math.round((new Date(`${dateOf(Date.now())}T00:00:00Z`).getTime() - row.startDay.getTime()) / day)))
  const earned = Math.floor((kept * over) / all)
  return { earned, later: kept - earned }
}

type Sums = Omit<Earnings, 'payouts' | 'receipts'>
async function sumsOf(shopIds: string[], client: Tx = db) {
  const empty = (): Sums => ({ servicePaise: 0, plansPaise: 0, journeysPaise: 0, commissionPaise: 0, refundsPaise: 0, earnedPaise: 0, offlinePaise: 0, paidPaise: 0, duePaise: 0, laterPaise: 0 })
  const sums = new Map(shopIds.map((id) => [id, empty()]))
  if (!shopIds.length) return sums
  const [orders, plans, payouts] = await Promise.all([
    client.laundryOrder.findMany({
      where: { shopId: { in: shopIds }, order: { status: { in: ['delivered', 'completed'] } } },
      include: { order: { select: { status: true } }, couponUse: { select: { isOurs: true } }, tasks: { where: { status: 'done' }, select: { payPaise: true } }, claims: { where: { paidBy: 'shop', refundPaise: { gt: 0 }, status: { in: ['decided', 'closed'] } }, select: { refundPaise: true, paidBy: true } } },
    }),
    client.laundrySubscription.findMany({ where: { shopId: { in: shopIds }, isPaid: true, offlineMethod: '' }, include: { order: { select: { status: true, totalPaise: true } } } }),
    client.laundryPayout.groupBy({ by: ['shopId'], where: { shopId: { in: shopIds } }, _sum: { amountPaise: true } }),
  ])
  for (const row of orders) {
    const sum = sums.get(row.shopId)!
    const one = settledOf(row)
    const refunds = row.claims.reduce((total, { refundPaise }) => total + refundPaise, 0)
    // Until the time for complaints is over, the money waits.
    if (row.order.status !== 'completed') {
      sum.laterPaise += one.shopPaise - refunds - row.offlinePaise
      continue
    }
    const journeys = ownJourneys(row)
    sum.journeysPaise += journeys
    sum.servicePaise += one.shopPaise + one.commissionPaise - journeys
    sum.commissionPaise += one.commissionPaise
    sum.refundsPaise += refunds
    sum.offlinePaise += row.offlinePaise
  }
  for (const row of plans) {
    const sum = sums.get(row.shopId)!
    const { earned, later } = planTotals(row)
    sum.plansPaise += earned
    sum.commissionPaise += share(earned, row.commissionBps)
    sum.laterPaise += later - share(later, row.commissionBps)
  }
  for (const { shopId, _sum } of payouts) sums.get(shopId)!.paidPaise = _sum.amountPaise ?? 0
  for (const sum of sums.values()) {
    sum.earnedPaise = sum.servicePaise + sum.plansPaise + sum.journeysPaise - sum.commissionPaise - sum.refundsPaise
    // What the shop took itself is in its hands already. Below zero it owes us, and that stays on the account.
    sum.duePaise = sum.earnedPaise - sum.offlinePaise - sum.paidPaise
  }
  return sums
}

export async function earnings(shopId: string): Promise<Earnings> {
  const [sums, payouts, receipts] = await Promise.all([
    sumsOf([shopId]), db.laundryPayout.findMany({ where: { shopId }, orderBy: { createdAt: 'desc' }, take: 100 }), db.laundryReceipt.findMany({ where: { shopId }, include: { order: { select: { number: true } } }, orderBy: { createdAt: 'desc' }, take: 100 }),
  ])
  return {
    ...sums.get(shopId)!, payouts: payouts.map(({ id, amountPaise, reference, note, createdAt }) => ({ id, amountPaise, reference, note, createdAt: createdAt.toISOString() })),
    receipts: receipts.map(({ id, orderId, order, method, amountPaise, note, createdAt }) => ({ id, orderId, number: order.number, method: method as 'cash', amountPaise, note, createdAt: createdAt.toISOString() })),
  }
}

export async function shopMoney(city = ''): Promise<ShopMoney[]> {
  // Also a shop that was stopped: it can still be owed money.
  const shops = await db.laundryShop.findMany({ where: { approvalStatus: { notIn: ['draft', 'pending'] }, ...(city ? { city: { equals: city, mode: 'insensitive' } } : {}) }, select: { id: true, name: true, ownerName: true, phone: true, city: true }, orderBy: { name: 'asc' }, take: 2000 })
  const sums = await sumsOf(shops.map(({ id }) => id))
  return shops.map((shop) => {
    const { earnedPaise, commissionPaise, paidPaise, duePaise, laterPaise } = sums.get(shop.id)!
    return { shop, earnedPaise, commissionPaise, paidPaise, duePaise, laterPaise }
  })
}

/** Writes down what was already paid by bank or UPI. Never more than is due, and the same reference only once. */
export async function recordPayout(shopId: string, staffId: string, input: RecordPayout) {
  await db.$transaction(async (tx) => {
    // One at a time, so two admins cannot both pay the same money.
    const [shop] = await tx.$queryRaw<object[]>`SELECT id FROM laundry_shops WHERE id = ${shopId}::uuid FOR UPDATE`
    if (!shop) throw ApiError.notFound('Shop')
    if (await tx.laundryPayout.count({ where: { shopId, reference: input.reference } })) throw ApiError.validation({ reference: 'This reference is written down already.' })
    const { duePaise } = (await sumsOf([shopId], tx)).get(shopId)!
    if (input.amountPaise > duePaise) throw ApiError.validation({ amountPaise: `Only Rs ${(Math.max(0, duePaise) / 100).toFixed(2)} is due.` })
    await tx.laundryPayout.create({ data: { ...input, shopId, paidBy: staffId } })
  })
  await recordAudit(staffId, 'laundry.payout.record', 'laundry_shop', shopId, input)
  return earnings(shopId)
}

/** What captains did for laundry in these days. What they are owed or hold is in their one wallet of the core. */
export async function captainMoney(from: string, to: string) {
  const rows = await db.laundryTask.groupBy({
    by: ['driverId'], where: { driverId: { not: null }, status: 'done', doneAt: { gte: new Date(`${from}T00:00:00+05:30`), lt: new Date(new Date(`${to}T00:00:00+05:30`).getTime() + 86_400_000) } }, _sum: { payPaise: true, cashPaise: true }, _count: true,
  })
  const people = await db.account.findMany({ where: { id: { in: rows.flatMap(({ driverId }) => driverId ?? []) } }, select: { id: true, name: true, phone: true } })
  return rows.map(({ driverId, _sum, _count }) => {
    const person = people.find(({ id }) => id === driverId)
    return { id: driverId!, name: person?.name ?? '', phone: person?.phone ?? '', journeys: _count, payPaise: _sum.payPaise ?? 0, cashPaise: _sum.cashPaise ?? 0 }
  })
}
