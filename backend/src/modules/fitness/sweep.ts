import { logger } from '@/config/logger'
import * as bookings from './bookings.service'
import * as memberships from './memberships.service'

/**
 * Runs every minute: gives up unpaid places, passes offers on along the waitlist, finishes classes that are over and
 * keeps memberships in line with the calendar.
 */
export async function sweep() {
  const work = [...(await bookings.overdue()), ...(await memberships.overdue())]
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
