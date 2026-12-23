import { Router } from 'express'
import type { Health } from '@contracts/health'
import { checkServices } from './services'

export const healthRoutes = Router().get('/', async (_req, res) => {
  const services = await checkServices()
  const status = services.database === 'up' && services.redis === 'up' ? 'ok' : 'degraded'
  const data: Health = { status, services, time: new Date().toISOString() }
  res.status(status === 'ok' ? 200 : 503).json({ success: true, data })
})
