import { z } from 'zod'

/**
 * Contracts for the staff accounts of the admin panel and their roles.
 *
 * A role lists the modules, and the page groups inside each, that its holders may open.
 * An admin without a role is an "Owner" and may open everything.
 */
export const OWNER_ROLE = 'Owner'

const moduleId = z.string().max(40).regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'This is not a module.')

/** One module of a role. `groups` holds the labels of the page groups, or "*" for the whole module. */
export const staffPermissionSchema = z.object({
  module: moduleId,
  groups: z.union([z.literal('*'), z.array(z.string().trim().min(1).max(80)).max(100)]),
})
export type StaffPermission = z.infer<typeof staffPermissionSchema>

export const staffPermissionsSchema = z
  .array(staffPermissionSchema)
  .max(50)
  .refine((list) => new Set(list.map((item) => item.module)).size === list.length, 'List every module once.')

const roleName = z.string().trim().min(2, 'Enter at least 2 characters.').max(60)
const roleDescription = z.string().trim().max(200)
const adminName = z.string().trim().min(2, 'Enter at least 2 characters.').max(80)
/** Not trimmed: a password is kept exactly as it was typed. */
const password = z.string().min(10, 'Use at least 10 characters.').max(200)
const notEmpty = (changes: object) => Object.keys(changes).length > 0

export const staffRoleRefSchema = z.object({ id: z.uuid(), name: z.string() })

export const staffRoleSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  description: z.string(),
  permissions: staffPermissionsSchema,
  /** A role that is switched off opens nothing for its holders. */
  isActive: z.boolean(),
  /** How many admins have it. A role can only be deleted when this is 0. */
  adminCount: z.number().int(),
})
export type StaffRoleDto = z.infer<typeof staffRoleSchema>
export const staffRolesSchema = z.array(staffRoleSchema)

export const createStaffRoleSchema = z.object({
  name: roleName,
  description: roleDescription.default(''),
  permissions: staffPermissionsSchema,
  isActive: z.boolean().default(true),
})
export type CreateStaffRoleInput = z.infer<typeof createStaffRoleSchema>

export const updateStaffRoleSchema = z
  .object({ name: roleName, description: roleDescription, permissions: staffPermissionsSchema, isActive: z.boolean() })
  .partial()
  .refine(notEmpty, 'Nothing to change.')
export type UpdateStaffRoleInput = z.infer<typeof updateStaffRoleSchema>

/** One admin account. The password is never part of it. */
export const staffAdminSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  email: z.string(),
  isActive: z.boolean(),
  /** null is an Owner: no role, so everything is open. */
  role: staffRoleRefSchema.nullable(),
  lastLoginAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
})
export type StaffAdminDto = z.infer<typeof staffAdminSchema>
export const staffAdminsSchema = z.array(staffAdminSchema)

export const createStaffAdminSchema = z.object({
  name: adminName,
  email: z.string().trim().toLowerCase().pipe(z.email('Enter a valid email.')),
  password,
  /** null makes an Owner. It must be sent, so nobody becomes an Owner by a forgotten field. */
  roleId: z.uuid().nullable(),
})
export type CreateStaffAdminInput = z.infer<typeof createStaffAdminSchema>

export const updateStaffAdminSchema = z
  .object({ name: adminName, roleId: z.uuid().nullable(), isActive: z.boolean() })
  .partial()
  .refine(notEmpty, 'Nothing to change.')
export type UpdateStaffAdminInput = z.infer<typeof updateStaffAdminSchema>

export const resetStaffPasswordSchema = z.object({ password })

/** What the signed-in admin may open. With `unrestricted`, `permissions` is empty and not used. */
export const staffAccessSchema = z.object({
  unrestricted: z.boolean(),
  role: staffRoleRefSchema.nullable(),
  permissions: staffPermissionsSchema,
})
export type StaffAccess = z.infer<typeof staffAccessSchema>

type Access = Pick<StaffAccess, 'unrestricted' | 'permissions'>

/** May this admin open any page of the module? */
export function allowsModule(access: Access, module: string) {
  if (access.unrestricted) return true
  const entry = access.permissions.find((item) => item.module === module)
  return Boolean(entry && (entry.groups === '*' || entry.groups.length > 0))
}

/** May this admin open the pages of this group of the module? `group` is the label of the group. */
export function allowsGroup(access: Access, module: string, group: string) {
  if (access.unrestricted) return true
  const entry = access.permissions.find((item) => item.module === module)
  return Boolean(entry && (entry.groups === '*' || entry.groups.includes(group)))
}
