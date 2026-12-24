import { bannerSchema, dishSchema, favoritesSchema, publicBrandSchema } from '@shared/contracts/food'
import { z } from 'zod'
import { api } from '../../api'
import type { FeedDish } from './Cards'
import type { Shop } from './model'

const dishesSchema = z.array(dishSchema)
const bannersSchema = z.array(bannerSchema)
const brandsSchema = z.array(publicBrandSchema)
export type Place = { latitude: number; longitude: number } | undefined
export type DishKind = 'popular' | 'deals' | 'budget' | 'store99'

/**
 * Dishes from the open restaurants that deliver to a place, chosen and put in order by the server.
 * `wanted` is what to ask for: the kind of list, a budget, words to search, veg only and how many.
 */
export async function fetchDishes(place: Place, wanted: Record<string, string | number | boolean | undefined>): Promise<FeedDish[]> {
  const all: Record<string, string | number | boolean | undefined> = { ...place, ...wanted }
  const asked = Object.entries(all)
    .filter(([, value]) => value !== undefined && value !== '' && value !== false)
    .map(([name, value]) => `${name}=${encodeURIComponent(String(value))}`)
  const dishes = await api(`/food/dishes?${asked.join('&')}`, dishesSchema)
  return dishes.map(({ item, restaurant }) => ({ item, shop: restaurant }))
}

/** The dishes and the restaurants the customer saved with the heart. */
export async function fetchSaved(): Promise<{ dishes: FeedDish[]; shops: Shop[] }> {
  const { dishes, restaurants } = await api('/food/favorites', favoritesSchema)
  return { dishes: dishes.map(({ item, restaurant }) => ({ item, shop: restaurant })), shops: restaurants }
}

/** The banners the admin made for the first page, the ones that are on now. */
export const fetchBanners = () => api('/food/banners', bannersSchema)

/** The brands of dishes for "Shop by Brand". */
export const fetchBrands = () => api('/food/brands', brandsSchema)
