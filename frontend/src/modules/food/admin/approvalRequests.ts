import type { ItemDto, ItemInput } from '@shared/contracts/food'
import type { AdminAddonDto, AdminItemDto } from '@shared/contracts/food/menu-admin'
import { packagingOf } from './dishForm'
import { priceOf } from './menuData'
import { rupees, words } from './parts'

/** A dish or an add-on that waits for an admin, as the approvals page shows it: with the owner's change already in it. */
export type Request = {
  id: string
  kind: 'dish' | 'add-on'
  restaurantId: string
  restaurantName: string
  name: string
  category: string
  foodType: ItemDto['foodType'] | null
  diet: string
  price: string
  packaging: string
  served: string
  description: string
  image: string
  at: string
  /** What differs from the approved version. Null for a new one. */
  changes: { label: string; before: string; after: string }[] | null
}

const gst = (setting: boolean | null) => (setting === null ? "the restaurant's setting" : setting ? 'in the price' : 'added to the price')
const range = (min: number | null, max: number | null) => `${min ?? 'as the dish'} to ${max === null ? 'as the dish' : max || 'any'}`

/** Everything an owner can change on a dish, in words. */
function dishInWords(item: ItemDto | ItemInput, categoryNames: Map<string, string>, addonNames: Map<string, string>) {
  return {
    Name: item.name,
    Category: categoryNames.get(item.categoryId) ?? 'an unknown category',
    Price: priceOf(item),
    'Price before the discount': item.mrpPaise ? rupees(item.mrpPaise) : '',
    Type: [item.foodType, ...item.dietaryTags].map(words).join(', '),
    Description: item.description,
    Photo: item.image,
    Packaging: packagingOf(item, rupees) || 'No charge',
    'Per order': range(item.minQuantity, item.maxQuantity),
    'Sizes per order': item.variants.map((size) => `${size.name}: ${range(size.minQuantity, size.maxQuantity)}`).join(', '),
    Served: [...item.availableDays, ...item.mealTimes].map(words).join(', ') || 'Always',
    GST: gst(item.priceIncludesGst),
    'Add-ons': item.addonIds.map((id) => addonNames.get(id) ?? 'another add-on').sort().join(', '),
  }
}

function dishRequest(item: AdminItemDto, categoryNames: Map<string, string>): Request {
  const next = item.pendingEdit ?? item
  // The page does not load the names of all add-ons, so it says how many there are.
  const noNames = new Map<string, string>()
  const before = dishInWords(item, categoryNames, noNames)
  const after = dishInWords(next, categoryNames, noNames)
  const sameAddons = [...item.addonIds].sort().join() === [...next.addonIds].sort().join()
  before['Add-ons'] = sameAddons ? '' : `${item.addonIds.length} chosen`
  after['Add-ons'] = sameAddons ? '' : `${next.addonIds.length} chosen, not the same ones`
  return {
    id: item.id,
    kind: 'dish',
    restaurantId: item.restaurantId,
    restaurantName: item.restaurantName,
    name: next.name,
    category: categoryNames.get(next.categoryId) ?? item.categoryName,
    foodType: next.foodType,
    diet: after.Type,
    price: after.Price,
    packaging: packagingOf(next, rupees),
    served: after.Served,
    description: next.description,
    image: next.image,
    at: item.updatedAt,
    changes:
      item.pendingEdit &&
      (Object.keys(before) as (keyof typeof before)[])
        .filter((label) => before[label] !== after[label])
        .map((label) => ({ label, before: label === 'Photo' ? 'the old one' : before[label], after: label === 'Photo' ? (after.Photo ? 'a new one, see the details' : 'none') : after[label] })),
  }
}

function addonRequest(addon: AdminAddonDto): Request {
  const next = addon.pendingEdit ?? addon
  const changes = [
    { label: 'Name', before: addon.name, after: next.name },
    { label: 'Price', before: rupees(addon.pricePaise), after: rupees(next.pricePaise) },
  ]
  return {
    id: addon.id,
    kind: 'add-on',
    restaurantId: addon.restaurantId,
    restaurantName: addon.restaurantName,
    name: next.name,
    category: '',
    foodType: null,
    diet: '',
    price: rupees(next.pricePaise),
    packaging: '',
    served: '',
    description: '',
    image: '',
    at: addon.updatedAt,
    changes: addon.pendingEdit && changes.filter(({ before, after }) => before !== after),
  }
}

/** The one that waits longest comes first. */
export const toRequests = (items: AdminItemDto[], addons: AdminAddonDto[], categoryNames: Map<string, string>) =>
  [...items.map((item) => dishRequest(item, categoryNames)), ...addons.map(addonRequest)].sort((a, b) => a.at.localeCompare(b.at))
