import type { RequestHandler } from 'express'
import { allowsModule } from '@contracts/staff'
import { ApiError } from '../../utils/ApiError'
import { staffOf } from '../auth/auth.routes'
import { accessOf } from './staff.service'

const noAccess = (message: string) => new ApiError(403, message, 'NO_ACCESS')

/**
 * Answers 403 when the role of the signed-in admin does not include this module.
 * It is not attached anywhere yet. Put it after the session check of a module's admin routes, for example:
 *   Router().use(requireStaff('admin'), requireModuleAccess('food'))
 */
export const requireModuleAccess =
  (moduleId: string): RequestHandler =>
  async (_req, res, next) => {
    const access = await accessOf(staffOf(res).id)
    if (!allowsModule(access, moduleId)) throw noAccess('Your role does not include this part of the panel.')
    next()
  }

/**
 * Lets only an Owner (an admin without a role) through. Staff accounts and roles are managed by Owners only:
 * anyone else who could change them could also give themself every permission.
 */
export const requireOwner: RequestHandler = async (_req, res, next) => {
  const access = await accessOf(staffOf(res).id)
  if (!access.unrestricted) throw noAccess('Only an Owner can manage admins and roles.')
  next()
}
