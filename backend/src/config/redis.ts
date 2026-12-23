import { Redis } from 'ioredis'
import { env } from './env'
import { logger } from './logger'

/** For requests: fails quickly when Redis is down. */
export const redis = new Redis(env.REDIS_URL, { maxRetriesPerRequest: 1, commandTimeout: 3000 })
redis.on('error', (error) => logger.error({ error: error.message }, 'Redis error'))

/** For BullMQ workers, which must wait for Redis to come back. */
export const createWorkerConnection = () => {
  const connection = new Redis(env.REDIS_URL, { maxRetriesPerRequest: null })
  connection.on('error', (error) => logger.error({ error: error.message }, 'Redis error'))
  return connection
}
