import type { B2bOwnProduct, B2bOrderState, B2bPurchase, B2bPurchaseState, B2bStockItem } from '@shared/contracts/b2b'

/** What the screens of B2B work out themselves. Nothing here draws or asks the server, so it can be tested alone. */

export const rupees = (paise: number) =>
  `${paise < 0 ? '−' : ''}₹${(Math.abs(paise) / 100).toLocaleString('en-IN', { maximumFractionDigits: 2, minimumFractionDigits: paise % 100 ? 2 : 0 })}`
export const count = (value: number) => value.toLocaleString('en-IN')
export const showDay = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
export const showTime = (iso: string) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', hour: 'numeric', minute: '2-digit', month: 'short' })

/** Rupees as they are typed, in whole paise. NaN when it is not an amount, so the contract refuses it. */
export function toPaise(typed: string) {
  const clean = typed.replace(/,/g, '').trim()
  return /^\d+(\.\d{1,2})?$/.test(clean) ? Math.round(Number(clean) * 100) : NaN
}
export const toRupees = (paise: number) => String(paise / 100)
/** A whole number as it is typed. An empty field is no number. */
export const toCount = (typed: string) => (/^\d+$/.test(typed.trim()) ? Number(typed) : NaN)

/** Names one purchase, so sending it twice buys once. */
export const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`

/** "2027-01-31" in India, this many days from now. */
export const dayAfter = (days: number, now = Date.now()) => new Date(now + days * 86_400_000 + 330 * 60_000).toISOString().slice(0, 10)

export type ListingForm = { moq: string; price: string; tiers: { minQuantity: string; price: string }[]; leadDays: string; isActive: boolean }
/** Goods that just arrived have no price of the supplier yet: the fields start empty, and saving puts them on sale. */
export const isNew = ({ isActive, moq, tiers, soldCount }: Pick<B2bOwnProduct, 'isActive' | 'moq' | 'tiers' | 'soldCount'>) => !isActive && moq === 1 && !tiers.length && !soldCount
export const formOf = (product: B2bOwnProduct): ListingForm => ({
  isActive: product.isActive || isNew(product),
  leadDays: String(product.leadDays),
  moq: isNew(product) ? '' : String(product.moq),
  price: isNew(product) ? '' : toRupees(product.pricePaise),
  tiers: product.tiers.map((tier) => ({ minQuantity: String(tier.minQuantity), price: toRupees(tier.pricePaise) })),
})
/** The form as the contract wants it. Rows that were left empty are dropped. */
export const inputOf = (form: ListingForm) => ({
  isActive: form.isActive,
  leadDays: toCount(form.leadDays),
  moq: toCount(form.moq),
  pricePaise: toPaise(form.price),
  tiers: form.tiers.filter(({ minQuantity, price }) => minQuantity !== '' || price !== '').map((tier) => ({ minQuantity: toCount(tier.minQuantity), pricePaise: toPaise(tier.price) })),
})

/** Why this quantity cannot be bought from Infinity, or ''. */
export function quantityProblem({ moq, stock, unit }: Pick<B2bStockItem, 'moq' | 'stock' | 'unit'>, quantity: number) {
  if (stock < moq) return 'Out of stock.'
  if (!Number.isInteger(quantity) || quantity < moq) return `The minimum order is ${count(moq)} ${unit}.`
  return quantity > stock ? `Only ${count(stock)} ${unit} are in stock.` : ''
}

/** The first problem of each field. A problem in a list counts for the whole list. */
export function problemsOf(issues: readonly { path: readonly PropertyKey[]; message: string }[]) {
  const problems: Record<string, string> = {}
  for (const { path, message } of issues) {
    const key = path[0] === 'address' && path[1] ? `address.${String(path[1])}` : String(path[0] ?? '')
    problems[key] ??= message.startsWith('Invalid input') ? 'Please fill this in.' : message
  }
  return problems
}

/** Orders where the supplier has to do something, then those that run, then the finished ones. */
const todo: readonly string[] = ['placed', 'paid', 'packed', 'dispatched']
const past: readonly string[] = ['delivered', 'rejected', 'cancelled']
export const groupOf = (status: B2bOrderState) => (todo.includes(status) ? 'todo' : past.includes(status) ? 'past' : 'running')
export const toneOf = (status: B2bOrderState) => (status === 'delivered' ? 'success' : status === 'rejected' || status === 'cancelled' || status === 'problem' ? 'danger' : todo.includes(status) ? 'warning' : 'info')

export const isPurchaseOver = (status: B2bPurchaseState) => past.includes(status)
/** Something to pay, or goods to confirm. */
export const needsMe = ({ status, duePaise, transferStatus }: Pick<B2bPurchase, 'status' | 'duePaise' | 'transferStatus'>) => transferStatus !== 'submitted' && (duePaise > 0 || status === 'arrived')
