import type { AdminSummary } from '@contracts/pet-care/admin'
import { registeredWorks } from '@contracts/pet-care'
import { db } from '@/config/database'
import { addDays, dateOf, momentOf, today } from './days'
import { fromAll } from './features'
import { earningsOf } from './money'
import { soldBy } from './earnings.service'
import { visible } from './providers.service'
import { inCare } from './pet-care.flow'
import { getSettings } from './settings.service'
import { withoutUpdate } from './stays.service'

/** The figures on the first page of the admin panel. */
export async function summary(): Promise<AdminSummary> {
  const day = today()
  const { updateAlarmHour } = await getSettings()
  const startsAt = { gte: momentOf(day, '00:00'), lt: momentOf(day, '24:00') }
  const [providers, waitingProviders, endingRegistrations, pets, bookingsToday, walksToday, staying, late, openIncidents, sold, alerts] = await Promise.all([
    db.petProvider.count({ where: visible() }),
    db.petProvider.count({ where: { approvalStatus: 'pending' } }),
    db.petProvider.count({
      where: { approvalStatus: 'approved', works: { hasSome: [...registeredWorks] }, registrationUntil: { lte: dateOf(addDays(day, 30))! } },
    }),
    db.petProfile.count({ where: { isArchived: false } }),
    db.petBooking.count({ where: { startsAt } }),
    db.petWalk.count({ where: { startsAt } }),
    db.petStay.count({ where: { returnedAt: null, order: { status: { in: [...inCare] } } } }),
    withoutUpdate(updateAlarmHour),
    db.petIncident.count({ where: { status: { in: ['open', 'working'] } } }),
    soldBy(db),
    fromAll(({ alerts }) => alerts?.()),
  ])
  const { soldPaise, commissionPaise } = earningsOf(sold, 0)
  return { providers, waitingProviders, endingRegistrations, pets, bookingsToday, walksToday, staying, missingUpdates: late.length, openIncidents, soldPaise, commissionPaise, alerts }
}
