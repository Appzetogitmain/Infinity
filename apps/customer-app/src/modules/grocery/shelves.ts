import { favoritesSchema, shelfSchema, storeSchema } from '@shared/contracts/grocery'
import type { ShelfDto } from '@shared/contracts/grocery'
import { z } from 'zod'
import { api } from '../../api'

const storesSchema = z.array(storeSchema)

/** The stores that deliver to a place, the nearest first. `search` also looks at what they sell. */
export function fetchStores(place: { latitude: number; longitude: number } | undefined, search = '') {
  const asked = [
    ...(place ? [`latitude=${place.latitude}`, `longitude=${place.longitude}`] : []),
    ...(search ? [`search=${encodeURIComponent(search)}`] : []),
  ]
  return api(`/grocery/stores?${asked.join('&')}`, storesSchema)
}

// Shelves already read on this visit, so going back to a store or its categories does not ask again.
const shelves = new Map<string, ShelfDto>()

export async function fetchShelf(id: string) {
  const known = shelves.get(id)
  if (known) return known
  const shelf = await api(`/grocery/stores/${id}`, shelfSchema)
  shelves.set(id, shelf)
  return shelf
}

/** After a pull to refresh: the next read asks the server again. */
export const forgetShelves = () => shelves.clear()

/** The products and the stores the customer saved with the heart, the one saved last first. */
export const fetchSaved = () => api('/grocery/favorites', favoritesSchema)
