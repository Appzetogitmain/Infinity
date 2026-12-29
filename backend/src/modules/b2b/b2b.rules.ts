import {
  unitPriceOf,
  type B2bBill,
  type B2bLine,
  type B2bOrderState,
  type B2bProductInput,
  type B2bTier,
} from '@contracts/b2b'

/** The rules of B2B without the database, so they can be tested alone. */

const INDIA_MS = 330 * 60_000
export const DAY_MS = 86_400_000

export const gstOf = (paise: number, percent: number) => Math.round((paise * percent) / 100)

type Sold = { id: string; name: string; images: string[]; hsn: string; unit: string; pricePaise: number; tiers: readonly B2bTier[]; gstPercent: number }

export function lineOf(product: Sold, quantity: number): B2bLine {
  const pricePaise = unitPriceOf(product, quantity)
  const amountPaise = pricePaise * quantity
  return {
    productId: product.id,
    name: product.name,
    image: product.images[0] ?? '',
    hsn: product.hsn,
    unit: product.unit,
    quantity,
    pricePaise,
    gstPercent: product.gstPercent,
    amountPaise,
    gstPaise: gstOf(amountPaise, product.gstPercent),
  }
}

/** Freight is part of the sale, so it has the GST of the goods. Only a quotation has freight, and it has one line. */
export function billOf(lines: B2bLine[], freightPaise = 0): B2bBill {
  const goodsPaise = lines.reduce((sum, line) => sum + line.amountPaise, 0)
  const gstPaise = lines.reduce((sum, line) => sum + line.gstPaise, 0) + gstOf(freightPaise, lines[0]?.gstPercent ?? 0)
  return { lines, goodsPaise, gstPaise, freightPaise, totalPaise: goodsPaise + gstPaise + freightPaise }
}

type Quoted = { pricePaise: number; gstPercent: number; freightPaise: number }
export function quoteTotal({ pricePaise, gstPercent, freightPaise }: Quoted, quantity: number) {
  const before = pricePaise * quantity + freightPaise
  return before + gstOf(pricePaise * quantity, gstPercent) + gstOf(freightPaise, gstPercent)
}

/** Our share is of the goods, without GST and freight. */
export const commissionOf = (goodsPaise: number, percent: number) => Math.round((goodsPaise * percent) / 100)

/** Why this product cannot be bought in this quantity, or ''. */
export function quantityProblem({ name, moq, stock, unit }: { name: string; moq: number; stock: number; unit: string }, quantity: number) {
  if (stock < moq) return `${name} is out of stock.`
  if (quantity < moq) return `Order at least ${moq} ${unit} of ${name}.`
  if (quantity > stock) return `Only ${stock} ${unit} of ${name} are in stock.`
  return ''
}

/** What everyone sees, in the words of the apps. */
export const shownState = (status: string, paidAt: Date | null): B2bOrderState => (status === 'accepted' && paidAt ? 'paid' : (status as B2bOrderState))

/** After the payment a buyer asks support: the supplier may be packing already. */
export const buyerMayCancel = (state: B2bOrderState) => state === 'placed' || state === 'accepted'
export const supplierMayCancel = (state: B2bOrderState) => state === 'accepted' || state === 'paid'
export function adminNext(state: B2bOrderState): B2bOrderState[] {
  if (state === 'dispatched') return ['delivered', 'cancelled']
  return state === 'placed' || state === 'accepted' || state === 'paid' ? ['cancelled'] : []
}

/** The financial year of India, from April to March: "26-27". */
export function financialYear(at: Date) {
  const india = new Date(at.getTime() + INDIA_MS)
  const first = india.getUTCMonth() >= 3 ? india.getUTCFullYear() : india.getUTCFullYear() - 1
  return `${String(first % 100).padStart(2, '0')}-${String((first + 1) % 100).padStart(2, '0')}`
}
/** At most 16 letters, as GST asks. */
export const invoiceNumber = (year: string, count: number) => `${year}/${String(count).padStart(5, '0')}`
export const orderNumber = (serial: number) => `PO-${String(serial).padStart(6, '0')}`
export const rfqNumber = (serial: number) => `RFQ-${String(serial).padStart(6, '0')}`

/** The last moment of a day in India. */
export const endOfDay = (day: string) => new Date(Date.parse(`${day}T23:59:59.999Z`) - INDIA_MS)
export const dayInIndia = (at: Date) => new Date(at.getTime() + INDIA_MS).toISOString().slice(0, 10)

type Described = Pick<B2bProductInput, 'categoryId' | 'name' | 'brand' | 'description' | 'images' | 'gstPercent' | 'hsn' | 'specs'> & { unit: string }
/** A new price, stock or delivery time needs no new look by an admin. What the product is, does. */
export const needsReview = (before: Described, after: Described) => {
  const what = ({ categoryId, name, brand, description, images, unit, gstPercent, hsn, specs }: Described) =>
    JSON.stringify([categoryId, name, brand, description, images, unit, gstPercent, hsn, specs.map(({ label, value }) => [label, value])])
  return what(before) !== what(after)
}
