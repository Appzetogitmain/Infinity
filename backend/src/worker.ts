import { Worker } from 'bullmq'
import { logger } from './config/logger'
import { createWorkerConnection } from './config/redis'
import { JOB_QUEUE, jobs } from './jobs'

const worker = new Worker(
  JOB_QUEUE,
  (job) => {
    const run = jobs[job.name]
    if (!run) throw new Error(`Unknown job: ${job.name}`)
    return run(job)
  },
  { connection: createWorkerConnection() }
)
worker.on('ready', () => logger.info('Worker ready'))
worker.on('failed', (job, error) => logger.error({ job: job?.name, error: error.message }, 'Job failed'))
worker.on('error', (error) => logger.error({ error: error.message }, 'Worker error'))

const shutdown = () => void worker.close().then(() => process.exit(0))
process.once('SIGTERM', shutdown)
process.once('SIGINT', shutdown)
