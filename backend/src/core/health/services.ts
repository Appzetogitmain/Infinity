import { db } from '../../config/database'
import { redis } from '../../config/redis'

const state = (check: Promise<unknown>) =>
  check.then(
    () => 'up' as const,
    () => 'down' as const
  )

export async function checkServices() {
  const [database, cache] = await Promise.all([state(db.$queryRaw`SELECT 1`), state(redis.ping())])
  return { database, redis: cache }
}
