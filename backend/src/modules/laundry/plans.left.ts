import { dateOf } from '@/core/booking/hours'
import type { Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'

/** What a customer's plan still has. Counted from its uses every time, so it can never drift away from them. */

type Tx = Prisma.TransactionClient

/** `exceptOrderId`: the bill of that order is made again, so what it holds now is free for it. */
export async function leftOf(client: Tx, subscriptionId: string, customerId: string, shopId: string, exceptOrderId?: string) {
  const plan = await client.laundrySubscription.findFirst({ where: { orderId: subscriptionId, customerId, shopId }, include: { order: { select: { status: true } } } })
  if (!plan) throw ApiError.notFound('Plan')
  const { _sum } = await client.laundryPlanUse.aggregate({
    where: { subscriptionId, status: { in: ['held', 'used'] }, ...(exceptOrderId ? { orderId: { not: exceptOrderId } } : {}) }, _sum: { grams: true, pieces: true, pickups: true },
  })
  const left = { grams: plan.grams - (_sum.grams ?? 0), pieces: plan.pieces - (_sum.pieces ?? 0), pickups: plan.pickups - (_sum.pickups ?? 0), extraKgPaise: plan.extraKgPaise }
  const today = dateOf(Date.now())
  const [first, last] = [plan.startDay, plan.endDay].map((date) => date.toISOString().slice(0, 10)) as [string, string]
  // An order that was accepted keeps the terms it had, also when the plan ends meanwhile.
  const problem = exceptOrderId
    ? ''
    : plan.order.status !== 'active' || today > last
      ? 'This plan is not active any more.'
      : today < first
        ? `This plan starts on ${first}.`
        : plan.pausedFrom
          ? 'This plan is paused. Start it again first.'
          : left.pickups <= 0
            ? 'All pickups of this plan are used. Buy another plan or order without it.'
            : ''
  return { ...left, problem }
}

/** Two orders on one plan wait for each other, so both cannot take the last kilo. */
export const lockPlan = (tx: Tx, subscriptionId: string) => tx.$queryRaw`SELECT order_id FROM laundry_subscriptions WHERE order_id = ${subscriptionId}::uuid FOR UPDATE`
