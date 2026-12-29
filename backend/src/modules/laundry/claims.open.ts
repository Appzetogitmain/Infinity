import type { ClaimDto } from '@contracts/laundry'
import { db } from '@/config/database'
import { HOUR } from './rules'
import { getSettings } from './settings.service'
import { caseParts, itemDto, newNumber, quoteDto, whole } from './store'

/** Opens a case. What is known at this moment is copied into it, so later changes cannot hide anything. */

type New = { orderId: string; customerId: string; problem: ClaimDto['problem']; itemIds?: string[]; details: string; photos?: string[]; reviewOfId?: string }

export async function openClaim({ orderId, customerId, problem, itemIds = [], details, photos = [], reviewOfId }: New) {
  const [row, handovers, workLogs, weighings, settings] = await Promise.all([
    db.laundryOrder.findUniqueOrThrow({ where: { orderId }, include: whole }), db.laundryHandover.findMany({ where: { orderId }, orderBy: { createdAt: 'asc' } }), db.laundryWorkLog.findMany({ where: { orderId }, orderBy: { createdAt: 'asc' } }),
    db.laundryWeighing.findMany({ where: { orderId }, orderBy: { createdAt: 'asc' } }), getSettings(),
  ])
  const snapshot = {
    status: row.order.status, paidPaise: row.paidPaise, refundPaise: row.refundPaise, items: row.items.map(itemDto), bags: row.bagList.map(({ code, kind, holder, rack, isMissing }) => ({ code, kind, holder, rack, isMissing })),
    quotes: row.quotes.map(quoteDto), handovers: handovers.map((one) => ({ from: one.fromHolder, to: one.toHolder, bagCodes: one.bagCodes, proof: one.proof, note: one.note, at: one.createdAt.toISOString() })),
    work: workLogs.map((one) => ({ itemId: one.itemId, from: one.fromStage, to: one.toStage, note: one.note, at: one.createdAt.toISOString() })), weighings: weighings.map((one) => ({ itemId: one.itemId, grossGrams: one.grossGrams, tareGrams: one.tareGrams })),
  }
  // A lost bag cannot wait for the usual time.
  const hours = problem === 'lost_bag' || problem === 'missing' ? Math.min(4, settings.claimUpdateHours) : settings.claimUpdateHours
  return db.laundryClaim.create({ data: { number: newNumber('LC'), orderId, customerId, problem, itemIds, details, photos, snapshot, nextUpdateAt: new Date(Date.now() + hours * HOUR), ...(reviewOfId ? { reviewOfId } : {}) }, include: caseParts })
}

/** The shop or a rider found the problem before the customer did. One open case for each kind is enough. */
export async function openForShop(orderId: string, _actorId: string, problem: 'missing' | 'lost_bag', details: string) {
  if (await db.laundryClaim.count({ where: { orderId, problem, status: { in: ['open', 'checking'] } } })) return
  const { customerId } = await db.order.findUniqueOrThrow({ where: { id: orderId }, select: { customerId: true } })
  await openClaim({ orderId, customerId, problem, details })
}
