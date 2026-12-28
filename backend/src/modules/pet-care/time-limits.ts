import './register'
import { closeLessons, declineUnanswered } from './bookings.service'
import { features } from './features'
import { keepPackLimits } from './packs.service'
import { keepStayLimits } from './stays.service'
import { closeUnfilled, deleteOldRoutes } from './walks.service'

/** One job of the worker for every time limit of this module. */
export async function keepTimeLimits() {
  const jobs = [declineUnanswered, closeLessons, closeUnfilled, deleteOldRoutes, keepStayLimits, keepPackLimits, ...features.flatMap(({ keepLimits }) => keepLimits ?? [])]
  const errors: unknown[] = []
  // One bad row does not stop the time limits of everything else.
  for (const job of jobs) {
    try {
      await job()
    } catch (error) {
      errors.push(error)
    }
  }
  if (errors.length) throw new AggregateError(errors, `${errors.length} time limits of Pet Care failed: ${errors.map(String).join('; ').slice(0, 500)}`)
}
