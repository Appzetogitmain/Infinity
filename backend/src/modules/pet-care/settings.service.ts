import { petCareSettingsSchema, type PetCareSettings } from '@contracts/pet-care/admin'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'

const key = 'default'

/** A setting that was never saved has its default from the contract. */
export async function getSettings(): Promise<PetCareSettings> {
  const row = await db.petSetting.findUnique({ where: { key } })
  return petCareSettingsSchema.parse(row?.value ?? {})
}

export async function saveSettings(value: PetCareSettings, staffId: string) {
  await db.petSetting.upsert({ where: { key }, create: { key, value, updatedBy: staffId }, update: { value, updatedBy: staffId } })
  await recordAudit(staffId, 'pet-care.settings.update', 'pet_settings', key, value)
  return value
}
