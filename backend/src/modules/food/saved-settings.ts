import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import type { Prisma } from '@/generated/prisma/client'

/** Small settings kept beside the fees in food_settings, one row per key. */
export async function readSetting(key: string): Promise<unknown> {
  const row = await db.foodSetting.findUnique({ where: { key } })
  return row?.value ?? {}
}

export async function writeSetting(key: string, value: Prisma.InputJsonValue, staffId: string, action: string) {
  await db.foodSetting.upsert({
    where: { key },
    create: { key, value, updatedBy: staffId },
    update: { value, updatedBy: staffId },
  })
  await recordAudit(staffId, action, 'food_settings', key, value)
}
