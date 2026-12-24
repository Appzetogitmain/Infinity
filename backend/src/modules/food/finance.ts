import type { GatewayStatus, Overview } from '@contracts/food/finance'
import { dayRange } from './payouts'

/** The rules behind the payment and report pages. Nothing here reads the database. */

/** The first moment of `from` and the first moment after `to`, in Indian time. A missing day is no limit. */
export const periodRange = ({ from, to }: { from?: string; to?: string }) => ({
  start: from ? dayRange(from, from).start : undefined,
  end: to ? dayRange(to, to).end : undefined,
})

type Month = Overview['months'][number]
/** January up to the month of `today` ("2026-12-24"). A month without a delivered order is zero. */
export function monthsOfYear(today: string, known: Month[]): Month[] {
  const year = today.slice(0, 4)
  const byMonth = new Map(known.map((row) => [row.month, row]))
  return Array.from({ length: Number(today.slice(5, 7)) }, (_, index) => {
    const month = `${year}-${String(index + 1).padStart(2, '0')}`
    return byMonth.get(month) ?? { month, orders: 0, totalPaise: 0 }
  })
}

/**
 * Which payment keys are saved, from the developer panel's names. A key and its secret count for the chosen
 * mode; the override pair counts too when its key ID is of that mode. Only yes or no leaves this function.
 */
export function gatewayState(keys: Record<string, { value: string }>): Omit<GatewayStatus, 'canRead' | 'onlineOrders'> {
  const has = (name: string) => !!keys[name]?.value.trim()
  const mode = keys.RAZORPAY_MODE?.value.trim().toLowerCase() === 'live' ? 'live' : 'test'
  const own = `RAZORPAY_${mode.toUpperCase()}_KEY_`
  const overrides = keys.RAZORPAY_KEY_ID?.value.trim().startsWith(`rzp_${mode}_`) ?? false
  return {
    mode,
    hasKeyId: has(`${own}ID`) || overrides,
    hasKeySecret: has(`${own}SECRET`) || (overrides && has('RAZORPAY_KEY_SECRET')),
    hasWebhookSecret: has('RAZORPAY_WEBHOOK_SECRET'),
  }
}

/** Words typed in a search box, for ILIKE: % and _ are looked for as they are. */
export const contains = (search: string) => `%${search.replace(/[\\%_]/g, '\\$&')}%`
