import { logger } from '@/config/logger'
import * as contracts from './contracts.service'
import { settleHandedOver } from './floor.service'
import { allocateWaiting } from './orders.service'

/** Runs every minute: starts paid contracts, ends old quotes, reserves stock that was left over, and measures the day once. */
export async function sweep() {
  let failed = 0
  for (const work of [contracts.keepTimeLimits, allocateWaiting, () => settleHandedOver(), contracts.measure]) {
    try {
      await work()
    } catch (error) {
      failed++
      logger.warn({ error: (error as Error).message }, 'Warehousing sweep: one part was not done')
    }
  }
  return { failed }
}
