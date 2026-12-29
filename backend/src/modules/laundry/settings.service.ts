import { sampleCommission, settingsSchema, type Settings } from '@contracts/laundry/admin'
import type { ServiceId } from '@contracts/laundry/catalog'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import type { Prisma } from '@/generated/prisma/client'

/** Fees, commissions and times that an admin sets. Until then the sample values of the SOP are used. */
const KEY = 'all'

export async function getSettings(client: Prisma.TransactionClient = db): Promise<Settings> {
  const row = await client.laundrySetting.findUnique({ where: { key: KEY } })
  return settingsSchema.parse(settingsSchema.safeParse(row?.value ?? {}).data ?? {})
}

export async function saveSettings(staffId: string, value: Settings) {
  await db.laundrySetting.upsert({ where: { key: KEY }, create: { key: KEY, value, updatedBy: staffId }, update: { value, updatedBy: staffId } })
  await recordAudit(staffId, 'laundry.settings.save', 'laundry_settings', KEY, value)
  return getSettings()
}

/** The agreement with the shop first, then the rate of the service. */
export const commissionOf = (settings: Settings, service: ServiceId, own: number | null | undefined) => own ?? settings.commission[service] ?? sampleCommission[service]
