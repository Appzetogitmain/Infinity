import { logger } from '@/config/logger'
import { watchSensors } from './cold.service'
import * as contracts from './contracts.service'
import { issue } from './invoices.service'
import { settleHandedOver } from './floor.service'
import { allocateWaiting } from './orders.service'
import { decideLate } from './returns.service'
import { tellLowStock } from './stock.service'

/** Runs every minute: starts paid contracts, ends old quotes, reserves stock that was left over, and measures the day once. Then it writes the invoices of the last month, tells sellers what runs low, uses their rule for returns nobody decided, and watches the sensors. */
export async function sweep() {
  let failed = 0
  for (const work of [contracts.keepTimeLimits, allocateWaiting, () => settleHandedOver(), contracts.measure, issue, tellLowStock, decideLate, watchSensors]) {
    try {
      await work()
    } catch (error) {
      failed++
      logger.warn({ error: (error as Error).message }, 'Warehousing sweep: one part was not done')
    }
  }
  return { failed }
}
