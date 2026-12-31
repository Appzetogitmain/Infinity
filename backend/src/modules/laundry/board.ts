import type { BoardMoney, PaymentState } from '@contracts/laundry/board'
import type { LaundryState } from '@contracts/laundry/states'
import { addDays, dateOf, startOfDate } from '@/core/booking/hours'
import type { LaundryOrder } from '@/generated/prisma/client'
import { settledOf } from './money.service'
import { share } from './rules'
import { dueOf, keptOf, totalOf } from './store'

/** The sums of the admin's dashboard and reports. Nothing here reads the database, so it is tested without one. */

export type BoardRow = LaundryOrder & {
  shop: { id: string; name: string; city: string }
  order: { status: string; customerId: string; events: { toStatus: string; createdAt: Date }[] }
  couponUse: { isOurs: boolean } | null
  tasks: { payPaise: number }[]
  claims: { refundPaise: number; paidBy: string }[]
  items: { service: string; linePaise: number; unit: string; accepted: number | null; declared: number; isAccepted: boolean }[]
}
export type SoldPlan = { createdAt: Date; refundPaise: number; commissionBps: number; order: { totalPaise: bigint } }

export const isDelivered = ({ order: { status } }: Pick<BoardRow, 'order'>) => status === 'delivered' || status === 'completed'
export const missedStates: readonly LaundryState[] = ['declined', 'expired']
export const lostStates: readonly LaundryState[] = ['cancelled', 'declined', 'expired', 'returned']

const add = <T>(list: readonly T[], value: (one: T) => number) => list.reduce((sum, one) => sum + value(one), 0)
function groupBy<T, K>(list: readonly T[], keyOf: (one: T) => K) {
  const groups = new Map<K, T[]>()
  for (const one of list) {
    const key = keyOf(one)
    const group = groups.get(key)
    if (group) group.push(one)
    else groups.set(key, [one])
  }
  return groups
}
export const claimsOf = (row: Pick<BoardRow, 'claims'>, paidBy?: string) => add(row.claims, (one) => (paidBy === undefined || one.paidBy === paidBy ? one.refundPaise : 0))

type Paid = Parameters<typeof dueOf>[0]
export function paymentOf(row: Paid): PaymentState {
  if (dueOf(row) > 0) return 'due'
  if (row.refundPaise > 0 && keptOf(row) <= 0) return 'refunded'
  return keptOf(row) > 0 ? 'paid' : 'not_needed'
}

const planOf = ({ order, refundPaise, commissionBps }: SoldPlan) => {
  const kept = Number(order.totalPaise) - refundPaise
  return { kept, commission: share(kept, commissionBps) }
}

/** The money of delivered orders, split as the payouts split it. The other orders in `rows` are left out. */
export function moneyOf(all: readonly BoardRow[], plans: readonly SoldPlan[]): BoardMoney {
  const rows = all.filter(isDelivered)
  const parts = rows.map(settledOf)
  const platformPaise = add(parts, (one) => one.platformPaise)
  const planCommissionPaise = add(plans, (one) => planOf(one).commission)
  const ourClaimsPaise = add(rows, (row) => claimsOf(row, 'infinity'))
  return {
    orders: rows.length, grams: add(rows, (row) => add(row.items, ({ unit, accepted, declared, isAccepted }) => (unit === 'kg' && isAccepted ? (accepted ?? declared) : 0))),
    revenuePaise: add(rows, totalOf), servicePaise: add(rows, (row) => row.servicePaise + row.spentPaise), discountPaise: add(rows, (row) => row.discountPaise), journeysPaise: add(rows, (row) => row.pickupPaise + row.returnPaise), platformFeePaise: add(rows, (row) => row.platformPaise),
    shopPaise: add(parts, (one) => one.shopPaise), ridersPaise: add(parts, (one) => one.ridersPaise), platformPaise, commissionPaise: add(parts, (one) => one.commissionPaise),
    plansPaise: add(plans, (one) => planOf(one).kept), planCommissionPaise, claimsPaise: add(rows, (row) => claimsOf(row)), ourClaimsPaise, profitPaise: platformPaise + planCommissionPaise - ourClaimsPaise,
  }
}

const eventOf = (row: BoardRow, ...states: string[]) => row.order.events.find(({ toStatus }) => states.includes(toStatus))?.createdAt
/** A window lasts two hours, so an order is late when it came after the end of the first one that was promised. */
export function isLate(row: BoardRow) {
  const at = eventOf(row, 'delivered', 'completed')
  return isDelivered(row) && at !== undefined && at.getTime() > row.firstDueAt.getTime() + 2 * 3_600_000
}
const hoursOf = (row: BoardRow) => ((eventOf(row, 'delivered', 'completed') ?? row.createdAt).getTime() - row.createdAt.getTime()) / 3_600_000

/** Every shop that had an order, the best seller first. */
export function shopsOf(rows: readonly BoardRow[]) {
  const byShop = groupBy(rows, ({ shopId }) => shopId)
  return [...byShop.values()].map((own) => {
    const money = moneyOf(own, [])
    const waits = own.flatMap((row) => {
      const at = row.origin === 'app' && eventOf(row, 'accepted')
      return at ? [(at.getTime() - row.createdAt.getTime()) / 60_000] : []
    })
    const at = (states: readonly string[]) => own.filter(({ order }) => states.includes(order.status)).length
    return {
      ...own[0]!.shop, orders: own.length, delivered: money.orders, missed: at(missedStates), cancelled: at(lostStates), late: own.filter(isLate).length, accepted: waits.length, acceptMinutes: waits.length ? Math.round(add(waits, (one) => one) / waits.length) : 0,
      revenuePaise: money.revenuePaise, commissionPaise: money.commissionPaise, shopPaise: money.shopPaise, claimsPaise: money.claimsPaise,
    }
  }).sort((a, b) => b.revenuePaise - a.revenuePaise || b.orders - a.orders || a.name.localeCompare(b.name))
}

/** Someone at the counter has no account, so their phone says who they are. */
export const buyerOf = ({ guestPhone, order }: { guestPhone: string; order: { customerId: string } }) => guestPhone || order.customerId

export function trendsOf(rows: readonly BoardRow[], days: readonly string[], months: readonly string[], knownBefore: ReadonlySet<string>) {
  const sold = rows.filter(isDelivered)
  const byDay = groupBy(sold, ({ createdAt }) => dateOf(createdAt))
  const byMonth = groupBy(sold, ({ createdAt }) => dateOf(createdAt).slice(0, 7))
  const known = new Set(knownBefore)
  return {
    days: days.map((day) => {
      const own = byDay.get(day) ?? []
      return { day, orders: own.length, salesPaise: add(own, totalOf), late: own.filter(isLate).length, hours: own.length ? Math.round(add(own, hoursOf) / own.length) : 0 }
    }),
    months: months.map((month) => {
      const own = byMonth.get(month) ?? []
      const buyers = [...new Set(own.map(buyerOf))]
      const repeatCustomers = buyers.filter((one) => known.has(one)).length
      buyers.forEach((one) => known.add(one))
      return { month, orders: own.length, salesPaise: add(own, totalOf), newCustomers: buyers.length - repeatCustomers, repeatCustomers }
    }),
  }
}

const two = (n: number) => String(n).padStart(2, '0')
/** The days of "2026-12", or the months of "2026", with the first day and the last. */
export function profitKeys({ month, year }: { month?: string | undefined; year?: string | undefined }) {
  if (!month) return { keys: Array.from({ length: 12 }, (_, i) => `${year}-${two(i + 1)}`), from: `${year}-01-01`, to: `${year}-12-31` }
  const [y, m] = month.split('-').map(Number)
  const keys = Array.from({ length: new Date(Date.UTC(y!, m!, 0)).getUTCDate() }, (_, i) => `${month}-${two(i + 1)}`)
  return { keys, from: keys[0]!, to: keys.at(-1)! }
}
export function profitOf(keys: readonly string[], rows: readonly BoardRow[], plans: readonly SoldPlan[]) {
  const long = keys[0]!.length
  const keyOf = ({ createdAt }: { createdAt: Date }) => dateOf(createdAt).slice(0, long)
  const [ordersOf, plansOf] = [groupBy(rows, keyOf), groupBy(plans, keyOf)]
  return keys.map((key) => {
    const { orders, revenuePaise, shopPaise, ridersPaise, planCommissionPaise, ourClaimsPaise, profitPaise } = moneyOf(ordersOf.get(key) ?? [], plansOf.get(key) ?? [])
    return { key, orders, revenuePaise, shopPaise, ridersPaise, planCommissionPaise, ourClaimsPaise, profitPaise }
  })
}

export const lastDays = (length: number, now: number) => Array.from({ length }, (_, i) => addDays(dateOf(now), i + 1 - length))
export function lastMonths(length: number, now: number) {
  const [y, m] = dateOf(now).split('-').map(Number)
  return Array.from({ length }, (_, i) => new Date(Date.UTC(y!, m! - length + i, 1)).toISOString().slice(0, 7))
}
/** From the start of the first day to the end of the last. */
export const between = ({ from, to }: { from?: string | undefined; to?: string | undefined }) =>
  from || to ? { ...(from ? { gte: new Date(startOfDate(from)) } : {}), ...(to ? { lt: new Date(startOfDate(addDays(to, 1))) } : {}) } : undefined
