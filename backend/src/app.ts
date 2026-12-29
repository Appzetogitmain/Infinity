import compression from 'compression'
import cors from 'cors'
import express, { Router } from 'express'
import helmet from 'helmet'
import { pinoHttp } from 'pino-http'
import { env } from './config/env'
import { logger } from './config/logger'
import { adminRoutes } from './core/admin/admin.routes'
import { accountRoutes } from './core/auth/accounts'
import { developerRoutes } from './core/developer/developer.routes'
import { healthRoutes } from './core/health/health.routes'
import { placeRoutes } from './core/location/places'
import { fileRoutes } from './core/media/files'
import { soundRoutes } from './core/media/sounds'
import { brandRoutes } from './core/settings/business'
import { paymentModesRoutes } from './core/settings/payment-modes'
import { driverRoutes } from './core/partners-kyc/drivers'
import { partnerSignupRoutes } from './core/partners-kyc/partners.routes'
import { paymentRoutes, paymentWebhook } from './core/payments/payments'
import { walletRoutes } from './core/payments/withdrawals'
import { getShownModules, requireModuleEnabled } from './core/settings/module-flags'
import { staffRoutes } from './core/staff/staff.routes'
import { adminSupportRoutes, supportRoutes } from './core/support/support.routes'
import { errorHandler, notFound } from './middleware/errorHandler'
import { apiLimiter } from './middleware/rateLimiter'
import { modules } from './modules'

export const app = express()

app.set('trust proxy', env.TRUST_PROXY)
app.disable('x-powered-by')

app.use(pinoHttp({ logger }))
app.use(helmet())
app.use(cors({ origin: env.CLIENT_URLS, credentials: true }))
app.use(compression())

const api = Router()
api.use('/health', healthRoutes)
// Before the request limit: one page of a shop loads many photos.
api.use('/files', fileRoutes)
api.use(apiLimiter)
// Before the JSON reader: the signature is over the exact bytes.
api.use('/payments/webhook', paymentWebhook)
api.use(express.json({ limit: '100kb' }))
api.use('/admin', adminRoutes)
api.use('/admin/support', adminSupportRoutes)
api.use('/admin/staff', staffRoutes)
api.use('/developer', developerRoutes)
api.use('/accounts', accountRoutes)
api.use('/driver', driverRoutes)
api.use('/partner', partnerSignupRoutes)
api.use('/support', supportRoutes)
api.use('/payments', paymentRoutes)
api.use('/places', placeRoutes)
api.use('/sounds', soundRoutes)
api.use('/brand', brandRoutes)
api.use('/payment-modes', paymentModesRoutes)
api.use('/wallet', walletRoutes)
// Public: the apps ask which modules to show before anyone signs in.
api.get('/modules', async (_req, res) => {
  res.json({ success: true, data: { modules: await getShownModules() } })
})
for (const module of modules) {
  api.use(`/${module.id}`, requireModuleEnabled(module.id), module.routes)
}

app.use('/api/v1', api)
app.use(notFound)
app.use(errorHandler)
