import { unitPriceOf } from '@shared/contracts/b2b'
import type { B2bProduct } from '@shared/contracts/b2b'

/** The cart is kept on the phone. Prices in it are only shown: the server works out the bill again. */
export type CartLine = { product: B2bProduct; quantity: number }

/** Sets the quantity of a product. 0 takes it out. */
export function withLine(lines: readonly CartLine[], product: B2bProduct, quantity: number): CartLine[] {
  const rest = lines.filter((line) => line.product.id !== product.id)
  return quantity > 0 ? [...rest, { product, quantity }] : rest
}

/** Each supplier gets an order of their own. */
export function bySupplier(lines: readonly CartLine[]) {
  const groups = new Map<string, { supplier: B2bProduct['supplier']; lines: CartLine[]; goodsPaise: number }>()
  for (const line of lines) {
    const { supplier } = line.product
    const group = groups.get(supplier.id) ?? { goodsPaise: 0, lines: [], supplier }
    group.lines.push(line)
    group.goodsPaise += unitPriceOf(line.product, line.quantity) * line.quantity
    groups.set(supplier.id, group)
  }
  return [...groups.values()]
}

/** Why this quantity cannot be ordered, or ''. */
export function quantityProblem({ moq, stock, unit }: Pick<B2bProduct, 'moq' | 'stock' | 'unit'>, quantity: number) {
  if (stock < moq) return 'This product is out of stock.'
  if (!Number.isInteger(quantity) || quantity < moq) return `The minimum order is ${moq.toLocaleString('en-IN')} ${unit}.`
  return quantity > stock ? `Only ${stock.toLocaleString('en-IN')} ${unit} are in stock.` : ''
}

/** "2027-01-31" in India, this many days from now. */
export const dayAfter = (days: number, now = Date.now()) => new Date(now + days * 86_400_000 + 330 * 60_000).toISOString().slice(0, 10)

/** Rupees as they are typed, in whole paise. Undefined when it is not an amount. */
export function toPaise(typed: string) {
  const clean = typed.replace(/,/g, '').trim()
  return /^\d+(\.\d{1,2})?$/.test(clean) ? Math.round(Number(clean) * 100) : undefined
}
