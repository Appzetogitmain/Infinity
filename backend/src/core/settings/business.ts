import { Router } from 'express'
import { businessSetupSchema } from '@contracts/business'
import { parse } from '../../utils/parse'
import { recordAudit } from '../audit/audit'
import { staffOf } from '../auth/auth.routes'
import { getAppSettings, saveAppSettings } from './app-settings'

/** One row of app_settings, holding the whole form. Every field is empty until an admin saves it. */
const row = 'BUSINESS_SETUP'

async function saved() {
  const { keys } = await getAppSettings()
  return businessSetupSchema.parse(JSON.parse(keys[row]?.value ?? '{}'))
}

export const businessSetupRoutes = Router()
  .get('/', async (_req, res) => {
    res.json({ success: true, data: await saved() })
  })
  .put('/', async (req, res) => {
    const data = parse(businessSetupSchema, req.body)
    await saveAppSettings({ [row]: JSON.stringify(data) }, staffOf(res).id)
    await recordAudit(staffOf(res).id, 'business.update', 'app_settings', row)
    res.json({ success: true, data })
  })

/** Needs no login: the login screens themselves show the logo. Nothing else of the form is given out. */
export const brandRoutes = Router().get('/', async (_req, res) => {
  const { logoUrl } = await saved()
  res.json({ success: true, data: { logoUrl } })
})
