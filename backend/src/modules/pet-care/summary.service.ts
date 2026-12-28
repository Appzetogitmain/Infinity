import type { AdminSummary } from '@contracts/pet-care/admin'
import { db } from '@/config/database'
import { addDays, dateOf, momentOf, today } from './days'
import { earningsOf } from './money'
import { soldBy } from './earnings.service'
import { visible } from './providers.service'

/** The figures on the first page of the admin panel. */
export async function summary(): Promise<AdminSummary> {
  const day = today()
  const startsAt = { gte: momentOf(day, '00:00'), lt: momentOf(day, '24:00') }
  const [providers, waitingProviders, endingRegistrations, pets, bookingsToday, walksToday, openIncidents, sold] = await Promise.all([
    db.petProvider.count({ where: visible() }),
    db.petProvider.count({ where: { approvalStatus: 'pending' } }),
    db.petProvider.count({
      where: { approvalStatus: 'approved', works: { has: 'veterinary' }, registrationUntil: { lte: dateOf(addDays(day, 30))! } },
    }),
    db.petProfile.count({ where: { isArchived: false } }),
    db.petBooking.count({ where: { startsAt } }),
    db.petWalk.count({ where: { startsAt } }),
    db.petIncident.count({ where: { status: { in: ['open', 'working'] } } }),
    soldBy(db),
  ])
  const { soldPaise, commissionPaise } = earningsOf(sold, 0)
  return { providers, waitingProviders, endingRegistrations, pets, bookingsToday, walksToday, openIncidents, soldPaise, commissionPaise }
}
