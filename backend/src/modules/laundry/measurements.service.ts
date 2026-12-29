import type { MeasurementDto, SaveMeasurement } from '@contracts/laundry'
import { db } from '@/config/database'
import { ApiError } from '@/utils/ApiError'

/** Body measurements. They belong to the customer, who says which shops may read them and can take that back. */

export async function list(customerId: string): Promise<MeasurementDto[]> {
  const rows = await db.laundryMeasurement.findMany({ where: { customerId }, orderBy: { updatedAt: 'desc' } })
  const shops = await db.laundryShop.findMany({ where: { id: { in: rows.flatMap(({ sharedWith }) => sharedWith) } }, select: { id: true, name: true } })
  return rows.map((row) => ({
    id: row.id, label: row.label, unit: row.unit as 'cm', values: row.values as Record<string, number>, shops: shops.filter(({ id }) => row.sharedWith.includes(id)), updatedAt: row.updatedAt.toISOString(),
  }))
}
export async function save(customerId: string, id: string | null, input: SaveMeasurement) {
  if (id) {
    const { count } = await db.laundryMeasurement.updateMany({ where: { id, customerId }, data: input })
    if (!count) throw ApiError.notFound('Measurements')
  } else {
    if ((await db.laundryMeasurement.count({ where: { customerId } })) >= 20) throw ApiError.conflict('At most 20 profiles.', 'TOO_MANY')
    await db.laundryMeasurement.create({ data: { customerId, ...input } })
  }
  return list(customerId)
}
export async function remove(customerId: string, id: string) {
  await db.laundryMeasurement.deleteMany({ where: { id, customerId } })
  return list(customerId)
}
