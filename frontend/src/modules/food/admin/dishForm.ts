import type { ItemDto, ItemInput } from '@shared/contracts/food'
import type { AdminItemDto, ItemMarks } from '@shared/contracts/food/menu-admin'
import { inForm, toPaise } from './parts'

/** What is typed in the dish form, and how it becomes what the server wants. Prices are typed in rupees. */

export type SizeForm = { name: string; price: string; min: string; max: string }
export type DishForm = Pick<ItemInput, 'categoryId' | 'name' | 'description' | 'image' | 'foodType' | 'priceIncludesGst'> &
  ItemMarks & {
    restaurantId: string
    price: string
    mrp: string
    hasSizes: boolean
    sizes: SizeForm[]
    min: string
    max: string
    hasPackaging: boolean
    packaging: string
    packagingUnits: string
    dietaryTags: string[]
    availableDays: string[]
    mealTimes: string[]
    addonIds: string[]
  }

export const newSize: SizeForm = { name: '', price: '', min: '', max: '' }
/** 0 and null both mean that no limit is set, which the form shows as an empty box. */
const count = (value: number | null) => (value ? String(value) : '')
const rupeesIn = (paise: number) => (paise ? inForm(paise) : '')

export const newDish = (restaurantId: string): DishForm => ({
  restaurantId,
  categoryId: '',
  brandId: null,
  name: '',
  description: '',
  image: '',
  foodType: 'veg',
  dietaryTags: [],
  price: '',
  mrp: '',
  priceIncludesGst: null,
  hasSizes: false,
  sizes: [],
  min: '1',
  max: '',
  hasPackaging: false,
  packaging: '',
  packagingUnits: '1',
  availableDays: [],
  mealTimes: [],
  addonIds: [],
  isAvailable: true,
  isFreeDelivery: false,
  isRecommended: false,
  inStore99: false,
})

export const dishToForm = (item: AdminItemDto): DishForm => ({
  restaurantId: item.restaurantId,
  categoryId: item.categoryId,
  brandId: item.brandId,
  name: item.name,
  description: item.description,
  image: item.image,
  foodType: item.foodType,
  dietaryTags: item.dietaryTags,
  price: inForm(item.pricePaise),
  mrp: rupeesIn(item.mrpPaise),
  priceIncludesGst: item.priceIncludesGst,
  hasSizes: item.variants.length > 0,
  sizes: item.variants.map((size) => ({ name: size.name, price: inForm(size.pricePaise), min: count(size.minQuantity), max: count(size.maxQuantity) })),
  min: String(item.minQuantity),
  max: count(item.maxQuantity),
  hasPackaging: item.packagingPaise > 0,
  packaging: rupeesIn(item.packagingPaise),
  packagingUnits: String(item.packagingUnits),
  availableDays: item.availableDays,
  mealTimes: item.mealTimes,
  addonIds: item.addonIds,
  isAvailable: item.isAvailable,
  isFreeDelivery: item.isFreeDelivery,
  isRecommended: item.isRecommended,
  inStore99: item.inStore99,
})

export function dishToBody(form: DishForm) {
  const variants = form.hasSizes
    ? form.sizes.map((size) => ({
        name: size.name,
        pricePaise: toPaise(size.price),
        minQuantity: size.min ? Number(size.min) : null,
        maxQuantity: size.max ? Number(size.max) : null,
      }))
    : []
  return {
    restaurantId: form.restaurantId,
    categoryId: form.categoryId,
    brandId: form.brandId,
    name: form.name,
    description: form.description,
    image: form.image,
    foodType: form.foodType,
    dietaryTags: form.dietaryTags,
    // With sizes the customer pays the price of the size, and the dish is listed at its lowest one.
    pricePaise: variants.length ? Math.min(...variants.map((size) => size.pricePaise)) : toPaise(form.price),
    mrpPaise: variants.length ? 0 : toPaise(form.mrp),
    priceIncludesGst: form.priceIncludesGst,
    variants,
    minQuantity: Number(form.min) || 1,
    maxQuantity: Number(form.max),
    packagingPaise: form.hasPackaging ? toPaise(form.packaging) : 0,
    packagingUnits: form.hasPackaging ? Number(form.packagingUnits) || 1 : 1,
    availableDays: form.availableDays,
    mealTimes: form.mealTimes,
    addonIds: form.addonIds,
    isAvailable: form.isAvailable,
    isFreeDelivery: form.isFreeDelivery,
    isRecommended: form.isRecommended,
    inStore99: form.inStore99,
  }
}

export const toggle = (list: string[], value: string) => (list.includes(value) ? list.filter((other) => other !== value) : [...list, value])

/** "₹10 for every 2", or empty when the dish has no packaging charge. */
export const packagingOf = (item: Pick<ItemDto, 'packagingPaise' | 'packagingUnits'>, rupees: (paise: number) => string) =>
  item.packagingPaise ? `${rupees(item.packagingPaise)} ${item.packagingUnits > 1 ? `for every ${item.packagingUnits}` : 'per unit'}` : ''
