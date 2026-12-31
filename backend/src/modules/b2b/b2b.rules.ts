import {
  discountOf,
  unitPriceOf,
  type B2bBill,
  type B2bLine,
  type B2bDeal,
  type B2bOrderState,
  type B2bPurchaseState,
  type B2bSettings,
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
    discountPaise: 0,
    gstPaise: gstOf(amountPaise, product.gstPercent),
  }
}

/** Takes the best of these offers off the goods, each line its part, because GST is on what is really paid. */
export function withBestDeal(lines: B2bLine[], deals: readonly Omit<B2bDeal, 'title'>[]): B2bLine[] {
  const goodsPaise = lines.reduce((sum, line) => sum + line.amountPaise, 0)
  const off = Math.max(0, ...deals.map((deal) => discountOf(deal, goodsPaise)))
  if (!off) return lines
  const parts = lines.map((line) => Math.floor(line.amountPaise * (off / goodsPaise)))
  // Rounding leaves a few paise. The largest line takes them.
  const largest = lines.reduce((best, line, i) => (line.amountPaise > (lines[best]?.amountPaise ?? 0) ? i : best), 0)
  const rest = off - parts.reduce((sum, part) => sum + part, 0)
  return lines.map((line, i) => {
    const discountPaise = (parts[i] ?? 0) + (i === largest ? rest : 0)
    return { ...line, discountPaise, gstPaise: gstOf(line.amountPaise - discountPaise, line.gstPercent) }
  })
}

/** Freight is part of the sale, so it has the GST of the goods. Only a quotation has freight, and it has one line. */
export function billOf(lines: B2bLine[], freightPaise = 0): B2bBill {
  const goodsPaise = lines.reduce((sum, line) => sum + line.amountPaise, 0)
  const gstPaise = lines.reduce((sum, line) => sum + line.gstPaise, 0) + gstOf(freightPaise, lines[0]?.gstPercent ?? 0)
  const discountPaise = lines.reduce((sum, line) => sum + line.discountPaise, 0)
  return { lines, goodsPaise, discountPaise, gstPaise, freightPaise, totalPaise: goodsPaise - discountPaise + gstPaise + freightPaise }
}

type Quoted = { pricePaise: number; gstPercent: number; freightPaise: number }
export function quoteTotal({ pricePaise, gstPercent, freightPaise }: Quoted, quantity: number) {
  const before = pricePaise * quantity + freightPaise
  return before + gstOf(pricePaise * quantity, gstPercent) + gstOf(freightPaise, gstPercent)
}

/** What a supplier has to pay now for a purchase: the advance before it is packed, the rest when it has arrived. */
export function dueOf(status: string, { totalPaise, advancePaise, paidPaise }: { totalPaise: number; advancePaise: number; paidPaise: number }) {
  if (status === 'accepted' || status === 'packed' || status === 'dispatched') return Math.max(0, advancePaise - paidPaise)
  return status === 'arrived' || status === 'problem' ? Math.max(0, totalPaise - paidPaise) : 0
}
export const advanceOf = (totalPaise: number, { advanceEnabled, advancePercent }: { advanceEnabled: boolean; advancePercent: number }) =>
  advanceEnabled ? Math.ceil((totalPaise * advancePercent) / 100) : 0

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
export const supplierMayCancel = (state: B2bOrderState) => state === 'accepted' || state === 'paid' || state === 'packed'
export function adminNext(state: B2bOrderState): B2bOrderState[] {
  if (state === 'dispatched' || state === 'problem') return ['arrived', 'delivered', 'cancelled']
  if (state === 'arrived') return ['delivered', 'cancelled']
  return state === 'placed' || state === 'accepted' || state === 'paid' || state === 'packed' ? ['cancelled'] : []
}
/** Infinity sends the goods of a purchase. That they arrived, only the supplier confirms. */
const purchaseSteps: Record<B2bPurchaseState, B2bPurchaseState[]> = {
  placed: ['accepted', 'rejected'],
  accepted: ['packed', 'cancelled'],
  packed: ['dispatched', 'cancelled'],
  dispatched: ['arrived', 'cancelled'],
  arrived: ['cancelled'],
  problem: ['arrived', 'cancelled'],
  delivered: [],
  rejected: [],
  cancelled: [],
}
export const purchaseNext = (state: B2bPurchaseState) => purchaseSteps[state]

/**
 * The first release on the live site reads the same settings and refuses the section `offers`, so it is kept beside the
 * others. When that release is gone, the settings can be saved as they are.
 */
export function toStored(settings: B2bSettings) {
  const at = settings.sections.findIndex(({ key }) => key === 'offers')
  return { ...settings, sections: settings.sections.filter(({ key }) => key !== 'offers'), offersSection: { at, section: settings.sections[at] } }
}
export function fromStored(value: unknown): unknown {
  const { offersSection, ...rest } = (value ?? {}) as { offersSection?: { at: number; section: unknown }; sections?: unknown[] }
  if (!offersSection || !Array.isArray(rest.sections)) return rest
  return { ...rest, sections: rest.sections.toSpliced(offersSection.at, 0, offersSection.section) }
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
export const purchaseNumber = (serial: number) => `SP-${String(serial).padStart(6, '0')}`
export const rfqNumber = (serial: number) => `RFQ-${String(serial).padStart(6, '0')}`

/** The last moment of a day in India. */
export const endOfDay = (day: string) => new Date(Date.parse(`${day}T23:59:59.999Z`) - INDIA_MS)
export const startOfDay = (day: string) => new Date(Date.parse(`${day}T00:00:00.000Z`) - INDIA_MS)
export const dayInIndia = (at: Date) => new Date(at.getTime() + INDIA_MS).toISOString().slice(0, 10)
