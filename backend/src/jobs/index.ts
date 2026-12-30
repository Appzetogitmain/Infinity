import type { Job } from 'bullmq'
import { sweep as sweepB2b } from '../modules/b2b/orders.service'
import { sweepSales } from '../modules/beauty/sales.service'
import { sweepVisits } from '../modules/beauty/visits.service'
import { cancelUnanswered } from '../modules/food/orders.service'
import { sweep as sweepFitness } from '../modules/fitness/sweep'
import { cancelUnanswered as cancelUnansweredGrocery } from '../modules/grocery/orders.service'
import { sweepAppointments } from '../modules/healthcare/appointments.service'
import { sweepLaundry } from '../modules/laundry/sweep'
import { sweep } from '../modules/mobility/dispatch.service'
import { releaseUnpaidRentals } from '../modules/mobility/rental.service'
import { keepTimeLimits } from '../modules/pet-care/time-limits'
import { sweep as sweepWarehousing } from '../modules/warehousing/sweep'

/** Background jobs by name. Core and modules add theirs here in Milestone 1. */
export const jobs: Record<string, (job: Job) => Promise<unknown>> = {
  ping: async () => 'pong',
  'food.cancel-unanswered': cancelUnanswered,
  'fitness.sweep': sweepFitness,
  'grocery.cancel-unanswered': cancelUnansweredGrocery,
  'healthcare.sweep': sweepAppointments,
  'laundry.sweep': sweepLaundry,
  'mobility.sweep': sweep,
  'mobility.release-rentals': releaseUnpaidRentals,
  'b2b.sweep': sweepB2b,
  'beauty.sweep': sweepVisits,
  'pet-care.time-limits': keepTimeLimits,
  'beauty.sweep-sales': sweepSales,
  'warehousing.sweep': sweepWarehousing,
}

/** Jobs that repeat, with the time between two runs in milliseconds. */
export const schedules: Record<string, number> = {
  'food.cancel-unanswered': 60_000,
  'fitness.sweep': 60_000,
  'grocery.cancel-unanswered': 60_000,
  'healthcare.sweep': 60_000,
  'laundry.sweep': 60_000,
  'mobility.sweep': 3_000,
  'mobility.release-rentals': 60_000,
  'b2b.sweep': 300_000,
  'beauty.sweep': 60_000,
  'pet-care.time-limits': 60_000,
  'beauty.sweep-sales': 60_000,
  'warehousing.sweep': 60_000,
}

export const JOB_QUEUE = 'infinity-jobs'
