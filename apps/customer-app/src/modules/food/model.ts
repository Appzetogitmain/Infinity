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
