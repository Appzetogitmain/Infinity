import type { Request } from 'express'
import allModules from '@contracts/modules.json'
import { allowsModule } from '@contracts/staff'
import { db } from '../../config/database'
import { ApiError } from '../../utils/ApiError'
import { reachOf, servicesOf, type Reach } from './staff.reach'
import { accessOf } from './staff.service'

/** Whether the thing behind an id belongs to one of these modules. */
async function belongs({ check, id }: Exclude<Reach, string>, modules: string[]) {
  const services = servicesOf(modules)
  if (check === 'application') {
    const row = await db.partnerApplication.findUnique({ where: { id }, select: { service: true } })
    return services.some((service) => service === row?.service)
  }
  if (check === 'partner-paper') {
    // One paper serves every service that asks for it, so it is enough that its owner applied for one of these.
    const paper = await db.partnerDocument.findUnique({ where: { id }, select: { accountId: true } })
    if (!paper) return false
    const where = { accountId: paper.accountId, service: { in: services }, status: { not: 'draft' } }
    return (await db.partnerApplication.count({ where })) > 0
  }
  if (check === 'ticket') {
    const row = await db.supportTicket.findUnique({ where: { id }, select: { module: true } })
    return Boolean(row && modules.includes(row.module))
  }
  const row = await db.foodDocument.findUnique({ where: { id }, select: { ownerKind: true } })
  return row?.ownerKind === 'restaurant'
}

/**
 * Refuses, with 403, a request that a module admin may not make. It runs after every sign-in check of the admin
 * panel, so no route has to remember it. An Owner (an admin without a role) passes.
 */
export async function keepToOwnModules(req: Request, adminUserId: string) {
  const access = await accessOf(adminUserId)
  if (access.unrestricted) return
  const modules = allModules.map(({ id }) => id).filter((id) => allowsModule(access, id))
  // The address as it was sent, which is what the routes are matched against.
  const path = req.originalUrl.split('?')[0]!.replace(/^\/api\/v1(?=\/)/i, '')
  const reach = reachOf(modules, { method: req.method, path, query: req.query })
  if (reach === 'open' || (reach !== 'closed' && (await belongs(reach, modules)))) return
  throw new ApiError(403, 'Your login does not include this part of the panel.', 'NO_ACCESS')
}
