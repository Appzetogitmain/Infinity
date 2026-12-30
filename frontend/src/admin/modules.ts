import { b2bAdmin } from '../modules/b2b/admin'
import { beautyAdmin } from '../modules/beauty/admin'
import { fitnessAdmin } from '../modules/fitness/admin'
import { foodAdmin } from '../modules/food/admin'
import { groceryAdmin } from '../modules/grocery/admin'
import { healthcareAdmin } from '../modules/healthcare/admin'
import { homeServicesAdmin } from '../modules/home-services/admin'
import { laundryAdmin } from '../modules/laundry/admin'
import { mobilityAdmin } from '../modules/mobility/admin'
import { petCareAdmin } from '../modules/pet-care/admin'
import { warehousingAdmin } from '../modules/warehousing/admin'
import { basicAdmins } from './basicModules'
import type { ModuleAdmin } from './moduleAdmin'

/** Add a module's admin menu here and its pages appear. */
export const moduleAdmins: Record<string, ModuleAdmin> = {
  // A module's own menu comes after these, so it takes their place when it is built.
  ...Object.fromEntries(basicAdmins.map((admin) => [admin.id, admin])),
  [b2bAdmin.id]: b2bAdmin,
  [beautyAdmin.id]: beautyAdmin,
  [foodAdmin.id]: foodAdmin,
  [fitnessAdmin.id]: fitnessAdmin,
  [groceryAdmin.id]: groceryAdmin,
  [healthcareAdmin.id]: healthcareAdmin,
  [homeServicesAdmin.id]: homeServicesAdmin,
  [laundryAdmin.id]: laundryAdmin,
  [mobilityAdmin.id]: mobilityAdmin,
  [petCareAdmin.id]: petCareAdmin,
  [warehousingAdmin.id]: warehousingAdmin,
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
