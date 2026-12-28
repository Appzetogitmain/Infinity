import type { ProviderMoney, RecordPayout } from '@contracts/pet-care/admin'
import type { Earnings, ProviderSummary } from '@contracts/pet-care/partner'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import type { PetPayout, Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { momentOf, today } from './days'
import { features } from './features'
import { inCare } from './pet-care.flow'
import { packEarned } from './packs.service'
import { earningsOf, type Sold } from './money'
import { withoutUpdate } from './stays.service'
import { getSettings } from './settings.service'
import { stayEarned } from './stays.rules'

/** Ended for good. The visit fee that was kept from a cancelled booking is the partner's too. */
const finished = { order: { status: { in: ['completed', 'returned', 'refused', 'no_show', 'cancelled'] } } }
const columns = { providerId: true, paidOnlinePaise: true, paidCashPaise: true, refundPaise: true, commissionBps: true } as const

type Client = Prisma.TransactionClient
export async function soldBy(client: Client, providerId?: string) {
  const where = { ...finished, ...(providerId ? { providerId } : {}) }
  const [bookings, walks, stays, packs, others] = await Promise.all([
    client.petBooking.findMany({ where, select: columns }), client.petWalk.findMany({ where, select: columns }),
    client.petStay.findMany({ where, include: { order: true, lines: true } }),
    client.petPack.findMany({ where: { paidOnlinePaise: { gt: 0 }, ...(providerId ? { providerId } : {}) }, include: { order: true, entries: true } }),
    Promise.all(features.map(({ order }) => order?.earned(client, providerId) ?? [])),
  ])
  return [...bookings, ...walks, ...stays.map(stayEarned), ...packs.map(packEarned), ...others.flat()] satisfies (Sold & { providerId: string | null })[]
}
const sum = (payouts: PetPayout[]) => payouts.reduce((total, { amountPaise }) => total + amountPaise, 0)

export async function earnings(providerId: string, client: Client = db): Promise<Earnings> {
  const [sold, payouts] = await Promise.all([
    soldBy(client, providerId), client.petPayout.findMany({ where: { providerId }, orderBy: { createdAt: 'desc' } }),
  ])
  return {
    ...earningsOf(sold, sum(payouts)),
    payouts: payouts.slice(0, 100).map(({ id, amountPaise, reference, note, createdAt }) => ({ id, amountPaise, reference, note, createdAt: createdAt.toISOString() })),
  }
}

/** Every partner who was ever approved, or who has money here. */
export async function money(): Promise<ProviderMoney[]> {
  const [providers, sold, payouts] = await Promise.all([
    db.petProvider.findMany({ orderBy: { name: 'asc' }, take: 5000 }), soldBy(db), db.petPayout.findMany(),
  ])
  return providers
    .map(({ id, name, ownerName, phone, city, approvalStatus }) => {
      const own = <T extends { providerId: string | null }>(rows: T[]) => rows.filter((row) => row.providerId === id)
      const paid = own(payouts)
      return { isShown: approvalStatus === 'approved' || own(sold).length > 0 || paid.length > 0, provider: { id, name, ownerName, phone, city }, ...earningsOf(own(sold), sum(paid)) }
    })
    .filter(({ isShown }) => isShown)
    .map(({ provider, soldPaise, commissionPaise, cashPaise, paidPaise, duePaise }) => ({ provider, soldPaise, commissionPaise, cashPaise, paidPaise, duePaise }))
}

/** Writes down a payment made by bank or UPI. Never more than is due, and two admins cannot pay the same money. */
export async function recordPayout(staffId: string, providerId: string, input: RecordPayout) {
  await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM pet_providers WHERE id = ${providerId}::uuid FOR UPDATE`
    if (!(await tx.petProvider.findUnique({ where: { id: providerId } }))) throw ApiError.notFound('Partner')
    const { duePaise } = await earnings(providerId, tx)
    if (input.amountPaise > duePaise) throw ApiError.validation({ amountPaise: `At most ₹${(Math.max(0, duePaise) / 100).toFixed(2)} is due.` })
    await tx.petPayout.create({ data: { ...input, providerId, paidBy: staffId } })
  })
  await recordAudit(staffId, 'pet-care.payout', 'pet_provider', providerId, input)
  return earnings(providerId)
}

/** The figures on the first page of a partner. */
export async function summaryOf(providerId: string): Promise<ProviderSummary> {
  const day = today()
  const startsAt = { gte: momentOf(day, '00:00'), lt: momentOf(day, '24:00') }
  const { updateDueHour } = await getSettings()
  const [waiting, bookings, petsHereNow, walksToday, staying, staysWaiting, late] = await Promise.all([
    db.petBooking.count({ where: { providerId, order: { status: 'requested' } } }),
    db.petBooking.count({ where: { providerId, startsAt, order: { status: { in: ['confirmed', 'checked_in', 'in_service', 'completed'] } } } }),
    db.petBooking.count({ where: { providerId, order: { status: { in: ['checked_in', 'in_service'] } } } }),
    db.petWalk.count({ where: { providerId, startsAt, order: { status: { in: ['assigned', 'pet_received', 'in_progress', 'incident', 'returned'] } } } }),
    db.petStay.count({ where: { providerId, returnedAt: null, order: { status: { in: [...inCare] } } } }),
    db.petStay.count({ where: { providerId, order: { status: 'requested' } } }),
    withoutUpdate(updateDueHour, providerId),
  ])
  return { waiting, today: bookings, petsHereNow, walksToday, staying, staysWaiting, missingUpdates: late.length }
}
