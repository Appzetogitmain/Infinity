import type { Job } from 'bullmq'
import { cancelUnanswered } from '../modules/food/orders.service'
import { cancelUnanswered as cancelUnansweredGrocery } from '../modules/grocery/orders.service'

/** Background jobs by name. Core and modules add theirs here in Milestone 1. */
export const jobs: Record<string, (job: Job) => Promise<unknown>> = {
  ping: async () => 'pong',
  'food.cancel-unanswered': cancelUnanswered,
  'grocery.cancel-unanswered': cancelUnansweredGrocery,
}

/** Jobs that repeat, with the time between two runs in milliseconds. */
export const schedules: Record<string, number> = {
  'food.cancel-unanswered': 60_000,
  'grocery.cancel-unanswered': 60_000,
}

export const JOB_QUEUE = 'infinity-jobs'
