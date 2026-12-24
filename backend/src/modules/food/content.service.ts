import { foodContentSchemas, type FoodContentKey } from '@contracts/food'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'

/** Kept beside the fees in food_settings, one row per page. */
const rowKey = (key: FoodContentKey) => `content:${key}`

/** Every field is empty until an admin saves it, `updatedAt` too. */
export async function getContent(key: FoodContentKey) {
  const row = await db.foodSetting.findUnique({ where: { key: rowKey(key) } })
  return { ...foodContentSchemas[key].parse(row?.value ?? {}), updatedAt: row?.updatedAt.toISOString() ?? '' }
}

export async function saveContent(key: FoodContentKey, value: Record<string, string>, staffId: string) {
  const { updatedAt } = await db.foodSetting.upsert({
    where: { key: rowKey(key) },
    create: { key: rowKey(key), value, updatedBy: staffId },
    update: { value, updatedBy: staffId },
  })
  await recordAudit(staffId, 'food.content.update', 'food_settings', rowKey(key))
  return { ...value, updatedAt: updatedAt.toISOString() }
}
