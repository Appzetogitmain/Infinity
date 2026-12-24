import { foodSettingsSchema, type FoodSettings } from '@contracts/food'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'

const key = 'default'

/** A setting that was never saved has its default from the contract. */
export async function getSettings(): Promise<FoodSettings> {
  const row = await db.foodSetting.findUnique({ where: { key } })
  return foodSettingsSchema.parse(row?.value ?? {})
}

export async function saveSettings(value: FoodSettings, staffId: string) {
  await db.foodSetting.upsert({
    where: { key },
    create: { key, value, updatedBy: staffId },
    update: { value, updatedBy: staffId },
  })
  await recordAudit(staffId, 'food.settings.update', 'food_settings', key, value)
  return value
}
