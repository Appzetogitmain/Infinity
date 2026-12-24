import type { DriverBalance, PayoutDirection, PayoutParty, Reconciliation, RestaurantBalance, RestaurantEarnings } from '@contracts/food'

/** The sums of who owes whom. Nothing here reads the database; the rules are explained in payouts.service. */

const DAY = 86_400_000
/** The books are kept in Indian time; the server runs in UTC. */
const INDIA = '+05:30'

type RestaurantMoney = Pick<RestaurantBalance, 'earnedPaise' | 'paidPaise' | 'duePaise' | 'overpaidPaise'>
type DriverMoney = Omit<DriverBalance, 'id' | 'name' | 'phone' | 'deliveries'>

/** A restaurant is owed what its delivered orders brought it, less what it was already paid. */
export function restaurantBalance(earnedPaise: number, paidPaise: number): RestaurantMoney {
  const left = earnedPaise - paidPaise
  return { earnedPaise, paidPaise, duePaise: Math.max(left, 0), overpaidPaise: Math.max(-left, 0) }
}

/**
 * A driver keeps the trip pay out of the cash they collect, so one number says how they stand.
 * Above zero they hold cash of ours; below zero the cash did not cover their pay and we owe them.
 */
export function driverBalance(sums: Pick<DriverMoney, 'cashPaise' | 'tripPayPaise' | 'handedInPaise' | 'paidPaise'>): DriverMoney {
  const held = sums.cashPaise - sums.tripPayPaise - sums.handedInPaise + sums.paidPaise
  return { ...sums, owesPaise: Math.max(held, 0), duePaise: Math.max(-held, 0) }
}

/** Adds up a list of balances, one total for each kind of money. */
export function addUp<T extends Record<string, number>>(empty: T, rows: T[]): T {
  const total: Record<string, number> = { ...empty }
  for (const row of rows) for (const key of Object.keys(empty)) total[key] = (total[key] ?? 0) + (row[key] ?? 0)
  return total as T
}

/** The most that can be moved without forcing it: a payout up to what is due, a collection up to what is owed. */
export const limitOf = (direction: PayoutDirection, balance: { duePaise: number; owesPaise?: number }) =>
  direction === 'pay_out' ? balance.duePaise : (balance.owesPaise ?? 0)

/** Why this amount cannot be recorded, or nothing when it can. */
export function movementProblem(
  move: { party: PayoutParty; direction: PayoutDirection; amountPaise: number; force: boolean },
  limitPaise: number
) {
  if (!Number.isInteger(move.amountPaise) || move.amountPaise <= 0) return 'Enter an amount above zero.'
  if (move.party === 'restaurant' && move.direction === 'collect') return 'Only a payout can be recorded for a restaurant.'
  if (move.force || move.amountPaise <= limitPaise) return null
  const rupees = (limitPaise / 100).toFixed(2)
  return move.direction === 'pay_out'
    ? `Only Rs ${rupees} is due. Lower the amount, or allow more and say why in the note.`
    : `They hold only Rs ${rupees} of our cash. Lower the amount, or allow more and say why in the note.`
}

/** The first moment of `from` and the first moment after `to`, both days in Indian time. */
export function dayRange(from: string, to: string) {
  return { start: new Date(`${from}T00:00:00${INDIA}`), end: new Date(new Date(`${to}T00:00:00${INDIA}`).getTime() + DAY) }
}

export type EarningDay = RestaurantEarnings['days'][number]
const noEarnings: RestaurantEarnings['totals'] = { orders: 0, foodPaise: 0, commissionPaise: 0, restaurantPaise: 0 }

/**
 * A restaurant's days from `from` to `to`, the newest first. The database only knows the days with a delivered
 * order; the others are added as zeros, so the owner's chart has a bar for every day.
 */
export function earningDays(from: string, to: string, known: EarningDay[]): Pick<RestaurantEarnings, 'days' | 'totals'> {
  const byDay = new Map(known.map((row) => [row.day, row]))
  const days: EarningDay[] = []
  // Plain dates are counted in UTC, where every day has 24 hours.
  for (let at = Date.parse(to); at >= Date.parse(from); at -= DAY) {
    const day = new Date(at).toISOString().slice(0, 10)
    days.push(byDay.get(day) ?? { day, ...noEarnings })
  }
  return { days, totals: addUp(noEarnings, days) }
}

type DayRow = Reconciliation['days'][number]
type DayMoney = Reconciliation['totals']
export type OrderDay = Pick<DayRow, 'day' | 'orders' | 'cashPaise' | 'tripPayPaise' | 'restaurantPaise' | 'commissionPaise' | 'platformPaise'>
export type LedgerDay = { day: string; party: string; direction: string; paise: number }

const noMoney: DayMoney = {
  orders: 0,
  cashPaise: 0,
  tripPayPaise: 0,
  handedInPaise: 0,
  paidToDriversPaise: 0,
  heldChangePaise: 0,
  restaurantPaise: 0,
  paidToRestaurantsPaise: 0,
  commissionPaise: 0,
  platformPaise: 0,
}

/** Puts what was delivered and what was paid on the same day in one row. The newest day comes first. */
export function reconcile(orderDays: OrderDay[], ledgerDays: LedgerDay[]): Pick<Reconciliation, 'days' | 'totals'> {
  const byDay = new Map<string, DayMoney>()
  const on = (day: string) => {
    const row = byDay.get(day) ?? { ...noMoney }
    byDay.set(day, row)
    return row
  }
  for (const { day, ...sums } of orderDays) Object.assign(on(day), sums)
  for (const { day, party, direction, paise } of ledgerDays) {
    const row = on(day)
    if (party === 'restaurant') row.paidToRestaurantsPaise += paise
    else if (direction === 'collect') row.handedInPaise += paise
    else row.paidToDriversPaise += paise
  }
  const days = [...byDay]
    .map(([day, row]) => ({
      day,
      ...row,
      heldChangePaise: row.cashPaise - row.tripPayPaise - row.handedInPaise + row.paidToDriversPaise,
    }))
    .sort((a, b) => b.day.localeCompare(a.day))
  return { days, totals: addUp(noMoney, days) }
}
