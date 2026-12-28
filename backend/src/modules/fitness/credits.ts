import { db } from '@/config/database'
import { postEntry } from '@/core/payments/wallet'
import type { Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { dayName, tell } from './tell'
import { fromDate } from './rules'

/** The sessions of a package. They are taken and given back only while its row is locked. */

type Tx = Prisma.TransactionClient

const lock = (tx: Tx, id: string) => tx.$queryRaw`SELECT order_id FROM fitness_packages WHERE order_id = ${id}::uuid FOR UPDATE`

/** Why a package does not pay for this. Empty when it does. */
export function packageProblem(row: { status: string; service: string; batchId: string | null; startDay: string; endDay: string; sessions: number; used: number }, service: string, day: string) {
  if (row.status !== 'active' || row.batchId) return 'This package cannot be used.'
  if (row.service !== service) return 'This package is for another service.'
  if (day < row.startDay || day > row.endDay) return `This package can be used until ${dayName(row.endDay)}.`
  return row.used < row.sessions ? '' : 'All sessions of this package are booked.'
}

/** Only the customer's own package, at this venue. */
export async function takeCredit(tx: Tx, id: string, customerId: string, venueId: string, service: string, day: string) {
  await lock(tx, id)
  const row = await tx.fitnessPackage.findFirst({ where: { orderId: id, venueId, order: { customerId } }, include: { order: true } })
  if (!row) throw ApiError.notFound('Package')
  const problem = packageProblem({ ...row, status: row.order.status, startDay: fromDate(row.startDay), endDay: fromDate(row.endDay) }, service, day)
  if (problem) throw ApiError.conflict(problem, 'NO_SESSIONS')
  await tx.fitnessPackage.update({ where: { orderId: id }, data: { used: { increment: 1 } } })
}
/** The caller makes sure this happens once: a booking is cancelled only once. */
export async function giveBack(tx: Tx, id: string) {
  await lock(tx, id)
  await tx.fitnessPackage.updateMany({ where: { orderId: id, used: { gt: 0 } }, data: { used: { decrement: 1 } } })
}

/** One date of a batch does not take place: everyone gets its share of the fee back, and only once. */
export async function refundBatchDate(sessionId: string, reason: string) {
  const link = await db.fitnessBatchSession.findUnique({ where: { sessionId }, include: { batch: { include: { _count: { select: { sessions: true } } } }, session: true } })
  if (!link) return
  const rows = await db.fitnessPackage.findMany({ where: { batchId: link.batchId, order: { status: { in: ['active', 'expired'] } } }, include: { order: true } })
  for (const { orderId, order, sessions } of rows) {
    const reference = `fitness-batch:${orderId}:${sessionId}`
    const isNew = await db.$transaction(async (tx) => {
      await lock(tx, orderId)
      const row = await tx.fitnessPackage.findUniqueOrThrow({ where: { orderId } })
      if (row.paymentStatus !== 'paid' || (await tx.walletEntry.count({ where: { reference } }))) return false
      const total = Number(order.totalPaise)
      const amountPaise = Math.min(Math.floor(total / sessions), total - row.refundPaise)
      await postEntry(tx, { accountId: order.customerId, amountPaise, kind: 'refund', reference })
      await tx.fitnessPackage.update({ where: { orderId }, data: { refundPaise: { increment: amountPaise } } })
      return true
    })
    if (isNew) tell({ orderId, customerId: order.customerId }, `${link.batch.name}: one date is cancelled`, `${reason} Its share of the fee is in your Infinity balance.`)
  }
}
