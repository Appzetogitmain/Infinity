import type { ServiceId } from '@contracts/laundry'
import type { ReportDto } from '@contracts/laundry/partner'
import type { Range } from '@contracts/laundry/admin'
import { db } from '@/config/database'
import { addDays, dateOf, startOfDate } from '@/core/booking/hours'
import type { LaundryOrder } from '@/generated/prisma/client'
import { totalOf } from './store'

/** Numbers about orders, for a shop and for our team. Nothing is counted that never became work. */

export const notSold = ['pending', 'cancelled', 'declined', 'expired', 'returned', 'return_requested', 'returning'] as const
type Row = LaundryOrder & { items: { service: string; linePaise: number; unit: string; accepted: number | null; declared: number }[] }

export function figuresOf(rows: readonly Row[]) {
  const byDay = new Map<string, { orders: number; grossPaise: number }>()
  const byService = new Map<ServiceId, { orders: number; paise: number }>()
  let grossPaise = 0
  let grams = 0
  for (const row of rows) {
    const total = totalOf(row)
    grossPaise += total
    const day = byDay.get(dateOf(row.createdAt)) ?? { orders: 0, grossPaise: 0 }
    byDay.set(dateOf(row.createdAt), { orders: day.orders + 1, grossPaise: day.grossPaise + total })
    for (const { unit, accepted, declared } of row.items) if (unit === 'kg') grams += accepted ?? declared
    for (const service of new Set(row.items.map((item) => item.service as ServiceId))) {
      const before = byService.get(service) ?? { orders: 0, paise: 0 }
      byService.set(service, { orders: before.orders + 1, paise: before.paise + row.items.filter((item) => item.service === service).reduce((sum, { linePaise }) => sum + linePaise, 0) })
    }
  }
  return {
    grossPaise, grams, averagePaise: rows.length ? Math.round(grossPaise / rows.length) : 0, days: [...byDay].map(([day, sum]) => ({ day, ...sum })).sort((a, b) => a.day.localeCompare(b.day)),
    services: [...byService].map(([service, sum]) => ({ service, ...sum })).sort((a, b) => b.paise - a.paise),
  }
}

/** One shop between two days, by the day of the order. */
export async function report(shopId: string, { from, to }: Pick<Range, 'from' | 'to'>): Promise<ReportDto> {
  const createdAt = { gte: new Date(startOfDate(from)), lt: new Date(startOfDate(addDays(to, 1))) }
  const [rows, rewashes, cancelled] = await Promise.all([
    db.laundryOrder.findMany({ where: { shopId, createdAt, order: { status: { notIn: [...notSold] } } }, include: { items: { select: { service: true, linePaise: true, unit: true, accepted: true, declared: true } } }, take: 20_000 }),
    db.laundryOrder.count({ where: { shopId, createdAt, rewashOfId: { not: null } } }), db.laundryOrder.count({ where: { shopId, createdAt, order: { status: { in: ['cancelled', 'declined', 'expired', 'returned'] } } } }),
  ])
  return {
    ...figuresOf(rows), orders: rows.length, rewashes, cancelled, late: rows.filter(({ dueAt, firstDueAt }) => dueAt > firstDueAt).length,
    counterPaise: rows.filter(({ origin }) => origin === 'counter').reduce((sum, row) => sum + totalOf(row), 0),
  }
}
