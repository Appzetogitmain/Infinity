import { bannerSchema, dishSchema, favoritesSchema, foodCategorySchema, publicBrandSchema } from '@shared/contracts/food'
import { zoneCheckSchema } from '@shared/contracts/food/zones'
import { z } from 'zod'
import { api } from '../../api'
import voice from '../../NativeVoice'
import type { FeedDish } from './Cards'
import type { Shop } from './model'

const dishesSchema = z.array(dishSchema)
const bannersSchema = z.array(bannerSchema)
const brandsSchema = z.array(publicBrandSchema)
const categoriesSchema = z.array(foodCategorySchema)
const allSchema = foodCategorySchema.pick({ image: true })
export type Category = { id: string; image: string; name: string }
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

/** "All" with the id '', then the categories of the admin. Some are only for the zone the customer is in. */
export async function fetchCategories(place: Place): Promise<Category[]> {
  const [list, all] = await Promise.all([
    api(`/food/categories${place ? `?latitude=${place.latitude}&longitude=${place.longitude}` : ''}`, categoriesSchema),
    // The admin's picture for "All". Without one, "All" shows the icon of the app.
    api('/food/categories/all', allSchema).catch(() => ({ image: '' })),
  ])
  return [{ id: '', image: all.image, name: 'All' }, ...list]
}

/** Whether the place is inside a zone of the admin. Without a place, or without any zone, Food is everywhere. */
export const fetchServed = async (place: Place) =>
  !place || (await api(`/food/zones/check?latitude=${place.latitude}&longitude=${place.longitude}`, zoneCheckSchema)).isServed

/** What the customer says to the phone, or undefined when nothing was heard. */
export const listen = async () => (await voice?.listen('Say a dish or a restaurant').catch(() => undefined))?.[0]
