import { store99Schema, type Store99, type Store99Input } from '@contracts/food/menu-admin'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import { ApiError } from '@/utils/ApiError'
import { shelfPrice } from './menu.rules'

/** The 99 Store: its name, banner and price ceiling. Kept beside the fees in food_settings. */
const key = 'store99'

export async function getStore99(): Promise<Store99> {
  const row = await db.foodSetting.findUnique({ where: { key } })
  return store99Schema.parse(row?.value ?? {})
}

export async function saveStore99(value: Store99Input, staffId: string): Promise<Store99> {
  await db.foodSetting.upsert({
    where: { key },
    create: { key, value, updatedBy: staffId },
    update: { value, updatedBy: staffId },
  })
  await recordAudit(staffId, 'food.store99.update', 'food_settings', key, value)
  return value
}

/** A dish can join the shelf up to its price ceiling. */
export async function checkShelfPrice(dish: Parameters<typeof shelfPrice>[0]) {
  const { name, maxPricePaise } = await getStore99()
  if (maxPricePaise !== null && shelfPrice(dish) > maxPricePaise) {
    throw ApiError.validation({ inStore99: `Dishes in ${name} cost at most ₹${maxPricePaise / 100}.` })
  }
}
