import type { RequestHandler, Response } from 'express'
import { can, roles, type Permission, type Role, type StaffDto, type StaffInput } from '@contracts/fitness/services'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import { accountOf } from '@/core/auth/accounts'
import type { FitnessStaff } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'

/** Who may do what at a venue. Staff log in with their own phone, and the role is read again with every request. */

const MAX_STAFF = 100
export type Access = { role: Role; /** Set for a trainer: only what is theirs. */ resourceId: string | null }

/** Undefined for someone who has nothing to do with this venue: for them it does not exist. */
export async function accessTo(account: { id: string; phone: string }, venueId: string): Promise<Access | undefined> {
  const venue = await db.fitnessVenue.findUnique({ where: { id: venueId }, select: { ownerId: true } })
  if (!venue) return undefined
  if (venue.ownerId === account.id) return { role: 'owner', resourceId: null }
  // The phone was checked with a code when they logged in.
  const staff = await db.fitnessStaff.findFirst({ where: { venueId, phone: account.phone, status: 'active' } })
  const role = roles.find((one) => one !== 'owner' && one === staff?.role)
  return staff && role ? { role, resourceId: role === 'trainer' ? staff.resourceId : null } : undefined
}

export const accessOf = (res: Response) => res.locals.fitness as Access

export const knowsVenue: RequestHandler<{ venueId: string }> = async (req, res, next) => {
  const access = await accessTo(accountOf(res), req.params.venueId)
  if (!access) throw ApiError.notFound('Venue')
  res.locals.fitness = access
  next()
}
export const needs =
  (permission: Permission): RequestHandler =>
  (_req, res, next) => {
    if (!can(accessOf(res).role, permission)) throw new ApiError(403, 'Your role at this venue does not allow this.', 'NOT_ALLOWED')
    next()
  }

/* ---------- The people ---------- */

const dto = ({ id, phone, name, role, resourceId, status }: FitnessStaff): StaffDto => ({ id, phone, name, role: role as Role, resourceId, status: status as StaffDto['status'] })

export const list = async (venueId: string) =>
  (await db.fitnessStaff.findMany({ where: { venueId, status: { not: 'removed' } }, orderBy: { createdAt: 'asc' } })).map(dto)

/** Asks someone to join, or changes their role. They accept it once in the Vendor app. */
export async function invite(venueId: string, actorId: string, { phone, ...input }: StaffInput) {
  const owner = await db.fitnessVenue.findUniqueOrThrow({ where: { id: venueId } }).then(({ ownerId }) => db.account.findUnique({ where: { id: ownerId } }))
  if (owner?.phone === phone) throw ApiError.validation({ phone: 'This is the phone of the owner.' })
  if (input.resourceId && !(await db.fitnessResource.count({ where: { id: input.resourceId, venueId, kind: 'trainer' } }))) {
    throw ApiError.validation({ resourceId: 'Choose a trainer of this venue.' })
  }
  if ((await db.fitnessStaff.count({ where: { venueId, status: { not: 'removed' } } })) >= MAX_STAFF) throw ApiError.conflict(`At most ${MAX_STAFF} people.`, 'TOO_MANY')
  const before = await db.fitnessStaff.findUnique({ where: { venueId_phone: { venueId, phone } } })
  const status = before?.status === 'active' ? 'active' : 'invited'
  const row = await db.fitnessStaff.upsert({ where: { venueId_phone: { venueId, phone } }, create: { venueId, phone, ...input }, update: { ...input, status } })
  await recordAudit(actorId, 'fitness.staff.save', 'fitness_venue', venueId, { staffId: row.id, role: input.role })
  return dto(row)
}

export async function remove(venueId: string, actorId: string, id: string) {
  const { count } = await db.fitnessStaff.updateMany({ where: { id, venueId }, data: { status: 'removed' } })
  if (!count) throw ApiError.notFound('Staff member')
  await recordAudit(actorId, 'fitness.staff.remove', 'fitness_venue', venueId, { staffId: id })
  return list(venueId)
}

export const invites = async (phone: string) =>
  (await db.fitnessStaff.findMany({ where: { phone, status: 'invited' }, include: { venue: { select: { name: true } } } })).map(({ id, role, venue }) => ({ id, role: role as Role, venueName: venue.name }))

export async function accept(phone: string, id: string) {
  const { count } = await db.fitnessStaff.updateMany({ where: { id, phone, status: 'invited' }, data: { status: 'active' } })
  if (!count) throw ApiError.notFound('Invitation')
}

/** The venues someone works at, with their role. */
export const worksAt = async (phone: string) =>
  (await db.fitnessStaff.findMany({ where: { phone, status: 'active' }, include: { venue: true } })).map(({ venue, role }) => ({ venue, role: role as Role }))
