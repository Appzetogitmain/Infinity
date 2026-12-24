import type { Staff } from '@contracts/admin'
import type {
  CreateStaffAdminInput,
  CreateStaffRoleInput,
  StaffAccess,
  StaffAdminDto,
  StaffRoleDto,
  UpdateStaffAdminInput,
  UpdateStaffRoleInput,
} from '@contracts/staff'
import { db } from '../../config/database'
import { Prisma, type StaffRole } from '../../generated/prisma/client'
import { ApiError } from '../../utils/ApiError'
import { recordAudit } from '../audit/audit'
import { hashPassword } from '../auth/password'
import { accessFrom, checkAdminChange, checkRoleName, cleanPermissions, readPermissions } from './staff.rules'

/**
 * Staff accounts of the admin panel and their roles.
 *
 * `admin_users` belongs to the core schema and has no relation to the role tables, so the two are joined here
 * by the id of the admin. Developer accounts are not shown and cannot be changed: the developer team manages
 * them with `npm run admin:create`.
 */

/** The accounts this page manages. */
const managed = { isAdmin: true, isDeveloper: false } as const

/** Never the password hash. */
const adminFields = { id: true, name: true, email: true, isActive: true, lastLoginAt: true, createdAt: true } as const
type AdminRow = Prisma.AdminUserGetPayload<{ select: typeof adminFields }>
type RoleRef = { id: string; name: string }

const toAdmin = (row: AdminRow, role: RoleRef | null): StaffAdminDto => ({
  id: row.id,
  name: row.name,
  email: row.email,
  isActive: row.isActive,
  role,
  lastLoginAt: row.lastLoginAt?.toISOString() ?? null,
  createdAt: row.createdAt.toISOString(),
})

const toRole = (row: StaffRole, adminCount: number): StaffRoleDto => ({
  id: row.id,
  name: row.name,
  description: row.description,
  permissions: readPermissions(row.permissions),
  isActive: row.isActive,
  adminCount,
})

const isCode = (error: unknown, code: string) =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === code

const emailTaken = () => ApiError.validation({ email: 'An account with this email already exists.' })
const nameTaken = () => ApiError.validation({ name: 'A role with this name already exists.' })
const roleInUse = () =>
  ApiError.conflict('Admins still have this role. Give them another role first.', 'ROLE_IN_USE')

/* ---------- Access ---------- */

/** What this admin may open. Read on every request, so a changed role counts at once. */
export async function accessOf(adminUserId: string): Promise<StaffAccess> {
  const assignment = await db.staffRoleAssignment.findUnique({ where: { adminUserId }, include: { role: true } })
  return accessFrom(assignment?.role)
}

/* ---------- Admins ---------- */

export async function listAdmins(): Promise<StaffAdminDto[]> {
  const rows = await db.adminUser.findMany({
    where: managed,
    select: adminFields,
    orderBy: [{ name: 'asc' }, { id: 'asc' }],
  })
  const assignments = await db.staffRoleAssignment.findMany({
    where: { adminUserId: { in: rows.map((row) => row.id) } },
    select: { adminUserId: true, role: { select: { id: true, name: true } } },
  })
  const roles = new Map(assignments.map((item) => [item.adminUserId, item.role]))
  return rows.map((row) => toAdmin(row, roles.get(row.id) ?? null))
}

async function findRole(roleId: string): Promise<RoleRef> {
  const role = await db.staffRole.findUnique({ where: { id: roleId }, select: { id: true, name: true } })
  if (!role) throw ApiError.validation({ roleId: 'This role was not found.' })
  return role
}

export async function createAdmin(actor: Staff, input: CreateStaffAdminInput): Promise<StaffAdminDto> {
  const role = input.roleId ? await findRole(input.roleId) : null
  // Also true for a developer account: an email signs in to one account only.
  if (await db.adminUser.findUnique({ where: { email: input.email }, select: { id: true } })) throw emailTaken()

  const passwordHash = await hashPassword(input.password)
  const row = await db
    .$transaction(async (tx) => {
      const user = await tx.adminUser.create({
        data: { name: input.name, email: input.email, passwordHash, ...managed },
        select: adminFields,
      })
      if (role) await tx.staffRoleAssignment.create({ data: { adminUserId: user.id, roleId: role.id } })
      return user
    })
    .catch((error: unknown) => {
      if (isCode(error, 'P2002')) throw emailTaken()
      // The role was deleted between the check and the save.
      if (isCode(error, 'P2003')) throw ApiError.validation({ roleId: 'This role was not found.' })
      throw error
    })
  await recordAudit(actor.id, 'staff.admin.create', 'admin_user', row.id, { roleId: role?.id ?? null })
  return toAdmin(row, role)
}

export async function updateAdmin(actor: Staff, id: string, changes: UpdateStaffAdminInput): Promise<StaffAdminDto> {
  const role = changes.roleId ? await findRole(changes.roleId) : null

  const saved = await db
    .$transaction(
      async (tx) => {
        const target = await tx.adminUser.findFirst({ where: { id, ...managed }, select: adminFields })
        if (!target) throw ApiError.notFound('Admin')
        const assignment = await tx.staffRoleAssignment.findUnique({
          where: { adminUserId: id },
          select: { role: { select: { id: true, name: true } } },
        })

        const before = { isActive: target.isActive, roleId: assignment?.role.id ?? null }
        const after = {
          isActive: changes.isActive ?? before.isActive,
          roleId: changes.roleId === undefined ? before.roleId : changes.roleId,
        }
        const withRole = await tx.staffRoleAssignment.findMany({ select: { adminUserId: true } })
        const otherOwners = await tx.adminUser.count({
          where: { ...managed, isActive: true, id: { notIn: [id, ...withRole.map((item) => item.adminUserId)] } },
        })
        checkAdminChange({ actorId: actor.id, targetId: id, before, after, otherOwners })

        const row = await tx.adminUser.update({
          where: { id },
          data: { name: changes.name, isActive: changes.isActive },
          select: adminFields,
        })
        if (changes.roleId === null) await tx.staffRoleAssignment.deleteMany({ where: { adminUserId: id } })
        else if (role) {
          await tx.staffRoleAssignment.upsert({
            where: { adminUserId: id },
            create: { adminUserId: id, roleId: role.id },
            update: { roleId: role.id },
          })
        }
        // A switched-off account is refused on its next request anyway; this also removes what it left behind.
        if (!after.isActive) await tx.adminSession.deleteMany({ where: { userId: id } })

        const roleNow = changes.roleId === undefined ? (assignment?.role ?? null) : role
        return { row, roleNow, before, after, nameFrom: target.name }
      },
      // Two changes at the same moment must not each take away one of the last two Owners.
      { isolationLevel: 'Serializable' }
    )
    .catch((error: unknown) => {
      if (isCode(error, 'P2034')) {
        throw ApiError.conflict('Someone else changed the staff just now. Please try again.', 'STAFF_CHANGED')
      }
      if (isCode(error, 'P2003')) throw ApiError.validation({ roleId: 'This role was not found.' })
      throw error
    })

  await recordAudit(actor.id, 'staff.admin.update', 'admin_user', id, {
    from: { ...saved.before, name: saved.nameFrom },
    to: { ...saved.after, name: saved.row.name },
  })
  return toAdmin(saved.row, saved.roleNow)
}

/** Sets a new password and signs the account out everywhere. The password itself is never written anywhere. */
export async function resetPassword(actor: Staff, id: string, password: string): Promise<StaffAdminDto> {
  const target = await db.adminUser.findFirst({ where: { id, ...managed }, select: { id: true } })
  if (!target) throw ApiError.notFound('Admin')

  const passwordHash = await hashPassword(password)
  const [row] = await db.$transaction([
    db.adminUser.update({ where: { id }, data: { passwordHash }, select: adminFields }),
    db.adminSession.deleteMany({ where: { userId: id } }),
  ])
  await recordAudit(actor.id, 'staff.admin.reset_password', 'admin_user', id)

  const assignment = await db.staffRoleAssignment.findUnique({
    where: { adminUserId: id },
    select: { role: { select: { id: true, name: true } } },
  })
  return toAdmin(row, assignment?.role ?? null)
}

/* ---------- Roles ---------- */

const withCount = { _count: { select: { assignments: true } } } as const

export async function listRoles(): Promise<StaffRoleDto[]> {
  const rows = await db.staffRole.findMany({ include: withCount, orderBy: [{ name: 'asc' }, { id: 'asc' }] })
  return rows.map((row) => toRole(row, row._count.assignments))
}

/** "Managers" and "managers" would look like one role in the list, so they count as the same name. */
async function checkNameFree(name: string, exceptId?: string) {
  checkRoleName(name)
  const taken = await db.staffRole.findFirst({
    where: { name: { equals: name, mode: 'insensitive' }, ...(exceptId ? { id: { not: exceptId } } : {}) },
    select: { id: true },
  })
  if (taken) throw nameTaken()
}

const orNameTaken = (error: unknown): never => {
  if (isCode(error, 'P2002')) throw nameTaken()
  throw error
}

export async function createRole(actor: Staff, input: CreateStaffRoleInput): Promise<StaffRoleDto> {
  await checkNameFree(input.name)
  const permissions = cleanPermissions(input.permissions)
  const row = await db.staffRole.create({ data: { ...input, permissions } }).catch(orNameTaken)
  await recordAudit(actor.id, 'staff.role.create', 'staff_role', row.id, { name: row.name, permissions })
  return toRole(row, 0)
}

export async function updateRole(actor: Staff, id: string, changes: UpdateStaffRoleInput): Promise<StaffRoleDto> {
  const before = await db.staffRole.findUnique({ where: { id } })
  if (!before) throw ApiError.notFound('Role')
  if (changes.name !== undefined) await checkNameFree(changes.name, id)
  const data = {
    ...changes,
    ...(changes.permissions ? { permissions: cleanPermissions(changes.permissions) } : {}),
  }

  const row = await db.staffRole.update({ where: { id }, data, include: withCount }).catch(orNameTaken)
  await recordAudit(actor.id, 'staff.role.update', 'staff_role', id, {
    from: { name: before.name, isActive: before.isActive, permissions: readPermissions(before.permissions) },
    to: data,
  })
  return toRole(row, row._count.assignments)
}

export async function deleteRole(actor: Staff, id: string) {
  const role = await db.staffRole.findUnique({ where: { id }, include: withCount })
  if (!role) throw ApiError.notFound('Role')
  if (role._count.assignments > 0) throw roleInUse()

  // The database refuses too, if someone was given the role a moment ago.
  await db.staffRole.delete({ where: { id } }).catch((error: unknown) => {
    if (isCode(error, 'P2003')) throw roleInUse()
    throw error
  })
  await recordAudit(actor.id, 'staff.role.delete', 'staff_role', id, { name: role.name })
}
