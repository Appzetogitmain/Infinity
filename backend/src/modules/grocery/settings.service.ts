import { grocerySettingsSchema, type GrocerySettings } from '@contracts/grocery'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'

const key = 'default'

/** A setting that was never saved has its default from the contract. */
export async function getSettings(): Promise<GrocerySettings> {
  const row = await db.grocerySetting.findUnique({ where: { key } })
  return grocerySettingsSchema.parse(row?.value ?? {})
}

export async function saveSettings(value: GrocerySettings, staffId: string) {
  await db.grocerySetting.upsert({
    where: { key },
    create: { key, value, updatedBy: staffId },
    update: { value, updatedBy: staffId },
  })
  await recordAudit(staffId, 'grocery.settings.update', 'grocery_settings', key, value)
  return value
}
