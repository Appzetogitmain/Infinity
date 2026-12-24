import { deliveryLimitsSchema, type DeliveryLimits } from '@contracts/grocery/delivery'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'

const key = 'delivery'

/** The limits of delivery partners. Nothing reads them until a grocery order can have a driver. */
export async function getLimits(): Promise<DeliveryLimits> {
  const row = await db.grocerySetting.findUnique({ where: { key } })
  return deliveryLimitsSchema.parse(row?.value ?? {})
}

export async function saveLimits(value: DeliveryLimits, staffId: string) {
  await db.grocerySetting.upsert({
    where: { key },
    create: { key, value, updatedBy: staffId },
    update: { value, updatedBy: staffId },
  })
  await recordAudit(staffId, 'grocery.delivery_limits.update', 'grocery_settings', key, value)
  return value
}
