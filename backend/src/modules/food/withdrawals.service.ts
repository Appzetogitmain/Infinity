import { payoutInputSchema, type Bill } from '@contracts/food'
import { minimumWithdrawalSchema, type MinimumWithdrawal } from '@contracts/food/finance'
import {
  TAX_SUMMARY_ORDERS,
  type AdminWithdrawalDto,
  type ListWithdrawals,
  type PayWithdrawal,
  type TaxSummary,
  type TaxSummaryQuery,
  type WithdrawalAccount,
  type WithdrawalDto,
  type WithdrawalInput,
  type WithdrawalOverview,
  type WithdrawalStatus,
} from '@contracts/food/withdrawals'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import { Prisma, type FoodWithdrawal } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { parse } from '@/utils/parse'
import { addUp, dayRange } from './payouts'
import * as payouts from './payouts.service'
import { sum } from './reports.service'
import { canMove, indianDay, monthDays, openStatuses, requestablePaise, requestProblem, statusesBefore } from './withdrawals'

/**
 * A restaurant asks to be paid, and an admin answers.
 *
 * A request holds no money. What is due is still counted from the delivered orders and `food_payouts` alone
 * (see payouts.service). A request only says "please pay me this much, to this account". When the admin has
 * paid it outside the app, "mark paid" adds the payout to that ledger through `payouts.record`, the same way
 * as on the settlements page, and keeps the id of the ledger row on the request.
 *
 * A request that waits ("requested" or "approved") holds its amount back, and there is one at a time for a
 * restaurant, so two requests can never ask for the same money.
 *
 * The bank and UPI details are private. They go to the owner and to an admin, and never into the audit log.
 */

type Client = Prisma.TransactionClient
const entity = 'food_withdrawal'
/** One page: the newest rows. */
const OWN_ROWS = 200
const ADMIN_ROWS = 500

/* ---------- Reading ---------- */

/**
 * Earned, paid and due of one restaurant, from the same sums as its earnings page.
 * Only today is asked for, because the balance does not depend on the days.
 */
async function balanceOf(restaurantId: string) {
  const today = indianDay(Date.now())
  const { earnedPaise, paidPaise, duePaise } = await payouts.earnings(restaurantId, { from: today, to: today })
  return { earnedPaise, paidPaise, duePaise }
}

/** How many requests of this restaurant still wait, and for how much. */
async function waitingOf(client: Client, restaurantId: string) {
  const held = await client.foodWithdrawal.aggregate({
    where: { restaurantId, status: { in: openStatuses } },
    _sum: { amountPaise: true },
    _count: true,
  })
  return { open: held._count, openPaise: held._sum.amountPaise ?? 0 }
}

const accountOf = (row: FoodWithdrawal): WithdrawalAccount =>
  row.payTo === 'upi'
    ? { kind: 'upi', upiId: row.upiId }
    : { kind: 'bank', holder: row.accountHolder, number: row.accountNumber, ifsc: row.ifsc }

/** The ledger rows that paid these requests. A row that was taken back says so. */
async function paymentsOf(rows: FoodWithdrawal[]) {
  const ids = rows.flatMap((row) => row.payoutId ?? [])
  const paid = ids.length
    ? await db.foodPayout.findMany({ where: { id: { in: ids } }, include: { reversedBy: { select: { id: true } } } })
    : []
  return new Map(
    paid.map((row) => [
      row.id,
      {
        method: row.method as NonNullable<WithdrawalDto['paid']>['method'],
        reference: row.reference,
        paidAt: row.createdAt.toISOString(),
        isReversed: !!row.reversedBy,
      },
    ])
  )
}

async function toDtos(rows: FoodWithdrawal[]): Promise<WithdrawalDto[]> {
  const payments = await paymentsOf(rows)
  return rows.map((row) => ({
    id: row.id,
    amountPaise: row.amountPaise,
    status: row.status as WithdrawalStatus,
    account: accountOf(row),
    note: row.note,
    rejectionReason: row.rejectionReason,
    createdAt: row.createdAt.toISOString(),
    decidedAt: row.decidedAt?.toISOString() ?? null,
    paid: (row.payoutId && payments.get(row.payoutId)) || null,
  }))
}

/** Adds whose request each one is, what is due to them now, and who answered. */
async function toAdminDtos(rows: FoodWithdrawal[]): Promise<AdminWithdrawalDto[]> {
  const ids = (pick: (row: FoodWithdrawal) => string | null) => [...new Set(rows.flatMap((row) => pick(row) ?? []))]
  const [own, shops, staff, balances] = await Promise.all([
    toDtos(rows),
    db.foodRestaurant.findMany({
      where: { id: { in: ids((row) => row.restaurantId) } },
      select: { id: true, name: true, phone: true },
    }),
    db.adminUser.findMany({ where: { id: { in: ids((row) => row.decidedBy) } }, select: { id: true, name: true } }),
    // Nothing to look up for an empty list.
    rows.length ? payouts.restaurants() : undefined,
  ])
  const shopOf = new Map(shops.map((shop) => [shop.id, shop]))
  const nameOf = new Map(staff.map(({ id, name }) => [id, name]))
  const dueOf = new Map(balances?.rows.map(({ id, duePaise }) => [id, duePaise]))
  return rows.map((row, index) => ({
    ...own[index]!,
    restaurantId: row.restaurantId,
    restaurantName: shopOf.get(row.restaurantId)?.name ?? '',
    restaurantPhone: shopOf.get(row.restaurantId)?.phone ?? '',
    duePaise: dueOf.get(row.restaurantId) ?? 0,
    decidedByName: (row.decidedBy && nameOf.get(row.decidedBy)) || '',
    payoutId: row.payoutId,
  }))
}

/* ---------- The owner. The route checks that the restaurant is the caller's own before any of these run. ---------- */

/** What is due, what can be asked for, and the restaurant's requests. */
export async function overview(restaurantId: string): Promise<WithdrawalOverview> {
  const [balance, waiting, rows] = await Promise.all([
    balanceOf(restaurantId),
    waitingOf(db, restaurantId),
    db.foodWithdrawal.findMany({ where: { restaurantId }, orderBy: { createdAt: 'desc' }, take: OWN_ROWS }),
  ])
  return {
    ...balance,
    openPaise: waiting.openPaise,
    // One request at a time: nothing more can be asked for while one waits.
    availablePaise: waiting.open ? 0 : requestablePaise(balance.duePaise, waiting.openPaise),
    requests: await toDtos(rows),
  }
}

/** Two requests of one restaurant wait for each other, so both cannot ask for the same balance. */
const lock = (tx: Client, restaurantId: string) =>
  tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`food_withdrawal|${restaurantId}`}))`

/** Asks for a payout of what is due, or a part of it. */
export async function request(restaurantId: string, accountId: string, { amountPaise, account, note }: WithdrawalInput) {
  const row = await db.$transaction(async (tx) => {
    await lock(tx, restaurantId)
    const balance = { ...(await balanceOf(restaurantId)), ...(await waitingOf(tx, restaurantId)) }
    const problem = requestProblem(amountPaise, balance, (await minimum()).minimumPaise)
    if (problem?.field) throw ApiError.validation({ [problem.field]: problem.message })
    if (problem) throw ApiError.conflict(problem.message, 'WITHDRAWAL_WAITING')
    return tx.foodWithdrawal.create({
      data: {
        restaurantId,
        amountPaise,
        note,
        requestedBy: accountId,
        payTo: account.kind,
        ...(account.kind === 'bank'
          ? { accountHolder: account.holder, accountNumber: account.number, ifsc: account.ifsc }
          : { upiId: account.upiId }),
      },
    })
  })
  // Where to pay is left out: the audit log is read by more people than these details are for.
  await recordAudit(accountId, 'food.withdrawal.request', entity, row.id, { restaurantId, amountPaise, payTo: account.kind })
  return (await toDtos([row]))[0]!
}

/** Why a change that matched no row did not happen: the request is not there, or it has moved on. */
async function refuse(id: string, restaurantId?: string): Promise<never> {
  if (!(await db.foodWithdrawal.count({ where: { id, restaurantId } }))) throw ApiError.notFound('Payout request')
  throw ApiError.conflict('This request was already answered. Load the list again.', 'WITHDRAWAL_MOVED')
}

/** The owner takes a request back, as long as nobody has answered it. */
export async function cancel(restaurantId: string, accountId: string, id: string) {
  const { count } = await db.foodWithdrawal.updateMany({
    where: { id, restaurantId, status: { in: statusesBefore('cancelled', 'owner') } },
    data: { status: 'cancelled' },
  })
  if (!count) await refuse(id, restaurantId)
  await recordAudit(accountId, 'food.withdrawal.cancel', entity, id, { restaurantId })
  return (await toDtos([await db.foodWithdrawal.findUniqueOrThrow({ where: { id } })]))[0]!
}

/* ---------- Admin ---------- */

/** Kept beside the other Food settings, in its own row. */
const minimumKey = 'withdrawals'

export const minimum = async (): Promise<MinimumWithdrawal> =>
  minimumWithdrawalSchema.parse((await db.foodSetting.findUnique({ where: { key: minimumKey } }))?.value ?? {})

/** Counts for new requests only. One that already waits stays as it is. */
export async function saveMinimum(value: MinimumWithdrawal, staffId: string) {
  await db.foodSetting.upsert({
    where: { key: minimumKey },
    create: { key: minimumKey, value, updatedBy: staffId },
    update: { value, updatedBy: staffId },
  })
  await recordAudit(staffId, 'food.withdrawal.minimum', 'food_settings', minimumKey, value)
  return value
}

export async function list({ status, restaurantId }: ListWithdrawals) {
  const rows = await db.foodWithdrawal.findMany({
    where: { status, restaurantId },
    orderBy: { createdAt: 'desc' },
    take: ADMIN_ROWS,
  })
  return toAdminDtos(rows)
}

const adminDto = async (id: string) => (await toAdminDtos([await db.foodWithdrawal.findUniqueOrThrow({ where: { id } })]))[0]!

/** Approves a request, or rejects it with a reason its owner will see. Neither moves money. */
async function decide(id: string, staffId: string, to: 'approved' | 'rejected', rejectionReason = '') {
  // The status is checked in the same statement that changes it, so two admins cannot both answer.
  const { count } = await db.foodWithdrawal.updateMany({
    where: { id, status: { in: statusesBefore(to, 'admin') } },
    data: { status: to, rejectionReason, decidedBy: staffId, decidedAt: new Date() },
  })
  if (!count) await refuse(id)
  await recordAudit(staffId, `food.withdrawal.${to === 'approved' ? 'approve' : 'reject'}`, entity, id, { rejectionReason })
  return adminDto(id)
}

export const approve = (id: string, staffId: string) => decide(id, staffId, 'approved')
export const reject = (id: string, staffId: string, reason: string) => decide(id, staffId, 'rejected', reason)

/**
 * The admin has paid the restaurant outside the app. This writes the payout into the ledger and closes the
 * request in one step.
 *
 * The ledger row is written by `payouts.record`, which checks the amount against what is due, takes its own
 * lock and writes its own audit line. It runs in its own transaction, so it cannot be part of this one. The
 * request's row is therefore held locked until both are done: nobody else can pay, reject or change it in
 * between, and when the ledger refuses the amount, the request stays as it was.
 */
export async function pay(id: string, staffId: string, { method, reference, note }: PayWithdrawal) {
  const payout = await db.$transaction(
    async (tx) => {
      const [held] = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM food_withdrawals WHERE id = ${id}::uuid FOR UPDATE`
      const row = held && (await tx.foodWithdrawal.findUnique({ where: { id } }))
      if (!row) throw ApiError.notFound('Payout request')
      if (!canMove(row.status, 'paid', 'admin')) {
        throw ApiError.conflict(
          row.status === 'requested' ? 'Approve this request before paying it.' : 'This request was already answered. Load the list again.',
          'WITHDRAWAL_MOVED'
        )
      }
      const recorded = await payouts
        .record(
          staffId,
          parse(payoutInputSchema, {
            party: 'restaurant',
            partyId: row.restaurantId,
            direction: 'pay_out',
            amountPaise: row.amountPaise,
            method,
            reference,
            // The restaurant reads this in its payout history.
            note: [`For the payout request of ${indianDay(row.createdAt.getTime())}`, note].filter(Boolean).join('. '),
          })
        )
        .catch((error: unknown) => {
          // The ledger's own words offer to "allow more", which a request never does.
          if (error instanceof ApiError && error.fieldErrors?.amountPaise) {
            throw ApiError.conflict(
              'Less than this amount is due to the restaurant now. Reject the request, so the owner can ask again for what is due.',
              'WITHDRAWAL_ABOVE_DUE'
            )
          }
          throw error
        })
      await tx.foodWithdrawal.update({ where: { id }, data: { status: 'paid', payoutId: recorded.id } })
      return recorded
    },
    // Longer than usual: another transaction does its work while this one waits.
    { maxWait: 5_000, timeout: 20_000 }
  )
  await recordAudit(staffId, 'food.withdrawal.pay', entity, id, { payoutId: payout.id, amountPaise: payout.amountPaise, method, reference })
  return adminDto(id)
}

/* ---------- The owner's month of sales and tax ---------- */

type TaxMoney = Omit<TaxSummary['days'][number], 'day'>
const noMoney: TaxMoney = { orders: 0, foodPaise: 0, gstPaise: 0, packagingPaise: 0, commissionPaise: 0, restaurantPaise: 0 }

// payouts.service has the same three, but keeps them to itself.
const delivered = Prisma.sql`o.module = 'food' AND o.status = 'delivered'`
const deliveredAt = Prisma.sql`COALESCE(f.delivered_at, f.created_at)`
const indianDate = Prisma.sql`to_char(${deliveredAt} AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD')`
const line = (name: keyof Bill) => Prisma.sql`(f.bill->>${name}::text)::bigint`
/** One order's own figure. It fits a plain number. */
const one = (value: Prisma.Sql) => Prisma.sql`COALESCE(${value}, 0)::int`

/**
 * One month of a restaurant's delivered orders: the sums, each day, and each order.
 * An order counts on the day it was delivered, in Indian time, as on the earnings page.
 */
export async function taxSummary(restaurantId: string, { month }: TaxSummaryQuery): Promise<TaxSummary> {
  const { from, to } = monthDays(month)
  const { start, end } = dayRange(from, to)
  const inMonth = Prisma.sql`
    FROM food_orders f
    JOIN orders o ON o.id = f.order_id
    WHERE ${delivered} AND f.restaurant_id = ${restaurantId}::uuid AND ${deliveredAt} >= ${start} AND ${deliveredAt} < ${end}`
  const [days, orders] = await Promise.all([
    db.$queryRaw<TaxSummary['days']>`
      SELECT ${indianDate} AS "day", COUNT(*)::int AS "orders",
        ${sum(line('itemsPaise'))} AS "foodPaise", ${sum(line('gstPaise'))} AS "gstPaise",
        ${sum(line('packagingPaise'))} AS "packagingPaise",
        ${sum(Prisma.sql`f.commission_paise`)} AS "commissionPaise", ${sum(Prisma.sql`f.restaurant_paise`)} AS "restaurantPaise"
      ${inMonth}
      GROUP BY 1
      ORDER BY 1 DESC`,
    db.$queryRaw<(Omit<TaxSummary['orders'][number], 'deliveredAt'> & { deliveredAt: Date })[]>`
      SELECT f.order_id AS "id", f.number AS "number", ${deliveredAt} AS "deliveredAt",
        ${one(line('itemsPaise'))} AS "foodPaise", ${one(line('gstPaise'))} AS "gstPaise",
        ${one(line('packagingPaise'))} AS "packagingPaise",
        ${one(Prisma.sql`f.commission_paise`)} AS "commissionPaise", ${one(Prisma.sql`f.restaurant_paise`)} AS "restaurantPaise"
      ${inMonth}
      ORDER BY ${deliveredAt} DESC
      LIMIT ${TAX_SUMMARY_ORDERS}`,
  ])
  return {
    month,
    from,
    to,
    totals: addUp(noMoney, days),
    days,
    orders: orders.map((order) => ({ ...order, deliveredAt: order.deliveredAt.toISOString() })),
  }
}
