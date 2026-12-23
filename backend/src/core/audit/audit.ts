import { db } from '../../config/database'
import type { Prisma } from '../../generated/prisma/client'

export const recordAudit = (
  actorId: string,
  action: string,
  entity: string,
  entityId?: string,
  details?: Prisma.InputJsonValue
) => db.auditLog.create({ data: { actorId, action, entity, entityId, details } })
