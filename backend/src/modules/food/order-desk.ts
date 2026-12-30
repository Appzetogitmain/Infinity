import type { DashboardPeriod, FoodTops, FoodTrends } from '@contracts/food/order-desk'
import { zoneAt, type ZonePoint } from '@contracts/food/zones'
import { minutesLeft } from './track'

/** The days of the admin's order pages. Days are counted in Indian time; the server runs in UTC. */

const DAY = 86_400_000
const INDIA = 5.5 * 3_600_000

/** The moment a day such as "2026-12-24" starts in India. */
export const dayStart = (day: string) => new Date(Date.parse(`${day}T00:00:00Z`) - INDIA)
/** The moment after it ends. */
export const dayEnd = (day: string) => new Date(dayStart(day).getTime() + DAY)

const indianDay = (now: number) => new Date(now + INDIA).toISOString().slice(0, 10)
export const yearStart = (now: number) => dayStart(`${indianDay(now).slice(0, 4)}-01-01`)

/** The days of a month such as "2026-12", or the months of a year such as "2026", and when they start and end. */
export function profitRange({ month, year }: { month?: string; year?: string }) {
  const two = (n: number) => String(n).padStart(2, '0')
  if (month) {
    const [y, m] = month.split('-').map(Number)
    const keys = Array.from({ length: new Date(Date.UTC(y!, m!, 0)).getUTCDate() }, (_, i) => `${month}-${two(i + 1)}`)
    return { keys, from: dayStart(keys[0]!), to: dayEnd(keys[keys.length - 1]!) }
  }
  const keys = Array.from({ length: 12 }, (_, i) => `${year}-${two(i + 1)}`)
  return { keys, from: dayStart(`${year}-01-01`), to: dayEnd(`${year}-12-31`) }
}

/** The last days, such as 30, or the last months, in India, the newest last. */
export function lastDays(length: number, now: number) {
  const today = dayStart(indianDay(now)).getTime()
  return Array.from({ length }, (_, i) => indianDay(today - (length - 1 - i) * DAY))
}
export function lastMonths(length: number, now: number) {
  const [y, m] = indianDay(now).split('-').map(Number)
  return Array.from({ length }, (_, i) => new Date(Date.UTC(y!, m! - length + i, 1)).toISOString().slice(0, 7))
}

/** A delivered order, as the daily numbers need it. */
type Delivered = {
  createdAt: Date
  deliveredAt: Date | null
  salesPaise: number
  isTakeaway: boolean
  distanceKm: number
  prepMinutes: number
}

/**
 * The time the customer was first shown: the cooking and the ride. An order that took longer is late. The cooking time is
 * the one the restaurant gives now.
 */
const promised = ({ prepMinutes, distanceKm }: Delivered) =>
  minutesLeft({ status: 'created', acceptedAt: null, pickedUpAt: null, prepMinutes, distanceKm, hasRider: false, isTakeaway: false, legMinutes: null })!

/** The delivered orders day by day. */
export function dailyTrend(days: string[], orders: Delivered[]): FoodTrends['days'] {
  const found = new Map(days.map((day) => [day, { day, orders: 0, salesPaise: 0, timed: 0, minutes: 0, late: 0 }]))
  for (const order of orders) {
    const row = found.get(indianDay(order.createdAt.getTime()))
    if (!row) continue
    row.orders++
    row.salesPaise += order.salesPaise
    if (order.isTakeaway || !order.deliveredAt) continue
    const minutes = (order.deliveredAt.getTime() - order.createdAt.getTime()) / 60_000
    row.timed++
    row.minutes += minutes
    if (minutes > promised(order)) row.late++
  }
  return [...found.values()].map((row) => ({ ...row, minutes: row.timed ? Math.round(row.minutes / row.timed) : 0 }))
}

/** Delivered orders that went to one spot. */
type Sale = { latitude: number | null; longitude: number | null; pincode: string | null; orders: number; salesPaise: number }
type Total = { name: string; orders: number; salesPaise: number }

const best = <T extends Total>(list: T[]) => list.sort((a, b) => b.salesPaise - a.salesPaise || b.orders - a.orders || a.name.localeCompare(b.name))

/**
 * Puts the orders in the zones they were sent to, and in each zone by area. An area is a pincode, named after the area
 * that restaurants of that pincode give, when there is one.
 */
export function rankZones(zones: { id: string; name: string; polygon: ZonePoint[] }[], sales: Sale[], areaNames: Map<string, string>): FoodTops['zones'] {
  const empty = (id: string, name: string) => ({ id, name, orders: 0, salesPaise: 0, areas: new Map<string, Total>() })
  const found = new Map(zones.map((zone) => [zone.id, empty(zone.id, zone.name)]))
  for (const { latitude, longitude, pincode, orders, salesPaise } of sales) {
    const id = (latitude === null || longitude === null ? null : zoneAt(zones, { latitude, longitude })?.id) ?? ''
    const zone = found.get(id) ?? found.set(id, empty('', 'Outside every zone')).get(id)!
    const named = areaNames.get(pincode ?? '')
    const name = !pincode ? 'No pincode' : named ? `${named} · ${pincode}` : `Pincode ${pincode}`
    const area = zone.areas.get(name) ?? zone.areas.set(name, { name, orders: 0, salesPaise: 0 }).get(name)!
    for (const total of [zone, area]) {
      total.orders += orders
      total.salesPaise += salesPaise
    }
  }
  return best([...found.values()]).map((zone) => ({ ...zone, areas: best([...zone.areas.values()]).slice(0, 5) }))
}

/** Where a period starts: today and this year by the calendar, a week and a month as the last 7 and 30 days. */
export function periodStart(period: DashboardPeriod, now: number) {
  if (period === 'today') return dayStart(indianDay(now))
  if (period === 'week') return new Date(now - 7 * DAY)
  if (period === 'month') return new Date(now - 30 * DAY)
  if (period === 'year') return yearStart(now)
  return null
}
