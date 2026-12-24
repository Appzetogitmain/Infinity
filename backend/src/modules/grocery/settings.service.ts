import { grocerySettingsSchema, type GrocerySettings } from '@contracts/grocery'
import { businessSchema, type Business } from '@contracts/grocery/admin-desk'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'

const key = 'default'
/** The company details are one more row of the same table. */
const businessKey = 'business'

const save = (name: string, value: GrocerySettings | Business, staffId: string) =>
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

/** Nothing until an admin fills it in. */
export async function getBusiness(): Promise<Business | null> {
  const row = await db.grocerySetting.findUnique({ where: { key: businessKey } })
  return row ? businessSchema.parse(row.value) : null
}

export async function saveBusiness(value: Business, staffId: string) {
  await save(businessKey, value, staffId)
  await recordAudit(staffId, 'grocery.business.update', 'grocery_settings', businessKey, value)
  return value
}
