import type { AdminBoard, BoardProfit, BoardQuery, BoardTrends, PaymentRow, Payments, PaymentsQuery, ProfitQuery } from '@contracts/laundry/board'
import { isOver, laundryStates, type LaundryState } from '@contracts/laundry/states'
import { db } from '@/config/database'
import type { Prisma } from '@/generated/prisma/client'
import { between, buyerOf, claimsOf, isDelivered, lastDays, lastMonths, moneyOf, paymentOf, profitKeys, profitOf, shopsOf, trendsOf, type BoardRow } from './board'
import { figuresOf } from './figures'
import { settledOf, shopMoney } from './money.service'
import { HOUR } from './rules'
import { dueOf, MODULE, peopleOf, personOf, totalOf } from './store'

/** The numbers of the admin's dashboard and reports. Nothing is saved here. */

/** More orders than this are not added up at once. */
const MOST = 20_000
const open = laundryStates.filter((state) => !isOver(state))
export const working = open.filter((state) => state !== 'delivered')
export const lateBefore = () => new Date(Date.now() - 2 * HOUR)

const inCity = (city: string): Prisma.LaundryShopWhereInput => (city ? { city: { equals: city, mode: 'insensitive' } } : {})
const parts = {
  shop: { select: { id: true, name: true, city: true } },
  order: { select: { status: true, customerId: true, events: { where: { toStatus: { in: ['accepted', 'delivered', 'completed'] } }, select: { toStatus: true, createdAt: true }, orderBy: { createdAt: 'asc' } } } },
  couponUse: { select: { isOurs: true } }, tasks: { where: { status: 'done' }, select: { payPaise: true } }, claims: { where: { refundPaise: { gt: 0 }, status: { in: ['decided', 'closed'] } }, select: { refundPaise: true, paidBy: true } },
  items: { select: { service: true, linePaise: true, unit: true, accepted: true, declared: true, isAccepted: true } },
} as const satisfies Prisma.LaundryOrderInclude

type Days = { from?: string | undefined; to?: string | undefined; city: string }
const rowsOf = ({ city, ...days }: Days, more: Prisma.LaundryOrderWhereInput = {}): Promise<BoardRow[]> =>
  db.laundryOrder.findMany({ where: { shop: inCity(city), createdAt: between(days), ...more }, include: parts, orderBy: { createdAt: 'desc' }, take: MOST })
/** Plans that were paid online. One that a shop sold at its counter is its own money, as in the payouts. */
const plansOf = ({ city, ...days }: Days) =>
  db.laundrySubscription.findMany({ where: { shop: inCity(city), createdAt: between(days), isPaid: true, offlineMethod: '' }, select: { createdAt: true, refundPaise: true, commissionBps: true, order: { select: { totalPaise: true } } }, take: MOST })
const delivered: Prisma.LaundryOrderWhereInput = { order: { status: { in: ['delivered', 'completed'] } } }

const countBy = <T extends string>(list: readonly T[]) => {
  const counts: Partial<Record<T, number>> = {}
  for (const one of list) counts[one] = (counts[one] ?? 0) + 1
  return counts
}

export async function board(query: BoardQuery): Promise<AdminBoard> {
  const shop = inCity(query.city)
  const [rows, plans, newest, money, shops, waitingShops, waitingServices, captains, subscribers, openClaims, late, withoutRider, toCollect] = await Promise.all([
    rowsOf(query), plansOf(query), db.laundryOrder.findMany({ where: { shop }, include: { order: { select: { status: true, customerId: true } } }, orderBy: { createdAt: 'desc' }, take: 8 }), shopMoney(query.city),
    db.laundryShop.count({ where: { ...shop, approvalStatus: 'approved', isActive: true } }), db.laundryShop.count({ where: { ...shop, approvalStatus: 'pending' } }),
    db.laundryShop.count({ where: { ...shop, approvalStatus: 'approved', services: { some: { isOn: true, approvalStatus: 'pending' } } } }), db.driver.count({ where: { status: 'approved', services: { has: MODULE } } }),
    db.laundrySubscription.count({ where: { shop, order: { status: 'active' } } }), db.laundryClaim.count({ where: { status: { in: ['open', 'checking'] }, order: { shop } } }),
    db.laundryOrder.count({ where: { shop, order: { status: { in: working } }, dueAt: { lt: lateBefore() } } }), db.laundryTask.count({ where: { by: 'infinity', status: 'open', windowAt: { lt: new Date() }, order: { shop } } }),
    db.laundryOrder.findMany({ where: { shop, payBy: 'cash', order: { status: { in: open } } }, take: MOST }),
  ])
  const people = await peopleOf(newest.map(({ order }) => order.customerId))
  const buyers = Object.values(countBy(rows.map(buyerOf))) as number[]
  return {
    byStatus: countBy(rows.map(({ order }) => order.status as LaundryState)), byPayment: countBy(rows.map(paymentOf)), cashOrders: rows.filter(({ payBy }) => payBy === 'cash').length, refundedPaise: rows.reduce((sum, row) => sum + row.refundPaise + claimsOf(row), 0),
    money: moneyOf(rows, plans), customers: { ordered: buyers.length, repeat: buyers.filter((orders) => orders > 1).length },
    now: { shops, waitingShops, waitingServices, captains, subscribers, openClaims, late, withoutRider, toCollectPaise: toCollect.reduce((sum, row) => sum + dueOf(row), 0), duePaise: money.reduce((sum, { duePaise }) => sum + Math.max(0, duePaise), 0) },
    recent: newest.map((row) => ({ id: row.orderId, number: row.number, status: row.order.status as LaundryState, customerName: personOf(row, people).name, totalPaise: totalOf(row), createdAt: row.createdAt.toISOString() })),
    services: figuresOf(rows.filter(isDelivered)).services, shops: shopsOf(rows),
  }
}

export async function trends(city: string): Promise<BoardTrends> {
  const now = Date.now()
  const months = lastMonths(12, now)
  const from = `${months[0]}-01`
  const [rows, before] = await Promise.all([
    rowsOf({ from, city }, delivered),
    db.laundryOrder.findMany({ where: { shop: inCity(city), createdAt: { lt: between({ from })!.gte! }, ...delivered }, select: { guestPhone: true, order: { select: { customerId: true } } }, take: MOST }),
  ])
  return trendsOf(rows, lastDays(30, now), months, new Set(before.map(buyerOf)))
}

export async function profit({ city, ...query }: ProfitQuery): Promise<BoardProfit> {
  const { keys, from, to } = profitKeys(query)
  const [rows, plans] = await Promise.all([rowsOf({ from, to, city }, delivered), plansOf({ from, to, city })])
  return { rows: profitOf(keys, rows, plans) }
}

/** Every order with how it was paid and who got what. How it was paid is worked out from its sums, so it is filtered here. */
export async function payments({ payment, payBy, only, search, page, limit, ...days }: PaymentsQuery): Promise<Payments> {
  const found = await rowsOf(days, { ...(payBy ? { payBy } : {}), ...(only ? delivered : {}) })
  const people = await peopleOf(found.map(({ order }) => order.customerId))
  const word = search.trim().toLowerCase()
  const all = found
    .map((row): PaymentRow => {
      // Before the delivery nobody has earned anything yet.
      const { commissionPaise, shopPaise, ridersPaise, platformPaise } = isDelivered(row) ? settledOf(row) : { commissionPaise: 0, shopPaise: 0, ridersPaise: 0, platformPaise: 0 }
      return {
        id: row.orderId, number: row.number, createdAt: row.createdAt.toISOString(), customer: personOf(row, people), shopName: row.shop.name, status: row.order.status as LaundryState, payBy: row.payBy as 'cash', payment: paymentOf(row),
        totalPaise: totalOf(row), paidPaise: row.paidPaise, duePaise: dueOf(row), backPaise: row.refundPaise + claimsOf(row), commissionPaise, shopPaise, ridersPaise, platformPaise,
      }
    })
    .filter((row) => !word || `${row.number} ${row.customer.name} ${row.customer.phone} ${row.shopName}`.toLowerCase().includes(word))
  const rows = payment ? all.filter((row) => (payment === 'given_back' ? row.backPaise > 0 : row.payment === payment)) : all
  const sum = (key: keyof Payments['totals']) => rows.reduce((total, row) => total + row[key], 0)
  return {
    total: rows.length, rows: rows.slice((page - 1) * limit, page * limit), byPayment: countBy(all.map((row) => row.payment)),
    totals: { totalPaise: sum('totalPaise'), paidPaise: sum('paidPaise'), duePaise: sum('duePaise'), backPaise: sum('backPaise'), commissionPaise: sum('commissionPaise'), shopPaise: sum('shopPaise'), ridersPaise: sum('ridersPaise'), platformPaise: sum('platformPaise') },
  }
}
