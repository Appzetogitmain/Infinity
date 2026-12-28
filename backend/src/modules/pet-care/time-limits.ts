import './register'
import { declineUnanswered } from './bookings.service'
import { features } from './features'
import { keepPackLimits } from './packs.service'
import { keepStayLimits } from './stays.service'
import { closeUnfilled, deleteOldRoutes } from './walks.service'

/** One job of the worker for every time limit of this module. */
export async function keepTimeLimits() {
  await declineUnanswered()
  await closeUnfilled()
  await deleteOldRoutes()
  await keepStayLimits()
  await keepPackLimits()
  for (const { keepLimits } of features) await keepLimits?.()
}
