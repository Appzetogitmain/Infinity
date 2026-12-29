import type { RequestHandler, Response } from 'express'
import { can, roles, type Permission, type Role, type StaffDto, type StaffInput } from '@contracts/warehousing'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import { accountOf } from '@/core/auth/accounts'
import type { WarehouseStaff } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'

/** Who may do what in a warehouse. Staff log in with their own phone, and the role is read again with every request. */

const MAX_STAFF = 200

async function roleAt(account: { id: string; phone: string }, warehouseId: string): Promise<Role | undefined> {
  const warehouse = await db.warehouse.findUnique({ where: { id: warehouseId } })
  if (!warehouse) return undefined
  if (warehouse.ownerId === account.id) return 'owner'
  const staff = await db.warehouseStaff.findFirst({ where: { warehouseId, phone: account.phone, status: 'active' } })
  return roles.find((role) => role !== 'owner' && role === staff?.role)
}

export const roleOf = (res: Response) => res.locals.warehouseRole as Role

/** For someone who has nothing to do with it, the warehouse does not exist. */
export const knowsWarehouse: RequestHandler<{ warehouseId: string }> = async (req, res, next) => {
  const role = await roleAt(accountOf(res), req.params.warehouseId)
  if (!role) throw ApiError.notFound('Warehouse')
  res.locals.warehouseRole = role
  next()
}
export const needs =
  (permission: Permission): RequestHandler =>
  (_req, res, next) => {
    if (!can(roleOf(res), permission)) throw new ApiError(403, 'Your role in this warehouse does not allow this.', 'NOT_ALLOWED')
    next()
  }
/** Only an approved warehouse that is switched on takes in new work. */
export const isOpen: RequestHandler<{ warehouseId: string }> = async (req, _res, next) => {
  const warehouse = await db.warehouse.findUnique({ where: { id: req.params.warehouseId } })
  if (warehouse?.approvalStatus !== 'approved') throw ApiError.conflict('This warehouse is not approved yet.', 'NOT_APPROVED')
  next()
}

const dto = ({ id, phone, name, role, status }: WarehouseStaff): StaffDto => ({ id, phone, name, role: role as StaffDto['role'], status: status as StaffDto['status'] })

export const list = async (warehouseId: string) => (await db.warehouseStaff.findMany({ where: { warehouseId, status: { not: 'removed' } }, orderBy: { createdAt: 'asc' } })).map(dto)

/** Asks someone to join, or changes their role. They accept it once in the Vendor app or panel. */
export async function invite(warehouseId: string, actorId: string, { phone, ...input }: StaffInput) {
  const { ownerId } = await db.warehouse.findUniqueOrThrow({ where: { id: warehouseId } })
  const owner = ownerId && (await db.account.findUnique({ where: { id: ownerId } }))
  if (owner && owner.phone === phone) throw ApiError.validation({ phone: 'This is the phone of the owner.' })
  if ((await db.warehouseStaff.count({ where: { warehouseId, status: { not: 'removed' } } })) >= MAX_STAFF) throw ApiError.conflict(`At most ${MAX_STAFF} people.`, 'TOO_MANY')
  const key = { warehouseId_phone: { warehouseId, phone } }
  const before = await db.warehouseStaff.findUnique({ where: key })
  const status = before?.status === 'active' ? 'active' : 'invited'
  const row = await db.warehouseStaff.upsert({ where: key, create: { warehouseId, phone, ...input }, update: { ...input, status } })
  await recordAudit(actorId, 'warehousing.staff.save', 'warehouse', warehouseId, { staffId: row.id, role: input.role })
  return dto(row)
}

export async function remove(warehouseId: string, account: { id: string; phone: string }, id: string) {
  // Nobody locks themselves out: a warehouse of Infinity has no owner who could let them in again.
  const { count } = await db.warehouseStaff.updateMany({ where: { id, warehouseId, phone: { not: account.phone } }, data: { status: 'removed' } })
  if (!count) throw ApiError.notFound('Staff member')
  await recordAudit(account.id, 'warehousing.staff.remove', 'warehouse', warehouseId, { staffId: id })
  return list(warehouseId)
}

// A rejected warehouse cannot take anyone in. Its invitations come back when it is sent again.
const open = { status: 'invited', warehouse: { approvalStatus: { not: 'rejected' } } }

export const invites = async (phone: string) =>
  (await db.warehouseStaff.findMany({ where: { phone, ...open }, include: { warehouse: true } })).map(({ id, role, warehouse }) => ({ id, role: role as Role, warehouseName: warehouse.name }))

export async function accept(phone: string, id: string) {
  const { count } = await db.warehouseStaff.updateMany({ where: { id, phone, ...open }, data: { status: 'active' } })
  if (!count) throw ApiError.notFound('Invitation')
}
