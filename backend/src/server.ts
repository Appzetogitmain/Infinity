import { app } from './app'
import { db } from './config/database'
import { env } from './config/env'
import { logger } from './config/logger'
import { redis } from './config/redis'

const server = app.listen(env.PORT, (error) => {
  if (error) throw error
  logger.info(`API ready on http://localhost:${env.PORT}/api/v1/health`)
})

/** Finishes open requests before closing. */
function shutdown() {
  setTimeout(() => process.exit(1), 10_000).unref()
  server.close(async () => {
    await db.$disconnect()
    redis.disconnect()
    process.exit(0)
  })
}
process.once('SIGTERM', shutdown)
process.once('SIGINT', shutdown)
