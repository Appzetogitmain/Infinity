import { Router } from 'express'
import { captainPayChangeSchema, captainPaySchema } from '@contracts/captain-pay'
import { parse } from '../../utils/parse'
import { recordAudit } from '../audit/audit'
import { staffOf } from '../auth/auth.routes'
import { getAppSetting, saveAppSettings } from './app-settings'

const row = 'CAPTAIN_PAY'

/**
 * The one rule for what a captain earns for a delivery, for every module. Until an admin saves it, it is null
 * and the module uses its own settings, so nobody's pay changes by itself.
 */
export async function getCaptainPay() {
  return captainPaySchema.parse(JSON.parse((await getAppSetting(row)) ?? '{}'))
}

export const captainPayRoutes = Router()
  .get('/', async (_req, res) => {
    res.json({ success: true, data: await getCaptainPay() })
  })
  .put('/', async (req, res) => {
    const data = parse(captainPayChangeSchema, req.body)
    await saveAppSettings({ [row]: JSON.stringify(data) }, staffOf(res).id)
    await recordAudit(staffOf(res).id, 'captain-pay.update', 'app_settings', row, data)
    res.json({ success: true, data })
  })
