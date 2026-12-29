import type { RequestHandler, Response } from 'express'
import { can, roles, type Permission, type Role, type SaveStaff, type StaffDto } from '@contracts/laundry/partner'
import { isOver, laundryStates } from '@contracts/laundry/states'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import { accountOf } from '@/core/auth/accounts'
import { ApiError } from '@/utils/ApiError'
import { WINDOW } from './rules'

/** Who may do what in a shop. Staff log in with their own phone, and the role is read again with every request. */

const MAX_STAFF = 200
export type Access = { role: Role; shopId: string; accountId: string; /** Null for the owner. */ staffId: string | null }

/** Undefined for someone who has nothing to do with this shop: for them it does not exist. */
async function accessTo(account: { id: string; phone: string }, shopId: string): Promise<Access | undefined> {
  const shop = await db.laundryShop.findUnique({ where: { id: shopId }, select: { ownerId: true } })
  if (!shop) return undefined
  if (shop.ownerId === account.id) return { role: 'owner', shopId, accountId: account.id, staffId: null }
  // The phone was checked with a code when they logged in.
  const staff = await db.laundryStaff.findFirst({ where: { shopId, phone: account.phone, status: 'active' } })
  const role = roles.find((one) => one !== 'owner' && one === staff?.role)
  return staff && role ? { role, shopId, accountId: account.id, staffId: staff.id } : undefined
}

export const accessOf = (res: Response) => res.locals.laundry as Access

export const knowsShop: RequestHandler<{ shopId: string }> = async (req, res, next) => {
  const access = await accessTo(accountOf(res), req.params.shopId)
  if (!access) throw ApiError.notFound('Shop')
  res.locals.laundry = access
  next()
}
/** One of these is enough. */
export const needs =
  (...wanted: Permission[]): RequestHandler =>
  (_req, res, next) => {
    const { role } = accessOf(res)
    if (!wanted.some((permission) => can(role, permission))) throw new ApiError(403, 'Your role in this shop does not allow this.', 'NOT_ALLOWED')
    next()
  }

/* ---------- The people ---------- */

const openStates = laundryStates.filter((state) => !isOver(state) && state !== 'delivered')

export async function listStaff(shopId: string): Promise<StaffDto[]> {
  const [shop, rows, visits, items, tasks] = await Promise.all([
    db.laundryShop.findUniqueOrThrow({ where: { id: shopId }, select: { ownerId: true, ownerName: true } }),
    db.laundryStaff.findMany({ where: { shopId, status: { not: 'removed' } }, orderBy: { createdAt: 'asc' } }),
    db.laundryOrder.groupBy({ by: ['assignedStaffId'], where: { shopId, order: { status: { in: openStates } } }, _count: true }),
    db.laundryItem.groupBy({ by: ['staffId'], where: { order: { shopId, order: { status: { in: openStates } } }, staffId: { not: null } }, _count: true }),
    db.laundryTask.groupBy({ by: ['staffId'], where: { order: { shopId }, status: { in: ['assigned', 'arrived', 'carrying'] }, staffId: { not: null } }, _count: true }),
  ])
  const work = (id: string) =>
    (visits.find((row) => row.assignedStaffId === id)?._count ?? 0) + (items.find((row) => row.staffId === id)?._count ?? 0) + (tasks.find((row) => row.staffId === id)?._count ?? 0)
  const owner = await db.account.findUnique({ where: { id: shop.ownerId }, select: { phone: true } })
  return [
    // In a small shop the owner drives and visits too, so work can be given to them.
    { id: shop.ownerId, phone: owner?.phone ?? '', name: shop.ownerName, role: 'owner', status: 'active', openWork: work(shop.ownerId) },
    ...rows.map(({ id, phone, name, role, status }) => ({ id, phone, name, role: role as Role, status: status as StaffDto['status'], openWork: work(id) })),
  ]
}

/** Asks someone to join, or changes their role. They accept it once in the Vendor app. */
export async function saveStaff(shopId: string, actor: Access, { phone, ...input }: SaveStaff) {
  if (input.role === 'manager' && actor.role !== 'owner') throw new ApiError(403, 'Only the owner can add a manager.', 'NOT_ALLOWED')
  const { ownerId } = await db.laundryShop.findUniqueOrThrow({ where: { id: shopId }, select: { ownerId: true } })
  const owner = await db.account.findUnique({ where: { id: ownerId } })
  if (owner?.phone === phone) throw ApiError.validation({ phone: 'This is the phone of the owner.' })
  const before = await db.laundryStaff.findUnique({ where: { shopId_phone: { shopId, phone } } })
  if (before?.role === 'manager' && actor.role !== 'owner') throw new ApiError(403, 'Only the owner can change a manager.', 'NOT_ALLOWED')
  if (!before && (await db.laundryStaff.count({ where: { shopId, status: { not: 'removed' } } })) >= MAX_STAFF) throw ApiError.conflict(`At most ${MAX_STAFF} people.`, 'TOO_MANY')
  const status = before?.status === 'active' ? 'active' : 'invited'
  const row = await db.laundryStaff.upsert({ where: { shopId_phone: { shopId, phone } }, create: { shopId, phone, ...input }, update: { ...input, status } })
  await recordAudit(actor.accountId, 'laundry.staff.save', 'laundry_shop', shopId, { staffId: row.id, role: input.role })
  return listStaff(shopId)
}

/**
 * They can do nothing here from the next request on. What they carry stays in their name: a bag has to be handed over
 * before they go, so nobody can lose sight of it. Other open work goes back to the shop.
 */
export async function removeStaff(shopId: string, actor: Access, id: string) {
  const staff = await db.laundryStaff.findFirst({ where: { id, shopId, status: { not: 'removed' } } })
  if (!staff) throw ApiError.notFound('Staff member')
  if (staff.role === 'manager' && actor.role !== 'owner') throw new ApiError(403, 'Only the owner can remove a manager.', 'NOT_ALLOWED')
  await db.$transaction(async (tx) => {
    if (await tx.laundryTask.count({ where: { staffId: id, status: 'carrying' } })) throw ApiError.conflict(`${staff.name} still carries bags of a customer. Take them over first.`, 'HOLDS_BAGS')
    await tx.laundryStaff.update({ where: { id }, data: { status: 'removed' } })
    await tx.laundryTask.updateMany({ where: { staffId: id, status: { in: ['assigned', 'arrived'] } }, data: { staffId: null, status: 'open', assignedAt: null, arrivedAt: null } })
    const isOpen = { shopId, order: { status: { in: openStates } } }
    await tx.laundryItem.updateMany({ where: { staffId: id, order: isOpen }, data: { staffId: null } })
    await tx.laundryOrder.updateMany({ where: { assignedStaffId: id, ...isOpen }, data: { assignedStaffId: null } })
  })
  await recordAudit(actor.accountId, 'laundry.staff.remove', 'laundry_shop', shopId, { staffId: id })
  return listStaff(shopId)
}

export const invites = async (phone: string) =>
  (await db.laundryStaff.findMany({ where: { phone, status: 'invited' }, include: { shop: { select: { name: true } } } })).map(({ id, role, shop }) => ({ id, role: role as Role, shopName: shop.name }))

export async function acceptInvite(phone: string, id: string) {
  const { count } = await db.laundryStaff.updateMany({ where: { id, phone, status: 'invited' }, data: { status: 'active' } })
  if (!count) throw ApiError.notFound('Invitation')
}

/** Refuses someone who does not work here or cannot take this work. The owner can take all of it. */
export async function staffWho(shopId: string, id: string, permission: Permission) {
  if (await db.laundryShop.count({ where: { id: shopId, ownerId: id } })) return
  const staff = await db.laundryStaff.findFirst({ where: { id, shopId, status: 'active' } })
  if (!staff || !can(staff.role as Role, permission)) throw ApiError.validation({ staffId: 'Choose someone who can do this.' })
}

/** Nobody can be at two doors in the same two hours. */
export async function isBusy(staffId: string, startAt: Date, exceptOrderId?: string) {
  const near = { gt: new Date(startAt.getTime() - WINDOW), lt: new Date(startAt.getTime() + WINDOW) }
  const other = exceptOrderId ? { orderId: { not: exceptOrderId } } : {}
  const [visits, appointments] = await Promise.all([
    db.laundryOrder.count({ where: { ...other, kind: 'visit', assignedStaffId: staffId, startAt: near, order: { status: { in: openStates } } } }), db.laundryAppointment.count({ where: { staffId, startAt: near, status: 'planned' } }),
  ])
  return visits + appointments > 0
}
