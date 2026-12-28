import { logger } from '@/config/logger'
import * as bookings from './bookings.service'
import * as closures from './closures.service'
import * as memberships from './memberships.service'
import * as packages from './packages.service'

/**
 * Runs every minute: gives up unpaid places, passes offers on along the waitlist, finishes classes that are over and
 * keeps memberships in line with the calendar. It also sends the reminders.
 */
export async function sweep() {
  const work = [...(await bookings.overdue()), ...(await memberships.overdue()), ...(await packages.overdue()), ...(await closures.overdue())]
  let failed = 0
  for (const run of work) {
    try {
      await run()
    } catch (error) {
      failed++
      logger.warn({ error: (error as Error).message }, 'Fitness sweep: one change was not made')
    }
  }
  return { done: work.length - failed, failed }
}
