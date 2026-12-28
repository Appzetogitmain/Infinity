import type { BillLineDto, PaymentStatus } from '@contracts/pet-care'

const HOUR = 3_600_000

/** The bill of a booking. An extra counts only after the owner approved it. A discount never makes it negative. */
export const billTotal = (lines: readonly Pick<BillLineDto, 'amountPaise' | 'status'>[]) =>
  Math.max(0, lines.reduce((sum, { amountPaise, status }) => sum + (status === 'approved' ? amountPaise : 0), 0))

/** What is still to pay, or what was paid too much, such as after a discount. */
export const settle = (totalPaise: number, paidPaise: number) => ({
  duePaise: Math.max(0, totalPaise - paidPaise),
  refundPaise: Math.max(0, paidPaise - totalPaise),
})

/** Everything except the visit fee. Nothing is asked from someone who has not paid yet. */
const lessVisitFee = (paidPaise: number, visitFeePaise: number) => Math.max(0, paidPaise - visitFeePaise)

/** A pet that was refused for safety, or an owner who did not come. */
export const refundWithoutService = lessVisitFee

type Cancel = {
  by: 'customer' | 'partner' | 'admin'
  paidPaise: number
  visitFeePaise: number
  startsAt: Date
  now: Date
  freeCancelHours: number
  /** An admin can keep the fee too. */
  keepFee?: boolean
}

/** The owner loses the visit fee only by cancelling late. When someone else cancels, everything goes back. */
export function cancelRefund({ by, paidPaise, visitFeePaise, startsAt, now, freeCancelHours, keepFee = false }: Cancel) {
  const isLate = startsAt.getTime() - now.getTime() < freeCancelHours * HOUR
  const losesFee = by === 'customer' ? isLate : by === 'admin' && keepFee
  return losesFee ? lessVisitFee(paidPaise, visitFeePaise) : paidPaise
}

/** One dog has the full price, each other dog the extra price. */
export const walkTotal = (price: { pricePaise: number; extraPetPaise: number }, pets: number) =>
  price.pricePaise + price.extraPetPaise * (pets - 1)

export type Paid = { paidOnlinePaise: number; paidCashPaise: number; refundPaise: number }
/** What we and the partner hold from the customer. */
export const heldOf = ({ paidOnlinePaise, paidCashPaise, refundPaise }: Paid) => paidOnlinePaise + paidCashPaise - refundPaise

/** `isOver`: it ended without the service, so nothing is asked any more. */
export function paymentStatusOf(totalPaise: number, paid: Paid, isOver: boolean): PaymentStatus {
  if (isOver) return paid.paidOnlinePaise + paid.paidCashPaise > 0 ? 'paid' : 'not_needed'
  if (heldOf(paid) < totalPaise) return 'due'
  return totalPaise ? 'paid' : 'not_needed'
}

/** The price of some units of a pack. Rounded down, so all parts together are never more than was paid. */
export const unitsValue = (pricePaise: number, count: number, units: number) => Math.floor((pricePaise * count) / units)

export type Sold = Paid & {
  commissionBps: number
  /** Money the partner laid out, such as for a vet. We take no commission on it. */
  laidOutPaise?: number
}
/**
 * What a partner earned. Only money that really came in counts: a bill nobody paid is not owed to the partner by us.
 * Cash is already with the partner, and every refund came from us.
 */
export function earningsOf(finished: readonly Sold[], paidPaise: number) {
  const add = (value: (one: Sold) => number) => finished.reduce((sum, one) => sum + value(one), 0)
  const soldPaise = add(heldOf)
  const commissionPaise = add((one) => Math.round((Math.max(0, heldOf(one) - (one.laidOutPaise ?? 0)) * one.commissionBps) / 10_000))
  const cashPaise = add((one) => one.paidCashPaise)
  return { soldPaise, commissionPaise, cashPaise, paidPaise, duePaise: soldPaise - commissionPaise - cashPaise - paidPaise }
}
