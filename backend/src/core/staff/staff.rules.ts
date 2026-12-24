import allModules from '@contracts/modules.json'
import { OWNER_ROLE, staffPermissionsSchema, type StaffAccess, type StaffPermission } from '@contracts/staff'
import { ApiError } from '../../utils/ApiError'

/**
 * The rules of staff accounts and roles, without the database, so they can be tested alone.
 * Whether a role allows a module or a group is in `@contracts/staff`, because the panel asks the same question.
 */

/** What decides if an admin is an Owner: switched on, and no role. */
export type AdminState = { isActive: boolean; roleId: string | null }

const isOwner = (state: AdminState) => state.isActive && state.roleId === null

/**
 * Refuses a change that would lock people out.
 * `otherOwners` is how many other admins are switched on and have no role.
 */
export function checkAdminChange({
  actorId,
  targetId,
  before,
  after,
  otherOwners,
}: {
  actorId: string
  targetId: string
  before: AdminState
  after: AdminState
  otherOwners: number
}) {
  if (actorId === targetId) {
    // Someone else must do this, so a slip of the hand cannot end the session of the person who made it.
    if (before.isActive && !after.isActive) {
      throw ApiError.conflict('You cannot switch off your own account.', 'OWN_ACCOUNT')
    }
    if (before.roleId !== after.roleId) throw ApiError.conflict('You cannot change your own role.', 'OWN_ACCOUNT')
  }
  // Without an Owner nobody could add admins or change roles again.
  if (isOwner(before) && !isOwner(after) && otherOwners < 1) {
    throw ApiError.conflict(
      `This is the last ${OWNER_ROLE} account. Make another admin an ${OWNER_ROLE} first.`,
      'LAST_OWNER'
    )
  }
}

/** "Owner" is the name of having no role, so no saved role may use it. */
export function checkRoleName(name: string) {
  if (name.trim().toLowerCase() === OWNER_ROLE.toLowerCase()) {
    throw ApiError.validation({ name: `"${OWNER_ROLE}" is built in. Choose another name.` })
  }
}

/** Tidies the permissions of a role before they are saved: known modules only, no group twice, no empty module. */
export function cleanPermissions(list: StaffPermission[]): StaffPermission[] {
  const unknown = list.find((item) => !allModules.some((module) => module.id === item.module))
  if (unknown) throw ApiError.validation({ permissions: `"${unknown.module}" is not a module.` })
  return list
    .map((item) => ({ module: item.module, groups: item.groups === '*' ? item.groups : [...new Set(item.groups)] }))
    .filter((item) => item.groups.length > 0)
}

/** Reads permissions from the database. Anything that is not in the right shape opens nothing. */
export function readPermissions(stored: unknown): StaffPermission[] {
  const result = staffPermissionsSchema.safeParse(stored)
  return result.success ? result.data : []
}

/** What an admin may open: everything without a role, nothing with a role that is switched off. */
export function accessFrom(role?: { id: string; name: string; isActive: boolean; permissions: unknown } | null): StaffAccess {
  if (!role) return { unrestricted: true, role: null, permissions: [] }
  return {
    unrestricted: false,
    role: { id: role.id, name: role.name },
    permissions: role.isActive ? readPermissions(role.permissions) : [],
  }
}
