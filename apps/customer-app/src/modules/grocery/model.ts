import type { CategoryDto, GroceryOrderDto, GroceryState, PackDto, ProductDto, ShelfDto, StoreDto } from '@shared/contracts/grocery'

/** The rules of the cart and the words for orders. No screens here. */
export type CartLine = {
  packId: string
  productId: string
  name: string
  packLabel: string
  image: string
  /** As last seen in the store. The bill comes from the server. */
  pricePaise: number
  quantity: number
  /** Null when the stock is not counted. */
  stock: number | null
}
export type Cart = {
  storeId: string
  storeName: string
  /** Sent with the order, so tapping twice or trying again never places it twice. */
  orderKey: string
  lines: CartLine[]
}

export const toLine = (product: ProductDto, pack: PackDto, quantity = 1): CartLine => ({
  packId: pack.id,
  productId: product.id,
  name: product.name,
  packLabel: pack.label,
  image: product.image,
  pricePaise: pack.pricePaise,
  quantity,
  stock: pack.stock,
})

const inStock = (quantity: number, stock: number | null) => (stock === null ? quantity : Math.min(quantity, stock))

export function addLine(lines: CartLine[], line: CartLine) {
  const same = lines.find(({ packId }) => packId === line.packId)
  if (!same) return [...lines, line]
  return lines.map((other) =>
    other === same ? { ...line, quantity: inStock(same.quantity + line.quantity, line.stock) } : other
  )
}

/** One more or one less. Below one takes it out; above the stock changes nothing. */
export const stepLine = (lines: CartLine[], packId: string, by: 1 | -1) =>
  lines.flatMap((line) => {
    if (line.packId !== packId) return [line]
    const quantity = line.quantity + by
    if (quantity < 1) return []
    return [{ ...line, quantity: by > 0 ? Math.max(line.quantity, inStock(quantity, line.stock)) : quantity }]
  })

export const countOf = (lines: CartLine[]) => lines.reduce((sum, line) => sum + line.quantity, 0)
export const totalOf = (lines: CartLine[]) => lines.reduce((sum, line) => sum + line.quantity * line.pricePaise, 0)

export const isSoldOut = (product: ProductDto) => product.packs.every((pack) => pack.stock === 0)
/** Percent off the MRP, or 0. */
export const offOf = ({ pricePaise, mrpPaise }: PackDto) =>
  mrpPaise > pricePaise ? Math.floor(((mrpPaise - pricePaise) / mrpPaise) * 100) : 0

/** Puts an old order into a cart again at today's prices. Names what cannot be bought now. */
export function reorder(order: Pick<GroceryOrderDto, 'lines'>, products: ProductDto[]) {
  const missing: string[] = []
  const lines = order.lines.flatMap((sold) => {
    const product = products.find(({ id }) => id === sold.productId)
    const pack = product?.packs.find(({ id }) => id === sold.packId)
    if (!product || !pack || pack.stock === 0) {
      missing.push(sold.name)
      return []
    }
    return [toLine(product, pack, inStock(sold.quantity, pack.stock))]
  })
  return { lines, missing }
}

/* ---------- Orders ---------- */

export const steps = ['Order placed', 'Accepted', 'Being packed', 'On the way', 'Delivered']

const progress: Partial<Record<GroceryState, [step: number, text: string]>> = {
  created: [0, 'Waiting for the store to accept'],
  confirmed: [1, 'The store accepted your order'],
  preparing: [2, 'Your groceries are being packed'],
  ready_for_pickup: [2, 'Packed and waiting for the delivery partner'],
  reached_pickup: [2, 'The delivery partner is at the store'],
  picked_up: [3, 'Your groceries are on the way'],
  reached_drop: [3, 'The delivery partner has arrived'],
  delivered: [4, 'Delivered. Thank you!'],
}
const cancelled: Partial<Record<GroceryState, string>> = {
  cancelled_by_customer: 'You cancelled this order',
  cancelled_by_restaurant: 'The store cancelled this order',
  cancelled_by_admin: 'This order was cancelled',
}

export const isCancelled = (status: GroceryState) => status in cancelled
export const isLive = (status: GroceryState) => status !== 'delivered' && !isCancelled(status)
/** The number of the step it has reached, or -1 for a cancelled order. */
export const stepOf = (status: GroceryState) => progress[status]?.[0] ?? -1
export const describeStatus = (status: GroceryState) => progress[status]?.[1] ?? cancelled[status] ?? status

type Payment = Pick<GroceryOrderDto, 'paymentMethod' | 'paymentStatus' | 'status'>
/** An online order that was placed and not paid yet. The store does not know of it. */
export const isUnpaid = ({ paymentMethod, paymentStatus, status }: Payment) => paymentMethod === 'online' && paymentStatus === 'due' && isLive(status)
export const describeOrder = (order: Payment) => (isUnpaid(order) ? 'Waiting for your payment' : describeStatus(order.status))
/** How an order is paid, for its page. */
export function paymentOf(order: Payment): [way: string, state: string] {
  const isCash = order.paymentMethod === 'cash'
  const states: Record<string, string> = {
    due: isCash ? 'Pay on delivery' : 'Not paid yet',
    paid: isCash ? 'Paid in cash' : 'Paid online',
    refunded: 'The money is back in your wallet',
  }
  return [isCash ? 'Cash on delivery' : 'Online', states[order.paymentStatus] ?? 'Nothing to pay']
}

/* ---------- Showing and filtering products ---------- */

/** The pack a card shows: the first one that can be bought. */
export const packOf = (product: ProductDto) => product.packs.find((pack) => pack.stock !== 0) ?? product.packs[0]
export const priceOf = (product: ProductDto) => packOf(product)?.pricePaise ?? 0
/** Percent off of the pack the card shows. */
export const productOff = (product: ProductDto) => {
  const pack = packOf(product)
  return pack ? offOf(pack) : 0
}
export const canBuy = (product: ProductDto) => product.isAvailable && !isSoldOut(product)

export const bands = [
  { key: 'u50', label: 'Under ₹50', from: 0, to: 5000 },
  { key: 'u100', label: '₹50 - ₹100', from: 5000, to: 10000 },
  { key: 'u250', label: '₹100 - ₹250', from: 10000, to: 25000 },
  { key: 'o250', label: 'Above ₹250', from: 25000, to: Infinity },
]
export type Filters = { sort: '' | 'low' | 'high' | 'disc'; band: string; minOff: number; inStock: boolean }
export const noFilters: Filters = { band: '', inStock: false, minOff: 0, sort: '' }
export const filterCount = (f: Filters) => Number(f.sort !== '') + Number(f.band !== '') + Number(f.minOff > 0) + Number(f.inStock)

/** Narrows and sorts a list of products by the chosen filters. */
export function applyFilters<T extends Pick<Item, 'product'>>(list: T[], f: Filters) {
  const band = bands.find(({ key }) => key === f.band)
  const out = list.filter(
    ({ product }) =>
      (!band || (priceOf(product) >= band.from && priceOf(product) < band.to)) &&
      (!f.minOff || productOff(product) >= f.minOff) &&
      (!f.inStock || canBuy(product))
  )
  if (f.sort === 'low') return out.sort((a, b) => priceOf(a.product) - priceOf(b.product))
  if (f.sort === 'high') return out.sort((a, b) => priceOf(b.product) - priceOf(a.product))
  if (f.sort === 'disc') return out.sort((a, b) => productOff(b.product) - productOff(a.product))
  return out
}

export const matches = (product: ProductDto, wanted: string) => `${product.name} ${product.brand}`.toLowerCase().includes(wanted)

/* ---------- Aisles ---------- */

/** Something to buy and the store that sells it. `aisle` is the name of its category, for finding it by words. */
export type Item = { product: ProductDto; store: StoreDto; aisle: string }

/** A category an admin made, with a drawing for when it has no picture. */
export type Aisle = { id: string; name: string; image: string; art?: number }

/** What the shelves sell, the nearest store first. What more than one of them sells shows once. */
export function itemsOf(shelves: ShelfDto[]): Item[] {
  const seen = new Set<string>()
  return shelves.flatMap(({ store, categories, products }) => {
    const names = new Map(categories.map(({ id, name }) => [id, name]))
    return products.flatMap((product) => {
      const key = `${product.name}|${packOf(product)?.label}`.toLowerCase()
      if (!canBuy(product) || seen.has(key)) return []
      seen.add(key)
      return [{ aisle: names.get(product.categoryId) ?? '', product, store }]
    })
  })
}

const headings: [title: string, words?: RegExp][] = [
  ['Grocery & Kitchen'],
  ['Snacks & Drinks', /snack|biscuit|cookie|namkeen|chips|sweet|chocolate|cand(y|ies)|mithai|beverage|drink|juice|\bteas?\b|coffee|instant|noodle|sauce|\bspreads?\b|ice ?cream|paan/i],
  ['Household Essentials', /clean|house|\bhome\b|laundry|detergent|repellent|appliance|electronic|gadget|station[ae]ry|\bbooks?\b|\btoys?\b|\bgames?\b|decor|gift|garden|poo?ja/i],
  ['Beauty & Personal Care', /beauty|personal|\bcare\b|hygiene|\bbath|\bhair|\bskin|\bface|cosmetic|make-?up|\bbaby|\bpets?\b|health|pharma|medicine|wellness/i],
]

/** The categories under their headings. One that fits nowhere stands under the first, so a new one always shows. */
export function groupAisles<T extends { name: string }>(aisles: T[]) {
  const titleOf = (name: string) => headings.find(([, words]) => words?.test(name))?.[0] ?? 'Grocery & Kitchen'
  return ['Grocery & Kitchen', 'Snacks & Drinks', 'Beauty & Personal Care', 'Household Essentials']
    .map((title) => ({ aisles: aisles.filter(({ name }) => titleOf(name) === title), title }))
    .filter((group) => group.aisles.length > 0)
}

/** What the tag on a card can say about its products: how much is off at most, or else the lowest price. */
export function dealOf(products: ProductDto[]) {
  if (!products.length) return undefined
  const off = Math.max(...products.map(productOff))
  return off >= 5 ? { off } : { fromPaise: Math.min(...products.map(priceOf)) }
}

/** The products with a discount, the biggest first. */
export const offersOf = (items: Item[]) => items.filter(({ product }) => productOff(product) > 0).sort((a, b) => productOff(b.product) - productOff(a.product))

/** The brands sold here with a picture of one of their products, the ones with most products first. */
export function brandsOf(items: Item[]) {
  const found = new Map<string, { name: string; image: string; count: number }>()
  for (const { product } of items) {
    if (!product.brand) continue
    const brand = found.get(product.brand) ?? { count: 0, image: '', name: product.brand }
    found.set(product.brand, { ...brand, count: brand.count + 1, image: brand.image || product.image })
  }
  return [...found.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
}

/** A category and those below it, by their ids. */
export const under = (categories: CategoryDto[], id: string) => new Set([id, ...categories.filter(({ parentId }) => parentId === id).map((below) => below.id)])

/** The categories that stand under no other one, each with what is sold in it. */
export const mainAisles = (categories: CategoryDto[], items: Item[]) =>
  categories
    .filter(({ parentId }) => !parentId)
    .map((category) => {
      const ids = under(categories, category.id)
      return { ...category, items: items.filter(({ product }) => ids.has(product.categoryId)) }
    })

/** What matches the words, the best first: its name begins with them, its name or brand has them, its category has them. */
export function findItems(items: Item[], query: string) {
  const wanted = query.trim().toLowerCase()
  if (!wanted) return []
  // "eggs" also finds an egg.
  const words = wanted.split(/\s+/).map((word) => (word.length > 3 ? word.replace(/e?s$/, '') : word))
  const has = (found: string) => words.every((word) => found.includes(word))
  const ranked = items.map((item) => {
    const name = `${item.product.name} ${item.product.brand}`.toLowerCase()
    return { item, rank: name.startsWith(words[0]!) && has(name) ? 0 : has(name) ? 1 : has(`${name} ${item.aisle.toLowerCase()}`) ? 2 : 3 }
  })
  return ranked.filter(({ rank }) => rank < 3).sort((a, b) => a.rank - b.rank).map(({ item }) => item)
}
