import { Router } from 'express'
import type { Health } from '@contracts/health'
import { db } from '../../config/database'
import { redis } from '../../config/redis'

const state = (check: Promise<unknown>) =>
  check.then(
    () => 'up' as const,
    () => 'down' as const
  )

export const healthRoutes = Router().get('/', async (_req, res) => {
  const [database, cache] = await Promise.all([state(db.$queryRaw`SELECT 1`), state(redis.ping())])
  const status = database === 'up' && cache === 'up' ? 'ok' : 'degraded'
  const data: Health = { status, services: { database, redis: cache }, time: new Date().toISOString() }
  res.status(status === 'ok' ? 200 : 503).json({ success: true, data })
})
