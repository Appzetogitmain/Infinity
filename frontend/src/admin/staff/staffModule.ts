import type { ModuleAdmin } from '../moduleAdmin'

/** One module the role form offers, with the labels of its page groups. */
export type StaffModule = { id: string; label: string; groups: string[] }

/**
 * What a role can choose from in one module: its single pages and its page groups, by label.
 * A helper for the module that shows the staff screen; the screen itself takes plain lists.
 */
export const staffModuleOf = ({ id, links, groups }: ModuleAdmin, label: string): StaffModule => ({
  id,
  label,
  groups: [...new Set([...links, ...groups].map((item) => item.label))],
})
