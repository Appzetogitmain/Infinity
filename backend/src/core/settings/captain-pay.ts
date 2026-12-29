import { Router } from 'express'
import { captainPayChangeSchema, captainPaySchema } from '@contracts/captain-pay'
import { parse } from '../../utils/parse'
import { recordAudit } from '../audit/audit'
import { staffOf } from '../auth/auth.routes'
import { getAppSetting, saveAppSettings } from './app-settings'

const row = 'CAPTAIN_PAY'

/**
 * The one rule for what captains get, for every module. A half that was never saved is null: the module then
 * uses its own settings, so nobody's pay changes until an admin sets it here.
 */
export async function getCaptainPay() {
  return captainPaySchema.parse(JSON.parse((await getAppSetting(row)) ?? '{}'))
}

export const captainPayRoutes = Router()
  .get('/', async (_req, res) => {
    res.json({ success: true, data: await getCaptainPay() })
  })
  .put('/', async (req, res) => {
    const changes = parse(captainPayChangeSchema, req.body)
    const data = captainPaySchema.parse({ ...(await getCaptainPay()), ...changes })
    await saveAppSettings({ [row]: JSON.stringify(data) }, staffOf(res).id)
    await recordAudit(staffOf(res).id, 'captain-pay.update', 'app_settings', row, changes)
    res.json({ success: true, data })
  })
