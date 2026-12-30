import type { StaffRoleDto } from '@shared/contracts/staff'

/* There are three kinds of staff: admins (no role), module admins and role based admins. */

export type Module = { id: string; name: string }

/** The names the role of a module admin can have. Module Admins makes it under the first free one. */
export const moduleRoleNames = (module: Module) => [`${module.name} Admin`, `${module.name} Admin (only ${module.name})`]

/** The module of a module admin's role. Undefined for a role made on the Roles page. */
export function moduleOfRole(role: StaffRoleDto, modules: Module[]) {
  const [only, ...more] = role.permissions
  if (!only || more.length > 0 || only.groups !== '*') return undefined
  const module = modules.find(({ id }) => id === only.module)
  return module && moduleRoleNames(module).includes(role.name) ? module : undefined
}
