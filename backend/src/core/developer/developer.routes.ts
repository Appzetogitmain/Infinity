import { Router } from 'express'
import { updateEnvSettingsSchema, updateModuleFlagsSchema } from '@contracts/admin'
import { activeOrderSoundSchema, newOrderSoundSchema, switchLandingSoundSchema } from '@contracts/sounds'
import packageJson from '../../../package.json'
import { db } from '../../config/database'
import { env, serverSettings } from '../../config/env'
import { uploadSingle } from '../../middleware/upload'
import { ApiError } from '../../utils/ApiError'
import { parse } from '../../utils/parse'
import { recordAudit } from '../audit/audit'
import { authRoutes, requireStaff, staffOf } from '../auth/auth.routes'
import { checkServices } from '../health/services'
import {
  addSound,
  chooseSound,
  LANDING_SOUND_MAX_MB,
  landingSound,
  listSounds,
  removeLandingSound,
  removeSound,
  setLandingSound,
  SOUND_MAX_MB,
  switchLandingSound,
} from '../media/sounds'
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
  .get('/order-sounds', developer, async (_req, res) => {
    res.json({ success: true, data: await listSounds() })
  })
  .post('/order-sounds', developer, uploadSingle('file', 'audio', SOUND_MAX_MB), async (req, res) => {
    if (!req.file) throw ApiError.validation({ file: 'Choose a sound.' })
    const { name } = parse(newOrderSoundSchema, req.body)
    res.status(201).json({ success: true, data: await addSound(req.file, name, staffOf(res).id) })
  })
  .put('/order-sounds/active', developer, async (req, res) => {
    const { id } = parse(activeOrderSoundSchema, req.body)
    res.json({ success: true, data: await chooseSound(id, staffOf(res).id) })
  })
  .delete('/order-sounds/:id', developer, async (req, res) => {
    const { id } = parse(activeOrderSoundSchema, req.params)
    res.json({ success: true, data: await removeSound(id, staffOf(res).id) })
  })
  .get('/landing-sound', developer, async (_req, res) => {
    res.json({ success: true, data: await landingSound() })
  })
  .post('/landing-sound', developer, uploadSingle('file', 'audio', LANDING_SOUND_MAX_MB), async (req, res) => {
    if (!req.file) throw ApiError.validation({ file: 'Choose a sound.' })
    const { name } = parse(newOrderSoundSchema, req.body)
    res.status(201).json({ success: true, data: await setLandingSound(req.file, name, staffOf(res).id) })
  })
  .patch('/landing-sound', developer, async (req, res) => {
    const { isOn } = parse(switchLandingSoundSchema, req.body)
    res.json({ success: true, data: await switchLandingSound(isOn, staffOf(res).id) })
  })
  .delete('/landing-sound', developer, async (_req, res) => {
    res.json({ success: true, data: await removeLandingSound(staffOf(res).id) })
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
