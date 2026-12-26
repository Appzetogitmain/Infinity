import type { FoodOrderDto, FoodState, MenuDto, OfferDto } from '@shared/contracts/food'
import { rupees } from '../../kit/format.ts'

export { rupees, showDate } from '../../kit/format.ts'

/** The rules of the cart and the words for prices, offers and orders. No screens here. */
export type Item = MenuDto['categories'][number]['items'][number]
export type Shop = MenuDto['restaurant']

export type CartLine = {
  /** The same dish with the same size and add-ons is one line. */
  key: string
  itemId: string
  variantId: string | null
  name: string
  variantName: string
  foodType: string
  /** One unit with its add-ons, as last seen on the menu. The bill comes from the server. */
  unitPaise: number
  addons: { id: string; name: string }[]
  quantity: number
  min: number
  /** 0 is no limit. */
  max: number
}
export type Cart = {
  restaurantId: string
  restaurantName: string
  /** Sent with the order, so tapping twice or trying again never places it twice. */
  orderKey: string
  lines: CartLine[]
}

/* ---------- Cart ---------- */

/** What one unit costs from. Dishes with sizes are sold at the price of the size. */
export const lowestPrice = (item: Item) =>
  item.variants.length ? Math.min(...item.variants.map((v) => v.pricePaise)) : item.pricePaise

/** Percent off the price before the discount, or 0. Dishes with sizes show none. */
export const offOf = (item: Pick<Item, 'pricePaise' | 'mrpPaise' | 'variants'>) =>
  item.variants.length === 0 && item.mrpPaise > item.pricePaise ? Math.round(((item.mrpPaise - item.pricePaise) / item.mrpPaise) * 100) : 0

export const needsChoice = (item: Item) => item.variants.length > 0 || item.addons.length > 0

export function limitsOf(item: Item, variantId: string | null) {
  const variant = item.variants.find((v) => v.id === variantId)
  return {
    min: variant?.minQuantity ?? item.minQuantity,
    max: variant?.maxQuantity ?? item.maxQuantity,
  }
}

export function toLine(
  item: Item,
  variantId: string | null,
  addonIds: string[],
  quantity: number
): CartLine {
  const variant = item.variants.find((v) => v.id === variantId)
  const addons = item.addons.filter((addon) => addonIds.includes(addon.id))
  const { min, max } = limitsOf(item, variantId)
  return {
    key: [item.id, variantId ?? '', ...addons.map((addon) => addon.id).sort()].join('|'),
    itemId: item.id,
    variantId,
    name: item.name,
    variantName: variant?.name ?? '',
    foodType: item.foodType,
    unitPaise:
      (variant?.pricePaise ?? item.pricePaise) + addons.reduce((sum, a) => sum + a.pricePaise, 0),
    addons: addons.map(({ id, name }) => ({ id, name })),
    quantity: Math.max(quantity, min),
    min,
    max,
  }
}

export function addLine(lines: CartLine[], line: CartLine) {
  const same = lines.find(({ key }) => key === line.key)
  if (!same) return [...lines, line]
  const quantity = same.quantity + line.quantity
  const merged = { ...line, quantity: line.max ? Math.min(quantity, line.max) : quantity }
  return lines.map((other) => (other === same ? merged : other))
}

/** One more or one less. Going below the smallest allowed quantity takes the dish out. */
export function stepLine(lines: CartLine[], key: string, by: 1 | -1) {
  return lines.flatMap((line) => {
    if (line.key !== key) return [line]
    const quantity = line.quantity + by
    if (quantity < line.min) return []
    return [line.max && quantity > line.max ? line : { ...line, quantity }]
  })
}

export const countOf = (lines: CartLine[]) => lines.reduce((sum, line) => sum + line.quantity, 0)
export const totalOf = (lines: CartLine[]) =>
  lines.reduce((sum, line) => sum + line.quantity * line.unitPaise, 0)

/** Puts an old order into a cart again at today's prices. Names what is no longer sold. */
export function reorder(order: Pick<FoodOrderDto, 'lines'>, menu: Pick<MenuDto, 'categories'>) {
  const items = menu.categories.flatMap((category) => category.items)
  const missing: string[] = []
  let lines: CartLine[] = []
  for (const sold of order.lines) {
    const item = items.find(({ id }) => id === sold.itemId)
    const variant = item?.variants.find(({ name }) => name === sold.variantName)
    const addons = sold.addons.map(({ name }) => item?.addons.find((addon) => addon.name === name))
    if (!item?.isAvailable || (item.variants.length > 0 && !variant) || addons.includes(undefined)) {
      missing.push(sold.name)
      continue
    }
    const addonIds = addons.flatMap((addon) => addon?.id ?? [])
    lines = addLine(lines, toLine(item, variant?.id ?? null, addonIds, sold.quantity))
  }
  return { lines, missing }
}

/* ---------- Restaurants on the first page ---------- */

/** What "Under ₹200" keeps: restaurants that sell a dish for this many rupees or less. */
export const CHEAP = 200
export const filterNames = {
  near: 'Near & Fast',
  cheap: `Under ₹${CHEAP}`,
  fresh: 'New to you',
  open: 'Open now',
  rated: 'Rated 4.0 or more',
}
export type Filter = keyof typeof filterNames
export const sortNames = { best: 'Recommended', near: 'Nearest first', fast: 'Fastest first', rated: 'Top rated' }
export type Sort = keyof typeof sortNames

/** Cooking, and the ride at the 25 km an hour the server counts with. Without a location only the cooking. */
const minutesOf = ({ prepMinutes, distanceKm }: Shop) => prepMinutes + ((distanceKm ?? 0) / 25) * 60

/** "35-40 min", in steps of five. */
export function timeOf(shop: Shop) {
  const from = Math.ceil(minutesOf(shop) / 5) * 5
  return `${from}-${from + 5} min`
}

/** "2 km" or "2.4 km". */
export const distanceOf = (km: number) => `${Number(km.toFixed(1))} km`

/** "4.5", or "New" while nobody has rated the restaurant. */
export const ratingOf = ({ rating }: Pick<Shop, 'rating'>) => (rating ? rating.toFixed(1) : 'New')

/** "941" or "2.1K". */
export const shortCount = (count: number) => (count < 1000 ? String(count) : `${Number((count / 1000).toFixed(1))}K`)

/** Without a location only the time counts. */
export const isNearAndFast = (shop: Shop) => shop.isOpen && (shop.distanceKm ?? 0) <= 4 && minutesOf(shop) <= 35

/** The restaurants that pass every filter. `cheap` and `known` are ids: who sells cheap dishes, and where this customer ordered before. */
export function pickShops(shops: Shop[], on: Filter[], sort: Sort, cheap: ReadonlySet<string>, known: ReadonlySet<string>) {
  const keeps: Record<Filter, (shop: Shop) => boolean> = {
    near: isNearAndFast,
    cheap: ({ id }) => cheap.has(id),
    fresh: ({ id }) => !known.has(id),
    open: ({ isOpen }) => isOpen,
    rated: ({ rating }) => rating >= 4,
  }
  const kept = shops.filter((shop) => on.every((name) => keeps[name](shop)))
  if (sort === 'best') return kept // the order of the server: open ones first, then the nearest
  const rank = { near: (shop: Shop) => shop.distanceKm ?? 0, fast: minutesOf, rated: (shop: Shop) => -shop.rating }[sort]
  return kept.sort((a, b) => Number(b.isOpen) - Number(a.isOpen) || rank(a) - rank(b))
}

/** Dishes under their restaurant. Both keep the order they came in. */
export function byShop<Dish extends { shop: Pick<Shop, 'id'> }>(dishes: Dish[]) {
  const groups = new Map<string, Dish[]>()
  for (const dish of dishes) groups.set(dish.shop.id, [...(groups.get(dish.shop.id) ?? []), dish])
  return [...groups.values()]
}

/* ---------- Eating out ---------- */

/** `name` is the dish on it, or empty for the restaurant itself. */
export type TablePhoto = { uri: string; name: string }
/** The photo of the restaurant, then those of its dishes. Each photo once, at most ten. */
export function photosOf({ restaurant, categories }: MenuDto): TablePhoto[] {
  const photos = new Map([[restaurant.coverImage, '']])
  for (const { image, name } of categories.flatMap(({ items }) => items)) if (!photos.has(image)) photos.set(image, name)
  return [...photos].flatMap(([uri, name]) => (uri ? [{ name, uri }] : [])).slice(0, 10)
}

/** The first and the last time for a table, in minutes after midnight. */
export const meals = { Lunch: [12 * 60, 15 * 60 + 30], Dinner: [19 * 60, 22 * 60 + 30] } as const
export type Meal = keyof typeof meals

/** Every quarter of an hour of a meal on this day, without the times that are less than half an hour away. */
export function tableTimes(meal: Meal, day: Date, now: Date) {
  const [first, last] = meals[meal]
  const times: Date[] = []
  for (let at = first; at <= last; at += 15) times.push(new Date(day.getFullYear(), day.getMonth(), day.getDate(), 0, at))
  return times.filter((time) => time.getTime() - now.getTime() >= 30 * 60_000)
}

/** The next seven days that still have a time. Late in the evening today is left out. */
export const tableDays = (now: Date) =>
  Array.from({ length: 8 }, (_, i) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + i))
    .filter((day) => tableTimes('Dinner', day, now).length > 0)
    .slice(0, 7)

/* ---------- Offers ---------- */

export function describeOffer(offer: OfferDto) {
  const off =
    offer.discountType === 'flat'
      ? `${rupees(offer.flatPaise)} off`
      : `${offer.percentBps / 100}% off${offer.maxDiscountPaise ? ` up to ${rupees(offer.maxDiscountPaise)}` : ''}`
  const rules = [
    offer.minOrderPaise > 0 && `on orders of ${rupees(offer.minOrderPaise)} or more`,
    offer.isFirstOrderOnly && 'on your first order',
  ].filter(Boolean)
  return [off, ...rules].join(' ')
}

/* ---------- Orders ---------- */

export const steps = ['Order placed', 'Accepted', 'Being prepared', 'On the way', 'Delivered']

const progress: Partial<Record<FoodState, [step: number, text: string]>> = {
  created: [0, 'Waiting for the restaurant to accept'],
  confirmed: [1, 'The restaurant accepted your order'],
  preparing: [2, 'Your food is being prepared'],
  ready_for_pickup: [2, 'Your food is packed and waiting for the delivery partner'],
  reached_pickup: [2, 'The delivery partner is at the restaurant'],
  picked_up: [3, 'Your food is on the way'],
  reached_drop: [3, 'The delivery partner has arrived'],
  delivered: [4, 'Delivered. Enjoy your meal!'],
}
const cancelled: Partial<Record<FoodState, string>> = {
  cancelled_by_customer: 'You cancelled this order',
  cancelled_by_restaurant: 'The restaurant cancelled this order',
  cancelled_by_admin: 'This order was cancelled',
}

export const isCancelled = (status: FoodState) => status in cancelled
export const isLive = (status: FoodState) => status !== 'delivered' && !isCancelled(status)
/** The number of the step it has reached, or -1 for a cancelled order. */
export const stepOf = (status: FoodState) => progress[status]?.[0] ?? -1
export const describeStatus = (status: FoodState) =>
  progress[status]?.[1] ?? cancelled[status] ?? status
