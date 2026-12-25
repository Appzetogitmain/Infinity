import type { z } from 'zod'
import {
  methodFieldSchema,
  payToSchema,
  sellerWithdrawalSettingsSchema,
  withdrawMethodSchema,
  type AdminWithdrawalDto,
  type listWithdrawalsSchema,
  type SellerWithdrawalSettings,
  type StoreBalance,
  type WithdrawalDto,
  type WithdrawalInput,
  type WithdrawalOverview,
  type WithdrawalStatus,
  type WithdrawMethodDto,
  type WithdrawMethodInput,
} from '@contracts/grocery/withdrawals'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import { Prisma, type GroceryWithdrawal, type GroceryWithdrawMethod } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { amountProblem, openStatuses, readDetails, statusesBefore, storeBalance } from './withdrawals'

/**
 * A seller asks to be paid what is due to a store, and an admin answers.
 *
 * A request holds no money. What is due is worked out each time from the delivered orders and the paid requests.
 * The admin approves a request, pays it outside the app and marks it as paid. There is one open request at a time
 * for a store. Asking and marking as paid wait for each other, so the same money is never asked for or paid twice.
 */

type Client = Prisma.TransactionClient
const entity = 'grocery_withdrawal'
const OWN_ROWS = 200
const ADMIN_ROWS = 500

/* ---------- The rule for sellers ---------- */

const settingsKey = 'seller_withdrawals'

export async function getSettings(client: Client = db): Promise<SellerWithdrawalSettings> {
  const row = await client.grocerySetting.findUnique({ where: { key: settingsKey } })
  return sellerWithdrawalSettingsSchema.parse(row?.value ?? {})
}

export async function saveSettings(value: SellerWithdrawalSettings, staffId: string) {
  await db.grocerySetting.upsert({
    where: { key: settingsKey },
    create: { key: settingsKey, value, updatedBy: staffId },
    update: { value, updatedBy: staffId },
  })
  await recordAudit(staffId, 'grocery.withdrawal_settings.update', 'grocery_settings', settingsKey, value)
  return value
}

/* ---------- Methods ---------- */

const toMethodDto = ({ id, name, fields, isActive, isDefault }: GroceryWithdrawMethod): WithdrawMethodDto =>
  withdrawMethodSchema.parse({ id, name, fields, isActive, isDefault })

export const methods = async (onlyActive = false) =>
  (
    await db.groceryWithdrawMethod.findMany({
      where: onlyActive ? { isActive: true } : {},
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
    })
  ).map(toMethodDto)

const lock = (tx: Client, what: string) => tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`grocery_withdrawal|${what}`}))`

export async function saveMethod(id: string | null, staffId: string, input: WithdrawMethodInput) {
  const row = await db.$transaction(async (tx) => {
    // Two admins saving at once wait for each other, so there is never a second default.
    await lock(tx, 'methods')
    if (id && !(await tx.groceryWithdrawMethod.count({ where: { id } }))) throw ApiError.notFound('Withdrawal method')
    if (await tx.groceryWithdrawMethod.count({ where: { name: { equals: input.name, mode: 'insensitive' }, ...(id ? { id: { not: id } } : {}) } })) {
      throw ApiError.validation({ name: 'There is already a method with this name.' })
    }
    if (input.isDefault) await tx.groceryWithdrawMethod.updateMany({ where: { isDefault: true }, data: { isDefault: false } })
    return id ? tx.groceryWithdrawMethod.update({ where: { id }, data: input }) : tx.groceryWithdrawMethod.create({ data: input })
  })
  await recordAudit(staffId, `grocery.withdraw_method.${id ? 'update' : 'create'}`, 'grocery_withdraw_method', row.id, input)
  return toMethodDto(row)
}

/* ---------- Balances ---------- */

const sum = (value: Prisma.Sql) => Prisma.sql`COALESCE(SUM(${value}), 0)::float8`

/** How each of these stores stands. Every id gets an answer, also a store without orders. */
async function balancesOf(client: Client, storeIds: string[]): Promise<Map<string, StoreBalance>> {
  if (!storeIds.length) return new Map()
  // One after the other: inside a transaction they share one connection.
  const earned = await client.$queryRaw<{ id: string; earnedPaise: number; cashPaise: number }[]>`
    SELECT g.store_id AS "id",
      ${sum(Prisma.sql`(g.bill->>'itemsPaise')::bigint - g.commission_paise`)} AS "earnedPaise",
      ${sum(Prisma.sql`CASE WHEN g.payment_method = 'cash' AND g.driver_id IS NULL THEN o.total_paise END`)} AS "cashPaise"
    FROM grocery_orders g
    JOIN orders o ON o.id = g.order_id
    WHERE o.module = 'grocery' AND o.status = 'delivered' AND g.store_id = ANY(${storeIds}::uuid[])
    GROUP BY g.store_id`
  const paid = await client.groceryWithdrawal.groupBy({
    by: ['storeId'],
    where: { storeId: { in: storeIds }, status: 'paid' },
    _sum: { amountPaise: true },
  })
  const earnedOf = new Map(earned.map((row) => [row.id, row]))
  const paidOf = new Map(paid.map((row) => [row.storeId, row._sum.amountPaise ?? 0]))
  return new Map(
    storeIds.map((id) => [id, storeBalance(earnedOf.get(id)?.earnedPaise ?? 0, earnedOf.get(id)?.cashPaise ?? 0, paidOf.get(id) ?? 0)])
  )
}
const balanceOf = async (client: Client, storeId: string) => (await balancesOf(client, [storeId])).get(storeId)!

/* ---------- The seller. The route checks that the store is the caller's own before any of these run. ---------- */

const toDto = (row: GroceryWithdrawal): WithdrawalDto => ({
  id: row.id,
  amountPaise: row.amountPaise,
  status: row.status as WithdrawalStatus,
  payTo: payToSchema.parse(row.payTo),
  note: row.note,
  rejectionReason: row.rejectionReason,
  createdAt: row.createdAt.toISOString(),
  decidedAt: row.decidedAt?.toISOString() ?? null,
  paidAt: row.paidAt?.toISOString() ?? null,
  reference: row.reference,
})

const countOpen = (client: Client, storeId: string) =>
  client.groceryWithdrawal.count({ where: { storeId, status: { in: openStatuses } } })

export async function overview(storeId: string): Promise<WithdrawalOverview> {
  const [balance, open, settings, active, rows] = await Promise.all([
    balanceOf(db, storeId),
    countOpen(db, storeId),
    getSettings(),
    methods(true),
    db.groceryWithdrawal.findMany({ where: { storeId }, orderBy: { createdAt: 'desc' }, take: OWN_ROWS }),
  ])
  return {
    ...balance,
    availablePaise: open ? 0 : balance.duePaise,
    minWithdrawalPaise: settings.minWithdrawalPaise,
    methods: active,
    requests: rows.map(toDto),
  }
}

export async function request(storeId: string, accountId: string, { amountPaise, methodId, details: values, note }: WithdrawalInput) {
  const row = await db.$transaction(async (tx) => {
    // A second tap waits here, and then finds the first request.
    await lock(tx, storeId)
    if (await countOpen(tx, storeId)) {
      throw ApiError.conflict('Your last request is still waiting. You can ask again when it is paid or closed.', 'WITHDRAWAL_WAITING')
    }
    const { minWithdrawalPaise } = await getSettings(tx)
    const problem = amountProblem(amountPaise, (await balanceOf(tx, storeId)).duePaise, minWithdrawalPaise)
    if (problem) throw ApiError.validation({ amountPaise: problem })
    const method = await tx.groceryWithdrawMethod.findFirst({ where: { id: methodId, isActive: true } })
    if (!method) throw ApiError.validation({ methodId: 'Choose how you want to be paid.' })
    const { details, problems } = readDetails(methodFieldSchema.array().parse(method.fields), values)
    if (Object.keys(problems).length) throw ApiError.validation(problems)
    return tx.groceryWithdrawal.create({
      data: { storeId, amountPaise, note, requestedBy: accountId, payTo: { method: method.name, details } },
    })
  })
  // Where to pay is left out: the audit log is read by more people than these details are for.
  await recordAudit(accountId, 'grocery.withdrawal.request', entity, row.id, { storeId, amountPaise, methodId })
  return toDto(row)
}

/** Why a change that matched no row did not happen: the request is not there, or it has moved on. */
async function refuse(id: string, storeId?: string): Promise<never> {
  if (!(await db.groceryWithdrawal.count({ where: { id, storeId } }))) throw ApiError.notFound('Withdrawal request')
  throw ApiError.conflict('This request was already answered. Load the list again.', 'WITHDRAWAL_MOVED')
}

/** The seller takes a request back, as long as nobody has answered it. */
export async function cancel(storeId: string, accountId: string, id: string) {
  const { count } = await db.groceryWithdrawal.updateMany({
    where: { id, storeId, status: { in: statusesBefore.cancelled } },
    data: { status: 'cancelled' },
  })
  if (!count) await refuse(id, storeId)
  await recordAudit(accountId, 'grocery.withdrawal.cancel', entity, id, { storeId })
  return toDto(await db.groceryWithdrawal.findUniqueOrThrow({ where: { id } }))
}

/* ---------- Admin ---------- */

async function toAdminDtos(rows: GroceryWithdrawal[]): Promise<AdminWithdrawalDto[]> {
  const storeIds = [...new Set(rows.map((row) => row.storeId))]
  const [stores, staff, balances] = await Promise.all([
    db.groceryStore.findMany({ where: { id: { in: storeIds } }, select: { id: true, name: true, phone: true } }),
    db.adminUser.findMany({
      where: { id: { in: [...new Set(rows.flatMap((row) => row.decidedBy ?? []))] } },
      select: { id: true, name: true },
    }),
    balancesOf(db, storeIds),
  ])
  const storeOf = new Map(stores.map((store) => [store.id, store]))
  const nameOf = new Map(staff.map(({ id, name }) => [id, name]))
  return rows.map((row) => ({
    ...toDto(row),
    storeId: row.storeId,
    storeName: storeOf.get(row.storeId)?.name ?? '',
    storePhone: storeOf.get(row.storeId)?.phone ?? '',
    duePaise: balances.get(row.storeId)?.duePaise ?? 0,
    decidedByName: (row.decidedBy && nameOf.get(row.decidedBy)) || '',
  }))
}
const adminDto = async (id: string) => (await toAdminDtos([await db.groceryWithdrawal.findUniqueOrThrow({ where: { id } })]))[0]!

export const list = async ({ status }: z.infer<typeof listWithdrawalsSchema>) =>
  toAdminDtos(await db.groceryWithdrawal.findMany({ where: { status }, orderBy: { createdAt: 'desc' }, take: ADMIN_ROWS }))

/** Approves a request, or rejects it with a reason the seller will read. Neither moves money. */
async function decide(id: string, staffId: string, to: 'approved' | 'rejected', rejectionReason = '') {
  // The status is checked in the same statement that changes it, so two admins cannot both answer.
  const { count } = await db.groceryWithdrawal.updateMany({
    where: { id, status: { in: statusesBefore[to] } },
    data: { status: to, rejectionReason, decidedBy: staffId, decidedAt: new Date() },
  })
  if (!count) await refuse(id)
  await recordAudit(staffId, `grocery.withdrawal.${to === 'approved' ? 'approve' : 'reject'}`, entity, id, { rejectionReason })
  return adminDto(id)
}
export const approve = (id: string, staffId: string) => decide(id, staffId, 'approved')
export const reject = (id: string, staffId: string, reason: string) => decide(id, staffId, 'rejected', reason)

/** The admin has paid the seller outside the app. From here on the amount counts as paid to the store. */
export async function pay(id: string, staffId: string, reference: string) {
  const amountPaise = await db.$transaction(async (tx) => {
    const row = await tx.groceryWithdrawal.findUnique({ where: { id } })
    if (!row) throw ApiError.notFound('Withdrawal request')
    await lock(tx, row.storeId)
    const { duePaise } = await balanceOf(tx, row.storeId)
    const { count } = await tx.groceryWithdrawal.updateMany({
      where: { id, status: { in: statusesBefore.paid } },
      data: { status: 'paid', reference, paidBy: staffId, paidAt: new Date() },
    })
    if (!count) {
      throw ApiError.conflict(
        row.status === 'requested' ? 'Approve this request before paying it.' : 'This request was already answered. Load the list again.',
        'WITHDRAWAL_MOVED'
      )
    }
    // Throwing takes the change above back.
    if (row.amountPaise > duePaise) {
      throw ApiError.conflict(
        'Less than this amount is due to the store now. Reject the request, so the seller can ask again for what is due.',
        'WITHDRAWAL_ABOVE_DUE'
      )
    }
    return row.amountPaise
  })
  await recordAudit(staffId, 'grocery.withdrawal.pay', entity, id, { amountPaise, reference })
  return adminDto(id)
}
