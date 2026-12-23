import type { Job } from 'bullmq'

/** Background jobs by name. Core and modules add theirs here in Milestone 1. */
export const jobs: Record<string, (job: Job) => Promise<unknown>> = {
  ping: async () => 'pong',
}

export const JOB_QUEUE = 'infinity-jobs'
