import { bannerSchema, liveCampaignSchema } from '@shared/contracts/grocery/marketing'
import { categorySchema, favoritesSchema, groceryOrderSchema, shelfSchema, storeSchema } from '@shared/contracts/grocery'
import type { CategoryDto, ShelfDto, StoreDto } from '@shared/contracts/grocery'
import type { BannerDto } from '@shared/contracts/grocery/marketing'
import { z } from 'zod'
import { api } from '../../api'
import { metresBetween } from '../../places'
import { readSaved, storage } from '../../storage'

export type Place = { latitude: number; longitude: number }

/** How old a shelf may be before it is asked again. */
const FRESH = 20_000

const last = new Map<string, { json: string; value: unknown }>()
/** Gives the same object as before when nothing changed, so a page that asks again is not drawn again. */
function settled<T>(key: string, value: T) {
  const json = JSON.stringify(value)
  const known = last.get(key)
  if (known?.json === json) return known.value as T
  last.set(key, { json, value })
  return value
}

const storesSchema = z.array(storeSchema)

export const fetchCampaigns = () => api('/grocery/campaigns', z.array(liveCampaignSchema))

/** The stores that deliver to a place: open ones first, then the nearest. `search` also looks at what they sell. */
export async function fetchStores(place: Place | undefined, { search = '', categoryId = '' } = {}) {
  const asked = [
    ...(place ? [`latitude=${place.latitude}`, `longitude=${place.longitude}`] : []),
    ...(search ? [`search=${encodeURIComponent(search)}`] : []),
    ...(categoryId ? [`categoryId=${categoryId}`] : []),
  ].join('&')
  const stores = await api(`/grocery/stores?${asked}`, storesSchema)
  return settled(`stores?${asked}`, stores.sort((a, b) => Number(b.isOpen) - Number(a.isOpen)))
}

// Pages that need the same shelf at the same time share one request.
const shelves = new Map<string, { asked: Promise<ShelfDto>; at: number }>()

export function fetchShelf(id: string) {
  const known = shelves.get(id)
  if (known && Date.now() - known.at < FRESH) return known.asked
  const asked = api(`/grocery/stores/${id}`, shelfSchema).then((shelf) => settled(`shelf ${id}`, shelf))
  shelves.set(id, { asked, at: Date.now() })
  asked.catch(() => shelves.delete(id))
  return asked
}

/** The shelves that could be read, in the same order. */
export async function fetchShelves(ids: string[]) {
  const found = await Promise.all(ids.map((id) => fetchShelf(id).catch(() => undefined)))
  return found.filter((shelf) => shelf !== undefined)
}

/** After a pull to refresh: the next read asks the server again. */
export const forgetShelves = () => shelves.clear()

/** The products and the stores the customer saved with the heart, the one saved last first. */
export const fetchSaved = () => api('/grocery/favorites', favoritesSchema)

/** The latest 100. */
export const fetchOrders = () => api('/grocery/orders?limit=100', z.array(groceryOrderSchema))

/** All categories and banners as the admin made them, also a category that has no product yet. */
export const fetchCategories = async () => settled('categories', await api('/grocery/categories', z.array(categorySchema)))
export const fetchBanners = async () => settled('banners', await api('/grocery/banners', z.array(bannerSchema)))

/* ---------- What was shown last, kept on the phone ---------- */

type Shop = { banners: BannerDto[]; categories: CategoryDto[]; place: Place; shelves: ShelfDto[]; stores: StoreDto[] }

/** Give it the next number when a type in `Shop` changes. The app does not check what it saved itself: that takes a second on a phone. */
const SAVED = 'grocery:shop:1'
let saved: Shop | undefined
/** Grocery waits for this before its first page. */
export async function readShop() {
  saved ??= await readSaved<Shop>(SAVED).catch(() => undefined)
}

/** The shop as it was last seen at this place, to show until the server answers. The phone never finds a place twice to the metre. */
export const lastShop = (place: Place | undefined) => (place && saved && metresBetween(saved.place, place) < 500 ? saved : undefined)

export function keepShop(shop: Shop) {
  saved = shop
  void storage.setItem(SAVED, JSON.stringify(shop)).catch(() => {})
}
