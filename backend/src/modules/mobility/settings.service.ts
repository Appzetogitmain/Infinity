import { taxiSettingsSchema, type TaxiSettings } from '@contracts/mobility'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'

const key = 'default'

/** A setting that was never saved has its default from the contract. */
export async function getSettings(): Promise<TaxiSettings> {
  const row = await db.taxiSetting.findUnique({ where: { key } })
  return taxiSettingsSchema.parse(row?.value ?? {})
}

export async function saveSettings(value: TaxiSettings, staffId: string) {
  await db.taxiSetting.upsert({
    where: { key },
    create: { key, value, updatedBy: staffId },
    update: { value, updatedBy: staffId },
  })
  await recordAudit(staffId, 'mobility.settings.update', 'taxi_settings', key, value)
  return value
}
