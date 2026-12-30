import { healthcareSettingsSchema, type HealthcareSettings } from '@contracts/healthcare'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'

const key = 'default'

/** A setting that was never saved has its default from the contract. */
export async function getSettings(): Promise<HealthcareSettings> {
  const row = await db.healthSetting.findUnique({ where: { key } })
  return healthcareSettingsSchema.parse(row?.value ?? {})
}

export async function saveSettings(value: HealthcareSettings, staffId: string) {
  await db.healthSetting.upsert({ where: { key }, create: { key, value, updatedBy: staffId }, update: { value, updatedBy: staffId } })
  await recordAudit(staffId, 'healthcare.settings.update', 'health_settings', key, value)
  return value
}
