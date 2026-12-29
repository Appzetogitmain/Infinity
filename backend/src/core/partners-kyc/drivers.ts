import { Router } from 'express'
import { z } from 'zod'
import {
  decisionSchema,
  driverApplicationSchema,
  driverPresenceSchema,
  deliveryServices,
  driverJobs,
  driverJobsSchema,
  driverServices,
  driverStatuses,
  type DriverDto,
  type DriverJob,
} from '@contracts/accounts'
import { db } from '../../config/database'
import type { Account, Driver } from '../../generated/prisma/client'
import { ApiError } from '../../utils/ApiError'
import { parse } from '../../utils/parse'
import { recordAudit } from '../audit/audit'
import { accountOf, requireAccount } from '../auth/accounts'
import { staffOf } from '../auth/auth.routes'
import { overCashLimit } from '../payments/captain-wallet'

const dayOf = (date: Date | null) => date?.toISOString().slice(0, 10) ?? null
const toDriverDto = (driver: Driver & { account: Account }): DriverDto => ({
  accountId: driver.accountId,
  name: driver.account.name,
  phone: driver.account.phone,
  vehicleType: driver.vehicleType,
  vehicleNumber: driver.vehicleNumber,
  vehicleModel: driver.vehicleModel,
  licenceNumber: driver.licenceNumber,
  licenceUntil: dayOf(driver.licenceUntil),
  insuranceUntil: dayOf(driver.insuranceUntil),
  status: driver.status as DriverDto['status'],
  rejectionReason: driver.rejectionReason,
  services: driverServices.filter((job) => driver.services.includes(job)),
  deliveries: deliveryServices.filter((job) => driver.services.includes(job)),
  isOnline: driver.isOnline,
  createdAt: driver.createdAt.toISOString(),
})

const find = (accountId: string) =>
  db.driver.findUnique({ where: { accountId }, include: { account: true } })

/** The driver, only when an admin has approved them them, the job is switched on by the driver and they are online. For taking a job. */
export async function readyDriver(accountId: string, job?: DriverJob) {
  const driver = await db.driver.findUnique({ where: { accountId } })
  if (driver?.status !== 'approved') {
    throw new ApiError(403, 'Your driver account is not approved yet.', 'DRIVER_NOT_APPROVED')
  }
  if (job && !driver.services.includes(job)) {
    throw new ApiError(403, 'You switched this service off. Turn it on under "My services" in your profile.', 'SERVICE_NOT_APPROVED')
  }
  if (!driver.isOnline) throw ApiError.conflict('Go online first.', 'DRIVER_OFFLINE')
  if (job && (await overCashLimit([accountId])).length) {
    throw ApiError.conflict('Hand in the cash you hold to get new jobs.', 'DRIVER_IN_DEBT')
  }
  return driver
}

/** The driver app: apply, see the answer, go online. */
export const driverRoutes = Router()
  .use(requireAccount('driver'))
  .get('/', async (_req, res) => {
    const driver = await find(accountOf(res).id)
    res.json({ success: true, data: driver && toDriverDto(driver) })
  })
  .put('/application', async (req, res) => {
    const accountId = accountOf(res).id
    const { name, licenceUntil, insuranceUntil, ...rest } = parse(driverApplicationSchema, req.body)
    const vehicle = {
      ...rest,
      licenceUntil: licenceUntil && new Date(licenceUntil),
      insuranceUntil: insuranceUntil && new Date(insuranceUntil),
    }
    if ((await find(accountId))?.status === 'approved') {
      throw ApiError.conflict('Your account is already approved.', 'ALREADY_APPROVED')
    }
    const again = { ...vehicle, status: 'pending', rejectionReason: '' }
    await db.$transaction([
      db.account.update({ where: { id: accountId }, data: { name } }),
      db.driver.upsert({ where: { accountId }, create: { accountId, ...vehicle, services: [...driverJobs] }, update: again }),
    ])
    res.json({ success: true, data: toDriverDto((await find(accountId))!) })
  })
  /** The captain's own choice of jobs. A running ride or delivery goes on when its job is switched off. */
  .put('/jobs', async (req, res) => {
    const accountId = accountOf(res).id
    const services = [...new Set(parse(driverJobsSchema, req.body).jobs)]
    const { count } = await db.driver.updateMany({ where: { accountId }, data: { services } })
    if (!count) throw ApiError.notFound('Driver')
    res.json({ success: true, data: toDriverDto((await find(accountId))!) })
  })
  .put('/presence', async (req, res) => {
    const accountId = accountOf(res).id
    const { isOnline, location } = parse(driverPresenceSchema, req.body)
    const { count } = await db.driver.updateMany({
      where: { accountId, status: 'approved' },
      data: { isOnline, ...(location ? { ...location, locatedAt: new Date() } : {}) },
    })
    if (!count) throw new ApiError(403, 'Your driver account is not approved yet.', 'DRIVER_NOT_APPROVED')
    res.json({ success: true, data: toDriverDto((await find(accountId))!) })
  })

const listSchema = z.object({ status: z.enum(driverStatuses).optional() })
const idSchema = z.object({ id: z.uuid() })

/** The admin panel: see and answer applications. Mounted behind the admin sign-in. */
export const adminDriverRoutes = Router()
  .get('/', async (req, res) => {
    const drivers = await db.driver.findMany({
      where: parse(listSchema, req.query),
      include: { account: true },
      orderBy: { createdAt: 'desc' },
      take: 500,
    })
    // Licence numbers are private, so every look is recorded.
    if (drivers.length) await recordAudit(staffOf(res).id, 'driver.list', 'driver')
    res.json({ success: true, data: drivers.map(toDriverDto) })
  })
  .post('/:id/decision', async (req, res) => {
    const { id } = parse(idSchema, req.params)
    const answer = parse(decisionSchema, req.body)
    const isApproved = answer.decision === 'approve'
    const { count } = await db.driver.updateMany({
      where: { accountId: id },
      data: {
        status: isApproved ? 'approved' : 'rejected',
        rejectionReason: isApproved ? '' : answer.reason,
        ...(isApproved ? {} : { isOnline: false }),
      },
    })
    if (!count) throw ApiError.notFound('Driver')
    await recordAudit(staffOf(res).id, `driver.${answer.decision}`, 'driver', id)
    res.json({ success: true, data: toDriverDto((await find(id))!) })
  })
