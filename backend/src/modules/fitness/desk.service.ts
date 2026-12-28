import type { OfflineSaleDto, OfflineSaleInput } from '@contracts/fitness/services'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import { ApiError } from '@/utils/ApiError'
import * as batches from './batches.service'
import * as bookings from './bookings.service'
import * as memberships from './memberships.service'
import type { Offline } from './offline'
import * as packages from './packages.service'
import { dayIn } from './rules'

/** Sales at the desk. The customer is found by phone, and sees everything as soon as they log in with that phone. */

async function customerBy(phone: string, name: string) {
  await db.account.createMany({ data: [{ phone, role: 'customer', name }], skipDuplicates: true })
  const account = await db.account.findUniqueOrThrow({ where: { phone_role: { phone, role: 'customer' } } })
  if (!account.isActive) throw ApiError.conflict('This customer is blocked. Please contact support.', 'ACCOUNT_BLOCKED')
  return { id: account.id, phone, name: account.name || name }
}

export async function sell(venueId: string, takenBy: string, input: OfflineSaleInput, key: string) {
  const customer = await customerBy(input.phone, input.name)
  const offline: Offline = { method: input.method, note: input.note, takenBy }
  const { expectedTotalPaise, planId, offerId, batchId, sessionId, slot } = input
  const common = { expectedTotalPaise, cautionRead: true as const }
  // What is sold must belong to this venue: the ids come from outside.
  const isOurs = await (planId ? db.fitnessPlan.count({ where: { id: planId, venueId } }) : offerId ? db.fitnessOffer.count({ where: { id: offerId, venueId } }) : batchId ? db.fitnessBatch.count({ where: { id: batchId, venueId } })
    : sessionId ? db.fitnessSession.count({ where: { id: sessionId, venueId } }) : db.fitnessResource.count({ where: { id: slot!.resourceId, venueId } }))
  if (!isOurs) throw ApiError.notFound('What you sell')
  const sold = planId ? await memberships.buy(customer, { ...common, planId, startDay: input.startDay ?? dayIn(new Date()), coupon: '' }, key, offline)
    : offerId ? await packages.buy(customer, { ...common, offerId, coupon: '' }, key, offline)
    : batchId ? await batches.enrol(customer, { ...common, batchId, coupon: '' }, key, offline)
    : sessionId ? await bookings.bookClass(customer, { ...common, sessionId, guests: [], useMembership: false, joinWaitlist: false }, key, offline)
    : await bookings.bookSlot(customer, { ...common, ...slot!, guests: [], goal: '' }, key, offline)
  await recordAudit(takenBy, 'fitness.offline.sale', 'order', sold.id, { venueId, method: input.method, amountPaise: expectedTotalPaise })
  return { id: sold.id }
}

export const sales = async (venueId: string): Promise<OfflineSaleDto[]> =>
  (await db.fitnessOfflineSale.findMany({ where: { venueId }, orderBy: { createdAt: 'desc' }, take: 300 })).map(({ orderId, what, customerName, method, amountPaise, note, createdAt }) => ({
    orderId, what, customerName, method: method as OfflineSaleDto['method'], amountPaise, note, createdAt: createdAt.toISOString(),
  }))

/** Without a phone at hand: the same checks as with a code, and who did it and why is written down. */
export async function letIn(venueId: string, actorId: string, membershipId: string, reason: string) {
  const visit = await memberships.checkIn(venueId, membershipId)
  await recordAudit(actorId, 'fitness.checkin.manual', 'fitness_membership', membershipId, { venueId, reason })
  return { id: visit.id, customerName: visit.customerName, what: visit.what, people: visit.people, at: visit.createdAt.toISOString() }
}
