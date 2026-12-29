import type { B2bOwnProduct, B2bOrderState } from '@shared/contracts/b2b'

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

/** "2027-01-31" in India, this many days from now. */
export const dayAfter = (days: number, now = Date.now()) => new Date(now + days * 86_400_000 + 330 * 60_000).toISOString().slice(0, 10)

export type ProductForm = {
  categoryId: string
  name: string
  brand: string
  description: string
  unit: string
  moq: string
  price: string
  tiers: { minQuantity: string; price: string }[]
  gst: string
  hsn: string
  stock: string
  leadDays: string
  specs: { label: string; value: string }[]
  isActive: boolean
}
export const formOf = (product?: B2bOwnProduct): ProductForm => ({
  brand: product?.brand ?? '',
  categoryId: product?.categoryId ?? '',
  description: product?.description ?? '',
  gst: String(product?.gstPercent ?? 18),
  hsn: product?.hsn ?? '',
  isActive: product?.isActive ?? true,
  leadDays: String(product?.leadDays ?? 3),
  moq: product ? String(product.moq) : '',
  name: product?.name ?? '',
  price: product ? toRupees(product.pricePaise) : '',
  specs: product?.specs ?? [],
  stock: product ? String(product.stock) : '',
  tiers: (product?.tiers ?? []).map((tier) => ({ minQuantity: String(tier.minQuantity), price: toRupees(tier.pricePaise) })),
  unit: product?.unit ?? 'kg',
})
/** The form as the contract wants it. Rows that were left empty are dropped. */
export const inputOf = (form: ProductForm, images: string[]) => ({
  brand: form.brand,
  categoryId: form.categoryId,
  description: form.description,
  gstPercent: Number(form.gst),
  hsn: form.hsn,
  images,
  isActive: form.isActive,
  leadDays: toCount(form.leadDays),
  moq: toCount(form.moq),
  name: form.name,
  pricePaise: toPaise(form.price),
  specs: form.specs.filter(({ label, value }) => label.trim() !== '' || value.trim() !== ''),
  stock: toCount(form.stock),
  tiers: form.tiers.filter(({ minQuantity, price }) => minQuantity !== '' || price !== '').map((tier) => ({ minQuantity: toCount(tier.minQuantity), pricePaise: toPaise(tier.price) })),
  unit: form.unit,
})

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
export const groupOf = (status: B2bOrderState) => (status === 'placed' || status === 'paid' ? 'todo' : status === 'accepted' || status === 'dispatched' ? 'running' : 'past')
export const toneOf = (status: B2bOrderState) => (status === 'delivered' ? 'success' : status === 'rejected' || status === 'cancelled' ? 'danger' : status === 'placed' || status === 'paid' ? 'warning' : 'info')
