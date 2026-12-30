import type { RequestHandler } from 'express'
import { ApiError } from '../../utils/ApiError'
import { staffOf } from '../auth/auth.routes'
import { accessOf } from './staff.service'

const noAccess = (message: string) => new ApiError(403, message, 'NO_ACCESS')

/**
 * Lets only an Owner (an admin without a role) through. Staff accounts and roles are managed by Owners only:
 * anyone else who could change them could also give themself every permission.
 */
export const requireOwner: RequestHandler = async (_req, res, next) => {
  const access = await accessOf(staffOf(res).id)
  if (!access.unrestricted) throw noAccess('Only an Owner can manage admins and roles.')
  next()
}
