import { Router } from 'express'
import { brandContactSchema, businessSetupSchema } from '@contracts/business'
import { parse } from '../../utils/parse'
import { recordAudit } from '../audit/audit'
import { staffOf } from '../auth/auth.routes'
import { getAppSettings, saveAppSettings } from './app-settings'

/** One row of app_settings, holding the whole form. Every field is empty until an admin saves it. */
function page(row: string, schema: typeof businessSetupSchema | typeof brandContactSchema) {
  return Router()
    .get('/', async (_req, res) => {
      const { keys } = await getAppSettings()
      res.json({ success: true, data: schema.parse(JSON.parse(keys[row]?.value ?? '{}')) })
    })
    .put('/', async (req, res) => {
      const data = parse(schema, req.body)
      await saveAppSettings({ [row]: JSON.stringify(data) }, staffOf(res).id)
      await recordAudit(staffOf(res).id, 'business.update', 'app_settings', row)
      res.json({ success: true, data })
    })
}

export const businessSetupRoutes = page('BUSINESS_SETUP', businessSetupSchema)
export const brandContactRoutes = page('BRAND_CONTACT', brandContactSchema)
