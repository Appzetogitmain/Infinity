import type { OwnedRestaurantDto } from '@shared/contracts/food'

/** What every money page gets: the restaurant that is open and a way back. */
export type MoneyProps = { shop: OwnedRestaurantDto; onBack: () => void }

const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** `count` months as "2026-12", starting at `month` and going back. */
export function monthsBack(month: string, count: number) {
  const [year = 0, number = 1] = month.split('-').map(Number)
  // Plain dates are counted in UTC, where a month before January is December of the year before.
  return Array.from({ length: count }, (_, back) => new Date(Date.UTC(year, number - 1 - back, 1)).toISOString().slice(0, 7))
}

/** "2026-12" → "Dec 2026" */
export function monthLabel(month: string) {
  const [year = '', number = '1'] = month.split('-')
  return `${monthNames[Number(number) - 1] ?? ''} ${year}`
}

/** "2500.50" → 250050. Undefined when it is not an amount of rupees. A payout can be far above the price of a dish. */
export function amountToPaise(text: string) {
  return /^\d{1,8}(\.\d{1,2})?$/.test(text.trim()) ? Math.round(Number(text) * 100) : undefined
}

/** Only the end of an account number is shown in a list: "•••• 9012". */
export const maskAccount = (number: string) => `•••• ${number.slice(-4)}`
