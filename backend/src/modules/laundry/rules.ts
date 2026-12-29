import { deliveryPayOf, type DeliveryPay } from '@contracts/captain-pay'
import type { LaundryState } from '@contracts/laundry/states'
import { addDays, dateOf, startOfDate } from '@/core/booking/hours'

/** The sums and rules of Laundry. Nothing here reads the database, so it is tested without one. */

export const MINUTE = 60_000
export const HOUR = 60 * MINUTE

export const share = (paise: number, bps: number) => Math.round((paise * bps) / 10_000)

/* ---------- Windows: two hours, "10" is 10 am to noon in India ---------- */

export const windowHours = [8, 10, 12, 14, 16, 18] as const
export const WINDOW = 2 * HOUR
export const windowStart = (day: string, hour: number) => startOfDate(day) + hour * HOUR

export type ShopTimes = {
  /** "09:00" */
  openTime: string
  closeTime: string
  /** 0 is Sunday. */
  daysOff: readonly number[]
  closedDays: readonly string[]
}
const hourOf = (time: string) => Number(time.slice(0, 2)) + Number(time.slice(3)) / 60

export function isOpenOn({ daysOff, closedDays }: Pick<ShopTimes, 'daysOff' | 'closedDays'>, day: string) {
  return !daysOff.includes(new Date(`${day}T00:00:00Z`).getUTCDay()) && !closedDays.includes(day)
}

/** The windows of a day in which the shop is open all the time and that begin late enough. */
export function windowsOn(times: ShopTimes, day: string, notBefore: number): number[] {
  if (!isOpenOn(times, day)) return []
  return windowHours.filter((hour) => hour >= hourOf(times.openTime) && hour + 2 <= hourOf(times.closeTime) && windowStart(day, hour) >= notBefore)
}

/** The first window that begins when the work can be done. Null: the shop does not open in three weeks. */
export function firstWindow(times: ShopTimes, readyAt: number): { day: string; hour: number } | null {
  for (let i = 0; i < 21; i++) {
    const day = addDays(dateOf(readyAt), i)
    const [hour] = windowsOn(times, day, readyAt)
    if (hour !== undefined) return { day, hour }
  }
  return null
}

/** A mixed order is ready when its slowest service is. */
export const slowest = (hours: readonly number[]) => Math.max(0, ...hours)

/* ---------- Room for one more ---------- */

export type Load = { orders: number; grams: number }
/** Why this day or window cannot take the order. Empty when it can. A limit of 0 means no limit. */
export function roomProblem(window: Pick<Load, 'orders'>, day: Load, wanted: { grams: number }, limits: { perWindow: number; gramsPerDay: number }) {
  if (limits.perWindow && window.orders >= limits.perWindow) return 'This time is full.'
  if (limits.gramsPerDay && day.grams + wanted.grams > limits.gramsPerDay) return 'The shop has no more room on this day.'
  return ''
}

/* ---------- Weight ---------- */

/** What the scale showed, less the bag. Null when it cannot be right. */
export const netGrams = (gross: number, tare: number) => (gross > tare && tare >= 0 ? gross - tare : null)

/* ---------- Quotes ---------- */

export type QuoteLine = { itemId: string; rateId: string | null; quantity: number; pricePaise: number; isAccepted: boolean }

/**
 * Whether the customer has to say yes again. Only the same work at the same or a lower price needs no new answer.
 * An order without a firm estimate, such as "I do not know the weight", always does.
 */
export function needsApproval(before: { lines: readonly QuoteLine[]; totalPaise: number; isFirm: boolean }, after: { lines: readonly QuoteLine[]; totalPaise: number; isLater: boolean; hasRisk: boolean }) {
  if (!before.isFirm || after.isLater || after.hasRisk || after.totalPaise > before.totalPaise) return true
  const key = ({ itemId, rateId, isAccepted }: QuoteLine) => `${itemId}|${rateId}|${isAccepted}`
  const known = new Set(before.lines.map(key))
  return after.lines.length !== before.lines.length || after.lines.some((line) => !known.has(key(line)))
}

/* ---------- Pieces and bags ---------- */

export type Piece = { id: string; received: number; packed: number; returned: number; missing: number }
/** The pieces that do not add up. Every piece that came in must be packed, given back unprocessed or reported as missing. */
export const unexplained = (pieces: readonly Piece[]) => pieces.filter(({ received, packed, returned, missing }) => received !== packed + returned + missing)

/** Compares the bags that were scanned with those that should be there. */
export function compareBags(expected: readonly string[], scanned: readonly string[]) {
  const unique = [...new Set(scanned)]
  return { missing: expected.filter((code) => !unique.includes(code)), unknown: unique.filter((code) => !expected.includes(code)) }
}

/* ---------- Money of the shop, the riders and Infinity ---------- */

export type Settled = {
  servicePaise: number
  discountPaise: number
  /** A coupon of Infinity is paid by Infinity, one of the shop by the shop. */
  isOurCoupon: boolean
  commissionBps: number
  pickupPaise: number
  returnPaise: number
  platformPaise: number
  /** What the captains of Infinity get. */
  ridersPaise: number
  /** The part of the two fees for journeys that the shop makes with its own people. */
  ownJourneysPaise: number
  /** Expenses of a concierge task. They go to the shop, without commission. */
  spentPaise?: number
}

/** Splits what the customer paid. The three parts always add up to it. */
export function settle(sale: Settled) {
  const spentPaise = sale.spentPaise ?? 0
  const customerPaise = sale.servicePaise - sale.discountPaise + sale.pickupPaise + sale.returnPaise + sale.platformPaise + spentPaise
  const sold = sale.servicePaise - (sale.isOurCoupon ? 0 : sale.discountPaise)
  const commissionPaise = share(sold, sale.commissionBps)
  const shopPaise = sold - commissionPaise + sale.ownJourneysPaise + spentPaise
  return { customerPaise, commissionPaise, shopPaise, ridersPaise: sale.ridersPaise, platformPaise: customerPaise - shopPaise - sale.ridersPaise }
}

/** The commission of an order with several services, each at its own rate. */
export function mixedBps(lines: readonly { paise: number; bps: number }[]) {
  const total = lines.reduce((sum, { paise }) => sum + paise, 0)
  return total ? Math.round(lines.reduce((sum, { paise, bps }) => sum + paise * bps, 0) / total) : 0
}

/** What a customer gets back when they call it off. The trip fee only when they were told and a rider is on the way. */
export const cancelRefund = (paidPaise: number, state: LaundryState, tripFeePaise: number, isRiderOnTheWay: boolean) =>
  Math.max(0, paidPaise - (state === 'accepted' && isRiderOnTheWay ? tripFeePaise : 0))

/* ---------- Pay of a captain ---------- */

export type OwnPay = { ridePaise: number; rideKmPaise: number }
/**
 * For one journey. The rule of Global > Captain Commission counts once it is saved; until then the amount of Laundry.
 * The extra for a big order is left out: an order has two journeys, and its value is not known at the first one.
 */
export const journeyPay = ({ ridePaise, rideKmPaise }: OwnPay, shared: DeliveryPay | null, km: number) =>
  shared ? deliveryPayOf(shared, km, 0) : ridePaise + Math.max(0, Math.ceil(km - 3)) * rideKmPaise
