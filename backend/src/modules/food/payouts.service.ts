import type { z } from 'zod'
import {
  payoutSchema,
  type driverBalancesSchema,
  type DriverBalance,
  type listPayoutsSchema,
  type PayoutDirection,
  type PayoutDto,
  type PayoutInput,
  type PayoutParty,
  type Reconciliation,
  type ReconciliationQuery,
  type restaurantBalancesSchema,
  type RestaurantBalance,
  type RestaurantEarnings,
  type RestaurantEarningsQuery,
  restaurantPayoutSchema,
  type reversePayoutSchema,
} from '@contracts/food'
import type { PayoutEntries, PayoutEntriesQuery } from '@contracts/food/finance'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import { Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { periodRange } from './finance'
import {
  addUp, dayRange, driverBalance, earningDays, limitOf, movementProblem, reconcile, restaurantBalance,
  type EarningDay, type LedgerDay, type OrderDay,
} from './payouts'
import { sum } from './reports.service'

/**
 * Paying restaurants and drivers, and taking in the cash that drivers collect.
 *
 * Every Food order is paid in cash to the driver. So for each delivered order:
 *  - the driver holds the customer's cash (the order total) and keeps the trip pay, with the tip, out of it;
 *  - the restaurant is owed its share (`restaurantPaise`), and the platform pays it, not the driver;
 *  - the rest (`platformPaise`) is the platform's.
 *
 * Restaurant: earned on delivered orders - payouts = due.
 * Driver, one number: cash collected - trip pay - cash handed in + payouts. Above zero the driver still holds
 * that much of our cash ("owes"). Below zero the cash did not cover the trip pay, as with an order paid online
 * one day, and the platform owes the driver ("due"). A payout settles that. Trip pay is never paid out apart
 * from this.
 *
 * A takeaway has no driver. Paid in cash, the restaurant itself holds the order total, so its share less that total
 * goes to its balance: mostly below zero, which is what it owes us out of its next payout.
 *
 * Tables add to the restaurant's side: its share of a bill paid online, less our commission on a bill it was paid itself.
 * The days and the reconciliation count delivered orders only.
 *
 * Nothing is kept on the order or on the party. A balance is worked out each time from the delivered orders and
 * `food_payouts`. Rows are only added to that table: a wrong row is taken back by a new row holding the same
 * amount below zero, so every sum stays right. Reports keep showing what was earned; paid and due are here.
 */

const module = 'food'
type Client = Prisma.TransactionClient
/** One party only, or only what happened before a moment. */
type Who = { id?: string; until?: Date }

const delivered = Prisma.sql`o.module = ${module} AND o.status = 'delivered'`
const deliveredAt = Prisma.sql`COALESCE(f.delivered_at, f.created_at)`
/** Cash a driver collected. */
const cash = Prisma.sql`CASE WHEN f.payment_method = 'cash' AND NOT f.is_takeaway THEN o.total_paise END`
/** What an order adds to the balance of its restaurant. */
const forRestaurant = Prisma.sql`f.restaurant_paise - CASE WHEN f.payment_method = 'cash' AND f.is_takeaway THEN o.total_paise ELSE 0 END`
const before = (until?: Date) => (until ? Prisma.sql`AND ${deliveredAt} < ${until}` : Prisma.empty)

/* ---------- Balances ---------- */

/** What the ledger holds for each party: paid out to it and handed in by it. */
async function ledgerSums(client: Client, party: PayoutParty, { id, until }: Who) {
  const groups = await client.foodPayout.groupBy({
    by: ['partyId', 'direction'],
    where: { party, partyId: id, createdAt: until ? { lt: until } : undefined },
    _sum: { amountPaise: true },
  })
  const sums = new Map<string, Record<PayoutDirection, number>>()
  for (const { partyId, direction, _sum } of groups) {
    const row = sums.get(partyId) ?? { pay_out: 0, collect: 0 }
    row[direction as PayoutDirection] = _sum.amountPaise ?? 0
    sums.set(partyId, row)
  }
  return sums
}

/** What tables add to the balance of each restaurant. Below zero when it owes us commission. */
async function tableSums(client: Client, { id, until }: Who) {
  const groups = await client.foodTableBooking.groupBy({
    by: ['restaurantId', 'paymentMethod'],
    where: { restaurantId: id, paymentStatus: 'paid', paidAt: until ? { lt: until } : undefined },
    _sum: { restaurantPaise: true, commissionPaise: true },
  })
  const sums = new Map<string, number>()
  for (const { restaurantId, paymentMethod, _sum } of groups) {
    const paise = paymentMethod === 'cash' ? -(_sum.commissionPaise ?? 0) : (_sum.restaurantPaise ?? 0)
    sums.set(restaurantId, (sums.get(restaurantId) ?? 0) + paise)
  }
  return sums
}

/** Every restaurant that earned something or was paid something. The one owed most comes first. */
async function restaurantBalances(who: Who = {}, client: Client = db): Promise<RestaurantBalance[]> {
  // One after the other: inside a transaction they share one connection.
  const earned = await client.$queryRaw<{ id: string; orders: number; earnedPaise: number }[]>`
    SELECT f.restaurant_id AS "id", COUNT(*)::int AS "orders", ${sum(forRestaurant)} AS "earnedPaise"
    FROM food_orders f
    JOIN orders o ON o.id = f.order_id
    WHERE ${delivered} ${before(who.until)}
      ${who.id ? Prisma.sql`AND f.restaurant_id = ${who.id}::uuid` : Prisma.empty}
    GROUP BY f.restaurant_id`
  const tables = await tableSums(client, who)
  const ledger = await ledgerSums(client, 'restaurant', who)
  const byId = new Map(earned.map((row) => [row.id, row]))
  const shops = await client.foodRestaurant.findMany({
    where: { id: { in: [...new Set([...byId.keys(), ...tables.keys(), ...ledger.keys()])] } },
    select: { id: true, name: true, phone: true },
  })
  return shops
    .map((shop) => ({
      ...shop,
      orders: byId.get(shop.id)?.orders ?? 0,
      ...restaurantBalance((byId.get(shop.id)?.earnedPaise ?? 0) + (tables.get(shop.id) ?? 0), ledger.get(shop.id)?.pay_out ?? 0),
    }))
    .sort((a, b) => b.duePaise - a.duePaise || a.name.localeCompare(b.name))
}

/** Every driver who delivered an order or has a row in the ledger. The one holding most cash comes first. */
async function driverBalances(who: Who = {}, client: Client = db): Promise<DriverBalance[]> {
  const earned = await client.$queryRaw<{ id: string; deliveries: number; cashPaise: number; tripPayPaise: number }[]>`
    SELECT f.driver_id AS "id", COUNT(*)::int AS "deliveries",
      ${sum(cash)} AS "cashPaise", ${sum(Prisma.sql`f.rider_pay_paise`)} AS "tripPayPaise"
    FROM food_orders f
    JOIN orders o ON o.id = f.order_id
    WHERE ${delivered} AND f.driver_id IS NOT NULL ${before(who.until)}
      ${who.id ? Prisma.sql`AND f.driver_id = ${who.id}::uuid` : Prisma.empty}
    GROUP BY f.driver_id`
  const ledger = await ledgerSums(client, 'driver', who)
  const byId = new Map(earned.map((row) => [row.id, row]))
  const accounts = await client.account.findMany({
    where: { id: { in: [...new Set([...byId.keys(), ...ledger.keys()])] } },
    select: { id: true, name: true, phone: true },
  })
  return accounts
    .map((account) => {
      const work = byId.get(account.id)
      const moved = ledger.get(account.id)
      return {
        ...account,
        deliveries: work?.deliveries ?? 0,
        ...driverBalance({
          cashPaise: work?.cashPaise ?? 0,
          tripPayPaise: work?.tripPayPaise ?? 0,
          handedInPaise: moved?.collect ?? 0,
          paidPaise: moved?.pay_out ?? 0,
        }),
      }
    })
    .sort((a, b) => b.owesPaise - a.owesPaise || b.duePaise - a.duePaise || a.name.localeCompare(b.name))
}

export async function restaurants(): Promise<z.infer<typeof restaurantBalancesSchema>> {
  const rows = await restaurantBalances()
  return { rows, totals: addUp(restaurantBalance(0, 0), rows) }
}

const noDriverMoney = driverBalance({ cashPaise: 0, tripPayPaise: 0, handedInPaise: 0, paidPaise: 0 })

export async function drivers(): Promise<z.infer<typeof driverBalancesSchema>> {
  const rows = await driverBalances()
  return { rows, totals: addUp(noDriverMoney, rows) }
}

/* ---------- The ledger ---------- */

const withReversal = { reversedBy: { select: { id: true } } } satisfies Prisma.FoodPayoutInclude
type Row = Prisma.FoodPayoutGetPayload<{ include: typeof withReversal }>
/** A date column comes back as midnight UTC of that day. */
const dayOf = (date: Date | null) => date?.toISOString().slice(0, 10) ?? null

async function toDtos(rows: Row[]): Promise<PayoutDto[]> {
  const staff = await db.adminUser.findMany({
    where: { id: { in: [...new Set(rows.map((row) => row.createdBy))] } },
    select: { id: true, name: true },
  })
  const names = new Map(staff.map(({ id, name }) => [id, name]))
  return rows.map((row) =>
    payoutSchema.parse({
      ...row,
      periodFrom: dayOf(row.periodFrom),
      periodTo: dayOf(row.periodTo),
      isReversed: !!row.reversedBy,
      createdByName: names.get(row.createdBy) ?? '',
      createdAt: row.createdAt.toISOString(),
    })
  )
}

/** The rows of one restaurant or driver, the newest first. */
export async function ledger({ party, partyId, before: earlier, limit }: z.infer<typeof listPayoutsSchema>) {
  const rows = await db.foodPayout.findMany({
    where: { party, partyId, createdAt: earlier ? { lt: new Date(earlier) } : undefined },
    include: withReversal,
    orderBy: { createdAt: 'desc' },
    take: limit,
  })
  return toDtos(rows)
}

/** The rows of every restaurant, or of every driver, page by page. */
export async function entries({ party, direction, search, page, limit, ...days }: PayoutEntriesQuery): Promise<PayoutEntries> {
  const words = { contains: search, mode: 'insensitive' } as const
  const people = { select: { id: true, name: true, phone: true } } as const
  const find = (where: { id: { in: string[] } } | { OR: ({ name: typeof words } | { phone: { contains: string } })[] }) =>
    party === 'restaurant' ? db.foodRestaurant.findMany({ where, ...people }) : db.account.findMany({ where, ...people })

  const { start, end } = periodRange(days)
  const where: Prisma.FoodPayoutWhereInput = { party, direction, createdAt: { gte: start, lt: end } }
  if (search) {
    const named = await find({ OR: [{ name: words }, { phone: { contains: search } }] })
    where.OR = [{ reference: words }, { partyId: { in: named.map(({ id }) => id) } }]
  }

  const [rows, sums] = await Promise.all([
    db.foodPayout.findMany({
      where,
      include: withReversal,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: (page - 1) * limit,
      take: limit,
    }),
    db.foodPayout.aggregate({ where, _count: true, _sum: { amountPaise: true } }),
  ])
  const owners = new Map((await find({ id: { in: [...new Set(rows.map((row) => row.partyId))] } })).map((owner) => [owner.id, owner]))
  return {
    rows: (await toDtos(rows)).map((row) => ({
      ...row,
      partyName: owners.get(row.partyId)?.name ?? '',
      partyPhone: owners.get(row.partyId)?.phone ?? '',
    })),
    total: sums._count,
    totalPaise: sums._sum.amountPaise ?? 0,
  }
}

/** Two admins working on the same party wait for each other, so both cannot pay out the same balance. */
const lock = (tx: Client, party: string, partyId: string) =>
  tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`food_payout|${party}|${partyId}`}))`

/** The most this party can be paid, or can hand in, as things stand. */
async function limitFor(tx: Client, { party, partyId, direction }: PayoutInput) {
  if (party === 'restaurant') {
    if (!(await tx.foodRestaurant.count({ where: { id: partyId } }))) {
      throw ApiError.validation({ partyId: 'Choose a restaurant.' })
    }
    const [balance] = await restaurantBalances({ id: partyId }, tx)
    return limitOf(direction, balance ?? { duePaise: 0 })
  }
  if (!(await tx.driver.count({ where: { accountId: partyId } }))) {
    throw ApiError.validation({ partyId: 'Choose a delivery partner.' })
  }
  const [balance] = await driverBalances({ id: partyId }, tx)
  return limitOf(direction, balance ?? { duePaise: 0, owesPaise: 0 })
}

/** Records a payout, or cash a driver handed in. Without `force` it cannot be more than the balance. */
export async function record(staffId: string, input: PayoutInput) {
  const { party, partyId, direction, amountPaise, method, reference, note, periodFrom, periodTo } = input
  const row = await db.$transaction(async (tx) => {
    await lock(tx, party, partyId)
    const problem = movementProblem(input, await limitFor(tx, input))
    if (problem) throw ApiError.validation({ amountPaise: problem })
    return tx.foodPayout.create({
      data: {
        party, partyId, direction, amountPaise, method, reference, note,
        periodFrom: periodFrom && new Date(periodFrom),
        periodTo: periodTo && new Date(periodTo),
        createdBy: staffId,
      },
      include: withReversal,
    })
  })
  await recordAudit(staffId, `food.payout.${input.direction}`, 'food_payout', row.id, input)
  return (await toDtos([row]))[0]!
}

/** Takes a wrong row back with a new row. The wrong one stays, so the history shows what happened. */
export async function reverse(id: string, staffId: string, { note }: z.infer<typeof reversePayoutSchema>) {
  const wrong = await db.foodPayout.findUnique({ where: { id } })
  if (!wrong) throw ApiError.notFound('Ledger entry')
  if (wrong.reversesId) {
    throw ApiError.conflict('This entry takes another one back. Record the payment again instead.', 'IS_REVERSAL')
  }
  const row = await db.$transaction(async (tx) => {
    await lock(tx, wrong.party, wrong.partyId)
    if (await tx.foodPayout.count({ where: { reversesId: id } })) {
      throw ApiError.conflict('This entry was already taken back.', 'ALREADY_REVERSED')
    }
    const { party, partyId, direction, amountPaise, method, reference, periodFrom, periodTo } = wrong
    return tx.foodPayout.create({
      data: {
        party, partyId, direction, method, reference, periodFrom, periodTo,
        amountPaise: -amountPaise,
        note,
        reversesId: id,
        createdBy: staffId,
      },
      include: withReversal,
    })
  })
  await recordAudit(staffId, 'food.payout.reverse', 'food_payout', row.id, { reversesId: id, amountPaise: row.amountPaise, note })
  return (await toDtos([row]))[0]!
}

/* ---------- Reconciliation ---------- */

const indianDay = (at: Prisma.Sql) => Prisma.sql`to_char(${at} AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD')`

/* ---------- One restaurant, for its owner ---------- */

/** The owner's list is one page: the newest rows. The sums above it count every row. */
const OWN_ROWS = 200

/**
 * What one restaurant earned, was paid and is still owed, its ledger, and its delivered orders day by day.
 * The route checks that the restaurant is the caller's own before this runs.
 */
export async function earnings(restaurantId: string, { from, to }: RestaurantEarningsQuery): Promise<RestaurantEarnings> {
  const { start, end } = dayRange(from, to)
  const [balances, rows, known] = await Promise.all([
    restaurantBalances({ id: restaurantId }),
    db.foodPayout.findMany({
      where: { party: 'restaurant', partyId: restaurantId },
      include: withReversal,
      orderBy: { createdAt: 'desc' },
      take: OWN_ROWS,
    }),
    db.$queryRaw<EarningDay[]>`
      SELECT ${indianDay(deliveredAt)} AS "day", COUNT(*)::int AS "orders",
        ${sum(Prisma.sql`(f.bill->>'itemsPaise')::bigint`)} AS "foodPaise",
        ${sum(Prisma.sql`f.commission_paise`)} AS "commissionPaise", ${sum(Prisma.sql`f.restaurant_paise`)} AS "restaurantPaise"
      FROM food_orders f
      JOIN orders o ON o.id = f.order_id
      WHERE ${delivered} AND f.restaurant_id = ${restaurantId}::uuid AND ${deliveredAt} >= ${start} AND ${deliveredAt} < ${end}
      GROUP BY 1`,
  ])
  // A restaurant without a delivered order and without a payout has no balance row yet.
  const { earnedPaise, paidPaise, duePaise, overpaidPaise } = balances[0] ?? restaurantBalance(0, 0)
  return {
    earnedPaise,
    paidPaise,
    duePaise,
    overpaidPaise,
    // The owner is not told which staff member recorded a row: the schema leaves that out.
    payouts: rows.map((row) =>
      restaurantPayoutSchema.parse({
        ...row,
        periodFrom: dayOf(row.periodFrom),
        periodTo: dayOf(row.periodTo),
        isReversed: !!row.reversedBy,
        createdAt: row.createdAt.toISOString(),
      })
    ),
    from,
    to,
    ...earningDays(from, to, known),
  }
}

/** What was delivered, collected and paid on each day, and how everyone stood when the last day ended. */
export async function reconciliation({ from, to }: ReconciliationQuery): Promise<Reconciliation> {
  const { start, end } = dayRange(from, to)
  const [orderDays, ledgerDays, shops, riders] = await Promise.all([
    db.$queryRaw<OrderDay[]>`
      SELECT ${indianDay(deliveredAt)} AS "day", COUNT(*)::int AS "orders",
        ${sum(cash)} AS "cashPaise", ${sum(Prisma.sql`f.rider_pay_paise`)} AS "tripPayPaise",
        ${sum(Prisma.sql`f.restaurant_paise`)} AS "restaurantPaise", ${sum(Prisma.sql`f.commission_paise`)} AS "commissionPaise",
        ${sum(Prisma.sql`f.platform_paise`)} AS "platformPaise"
      FROM food_orders f
      JOIN orders o ON o.id = f.order_id
      WHERE ${delivered} AND ${deliveredAt} >= ${start} AND ${deliveredAt} < ${end}
      GROUP BY 1`,
    db.$queryRaw<LedgerDay[]>`
      SELECT ${indianDay(Prisma.sql`p.created_at`)} AS "day", p.party AS "party", p.direction AS "direction",
        ${sum(Prisma.sql`p.amount_paise`)} AS "paise"
      FROM food_payouts p
      WHERE p.created_at >= ${start} AND p.created_at < ${end}
      GROUP BY 1, 2, 3`,
    restaurantBalances({ until: end }),
    driverBalances({ until: end }),
  ])
  const held = addUp(noDriverMoney, riders)
  return {
    from,
    to,
    ...reconcile(orderDays, ledgerDays),
    atEnd: {
      withDriversPaise: held.owesPaise,
      dueToDriversPaise: held.duePaise,
      dueToRestaurantsPaise: addUp(restaurantBalance(0, 0), shops).duePaise,
    },
  }
}
