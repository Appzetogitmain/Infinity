import { beautySettingsSchema, type BeautySettings } from '@contracts/beauty'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'

const key = 'default'

/** A setting that was never saved has its default from the contract. */
export async function getSettings(): Promise<BeautySettings> {
  const row = await db.beautySetting.findUnique({ where: { key } })
  return beautySettingsSchema.parse(row?.value ?? {})
}

export async function saveSettings(value: BeautySettings, staffId: string) {
  await db.beautySetting.upsert({
    where: { key },
    create: { key, value, updatedBy: staffId },
    update: { value, updatedBy: staffId },
  })
  await recordAudit(staffId, 'beauty.settings.update', 'beauty_settings', key, value)
  return value
}
