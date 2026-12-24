import type { GroceryOrderDto, GroceryState, PackDto, ProductDto } from '@shared/contracts/grocery'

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
export function applyFilters(list: ProductDto[], f: Filters) {
  const band = bands.find(({ key }) => key === f.band)
  const out = list.filter(
    (product) =>
      (!band || (priceOf(product) >= band.from && priceOf(product) < band.to)) &&
      (!f.minOff || productOff(product) >= f.minOff) &&
      (!f.inStock || canBuy(product))
  )
  if (f.sort === 'low') return [...out].sort((a, b) => priceOf(a) - priceOf(b))
  if (f.sort === 'high') return [...out].sort((a, b) => priceOf(b) - priceOf(a))
  if (f.sort === 'disc') return [...out].sort((a, b) => productOff(b) - productOff(a))
  return out
}

export const matches = (product: ProductDto, wanted: string) => `${product.name} ${product.brand}`.toLowerCase().includes(wanted)
