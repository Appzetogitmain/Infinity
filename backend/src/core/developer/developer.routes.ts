import { Router } from 'express'
import { updateEnvSettingsSchema, updateModuleFlagsSchema } from '@contracts/admin'
import packageJson from '../../../package.json'
import { db } from '../../config/database'
import { env, serverSettings } from '../../config/env'
import { parse } from '../../utils/parse'
import { recordAudit } from '../audit/audit'
import { authRoutes, requireStaff, staffOf } from '../auth/auth.routes'
import { checkServices } from '../health/services'
import { getAppSettings, saveAppSettings } from '../settings/app-settings'
import { getModuleFlags, setModuleFlags } from '../settings/module-flags'

const developer = requireStaff('developer')

export const developerRoutes = Router()
  .use(authRoutes('developer'))
  .get('/overview', developer, async (_req, res) => {
    const services = await checkServices()
    res.json({
      success: true,
      data: {
        version: packageJson.version,
        environment: env.NODE_ENV,
        node: process.version,
        uptimeSeconds: Math.round(process.uptime()),
        memoryMb: Math.round(process.memoryUsage().rss / 1_048_576),
        services,
        modules: await getModuleFlags(),
      },
    })
  })
  .get('/feature-flags', developer, async (_req, res) => {
    res.json({ success: true, data: await getModuleFlags() })
  })
  .patch('/feature-flags', developer, async (req, res) => {
    const changes = parse(updateModuleFlagsSchema, req.body)
    const data = await setModuleFlags(changes)
    await recordAudit(staffOf(res).id, 'feature-flags.update', 'module_settings', undefined, changes)
    res.json({ success: true, data })
  })
  .get('/env-settings', developer, async (_req, res) => {
    res.set('Cache-Control', 'no-store')
    res.json({ success: true, data: await getAppSettings() })
  })
  .patch('/env-settings', developer, async (req, res) => {
    const changes = parse(updateEnvSettingsSchema, req.body)
    await saveAppSettings(changes, staffOf(res).id)
    // Names only: the values never go into the audit log.
    const names = { keys: Object.keys(changes) }
    await recordAudit(staffOf(res).id, 'env-settings.update', 'app_settings', undefined, names)
    res.set('Cache-Control', 'no-store')
    res.json({ success: true, data: await getAppSettings() })
  })
  .get('/server-env', developer, (_req, res) => {
    res.json({ success: true, data: serverSettings() })
  })
  .get('/accounts', developer, async (_req, res) => {
    const data = await db.adminUser.findMany({
      where: { isDeveloper: true },
      select: { id: true, name: true, email: true, isActive: true, lastLoginAt: true },
      orderBy: { name: 'asc' },
    })
    res.json({ success: true, data })
  })
