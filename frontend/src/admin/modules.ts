import { fitnessAdmin } from '../modules/fitness/admin'
import { foodAdmin } from '../modules/food/admin'
import { groceryAdmin } from '../modules/grocery/admin'
import { mobilityAdmin } from '../modules/mobility/admin'
import type { ModuleAdmin } from './moduleAdmin'

/** Add a module's admin menu here and its pages appear. */
export const moduleAdmins: Record<string, ModuleAdmin> = {
  [foodAdmin.id]: foodAdmin,
  [fitnessAdmin.id]: fitnessAdmin,
  [groceryAdmin.id]: groceryAdmin,
  [mobilityAdmin.id]: mobilityAdmin,
}

export const pathOf = (id: string, slug: string) => `/admin/modules/${id}${slug ? `/${slug}` : ''}`

/** Every page of one module, with its full path. */
export const modulePages = ({ id, links, groups }: ModuleAdmin) => {
  const all = [...links, ...groups.flatMap((group) => group.pages)]
  // A page can be in the menu twice. The first entry is the one that describes it.
  return all
    .filter((page, index) => all.findIndex((other) => other.slug === page.slug) === index)
    .map((page) => ({ ...page, to: pathOf(id, page.slug) }))
}
