import { Router } from 'express'
import { deliveryLimitsSchema } from '@contracts/grocery/delivery'
import { staffOf } from '@/core/auth/auth.routes'
import { parse } from '@/utils/parse'
import { getLimits, saveLimits } from './delivery.service'

/** It has no login check of its own: mount it in the admin routes of grocery.routes.ts, after requireStaff('admin'). */
export const deliveryAdminRoutes = Router()
  .get('/delivery-limits', async (_req, res) => {
    res.json({ success: true, data: await getLimits() })
  })
  .put('/delivery-limits', async (req, res) => {
    res.json({ success: true, data: await saveLimits(parse(deliveryLimitsSchema, req.body), staffOf(res).id) })
  })
