import type { z } from 'zod'
import type { AccountRole } from '@contracts/accounts'
import {
  SAFETY_PAGE,
  type FeedbackList,
  type feedbackInputSchema,
  type listFeedbackSchema,
  type listSafetySchema,
  type listSubscribersSchema,
  type SafetyChange,
  type safetyInputSchema,
  type SafetyList,
  type SafetyPriority,
  type SafetyReport,
  type SafetyStatus,
  type SubscriberList,
} from '@contracts/grocery/voice'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import { Prisma, type Account, type GrocerySafetyReport } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { likeText } from './desk.rules'
import { dayRange } from './totals'

/** What people tell Grocery: mail addresses for news, feedback about the app, and safety reports. */

/* ---------- Subscribed users ---------- */

/** Twice is the same as once. The answer never says whether the address was already there. */
export async function subscribe(email: string) {
  await db.grocerySubscriber.createMany({ data: [{ email }], skipDuplicates: true })
  return null
}

const subscriberOrder = {
  date_desc: { createdAt: 'desc' },
  date_asc: { createdAt: 'asc' },
  email_asc: { email: 'asc' },
  email_desc: { email: 'desc' },
} as const

export async function subscribers({ search, on, sort, first }: z.infer<typeof listSubscribersSchema>): Promise<SubscriberList> {
  const where = { email: { contains: search, mode: 'insensitive' as const }, ...(on ? { createdAt: dayRange({ from: on, to: on }) } : {}) }
  const [rows, total] = await Promise.all([
    db.grocerySubscriber.findMany({ where, orderBy: subscriberOrder[sort], take: first }),
    db.grocerySubscriber.count({ where }),
  ])
  return { subscribers: rows.map((row) => ({ ...row, createdAt: row.createdAt.toISOString() })), total }
}

/* ---------- Feedback ---------- */

export async function addFeedback({ id, role }: Account, input: z.infer<typeof feedbackInputSchema>) {
  await db.groceryFeedback.create({ data: { accountId: id, role, ...input } })
  return null
}

export async function feedback({ rating, role, ...days }: z.infer<typeof listFeedbackSchema>): Promise<FeedbackList> {
  const where = { rating, role, createdAt: dayRange(days) }
  const [rows, sums] = await Promise.all([
    db.groceryFeedback.findMany({ where, orderBy: { createdAt: 'desc' }, take: 500 }),
    db.groceryFeedback.aggregate({ where, _count: true, _avg: { rating: true }, _min: { rating: true }, _max: { rating: true } }),
  ])
  const accounts = await db.account.findMany({ where: { id: { in: rows.map((row) => row.accountId) } } })
  const byId = new Map(accounts.map((account) => [account.id, account]))
  return {
    feedback: rows.map(({ accountId, ...row }) => {
      const account = byId.get(accountId)
      return {
        ...row,
        role: row.role as AccountRole,
        name: account?.name ?? '',
        email: account?.email ?? '',
        phone: account?.phone ?? '',
        createdAt: row.createdAt.toISOString(),
      }
    }),
    stats: {
      total: sums._count,
      average: Math.round((sums._avg.rating ?? 0) * 10) / 10,
      lowest: sums._min.rating ?? 0,
      highest: sums._max.rating ?? 0,
    },
  }
}

export async function removeFeedback(id: string, staffId: string) {
  const { count } = await db.groceryFeedback.deleteMany({ where: { id } })
  if (!count) throw ApiError.notFound('Feedback')
  await recordAudit(staffId, 'grocery.feedback.delete', 'grocery_feedback', id)
  return null
}

/* ---------- Safety and emergency ---------- */

export async function reportSafety(account: Account, { orderId, location, ...input }: z.infer<typeof safetyInputSchema>) {
  // Only an order the person has to do with, so nobody can point at the order of someone else.
  const order = orderId
    ? await db.groceryOrder.findFirst({
        where: { orderId, OR: [{ order: { customerId: account.id } }, { store: { ownerId: account.id } }] },
      })
    : null
  if (orderId && !order) throw ApiError.notFound('Order')
  const { id } = await db.grocerySafetyReport.create({
    data: {
      ...input,
      ...location,
      accountId: account.id,
      role: account.role,
      name: account.name,
      phone: account.phone,
      orderId: order?.orderId,
      orderNumber: order?.number,
    },
  })
  return { id }
}

const toSafetyDto = (row: GrocerySafetyReport): SafetyReport => ({
  id: row.id,
  role: row.role as AccountRole,
  name: row.name,
  phone: row.phone,
  category: row.category,
  description: row.description,
  orderNumber: row.orderNumber,
  location: row.latitude === null || row.longitude === null ? null : { latitude: row.latitude, longitude: row.longitude },
  status: row.status as SafetyStatus,
  priority: row.priority as SafetyPriority,
  createdAt: row.createdAt.toISOString(),
})

export async function safetyReports({ search, status, priority, page }: z.infer<typeof listSafetySchema>): Promise<SafetyList> {
  const wanted = likeText(search)
  const tests = [
    Prisma.sql`TRUE`,
    ...(status ? [Prisma.sql`status = ${status}`] : []),
    ...(priority ? [Prisma.sql`priority = ${priority}`] : []),
    ...(search ? [Prisma.sql`(description ILIKE ${wanted} OR category ILIKE ${wanted} OR order_number ILIKE ${wanted})`] : []),
  ]
  const where = Prisma.join(tests, ' AND ')
  const [ids, counted, byStatus, criticalOpen] = await Promise.all([
    db.$queryRaw<{ id: string }[]>`
      SELECT id FROM grocery_safety_reports WHERE ${where}
      ORDER BY status = 'resolved', ARRAY_POSITION(ARRAY['critical', 'high', 'medium', 'low'], priority), created_at DESC, id
      LIMIT ${SAFETY_PAGE} OFFSET ${(page - 1) * SAFETY_PAGE}`,
    db.$queryRaw<{ total: number }[]>`SELECT COUNT(*)::int AS "total" FROM grocery_safety_reports WHERE ${where}`,
    db.grocerySafetyReport.groupBy({ by: ['status'], _count: true }),
    db.grocerySafetyReport.count({ where: { priority: 'critical', status: { not: 'resolved' } } }),
  ])
  const rows = await db.grocerySafetyReport.findMany({ where: { id: { in: ids.map(({ id }) => id) } } })
  const byId = new Map(rows.map((row) => [row.id, row]))
  const count = (name: SafetyStatus) => byStatus.find((row) => row.status === name)?._count ?? 0
  return {
    reports: ids.flatMap(({ id }) => byId.get(id) ?? []).map(toSafetyDto),
    total: counted[0]?.total ?? 0,
    stats: { open: count('open'), inProgress: count('in_progress'), resolved: count('resolved'), criticalOpen },
  }
}

export async function changeSafety(id: string, staffId: string, change: SafetyChange) {
  const { count } = await db.grocerySafetyReport.updateMany({ where: { id }, data: change })
  if (!count) throw ApiError.notFound('Report')
  await recordAudit(staffId, 'grocery.safety.update', 'grocery_safety_report', id, change)
  return toSafetyDto(await db.grocerySafetyReport.findUniqueOrThrow({ where: { id } }))
}

export async function removeSafety(id: string, staffId: string) {
  const report = await db.grocerySafetyReport.findUnique({ where: { id } })
  const { count } = await db.grocerySafetyReport.deleteMany({ where: { id } })
  if (!report || !count) throw ApiError.notFound('Report')
  await recordAudit(staffId, 'grocery.safety.delete', 'grocery_safety_report', id, { status: report.status, priority: report.priority })
  return null
}
