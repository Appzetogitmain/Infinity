import { bulkRulesSchema, type BulkOverview, type BulkRules } from '@contracts/food/order-desk'
import type { SoldLine } from '@contracts/food'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import { Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { bulkReason, mayCarry } from './bulk'
import { waitingForDriver } from './food.flow'
import { getSettings } from './settings.service'

/** Kept beside the fees in food_settings. */
const key = 'bulk'
const WEEK = 7 * 86_400_000

const off = bulkRulesSchema.parse({})
const readRules = (value: unknown): BulkRules => bulkRulesSchema.safeParse(value ?? {}).data ?? off

/** What to keep with an order that is being placed, or null when it is an ordinary one. */
export async function bulkTerms(cart: { itemsPaise: number; lines: SoldLine[] }) {
  const rules = readRules((await db.foodSetting.findUnique({ where: { key } }))?.value)
  const reason = bulkReason(rules, cart)
  if (!reason) return null
  return {
    reason,
    approvalMinutes: rules.requiresApproval ? rules.approvalMinutes : null,
    vehicleTypes: rules.vehicleTypes,
  }
}

/** Of these orders, the ones a driver with this vehicle may not take. */
export async function refusedOrders(vehicleType: string, orderIds: string[]) {
  const rows = await db.foodBulkOrder.findMany({ where: { orderId: { in: orderIds } } })
  return new Set(rows.filter((row) => !mayCarry(vehicleType, row.vehicleTypes)).map((row) => row.orderId))
}

/* ---------- Admin ---------- */

export async function overview(now = Date.now()): Promise<BulkOverview> {
  const answered = Prisma.sql`f.accepted_at IS NOT NULL`
  const [row, activity] = await Promise.all([
    db.foodSetting.findUnique({ where: { key } }),
    db.$queryRaw<BulkOverview['activity'][]>`
      SELECT
        COUNT(*) FILTER (WHERE recent)::int AS "total",
        COUNT(*) FILTER (WHERE status = 'created' AND approval_minutes IS NOT NULL)::int AS "waiting",
        COUNT(*) FILTER (WHERE recent AND answered)::int AS "approved",
        COUNT(*) FILTER (WHERE recent AND NOT answered AND status = 'cancelled_by_restaurant')::int AS "rejected",
        COUNT(*) FILTER (WHERE recent AND NOT answered AND timed_out)::int AS "timedOut",
        COUNT(*) FILTER (WHERE driver_id IS NULL AND NOT is_takeaway AND status IN (${Prisma.join(waitingForDriver)}))::int AS "noRider"
      FROM (
        SELECT o.status, b.approval_minutes, f.driver_id, f.is_takeaway, ${answered} AS answered, b.created_at >= ${new Date(now - WEEK)} AS recent,
          -- Nobody's name stands on a cancellation the system made.
          o.status = 'cancelled_by_admin' AND EXISTS (
            SELECT 1 FROM order_events e WHERE e.order_id = o.id AND e.to_status = o.status AND e.actor_id IS NULL
          ) AS timed_out
        FROM food_bulk_orders b
        JOIN food_orders f ON f.order_id = b.order_id
        JOIN orders o ON o.id = b.order_id
      ) AS bulk`,
  ])
  const staff = row && (await db.adminUser.findUnique({ where: { id: row.updatedBy }, select: { name: true } }))
  return {
    rules: readRules(row?.value),
    updatedAt: row?.updatedAt.toISOString() ?? null,
    updatedByName: staff?.name ?? '',
    activity: activity[0]!,
  }
}

/** Reaches new orders only: a placed order keeps the rules it was placed under. */
export async function saveRules(value: BulkRules, staffId: string) {
  const { maxQuantityPerItem } = await getSettings()
  if (value.isEnabled && value.minAmountPaise === null && value.minQuantity! > maxQuantityPerItem) {
    throw ApiError.validation({
      minQuantity: `A customer can order at most ${maxQuantityPerItem} of one dish, so this would never be reached.`,
    })
  }
  await db.foodSetting.upsert({
    where: { key },
    create: { key, value, updatedBy: staffId },
    update: { value, updatedBy: staffId },
  })
  await recordAudit(staffId, 'food.bulk_rules.update', 'food_settings', key, value)
  return overview()
}
