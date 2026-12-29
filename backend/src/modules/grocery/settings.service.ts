import { grocerySettingsSchema, type GrocerySettings } from '@contracts/grocery'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'

const key = 'default'

const save = (name: string, value: GrocerySettings, staffId: string) =>
  db.grocerySetting.upsert({
    where: { key: name },
    create: { key: name, value, updatedBy: staffId },
    update: { value, updatedBy: staffId },
  })

/** A setting that was never saved has its default from the contract. */
export async function getSettings(): Promise<GrocerySettings> {
  const row = await db.grocerySetting.findUnique({ where: { key } })
  return grocerySettingsSchema.parse(row?.value ?? {})
}

export async function saveSettings(value: GrocerySettings, staffId: string) {
  await save(key, value, staffId)
  await recordAudit(staffId, 'grocery.settings.update', 'grocery_settings', key, value)
  return value
}
