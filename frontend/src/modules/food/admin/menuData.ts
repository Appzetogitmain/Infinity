import { useEffect, useState } from 'react'
import { z } from 'zod'
import { brandSchema, ownedRestaurantSchema, type ItemDto } from '@shared/contracts/food'
import { adminAddonSchema, adminItemSchema } from '@shared/contracts/food/menu-admin'
import { api, rupees } from './parts'

/** What the menu pages share: how they read the lists, and how they write a dish in words. */

const itemsSchema = z.array(adminItemSchema)
const addonsSchema = z.array(adminAddonSchema)
const restaurantsSchema = z.array(ownedRestaurantSchema)
const brandsSchema = z.array(brandSchema)

export const fetchItems = () => api('/items', itemsSchema)
export const fetchWaitingItems = () => api('/items?waiting=true', itemsSchema)
export const fetchAddons = () => api('/addons', addonsSchema)
export const fetchWaitingAddons = () => api('/addons?waiting=true', addonsSchema)

export type Choice = { id: string; name: string }
const byName = (a: Choice, b: Choice) => a.name.localeCompare(b.name)

/** The restaurants a dish, an add-on or a combo can be made for. */
export const fetchRestaurants = async (): Promise<Choice[]> =>
  (await api('/restaurants', restaurantsSchema)).filter((shop) => shop.status !== 'rejected').sort(byName)

/** Everything the list of dishes and the dish form need. */
export async function fetchDishPage() {
  const [items, restaurants, brands] = await Promise.all([fetchItems(), fetchRestaurants(), api('/brands', brandsSchema)])
  return { items, restaurants, brands: brands.sort(byName) }
}

/** The restaurants found in rows, for the filter above a table. */
export const restaurantsOf = (rows: { restaurantId: string; restaurantName: string }[]): Choice[] =>
  [...new Map(rows.map((row) => [row.restaurantId, row.restaurantName]))].map(([id, name]) => ({ id, name })).sort(byName)

type Priced = Pick<ItemDto, 'pricePaise'> & { variants: { name: string; pricePaise: number }[] }
export const priceOf = (item: Priced) =>
  item.variants.length ? item.variants.map((size) => `${size.name} ${rupees(size.pricePaise)}`).join(', ') : rupees(item.pricePaise)
/** With sizes, the cheapest one: the server judges a dish for the 99 Store on this price. */
export const lowestPrice = (item: Priced) =>
  item.variants.length ? Math.min(...item.variants.map((size) => size.pricePaise)) : item.pricePaise

export const has = (query: string, ...texts: string[]) => texts.join(' ').toLowerCase().includes(query.trim().toLowerCase())

/** Changes with the minute, so "Live" and "Ended" stay true while a page is open. */
export function useNow() {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000)
    return () => clearInterval(timer)
  }, [])
  return now
}
