import { Router } from 'express'
import { z } from 'zod'
import {
  decisionSchema,
  driverApplicationSchema,
  driverPresenceSchema,
  driverStatuses,
  type DriverDto,
} from '@contracts/accounts'
import { db } from '../../config/database'
import type { Account, Driver } from '../../generated/prisma/client'
import { ApiError } from '../../utils/ApiError'
import { parse } from '../../utils/parse'
import { recordAudit } from '../audit/audit'
import { accountOf, requireAccount } from '../auth/accounts'
import { staffOf } from '../auth/auth.routes'

const toDriverDto = (driver: Driver & { account: Account }): DriverDto => ({
  accountId: driver.accountId,
  name: driver.account.name,
  phone: driver.account.phone,
  vehicleType: driver.vehicleType,
  vehicleNumber: driver.vehicleNumber,
  status: driver.status as DriverDto['status'],
  rejectionReason: driver.rejectionReason,
  isOnline: driver.isOnline,
  createdAt: driver.createdAt.toISOString(),
})

const find = (accountId: string) =>
  db.driver.findUnique({ where: { accountId }, include: { account: true } })

/** The driver, only when an admin has approved them and they are online. For taking a job. */
export async function readyDriver(accountId: string) {
  const driver = await db.driver.findUnique({ where: { accountId } })
  if (driver?.status !== 'approved') {
    throw new ApiError(403, 'Your driver account is not approved yet.', 'DRIVER_NOT_APPROVED')
  }
  if (!driver.isOnline) throw ApiError.conflict('Go online first.', 'DRIVER_OFFLINE')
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
    const { name, ...vehicle } = parse(driverApplicationSchema, req.body)
    if ((await find(accountId))?.status === 'approved') {
      throw ApiError.conflict('Your account is already approved.', 'ALREADY_APPROVED')
    }
    const again = { ...vehicle, status: 'pending', rejectionReason: '' }
    await db.$transaction([
      db.account.update({ where: { id: accountId }, data: { name } }),
      db.driver.upsert({ where: { accountId }, create: { accountId, ...vehicle }, update: again }),
    ])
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
      take: 200,
    })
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
