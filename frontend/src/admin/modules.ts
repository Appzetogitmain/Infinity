import { foodAdmin } from '../modules/food/admin'
import { groceryAdmin } from '../modules/grocery/admin'
import type { ModuleAdmin } from './moduleAdmin'

/** Add a module's admin menu here and its pages appear. */
export const moduleAdmins: Record<string, ModuleAdmin> = {
  [foodAdmin.id]: foodAdmin,
  [groceryAdmin.id]: groceryAdmin,
}

export const pathOf = (id: string, slug: string) => `/admin/modules/${id}${slug ? `/${slug}` : ''}`

/** Every page of one module, with its full path. */
export const modulePages = ({ id, links, groups }: ModuleAdmin) =>
  [...links, ...groups.flatMap((group) => group.pages)].map((page) => ({
    ...page,
    to: pathOf(id, page.slug),
  }))
